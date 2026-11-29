
import {
  admin,
  userFrom,
  json,
  parse,
  consume,
  kimi,
  safeJson
} from './_shared.mjs';

import { FieldValue } from 'firebase-admin/firestore';
import { renderWebsite } from './_renderer.mjs';
import { saveSiteFiles } from './_site-files.mjs';

function text(value, max = 3000) {
  return typeof value === 'string'
    ? value.trim().slice(0, max)
    : '';
}

function object(value) {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value
    : {};
}

function cleanSection(section) {
  const allowed = [
    'hero', 'features', 'services', 'about',
    'testimonials', 'gallery', 'faq',
    'contact', 'cta', 'footer'
  ];

  return {
    type: allowed.includes(section?.type)
      ? section.type
      : 'features',
    heading: text(section?.heading, 250),
    body: text(section?.body, 5000),
    items: Array.isArray(section?.items)
      ? section.items.slice(0, 20).map(item => {
          if (typeof item === 'string') return text(item, 500);

          if (item && typeof item === 'object') {
            return {
              title: text(item.title, 200),
              description: text(item.description, 1000),
              imageUrl: text(item.imageUrl, 2000),
              imageAlt: text(item.imageAlt, 200)
            };
          }

          return '';
        })
      : [],
    buttonText: text(section?.buttonText, 100),
    buttonLink: text(section?.buttonLink, 500),
    imageUrl: text(section?.imageUrl, 2000),
    imageAlt: text(section?.imageAlt, 200)
  };
}

function cleanPage(page) {
  return {
    name: text(page?.name, 100) || 'Page',
    slug: text(page?.slug, 80)
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, '-') || 'page',
    sections: Array.isArray(page?.sections)
      ? page.sections.slice(0, 30).map(cleanSection)
      : []
  };
}

function applyOperations(original, operations) {
  const spec = structuredClone(original);

  if (!Array.isArray(operations) || operations.length > 30) {
    throw new Error('Invalid editing operations.');
  }

  for (const op of operations) {
    if (!op || typeof op !== 'object') continue;

    switch (op.type) {
      case 'set_site':
        if (typeof op.siteName === 'string') {
          spec.siteName = text(op.siteName, 150);
        }

        if (typeof op.tagline === 'string') {
          spec.tagline = text(op.tagline, 300);
        }
        break;

      case 'set_design': {
        const design = object(op.design);

        spec.design = {
          ...(spec.design || {}),
          ...(typeof design.style === 'string'
            ? { style: text(design.style, 200) }
            : {}),
          ...(typeof design.typography === 'string'
            ? { typography: text(design.typography, 200) }
            : {}),
          ...(typeof design.layoutNotes === 'string'
            ? { layoutNotes: text(design.layoutNotes, 1000) }
            : {}),
          ...(Array.isArray(design.colors)
            ? { colors: design.colors.slice(0, 8).map(c => text(c, 50)) }
            : {})
        };
        break;
      }

      case 'set_navigation':
        if (Array.isArray(op.navigation)) {
          spec.navigation = op.navigation.slice(0, 12).map(item => ({
            label: text(item?.label, 100),
            link: text(item?.link, 300)
          }));
        }
        break;

      case 'set_seo': {
        const seo = object(op.seo);

        spec.seo = {
          ...(spec.seo || {}),
          ...(typeof seo.title === 'string'
            ? { title: text(seo.title, 200) }
            : {}),
          ...(typeof seo.description === 'string'
            ? { description: text(seo.description, 500) }
            : {}),
          ...(Array.isArray(seo.keywords)
            ? { keywords: seo.keywords.slice(0, 20).map(k => text(k, 80)) }
            : {})
        };
        break;
      }

      case 'add_page': {
        if (spec.pages.length >= 10) {
          throw new Error('Maximum of 10 pages allowed.');
        }

        const page = cleanPage(op.page);

        if (!spec.pages.some(p => p.slug === page.slug)) {
          spec.pages.push(page);
        }
        break;
      }

      case 'remove_page': {
        const slug = text(op.slug, 80);

        if (slug === 'index') {
          throw new Error('The homepage cannot be removed.');
        }

        spec.pages = spec.pages.filter(p => p.slug !== slug);
        break;
      }

      case 'replace_page': {
        const page = cleanPage(op.page);
        const index = spec.pages.findIndex(
          p => p.slug === text(op.slug, 80)
        );

        if (index !== -1) spec.pages[index] = page;
        break;
      }

      case 'add_section': {
        const page = spec.pages.find(
          p => p.slug === text(op.pageSlug, 80)
        );

        if (page && page.sections.length < 30) {
          page.sections.push(cleanSection(op.section));
        }
        break;
      }

      case 'replace_section': {
        const page = spec.pages.find(
          p => p.slug === text(op.pageSlug, 80)
        );

        const index = Number(op.sectionIndex);

        if (
          page &&
          Number.isInteger(index) &&
          index >= 0 &&
          index < page.sections.length
        ) {
          page.sections[index] = cleanSection(op.section);
        }
        break;
      }

      case 'remove_section': {
        const page = spec.pages.find(
          p => p.slug === text(op.pageSlug, 80)
        );

        const index = Number(op.sectionIndex);

        if (
          page &&
          Number.isInteger(index) &&
          index >= 0 &&
          index < page.sections.length
        ) {
          page.sections.splice(index, 1);
        }
        break;
      }
    }
  }

  if (!spec.pages.length) {
    throw new Error('The website must have a homepage.');
  }

  if (spec.pages[0].slug !== 'index') {
    throw new Error('The homepage must remain the first page.');
  }

  if (new Set(spec.pages.map(p => p.slug)).size !== spec.pages.length) {
    throw new Error('Duplicate page addresses are not allowed.');
  }

  return spec;
}

export default async function handler(event) {
  try {
    if (event.httpMethod && event.httpMethod !== 'POST') {
      return json(405, { error: 'Method not allowed.' });
    }

    const user = await userFrom(event);
    const data = parse(event);

    const projectId = text(data.projectId, 150);
    const message = text(data.message, 12000);

    if (!projectId || !message) {
      return json(400, {
        error: 'Project ID and message are required.'
      });
    }

    const { db } = admin();

    const projectRef = db.collection('projects').doc(projectId);
    const projectSnapshot = await projectRef.get();

    if (!projectSnapshot.exists) {
      return json(404, { error: 'Project not found.' });
    }

    const project = projectSnapshot.data();

    if (project.uid !== user.uid) {
      return json(403, { error: 'You do not own this project.' });
    }

    const currentSpec = project.siteSpec;

    if (!currentSpec || !Array.isArray(currentSpec.pages)) {
      return json(400, {
        error: 'This project has no editable website specification.'
      });
    }

    const historySnapshot = await projectRef
      .collection('messages')
      .orderBy('createdAt', 'desc')
      .limit(8)
      .get();

    const history = historySnapshot.docs
      .reverse()
      .map(doc => {
        const item = doc.data();

        return {
          role: item.role === 'assistant' ? 'assistant' : 'user',
          content: text(item.content, 2000)
        };
      });

    const systemPrompt = `
You are GOLU's website editing assistant.

Return ONLY valid JSON:

{
  "answer": "Short explanation of the result.",
  "operations": []
}

Use only these operation types:

{"type":"set_site","siteName":"","tagline":""}

{"type":"set_design","design":{"style":"","colors":[],"typography":"","layoutNotes":""}}

{"type":"set_navigation","navigation":[{"label":"","link":""}]}

{"type":"set_seo","seo":{"title":"","description":"","keywords":[]}}

{"type":"add_page","page":{"name":"","slug":"","sections":[]}}

{"type":"replace_page","slug":"","page":{"name":"","slug":"","sections":[]}}

{"type":"remove_page","slug":""}

{"type":"add_section","pageSlug":"index","section":{"type":"features","heading":"","body":"","items":[],"buttonText":"","buttonLink":"","imageUrl":"","imageAlt":""}}

{"type":"replace_section","pageSlug":"index","sectionIndex":0,"section":{"type":"hero","heading":"","body":"","items":[],"buttonText":"","buttonLink":"","imageUrl":"","imageAlt":""}}

{"type":"remove_section","pageSlug":"index","sectionIndex":0}

Allowed section types:
hero, features, services, about, testimonials,
gallery, faq, contact, cta, footer.

Rules:
- Make only the changes requested.
- Preserve unrelated pages and sections.
- Use exact page slugs and section indexes.
- Do not return the entire website.
- Never invent testimonials, statistics, awards, clients or credentials.
- Never invent contact details.
- Preserve existing uploaded asset URLs.
- For questions rather than edits, return empty operations.
- Keep answers concise.
`;

    const raw = await kimi([
      {
        role: 'system',
        content: systemPrompt
      },
      {
        role: 'user',
        content:
          'CURRENT WEBSITE:\n' +
          JSON.stringify({
            siteSpec: currentSpec,
            businessName: project.businessName || project.name,
            category: project.category || ''
          })
      },
      ...history,
      {
        role: 'user',
        content: message
      }
    ]);

    const result = safeJson(raw);

    const answer = text(
      result.answer || 'Your request has been processed.',
      1500
    );

    const operations = Array.isArray(result.operations)
      ? result.operations
      : [];

    const updatedSpec = applyOperations(
      currentSpec,
      operations
    );

    // Preserve the original uploaded business assets.
    updatedSpec.assets = currentSpec.assets || [];
    updatedSpec.businessData = currentSpec.businessData || {};

    let usage = null;
    let siteFiles = project.siteFiles || [];

    if (operations.length > 0) {
      const websiteFiles = renderWebsite(updatedSpec);

      siteFiles = await saveSiteFiles(
        user.uid,
        projectId,
        websiteFiles,
        project.siteFiles || []
      );

      usage = await consume(user.uid, 'changes', 1);

      await projectRef.update({
        siteSpec: updatedSpec,
        siteFiles,
        updatedAt: FieldValue.serverTimestamp()
      });
    }

    const batch = db.batch();

    batch.set(projectRef.collection('messages').doc(), {
      role: 'user',
      content: message,
      createdAt: FieldValue.serverTimestamp()
    });

    batch.set(projectRef.collection('messages').doc(), {
      role: 'assistant',
      content: answer,
      createdAt: FieldValue.serverTimestamp()
    });

    await batch.commit();

    return json(200, {
      success: true,
      answer,
      siteSpec: updatedSpec,
      siteFiles,
      usage,
      changed: operations.length > 0
    });

  } catch (error) {
    console.error('GOLU chat error:', error);

    return json(error.statusCode || 500, {
      error: error.message || 'Unable to process your edit.',
      ...(error.retryAfter ? { retryAfter: error.retryAfter } : {})
    });
  }
}
