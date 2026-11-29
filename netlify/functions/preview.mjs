
import {
  admin,
  userFrom,
  json
} from './_shared.mjs';

import {
  loadSiteFiles
} from './_site-files.mjs';


export default async function handler(event) {
  try {
    // Only GET requests are allowed.
    if (event.httpMethod !== 'GET') {
      return json(405, {
        error: 'Method not allowed.'
      });
    }

    // Authenticate the user.
    const user = await userFrom(event);

    // Get project ID.
    const projectId =
      event.queryStringParameters?.projectId;

    if (
      !projectId ||
      !/^[a-zA-Z0-9_-]{1,128}$/.test(projectId)
    ) {
      return json(400, {
        error: 'A valid project ID is required.'
      });
    }

    // Load Firebase project.
    const { db } = admin();

    const projectRef = db.collection('projects').doc(projectId);

    const snapshot = await projectRef.get();

    if (!snapshot.exists) {
      return json(404, {
        error: 'Project not found.'
      });
    }

    const project = snapshot.data();

    // Ensure users can only preview their own projects.
    if (project.uid !== user.uid) {
      return json(403, {
        error: 'You do not have permission to preview this project.'
      });
    }

    if (
      !Array.isArray(project.siteFiles) ||
      project.siteFiles.length === 0
    ) {
      return json(404, {
        error: 'Website files have not been generated yet.'
      });
    }

    // Load website files from Firebase Storage.
    const files = await loadSiteFiles(
      user.uid,
      projectId,
      project.siteFiles
    );

    let html = files['index.html'];

    if (!html) {
      return json(404, {
        error: 'Homepage file was not found.'
      });
    }

    const css = files['styles.css'] || '';
    const javascript = files['script.js'] || '';

    // Protect HTML style/script boundaries.
    const safeCSS = css.replace(
      /<\/style/gi,
      '<\\/style'
    );

    const safeJS = javascript.replace(
      /<\/script/gi,
      '<\\/script'
    );

    // Replace external stylesheet with inline CSS.
    const stylesheetPattern =
      /<link\b[^>]*href=["'](?:\.\/)?styles\.css(?:\?[^"']*)?["'][^>]*>/i;

    if (stylesheetPattern.test(html)) {
      html = html.replace(
        stylesheetPattern,
        `<style>${safeCSS}</style>`
      );
    } else if (css) {
      html = html.replace(
        /<\/head>/i,
        `<style>${safeCSS}</style></head>`
      );
    }

    // Replace external JavaScript with inline JavaScript.
    const scriptPattern =
      /<script\b[^>]*src=["'](?:\.\/)?script\.js(?:\?[^"']*)?["'][^>]*>\s*<\/script>/i;

    if (scriptPattern.test(html)) {
      html = html.replace(
        scriptPattern,
        `<script>${safeJS}</script>`
      );
    } else if (javascript) {
      html = html.replace(
        /<\/body>/i,
        `<script>${safeJS}</script></body>`
      );
    }

    return json(200, {
      success: true,
      html
    });

  } catch (error) {
    console.error('Preview error:', error);

    return json(
      error.statusCode || 500,
      {
        error: error.statusCode
          ? error.message
          : 'Unable to load website preview.'
      }
    );
  }
}
