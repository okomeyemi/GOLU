
import { initializeApp, cert, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';

const GROQ_BASE_URL = 'https://api.groq.com/openai/v1';
const GROQ_MODEL = 'qwen/qwen3.8-27b';

export function admin() {
  if (!getApps().length) {
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;

    if (!raw) {
      throw new Error(
        'Firebase Admin is not configured. Add FIREBASE_SERVICE_ACCOUNT_JSON in Netlify.'
      );
    }

    let service;

    try {
      service = JSON.parse(raw);
    } catch {
      throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON is invalid JSON.');
    }

    initializeApp({
      credential: cert(service),
      ...(process.env.FIREBASE_STORAGE_BUCKET
        ? { storageBucket: process.env.FIREBASE_STORAGE_BUCKET }
        : {})
    });
  }

  return {
  auth: getAuth(),
  db: getFirestore(),
  storage: getStorage().bucket()
};
}

export async function userFrom(event) {
  const headers = event?.headers || {};

  const authorization =
    typeof headers.get === 'function'
      ? headers.get('authorization') || ''
      : headers.authorization ||
        headers.Authorization ||
        '';

  if (!authorization.startsWith('Bearer ')) {
    throw Object.assign(
      new Error('Sign in to continue.'),
      { statusCode: 401 }
    );
  }

  try {
    return await admin().auth.verifyIdToken(
      authorization.slice(7)
    );
  } catch {
    throw Object.assign(
      new Error('Your session is invalid or expired. Please sign in again.'),
      { statusCode: 401 }
    );
  }
}

export const json = (statusCode, body, extraHeaders = {}) =>
  Response.json(body, {
    status: statusCode,
    headers: {
      'cache-control': 'no-store',
      ...extraHeaders
    }
  });

export const parse = event =>
  JSON.parse(event.body || '{}');

export const plans = {
  basic: {
    referenceImages: 3,
    monthlyChanges: 10,
    monthlyGenerations: 2
  },
  pro: {
    referenceImages: 6,
    monthlyChanges: 50,
    monthlyGenerations: 10
  }
};

export const planOf = value =>
  value === 'pro' ? 'pro' : 'basic';

export async function consume(uid, kind, amount = 1) {
  if (!['changes', 'generations'].includes(kind)) {
    throw new Error('Invalid usage category.');
  }

  if (!Number.isInteger(amount) || amount < 1) {
    throw new Error('Invalid usage amount.');
  }

  const { db } = admin();

  const month = new Date().toISOString().slice(0, 7);
  const usageRef = db.collection('usage').doc(`${uid}_${month}`);
  const userRef = db.collection('users').doc(uid);

  return db.runTransaction(async transaction => {
    const usageSnapshot = await transaction.get(usageRef);
    const userSnapshot = await transaction.get(userRef);

    const plan = planOf(userSnapshot.data()?.plan);
    const limits = plans[plan];

    const limit =
      kind === 'changes'
        ? limits.monthlyChanges
        : limits.monthlyGenerations;

    const used = Number(
      usageSnapshot.data()?.[kind] || 0
    );

    if (used + amount > limit) {
      throw Object.assign(
        new Error(
          `Monthly ${kind} allowance used. Your ${plan} plan allows ${limit} per month.`
        ),
        { statusCode: 403 }
      );
    }

    transaction.set(
      usageRef,
      {
        uid,
        month,
        [kind]: used + amount,
        updatedAt: FieldValue.serverTimestamp()
      },
      { merge: true }
    );

    return {
      used: used + amount,
      limit,
      remaining: limit - used - amount
    };
  });
}

// Existing function name retained for compatibility.
export async function kimi(messages) {
  const apiKey = process.env.GROQ_API_KEY;

  if (!apiKey) {
    throw new Error(
      'GROQ_API_KEY is missing. Add it to Netlify environment variables.'
    );
  }

  let response;

  try {
    response = await fetch(
      `${GROQ_BASE_URL}/chat/completions`,
      {
        method: 'POST',
        headers: {
          authorization: `Bearer ${apiKey}`,
          'content-type': 'application/json'
        },
        body: JSON.stringify({
          model: GROQ_MODEL,
          messages,
          max_completion_tokens: 12000,
          reasoning_effort: 'low',
          reasoning_format: 'hidden',
          response_format: {
            type: 'json_object'
          },
          stream: false
        })
      }
    );
  } catch {
    throw Object.assign(
      new Error('Unable to connect to the AI service. Please try again.'),
      { statusCode: 503 }
    );
  }

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    console.error('Groq API error:', {
      status: response.status,
      error: data?.error
    });

    const retryAfter =
      response.headers.get('retry-after');

    const message =
      data?.error?.message ||
      `Groq request failed (${response.status}).`;

    throw Object.assign(
      new Error(
        response.status === 429
          ? `${message} Please wait before trying again.`
          : message
      ),
      {
        statusCode: response.status === 429 ? 429 : 502,
        retryAfter: retryAfter || null
      }
    );
  }

  const content =
    data?.choices?.[0]?.message?.content;

  if (typeof content !== 'string' || !content.trim()) {
    throw Object.assign(
      new Error('The AI returned an empty response. Please try again.'),
      { statusCode: 502 }
    );
  }

  return content;
}

export function safeJson(raw) {
  if (typeof raw !== 'string') {
    throw new Error('AI returned an invalid response.');
  }

  const cleaned = raw
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();

  try {
    return JSON.parse(cleaned);
  } catch {
    throw Object.assign(
      new Error('AI returned invalid JSON. Please try again.'),
      { statusCode: 502 }
    );
  }
}
