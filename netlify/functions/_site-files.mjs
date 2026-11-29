
import { admin } from './_shared.mjs';

const CONTENT_TYPES = {
  html: 'text/html; charset=utf-8',
  css: 'text/css; charset=utf-8',
  js: 'application/javascript; charset=utf-8',
  json: 'application/json; charset=utf-8',
  svg: 'image/svg+xml'
};

function validPath(path) {
  return typeof path === 'string' &&
    path.length <= 200 &&
    !path.startsWith('/') &&
    !path.includes('..') &&
    /^[a-zA-Z0-9_./-]+$/.test(path);
}

function contentType(path) {
  const extension = path.split('.').pop().toLowerCase();
  return CONTENT_TYPES[extension] || 'application/octet-stream';
}

function basePath(uid, projectId) {
  return `users/${uid}/projects/${projectId}/website/`;
}

export async function saveSiteFiles(
  uid,
  projectId,
  files,
  previousFiles = []
) {
  const { storage } = admin();

  if (!files || typeof files !== 'object') {
    throw new Error('Website files are missing.');
  }

  const entries = Object.entries(files);

  if (!entries.length || entries.length > 40) {
    throw new Error('Invalid website file collection.');
  }

  const prefix = basePath(uid, projectId);
  const saved = [];

  for (const [path, content] of entries) {
    if (!validPath(path) || typeof content !== 'string') {
      throw new Error('Invalid generated website file.');
    }

    const file = storage.file(prefix + path);
    const type = contentType(path);

    await file.save(content, {
      resumable: false,
      validation: 'md5',
      metadata: {
        contentType: type,
        cacheControl: 'no-cache'
      }
    });

    saved.push({
      path,
      contentType: type,
      size: Buffer.byteLength(content, 'utf8')
    });
  }

  // Remove files that belonged to the previous version
  // but are no longer part of the website.
  const currentPaths = new Set(saved.map(item => item.path));

  for (const old of previousFiles) {
    if (
      old?.path &&
      validPath(old.path) &&
      !currentPaths.has(old.path)
    ) {
      await storage
        .file(prefix + old.path)
        .delete({ ignoreNotFound: true })
        .catch(error => {
          console.error('Old website file cleanup failed:', error.message);
        });
    }
  }

  return saved;
}

export async function loadSiteFiles(uid, projectId, manifest) {
  const { storage } = admin();

  if (!Array.isArray(manifest) || !manifest.length) {
    throw new Error('This project has no generated website files.');
  }

  const prefix = basePath(uid, projectId);
  const files = {};

  for (const item of manifest) {
    if (!validPath(item?.path)) {
      throw new Error('Invalid website file manifest.');
    }

    const [content] = await storage
      .file(prefix + item.path)
      .download();

    files[item.path] = content.toString('utf8');
  }

  return files;
}
