
import {
  admin,
  userFrom,
  json,
  parse,
  plans,
  planOf,
  consume,
  kimi,
  safeJson
} from './_shared.mjs';

import { FieldValue } from 'firebase-admin/firestore';
import { renderWebsite } from './_renderer.mjs';
import { saveSiteFiles } from './_site-files.mjs';

const MAX_ASSETS = 30;
const MAX_IMAGE_INPUTS = 3;

function cleanText(value, max = 5000) {
  return typeof value === 'string'
    ? value.trim().slice(0, max)
    : '';
}

function validateStorageUrl(value, uid, folder) {
  if (typeof value !== 'string' || !value) return false;

  try {
    const url = new URL(value);

    if (
      url.hostname !== 'firebasestorage.googleapis.com' &&
      url.hostname !== 'storage.googleapis.com'
    ) return false;

    const path = decodeURIComponent(url.pathname);

    return path.includes(`/users/${uid}/${folder}/`);
  } catch {
    return false;
  }
}

function validateSiteSpec(spec) {
  if (!spec || typeof spec !== 'object' || Array.isArray(spec)) {
    throw new Error('The AI returned an invalid website specification.');
  }

  if (!Array.isArray(spec.pages) || !spec.pages.length) {
    throw new Error('The AI did not generate any website pages.');
  }

  const allowedTypes = [
    'hero', 'features', 'services', 'about',
    'testimonials', 'gallery', 'faq',
    'contact', 'cta', 'footer'
  ];

  const pages = spec.pages.slice(0, 10).map((page, index) => ({
    name: cleanText(page?.name, 100) || `Page ${index + 1}`,
    slug: index === 0
      ? 'index'
      : cleanText(page?.slug, 80)
          .toLowerCase()
          .replace(/[^a-z0-9-]/g, '-') || `page-${index + 1}`,
    sections: (Array.isArray(page?.sections) ? page.sections : [])
      .slice(0, 30)
      .map(section => ({
        type: allowedTypes.includes(section?.type)
          ? section.type
          : 'features',
        heading: cleanText(section?.heading, 250),
        body: cleanText(section?.body, 5000),
        items: Array.isArray(section?.items)
          ? section.items.slice(0, 20).map(item => {
              if (typeof item === 'string') {
                return cleanText(item, 500);
              }

              if (item && typeof item === 'object') {
                return {
                  title: cleanText(item.title, 200),
                  description: cleanText(item.description, 1000),
                  imageUrl: cleanText(item.imageUrl, 2000),
                  imageAlt: cleanText(item.imageAlt, 200)
                };
              }

              return '';
            })
          : [],
        buttonText: cleanText(section?.buttonText, 100),
        buttonLink: cleanText(section?.buttonLink, 500),
        imageUrl: cleanText(section?.imageUrl, 2000),
        imageAlt: cleanText(section?.imageAlt, 200)
      }))
  }));

  if (new Set(pages.map(page => page.slug)).size !== pages.length) {
    throw new Error('The AI generated duplicate page addresses. Please try again.');
  }

  const colors = Array.isArray(spec.design?.colors)
    ? spec.design.colors.slice(0, 8).map(color => cleanText(color, 50))
    : [];

  return {
    siteName: cleanText(spec.siteName, 150),
    tagline: cleanText(spec.tagline, 300),
    design: {
      style: cleanText(spec.design?.style, 200),
      colors,
      typography: cleanText(spec.design?.typography, 200),
      layoutNotes: cleanText(spec.design?.layoutNotes, 1000)
    },
    navigation: Array.isArray(spec.navigation)
      ? spec.navigation.slice(0, 12).map(item => ({
          label: cleanText(item?.label, 100),
          link: cleanText(item?.link, 300)
        }))
      : [],
    pages,
    assets: [],
    seo: {
      title: cleanText(spec.seo?.title, 200),
      description: cleanText(spec.seo?.description, 500),
      keywords: Array.isArray(spec.seo?.keywords)
        ? spec.seo.keywords.slice(0, 20).map(k => cleanText(k, 80))
        : []
    },
    businessData: {}
  };
}

export default async function handler(event) {
  try {
    if (event.httpMethod && event.httpMethod !== 'POST') {
      return json(405, { error: 'Method not allowed.' });
    }

    const user = await userFrom(event);
    const data = parse(event);

    const businessName = cleanText(data.businessName, 150);
    const category = cleanText(data.category, 150);
    const description = cleanText(data.description, 5000);

    if (!businessName || !category || !description) {
      return json(400, {
        error: 'Business name, category and description are required.'
      });
    }

    const { db } = admin();

    const userSnapshot = await db.collection('users')
      .doc(user.uid).get();

    const plan = planOf(userSnapshot.data()?.plan);
    const referenceLimit = plans[plan].referenceImages;

    const referenceUrls = Array.isArray(data.referenceImageUrls)
      ? data.referenceImageUrls
      : [];

    const assets = Array.isArray(data.assets)
      ? data.assets
      : [];

    if (referenceUrls.length > referenceLimit) {
      return json(403, {
        error: `Your ${plan} plan allows up to ${referenceLimit} reference images.`
      });
    }

    if (assets.length > MAX_ASSETS) {
      return json(400, {
        error: `Maximum ${MAX_ASSETS} business assets allowed.`
      });
    }

    for (const url of referenceUrls) {
      if (!validateStorageUrl(url, user.uid, 'references')) {
        return json(400, { error: 'Invalid reference image URL.' });
      }
    }

    const cleanAssets = [];

    for (const asset of assets) {
      if (!asset || typeof asset !== 'object') continue;

      const url = cleanText(asset.url, 2000);

      if (!validateStorageUrl(url, user.uid, 'assets')) {
        return json(400, { error: 'Invalid business asset URL.' });
      }

      cleanAssets.push({
        name: cleanText(asset.name, 150),
        collection: cleanText(asset.collection, 100),
        placement: cleanText(asset.placement, 150),
        description: cleanText(asset.description, 1000),
        notes: cleanText(asset.notes, 1000),
        url
      });
    }

    const questionnaire = data.questionnaire &&
      typeof data.questionnaire === 'object'
      ? data.questionnaire
      : {};

    const additionalInstructions = cleanText(
      data.additionalInstructions ||
      data.instructions ||
      data.prompt,
      5000
    );

    const requestedPages = Array.isArray(data.pages)
      ? data.pages.slice(0, 10)
      : [];

    const assetInstructions = cleanAssets.map(asset => ({
      name: asset.name,
      placement: asset.placement,
      description: asset.description,
      notes: asset.notes,
      exactImageUrl: asset.url
    }));

    const referenceInstructions = referenceUrls.map(url => ({
      exactImageUrl: url,
      purpose: 'Use as design inspiration, not as content to copy.'
    }));

    const systemPrompt = `
You are GOLU, a professional custom website generator.

Create a complete, attractive, responsive business website specification.

Return ONLY valid JSON using this structure:

{
  "siteName": "",
  "tagline": "",
  "design": {
    "style": "",
    "colors": ["#ffffff", "#111111"],
    "typography": "",
    "layoutNotes": ""
  },
  "navigation": [
    {"label": "Home", "link": "/"}
  ],
  "pages": [
    {
      "name": "Home",
      "slug": "index",
      "sections": [
        {
          "type": "hero",
          "heading": "",
          "body": "",
          "items": [],
          "buttonText": "",
          "buttonLink": "",
          "imageUrl": "",
          "imageAlt": ""
        }
      ]
    }
  ],
  "assets": [],
  "seo": {
    "title": "",
    "description": "",
    "keywords": []
  },
  "businessData": {}
}

Allowed section types:
hero, features, services, about, testimonials,
gallery, faq, contact, cta, footer.

Rules:
- Create real website copy, not design instructions.
- First page must be the homepage with slug "index".
- Make the design professional and visually consistent.
- Use suitable colors, spacing and typography.
- Create mobile-friendly content and layouts.
- Use business assets at their exact supplied URLs.
- Respect each asset's requested placement.
- Reference images are inspiration only.
- Do not invent testimonials, customer names, statistics,
  awards, certifications, experience or guarantees.
- Do not invent contact information.
- Omit unsupported claims.
- Use structured objects for service and feature cards.
- FAQ entries should use title and description.
- Do not return explanations outside JSON.
`;

    const brief = {
      businessName,
      category,
      description,
      questionnaire,
      requestedPages,
      additionalInstructions,
      businessAssets: assetInstructions,
      referenceImages: referenceInstructions
    };

    const imageInputs = [
      ...cleanAssets.map(asset => asset.url),
      ...referenceUrls
    ].slice(0, MAX_IMAGE_INPUTS);

    const content = [
      {
        type: 'text',
        text: JSON.stringify(brief)
      },
      ...imageInputs.map(url => ({
        type: 'image_url',
        image_url: { url }
      }))
    ];

    const raw = await kimi([
      { role: 'system', content: systemPrompt },
      { role: 'user', content }
    ]);

    const siteSpec = validateSiteSpec(safeJson(raw));

    siteSpec.assets = cleanAssets;

    siteSpec.businessData = {
      businessName,
      category,
      description
    };

    const projectRef = db.collection('projects').doc();

    // Build and save the actual website.
    const websiteFiles = renderWebsite(siteSpec);

    const siteFiles = await saveSiteFiles(
      user.uid,
      projectRef.id,
      websiteFiles
    );

    // Charge after successful generation and file storage.
    const usage = await consume(user.uid, 'generations', 1);

    await projectRef.set({
      uid: user.uid,
      name: businessName,
      businessName,
      category,
      siteSpec,
      siteFiles,
      status: 'draft',
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
      generationModel: 'qwen/qwen3.8-27b'
    });

    return json(200, {
      success: true,
      projectId: projectRef.id,
      siteSpec,
      siteFiles,
      usage
    });

  } catch (error) {
    console.error('GOLU generation error:', error);

    return json(error.statusCode || 500, {
      error: error.message || 'Website generation failed.',
      ...(error.retryAfter ? { retryAfter: error.retryAfter } : {})
    });
  }
}
