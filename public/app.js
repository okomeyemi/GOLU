
import {
  initializeApp
} from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js';

import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  onAuthStateChanged,
  signOut
} from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js';

import {
  getFirestore,
  doc,
  getDoc
} from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js';

import {
  getStorage,
  ref,
  uploadBytes,
  getDownloadURL
} from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-storage.js';


const $ = id => document.getElementById(id);

let app, auth, db, storage;
let user = null;
let projects = [];
let usage = null;
let active = null;
let messages = [];
let refs = [];
let assets = [];
let busy = false;

const views = [
  'welcome',
  'profileView',
  'dashboard',
  'createView',
  'projectView'
];


// --------------------------------------------------
// GENERAL HELPERS
// --------------------------------------------------

function show(view) {
  views.forEach(id => {
    if ($(id)) {
      $(id).classList.toggle('hidden', id !== view);
    }
  });

  if ($('notice')) {
    $('notice').classList.add('hidden');
  }

  window.scrollTo(0, 0);
}

function notice(message, error = false) {
  if (!$('notice')) return;

  $('notice').textContent = message;
  $('notice').classList.toggle('error', error);
  $('notice').classList.remove('hidden');

  window.scrollTo(0, 0);
}

function esc(value = '') {
  return String(value).replace(/[&<>"']/g, char => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[char]);
}

function date(value) {
  let d = null;

  if (value?.seconds) {
    d = new Date(value.seconds * 1000);
  } else if (value) {
    d = new Date(value);
  }

  return d && !isNaN(d.getTime())
    ? d.toLocaleDateString()
    : 'Recently';
}

function setButton(button, loading, text, originalText) {
  if (!button) return;

  button.disabled = loading;
  button.textContent = loading ? text : originalText;
}


// --------------------------------------------------
// API CONNECTION
// --------------------------------------------------

async function api(path, method = 'GET', body) {
  if (!user) {
    throw new Error('Please sign in first.');
  }

  const token = await user.getIdToken();

  const response = await fetch('/api/' + path, {
    method,
    headers: {
      authorization: 'Bearer ' + token,
      'content-type': 'application/json'
    },
    ...(body !== undefined
      ? { body: JSON.stringify(body) }
      : {})
  });

  let data;

  try {
    data = await response.json();
  } catch {
    throw new Error('The server returned an invalid response.');
  }

  if (!response.ok) {
    throw new Error(data.error || 'Request failed.');
  }

  return data;
}


// --------------------------------------------------
// FIREBASE INITIALIZATION
// --------------------------------------------------

function init() {
  const config = window.GOLU_FIREBASE_CONFIG;

  if (
    !config ||
    !config.apiKey ||
    config.apiKey.startsWith('YOUR_')
  ) {
    notice(
      'Firebase setup required. Configure public/firebase-config.js using your existing Firebase web app settings.',
      true
    );
    return;
  }

  try {
    app = initializeApp(config);
    auth = getAuth(app);
    db = getFirestore(app);
    storage = getStorage(app);

    onAuthStateChanged(auth, async currentUser => {
      user = currentUser;

      $('loginBtn')?.classList.toggle('hidden', !!user);
      $('heroLogin')?.classList.toggle('hidden', !!user);
      $('logoutBtn')?.classList.toggle('hidden', !user);

      if ($('userLabel')) {
        $('userLabel').textContent = user
          ? user.displayName || user.email
          : '';
      }

      if (!user) {
        active = null;
        projects = [];
        show('welcome');
        return;
      }

      try {
        const profile = await getDoc(
          doc(db, 'users', user.uid)
        );

        if (!profile.exists()) {
          show('profileView');

          if ($('displayName')) {
            $('displayName').value = user.displayName || '';
          }

          return;
        }

        await dashboard();

      } catch (error) {
        notice(error.message, true);
      }
    });

  } catch (error) {
    notice(error.message, true);
  }
}


// --------------------------------------------------
// AUTHENTICATION
// --------------------------------------------------

async function login() {
  try {
    await signInWithPopup(
      auth,
      new GoogleAuthProvider()
    );
  } catch (error) {
    notice(error.message, true);
  }
}

if ($('loginBtn')) {
  $('loginBtn').onclick = login;
}

if ($('heroLogin')) {
  $('heroLogin').onclick = login;
}

if ($('logoutBtn')) {
  $('logoutBtn').onclick = async () => {
    try {
      await signOut(auth);
    } catch (error) {
      notice(error.message, true);
    }
  };
}


// --------------------------------------------------
// PROFILE
// --------------------------------------------------

if ($('saveProfile')) {
  $('saveProfile').onclick = async () => {
    const button = $('saveProfile');
    const original = button.textContent;

    try {
      setButton(button, true, 'Saving...', original);

      await api('profile', 'POST', {
        displayName: $('displayName')?.value || '',
        businessName: $('profileBusiness')?.value || '',
        phone: $('profilePhone')?.value || ''
      });

      await dashboard();

    } catch (error) {
      notice(error.message, true);
    } finally {
      setButton(button, false, '', original);
    }
  };
}


// --------------------------------------------------
// DASHBOARD
// --------------------------------------------------

async function dashboard() {
  show('dashboard');

  try {
    const [projectData, usageData] = await Promise.all([
      api('projects'),
      api('usage')
    ]);

    projects = projectData.projects || [];
    usage = usageData;

    if ($('planName')) {
      $('planName').textContent =
        usage.plan === 'pro' ? 'Pro' : 'Basic';
    }

    if ($('changeUsage')) {
      $('changeUsage').textContent =
        `${usage.used.changes} / ${usage.limits.changes}`;
    }

    if ($('generationUsage')) {
      $('generationUsage').textContent =
        `${usage.used.generations} / ${usage.limits.generations}`;
    }

    if ($('refLimit')) {
      $('refLimit').textContent =
        usage.limits.referenceImages + ' maximum';
    }

    if (!$('projects')) return;

    $('projects').innerHTML = projects.length
      ? projects.map(project => `
          <article class="projectcard">
            <span class="pill">${esc(project.status || 'draft')}</span>

            <h3>${esc(
              project.name ||
              project.businessName ||
              'Untitled website'
            )}</h3>

            <p class="muted small">
              Updated ${date(project.updatedAt)}
            </p>

            <button
              class="btn openProject"
              data-id="${esc(project.id)}">
              Open project
            </button>
          </article>
        `).join('')
      : `
          <div class="empty">
            No websites yet. Create your first website to begin.
          </div>
        `;

    document.querySelectorAll('.openProject').forEach(button => {
      button.onclick = () => openProject(button.dataset.id);
    });

  } catch (error) {
    notice(error.message, true);
  }
}


// --------------------------------------------------
// NAVIGATION
// --------------------------------------------------

if ($('newProject')) {
  $('newProject').onclick = () => {
    refs = [];
    assets = [];

    if ($('referenceList')) {
      $('referenceList').innerHTML = '';
    }

    if ($('assetList')) {
      $('assetList').innerHTML = '';
    }

    if ($('references')) {
      $('references').value = '';
    }

    if ($('assets')) {
      $('assets').value = '';
    }

    show('createView');
  };
}

document.querySelectorAll('[data-back]').forEach(button => {
  button.onclick = dashboard;
});

if ($('backDash')) {
  $('backDash').onclick = dashboard;
}


// --------------------------------------------------
// REFERENCE IMAGES
// --------------------------------------------------

if ($('references')) {
  $('references').onchange = () => {
    const files = [...$('references').files];
    const limit = usage?.limits.referenceImages || 3;

    if (files.length > limit) {
      notice(
        `Your ${usage?.plan || 'Basic'} plan allows ${limit} reference images.`,
        true
      );

      $('references').value = '';
      refs = [];
      return;
    }

    refs = files;

    if ($('referenceList')) {
      $('referenceList').innerHTML = files.map(file => `
        <div class="fileitem">
          ${esc(file.name)}
          · ${(file.size / 1024 / 1024).toFixed(1)} MB
        </div>
      `).join('');
    }
  };
}


// --------------------------------------------------
// BUSINESS ASSETS
// --------------------------------------------------

if ($('assets')) {
  $('assets').onchange = () => {
    const files = [...$('assets').files];

    if (files.length > 30) {
      notice('You can upload a maximum of 30 business assets.', true);
    }

    assets = files.slice(0, 30).map(file => ({
      file,
      name: file.name.replace(/\.[^.]+$/, ''),
      collection: 'General',
      placement: 'Gallery',
      description: '',
      notes: ''
    }));

    if (!$('assetList')) return;

    $('assetList').innerHTML = assets.map((asset, index) => `
      <div class="assetitem">
        <img id="assetimg${index}" alt="Asset preview">

        <div>
          <b>${esc(asset.file.name)}</b>

          <input
            data-a="${index}"
            data-k="name"
            value="${esc(asset.name)}"
            placeholder="Image name">

          <select
            data-a="${index}"
            data-k="placement">
            <option>Gallery</option>
            <option>Logo in header</option>
            <option>Homepage hero</option>
            <option>Product image</option>
            <option>Team photo</option>
            <option>About section</option>
            <option>Background image</option>
          </select>

          <input
            data-a="${index}"
            data-k="description"
            placeholder="What is in this image?">

          <input
            data-a="${index}"
            data-k="notes"
            placeholder="Extra placement instructions">
        </div>
      </div>
    `).join('');

    assets.forEach((asset, index) => {
      const image = $('assetimg' + index);

      if (image) {
        image.src = URL.createObjectURL(asset.file);
      }
    });

    document.querySelectorAll('[data-a]').forEach(element => {
      const update = () => {
        const index = Number(element.dataset.a);
        const key = element.dataset.k;

        if (assets[index]) {
          assets[index][key] = element.value;
        }
      };

      element.oninput = update;
      element.onchange = update;
    });
  };
}


// --------------------------------------------------
// STORAGE UPLOAD
// --------------------------------------------------

async function upload(file, path) {
  if (!file) {
    throw new Error('An upload file is missing.');
  }

  const storageRef = ref(storage, path);

  await uploadBytes(storageRef, file, {
    contentType: file.type || 'application/octet-stream'
  });

  return getDownloadURL(storageRef);
}

function safeFilename(name) {
  return String(name).replace(/[^a-zA-Z0-9._-]/g, '_');
}


// --------------------------------------------------
// WEBSITE GENERATION
// --------------------------------------------------

if ($('generate')) {
  $('generate').onclick = async () => {
    const button = $('generate');
    const original = button.textContent;

    if (busy) return;

    busy = true;

    try {
      if (!user) {
        throw new Error('Please sign in first.');
      }

      setButton(
        button,
        true,
        'Uploading images and generating...',
        original
      );

      const referenceImageUrls = [];

      for (let i = 0; i < refs.length; i++) {
        const filename = safeFilename(refs[i].name);

        const url = await upload(
          refs[i],
          `users/${user.uid}/references/${Date.now()}-${i}-${filename}`
        );

        referenceImageUrls.push(url);
      }

      const uploadedAssets = [];

      for (let i = 0; i < assets.length; i++) {
        const asset = assets[i];
        const filename = safeFilename(asset.file.name);

        const url = await upload(
          asset.file,
          `users/${user.uid}/assets/${Date.now()}-${i}-${filename}`
        );

        uploadedAssets.push({
          name: asset.name,
          collection: asset.collection,
          url,
          placement: asset.placement,
          description: asset.description,
          notes: asset.notes
        });
      }

      const data = {
        businessName: $('businessName')?.value || '',
        category: $('category')?.value || '',
        description: $('description')?.value || '',
        audience: $('audience')?.value || '',
        location: $('location')?.value || '',
        phone: $('phone')?.value || '',
        email: $('email')?.value || '',
        whatsapp: $('whatsapp')?.value || '',
        services: $('services')?.value || '',
        style: $('style')?.value || '',
        colors: $('colors')?.value || '',
        pages: ($('pages')?.value || '')
          .split(',')
          .map(value => value.trim())
          .filter(Boolean),
        extra: $('extra')?.value || '',
        referenceImageUrls,
        assets: uploadedAssets
      };

      if (!data.businessName.trim()) {
        throw new Error('Enter your business name.');
      }

      if (!data.description.trim()) {
        throw new Error('Describe your business first.');
      }

      const result = await api(
        'generation',
        'POST',
        data
      );

      if (!result.projectId) {
        throw new Error('Generation completed without a project ID.');
      }

      await dashboard();
      await openProject(result.projectId);

      notice(
        'Your website has been generated. You can now preview it and request changes.'
      );

    } catch (error) {
      notice(error.message, true);

    } finally {
      busy = false;
      setButton(button, false, '', original);
    }
  };
}


// --------------------------------------------------
// PROJECT LOADING
// --------------------------------------------------

async function openProject(id) {
  try {
    notice('Loading project...');

    const result = await api(
      `project?projectId=${encodeURIComponent(id)}`
    );

    active = result.project;

    if (!active) {
      throw new Error('Project not found.');
    }

    messages = Array.isArray(result.messages)
      ? result.messages
      : [];

    if ($('projectStatus')) {
      $('projectStatus').textContent =
        active.status || 'Draft';
    }

    if ($('previewName')) {
      $('previewName').textContent =
        active.siteSpec?.siteName ||
        active.name ||
        active.businessName ||
        'Website preview';
    }

    renderMessages();
    show('projectView');

    await renderPreview(active.siteSpec || {});

  } catch (error) {
    notice(error.message, true);
  }
}


// --------------------------------------------------
// CHAT HISTORY
// --------------------------------------------------

function renderMessages() {
  const container = $('chatMessages');

  if (!container) return;

  container.innerHTML = '';

  messages.forEach(message => {
    const role = message.role === 'assistant'
      ? 'bot'
      : 'me';

    addBubble(message.content || '', role);
  });
}

function addBubble(content, type) {
  const container = $('chatMessages');

  if (!container) return;

  const element = document.createElement('div');

  element.className = 'bubble ' + type;
  element.textContent = content;

  container.appendChild(element);
  container.scrollTop = container.scrollHeight;
}


// --------------------------------------------------
// WEBSITE PREVIEW
// --------------------------------------------------

async function renderPreview(spec) {
  const container = $('sitePreview');

  if (!container) return;

  container.innerHTML = `
    <div class="empty">
      Loading website preview...
    </div>
  `;

  /*
    The preview endpoint returns the actual generated
    HTML with its CSS and JavaScript included.
  */

  try {
    const result = await api(
      `preview?projectId=${encodeURIComponent(active.id)}`
    );

    if (!result.html) {
      throw new Error('Preview HTML is unavailable.');
    }

    const frame = document.createElement('iframe');

    frame.title = 'GOLU website preview';
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.style.width = '100%';
    frame.style.minHeight = '700px';
    frame.style.border = '0';
    frame.style.background = '#ffffff';

    frame.srcdoc = result.html;

    container.innerHTML = '';
    container.appendChild(frame);

    return;

  } catch (error) {
    console.warn('Actual preview unavailable:', error);
  }

  /*
    Temporary fallback preview.
    This displays the generated specification,
    not the final rendered website.
  */

  let html = `
    <div style="padding:28px;text-align:center">
      <small>${esc(spec.siteName || active?.name || 'YOUR BUSINESS')}</small>

      <h1>${esc(
        spec.tagline ||
        spec.siteName ||
        'Your new website'
      )}</h1>

      <p>${esc(
        spec.design?.layoutNotes ||
        'A custom website concept for your business.'
      )}</p>
    </div>
  `;

  (spec.pages || []).forEach(page => {
    html += `
      <section class="site-section">
        <h2>${esc(page.name || 'Page')}</h2>
      </section>
    `;

    (page.sections || []).forEach(section => {
      html += `
        <section class="site-section">
          <h2>${esc(section.heading || '')}</h2>
          <p>${esc(section.body || '')}</p>
      `;

      if (section.imageUrl) {
        html += `
          <img
            src="${esc(section.imageUrl)}"
            alt="${esc(section.imageAlt || '')}">
        `;
      }

      if (Array.isArray(section.items)) {
        html += '<ul>';

        section.items.forEach(item => {
          html += `
            <li>${esc(
              typeof item === 'string'
                ? item
                : item?.text || item?.title || JSON.stringify(item)
            )}</li>
          `;
        });

        html += '</ul>';
      }

      if (section.buttonText) {
        html += `<p><b>${esc(section.buttonText)}</b></p>`;
      }

      html += '</section>';
    });
  });

  container.innerHTML = html;
}


// --------------------------------------------------
// AI CHAT AND WEBSITE EDITING
// --------------------------------------------------

if ($('chatForm')) {
  $('chatForm').onsubmit = async event => {
    event.preventDefault();

    if (busy) return;

    const input = $('chatInput');
    const button = $('chatForm').querySelector(
      'button[type="submit"], button:not([type])'
    );

    const text = input?.value.trim();

    if (!text || !active) return;

    busy = true;

    if (input) {
      input.disabled = true;
      input.value = '';
    }

    const originalButtonText = button?.textContent;

    if (button) {
      button.disabled = true;
      button.textContent = 'GOLU is thinking...';
    }

    addBubble(text, 'me');

    try {
      const result = await api(
        'chat',
        'POST',
        {
          projectId: active.id,
          message: text
        }
      );

      if (result.siteSpec) {
        active.siteSpec = result.siteSpec;
      }

      if (result.siteFiles) {
        active.siteFiles = result.siteFiles;
      }

      messages.push(
        { role: 'user', content: text },
        {
          role: 'assistant',
          content: result.answer || 'Your request has been processed.'
        }
      );

      addBubble(
        result.answer || 'Your request has been processed.',
        'bot'
      );

      if (result.siteSpec) {
        await renderPreview(result.siteSpec);
      }

      if ($('previewName')) {
        $('previewName').textContent =
          result.siteSpec?.siteName ||
          active.name ||
          'Website preview';
      }

    } catch (error) {
      addBubble(error.message, 'bot');
      notice(error.message, true);

    } finally {
      busy = false;

      if (input) {
        input.disabled = false;
        input.focus();
      }
      
        if (button) {
        button.disabled = false;
        button.textContent = originalButtonText || 'Send';
      }
    }
  };
}


// --------------------------------------------------
// PUBLISHING
// --------------------------------------------------

if ($('publish')) {
  $('publish').onclick = async () => {
    if (!active) {
      notice('Open a website project first.', true);
      return;
    }

    const button = $('publish');
    const original = button.textContent;

    try {
      setButton(button, true, 'Publishing...', original);

      const result = await api(
        'publish',
        'POST',
        {
          projectId: active.id
        }
      );

      if (result.url) {
        notice('Your website has been published: ' + result.url);
      } else {
        notice(
          result.message ||
          'Publishing request completed.'
        );
      }

    } catch (error) {
      notice(error.message, true);

    } finally {
      setButton(button, false, '', original);
    }
  };
}


// --------------------------------------------------
// START APPLICATION
// --------------------------------------------------

init();
