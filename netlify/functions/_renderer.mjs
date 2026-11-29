
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
})[char]);

function slugify(value) {
  return String(value || 'page')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'page';
}

function safeUrl(value) {
  const url = String(value || '').trim();

  if (
    /^(https?:\/\/|\/|#|mailto:|tel:)/i.test(url)
  ) {
    return esc(url);
  }

  return '#';
}

function cleanColor(value, fallback) {
  const color = String(value || '').trim();

  if (
    /^#[0-9a-f]{3,8}$/i.test(color) ||
    /^(rgb|rgba|hsl|hsla)\([\d\s.,%/+-]+\)$/i.test(color) ||
    /^[a-z]{3,20}$/i.test(color)
  ) {
    return color;
  }

  return fallback;
}

function getText(value) {
  if (typeof value === 'string') return value;

  if (value && typeof value === 'object') {
    return value.text || value.title || value.name || '';
  }

  return '';
}

function getBusiness(spec) {
  return {
    name:
      spec.businessData?.businessName ||
      spec.businessName ||
      spec.siteName ||
      'Our Business',

    category:
      spec.businessData?.category ||
      spec.category ||
      '',

    description:
      spec.businessData?.description ||
      spec.description ||
      '',

    phone:
      spec.businessData?.phone ||
      spec.phone ||
      '',

    email:
      spec.businessData?.email ||
      spec.email ||
      '',

    whatsapp:
      spec.businessData?.whatsapp ||
      spec.whatsapp ||
      '',

    location:
      spec.businessData?.location ||
      spec.location ||
      ''
  };
}

function getTheme(spec) {
  const design = spec.design || {};

  return {
    primary: cleanColor(
      design.primaryColor ||
      spec.colors?.primary ||
      spec.primaryColor,
      '#2457d6'
    ),

    secondary: cleanColor(
      design.secondaryColor ||
      spec.colors?.secondary ||
      spec.secondaryColor,
      '#172b4d'
    ),

    accent: cleanColor(
      design.accentColor ||
      spec.colors?.accent ||
      spec.accentColor,
      '#e9a23b'
    ),

    background: cleanColor(
      design.backgroundColor,
      '#ffffff'
    ),

    text: cleanColor(
      design.textColor,
      '#182235'
    ),

    font: String(
      design.fontFamily || 'Inter, Arial, sans-serif'
    ).replace(/[;{}<>]/g, '')
  };
}

function getAssets(spec) {
  return Array.isArray(spec.assets)
    ? spec.assets.filter(asset => asset && asset.url)
    : [];
}

function findAsset(spec, placement) {
  const assets = getAssets(spec);

  const wanted = String(placement || '').toLowerCase();

  const match = assets.find(asset => {
    const actual = String(asset.placement || '').toLowerCase();

    return actual === wanted ||
      actual.includes(wanted) ||
      wanted.includes(actual);
  });

  return match || null;
}

function imageHTML(url, alt, className = '') {
  if (!url) return '';

  return `
    <img
      class="${esc(className)}"
      src="${safeUrl(url)}"
      alt="${esc(alt || '')}"
      loading="lazy"
      decoding="async"
    >
  `;
}

function buttonHTML(text, url, className = 'button') {
  if (!text) return '';

  return `
    <a
      class="${esc(className)}"
      href="${safeUrl(url || '#contact')}"
    >${esc(text)}</a>
  `;
}

function getPageSlug(page, index) {
  if (index === 0) return '';

  return slugify(page.slug || page.name || `page-${index + 1}`);
}

function getPageUrl(page, index) {
  const slug = getPageSlug(page, index);

  return slug ? `/${slug}/` : '/';
}

function getNavigation(spec, pages) {
  const configured = Array.isArray(spec.navigation)
    ? spec.navigation
    : [];

  if (configured.length) {
    return configured.map(item => ({
      label: item.label || item.name || 'Page',
      url: item.url || item.href || '#'
    }));
  }

  return pages.map((page, index) => ({
    label: page.name || (index === 0 ? 'Home' : 'Page'),
    url: getPageUrl(page, index)
  }));
}

function contactLinks(business) {
  const phone = String(business.phone || '').replace(/[^\d+]/g, '');
  const whatsapp = String(business.whatsapp || business.phone || '')
    .replace(/\D/g, '');

  return {
    phone: phone ? `tel:${phone}` : '#contact',
    email: business.email
      ? `mailto:${business.email}`
      : '#contact',
    whatsapp: whatsapp
      ? `https://wa.me/${whatsapp}`
      : '#contact'
  };
}


// --------------------------------------------------
// SHARED HEADER
// --------------------------------------------------

function headerHTML(spec, pages, currentIndex, business) {
  const navigation = getNavigation(spec, pages);

  const logoAsset =
    findAsset(spec, 'logo in header') ||
    findAsset(spec, 'logo');

  const logo = logoAsset
    ? imageHTML(logoAsset.url, business.name, 'brand-logo')
    : `<span class="brand-name">${esc(business.name)}</span>`;

  const links = navigation.map(item => `
    <a href="${safeUrl(item.url)}">${esc(item.label)}</a>
  `).join('');

  return `
    <header class="site-header">
      <div class="container nav-container">

        <a class="brand" href="/" aria-label="${esc(business.name)} home">
          ${logo}
        </a>

        <button
          class="menu-toggle"
          type="button"
          aria-label="Toggle navigation"
          aria-expanded="false"
          aria-controls="main-navigation">
          <span></span>
          <span></span>
          <span></span>
        </button>

        <nav class="main-navigation" id="main-navigation">
          ${links}
        </nav>

        <a class="nav-cta" href="#contact">
          Contact us
        </a>

      </div>
    </header>
  `;
}


// --------------------------------------------------
// HERO SECTION
// --------------------------------------------------

function heroHTML(section, spec) {
  const asset =
    findAsset(spec, 'homepage hero') ||
    findAsset(spec, 'hero image');

  const image = section.imageUrl ||
    asset?.url ||
    '';

  const title = section.heading ||
    spec.tagline ||
    spec.siteName ||
    'Welcome to our website';

  const description = section.body ||
    spec.description ||
    '';

  const imageBlock = image
    ? `
      <div class="hero-media">
        ${imageHTML(
          image,
          section.imageAlt || asset?.description || title,
          'hero-image'
        )}
      </div>
    `
    : '';

  return `
    <section class="hero">
      <div class="container hero-grid">

        <div class="hero-content">
          ${section.eyebrow
            ? `<span class="eyebrow">${esc(section.eyebrow)}</span>`
            : ''}

          <h1>${esc(title)}</h1>

          <p>${esc(description)}</p>

          <div class="hero-actions">
            ${buttonHTML(
              section.buttonText || 'Get started',
              section.buttonUrl || '#contact'
            )}

            ${section.secondaryButtonText
              ? buttonHTML(
                  section.secondaryButtonText,
                  section.secondaryButtonUrl || '#about',
                  'button button-outline'
                )
              : ''}
          </div>
        </div>

        ${imageBlock}

      </div>
    </section>
  `;
}


// --------------------------------------------------
// FEATURES AND SERVICES
// --------------------------------------------------

function cardsHTML(section, type = 'features') {
  const items = Array.isArray(section.items)
    ? section.items
    : [];

  if (!items.length) return '';

  return `
    <div class="card-grid">
      ${items.map((item, index) => {
        const title = getText(item);
        const description = typeof item === 'object'
          ? item.description || item.body || ''
          : '';

        const image = typeof item === 'object'
          ? item.imageUrl || ''
          : '';

        return `
          <article class="info-card">

            ${image
              ? imageHTML(image, title, 'card-image')
              : `<span class="card-number">${String(index + 1).padStart(2, '0')}</span>`}

            <h3>${esc(title)}</h3>

            ${description
              ? `<p>${esc(description)}</p>`
              : ''}

            ${item?.url
              ? `<a href="${safeUrl(item.url)}">Learn more →</a>`
              : ''}

          </article>
        `;
      }).join('')}
    </div>
  `;
}


// --------------------------------------------------
// ABOUT SECTION
// --------------------------------------------------

function aboutHTML(section, spec) {
  const asset =
    findAsset(spec, 'about section') ||
    findAsset(spec, 'team photo');

  const image = section.imageUrl || asset?.url || '';

  return `
    <section class="content-section about-section" id="about">
      <div class="container split-grid">

        <div class="section-image">
          ${image
            ? imageHTML(
                image,
                section.imageAlt || asset?.description || 'About us',
                'about-image'
              )
            : ''}
        </div>

        <div class="section-content">
          ${section.eyebrow
            ? `<span class="eyebrow">${esc(section.eyebrow)}</span>`
            : ''}

          <h2>${esc(section.heading || 'About us')}</h2>

          <p>${esc(section.body || '')}</p>

          ${Array.isArray(section.items)
            ? `
              <ul class="check-list">
                ${section.items.map(item => `
                  <li>${esc(getText(item))}</li>
                `).join('')}
              </ul>
            `
            : ''}

          ${buttonHTML(
            section.buttonText,
            section.buttonUrl || '#contact'
          )}
        </div>

      </div>
    </section>
  `;
}


// --------------------------------------------------
// GALLERY
// --------------------------------------------------

function galleryHTML(section, spec) {
  let images = Array.isArray(section.items)
    ? section.items
    : [];

  if (!images.length) {
    images = getAssets(spec)
      .filter(asset => {
        const placement = String(asset.placement || '').toLowerCase();

        return placement.includes('gallery') ||
          placement.includes('product');
      });
  }

  return `
    <div class="gallery-grid">
      ${images.map((item, index) => {
        const url = typeof item === 'string'
          ? item
          : item.imageUrl || item.url || '';

        const alt = typeof item === 'object'
          ? item.description || item.alt || item.name || 'Gallery image'
          : `Gallery image ${index + 1}`;

        return url
          ? `
            <figure class="gallery-item">
              ${imageHTML(url, alt, 'gallery-image')}
              <figcaption>${esc(alt)}</figcaption>
            </figure>
          `
          : '';
      }).join('')}
    </div>
  `;
}


// --------------------------------------------------
// TESTIMONIALS
// --------------------------------------------------

function testimonialsHTML(section) {
  const items = Array.isArray(section.items)
    ? section.items
    : [];

  if (!items.length) return '';

  return `
    <div class="testimonial-grid">
      ${items.map(item => {
        const quote = typeof item === 'string'
          ? item
          : item.quote || item.text || '';

        const author = typeof item === 'object'
          ? item.name || item.author || ''
          : '';

        return `
          <blockquote class="testimonial">
            <p>“${esc(quote)}”</p>

            ${author
              ? `<cite>${esc(author)}</cite>`
              : ''}
          </blockquote>
        `;
      }).join('')}
    </div>
  `;
}


// --------------------------------------------------
// FAQ
// --------------------------------------------------

function faqHTML(section) {
  const items = Array.isArray(section.items)
    ? section.items
    : [];

  return `
    <div class="faq-list">
      ${items.map((item, index) => `
        <details class="faq-item">
          <summary>
            ${esc(
              typeof item === 'object'
                ? item.question || item.title || `Question ${index + 1}`
                : item
            )}
          </summary>

          <p>${esc(
            typeof item === 'object'
              ? item.answer || item.body || ''
              : ''
          )}</p>
        </details>
      `).join('')}
    </div>
  `;
}


// --------------------------------------------------
// CONTACT
// --------------------------------------------------

function contactHTML(section, business) {
  const links = contactLinks(business);

  return `
    <div class="contact-grid">

      <div class="contact-info">

        ${business.phone
          ? `<p><strong>Phone</strong><br>
              <a href="${safeUrl(links.phone)}">${esc(business.phone)}</a>
             </p>`
          : ''}

        ${business.email
          ? `<p><strong>Email</strong><br>
              <a href="${safeUrl(links.email)}">${esc(business.email)}</a>
             </p>`
          : ''}

        ${business.location
          ? `<p><strong>Location</strong><br>
              ${esc(business.location)}
             </p>`
          : ''}

        ${business.whatsapp || business.phone
          ? buttonHTML(
              'Chat on WhatsApp',
              links.whatsapp
            )
          : ''}

      </div>

      <div class="contact-message">
        <p>${esc(
          section.body ||
          'Contact us to discuss how we can help you.'
        )}</p>

        ${business.email
          ? buttonHTML(
              'Send us an email',
              links.email,
              'button button-outline'
            )
          : ''}

      </div>

    </div>
  `;
}


// --------------------------------------------------
// CALL TO ACTION
// --------------------------------------------------

function ctaHTML(section) {
  return `
    <section class="cta-section">
      <div class="container">

        <h2>${esc(section.heading || 'Ready to get started?')}</h2>

        <p>${esc(section.body || '')}</p>

        ${buttonHTML(
          section.buttonText || 'Contact us',
          section.buttonUrl || '#contact'
        )}

      </div>
    </section>
  `;
}


// --------------------------------------------------
// SECTION RENDERING
// --------------------------------------------------

function renderSection(section, spec, business) {
  const type = String(
    section.type ||
    section.layout ||
    section.name ||
    ''
  ).toLowerCase();

  const heading = section.heading || '';
  const body = section.body || '';

  if (
    type.includes('hero') ||
    type.includes('banner')
  ) {
    return heroHTML(section, spec);
  }

  if (
    type.includes('about') ||
    type.includes('team')
  ) {
    return aboutHTML(section, spec);
  }

  if (
    type.includes('gallery') ||
    type.includes('portfolio')
  ) {
    return `
      <section class="content-section">
        <div class="container">
          ${heading ? `<h2>${esc(heading)}</h2>` : ''}
          ${body ? `<p class="section-intro">${esc(body)}</p>` : ''}
          ${galleryHTML(section, spec)}
        </div>
      </section>
    `;
  }

  if (
    type.includes('testimonial') ||
    type.includes('review')
  ) {
    return `
      <section class="content-section soft-section">
        <div class="container">
          ${heading ? `<h2>${esc(heading)}</h2>` : ''}
          ${body ? `<p class="section-intro">${esc(body)}</p>` : ''}
          ${testimonialsHTML(section)}
        </div>
      </section>
    `;
  }

  if (
    type.includes('faq') ||
    type.includes('question')
  ) {
    return `
      <section class="content-section">
        <div class="container narrow">
          ${heading ? `<h2>${esc(heading)}</h2>` : ''}
          ${body ? `<p class="section-intro">${esc(body)}</p>` : ''}
          ${faqHTML(section)}
        </div>
      </section>
    `;
  }

  if (
    type.includes('contact')
  ) {
    return `
      <section class="content-section contact-section" id="contact">
        <div class="container">
          <h2>${esc(heading || 'Contact us')}</h2>
          <p class="section-intro">${esc(body)}</p>
          ${contactHTML(section, business)}
        </div>
      </section>
    `;
  }

  if (
    type.includes('cta') ||
    type.includes('call-to-action')
  ) {
    return ctaHTML(section);
  }

  if (
    type.includes('service') ||
    type.includes('feature') ||
    type.includes('product')
  ) {
    return `
      <section class="content-section">
        <div class="container">
          ${heading ? `<h2>${esc(heading)}</h2>` : ''}
          ${body ? `<p class="section-intro">${esc(body)}</p>` : ''}
          ${cardsHTML(section)}
        </div>
      </section>
    `;
  }

  // Generic section.
  return `
    <section class="content-section">
      <div class="container">

        ${heading ? `<h2>${esc(heading)}</h2>` : ''}

        ${body ? `<p>${esc(body)}</p>` : ''}

        ${Array.isArray(section.items)
          ? `
            <ul class="check-list">
              ${section.items.map(item => `
                <li>${esc(getText(item))}</li>
              `).join('')}
            </ul>
          `
          : ''}

        ${section.imageUrl
          ? imageHTML(
              section.imageUrl,
              section.imageAlt || heading,
              'content-image'
            )
          : ''}

        ${buttonHTML(
          section.buttonText,
          section.buttonUrl || '#contact'
        )}

      </div>
    </section>
  `;
}


// --------------------------------------------------
// FOOTER
// --------------------------------------------------

function footerHTML(spec, business) {
  const links = contactLinks(business);

  return `
    <footer class="site-footer">
      <div class="container footer-grid">

        <div>
          <h3>${esc(business.name)}</h3>
          <p>${esc(business.description)}</p>
        </div>

        <div>
          <h4>Contact</h4>

          ${business.phone
            ? `<p><a href="${safeUrl(links.phone)}">${esc(business.phone)}</a></p>`
            : ''}

          ${business.email
            ? `<p><a href="${safeUrl(links.email)}">${esc(business.email)}</a></p>`
            : ''}

          ${business.location
            ? `<p>${esc(business.location)}</p>`
            : ''}
        </div>

      </div>

      <div class="container footer-bottom">
        <p>
          © <span data-year></span>
          ${esc(business.name)}.
          All rights reserved.
        </p>
      </div>
    </footer>
  `;
}


// --------------------------------------------------
// CSS
// --------------------------------------------------

function styles(theme) {
  return `
:root {
  --primary: ${theme.primary};
  --secondary: ${theme.secondary};
  --accent: ${theme.accent};
  --background: ${theme.background};
  --text: ${theme.text};
  --muted: #64748b;
  --border: #e5eaf1;
  --surface: #f7f9fc;
  --radius: 18px;
  --shadow: 0 12px 35px rgba(20, 35, 60, .08);
}

* {
  box-sizing: border-box;
}

html {
  scroll-behavior: smooth;
}

body {
  margin: 0;
  background: var(--background);
  color: var(--text);
  font-family: ${theme.font};
  line-height: 1.7;
}

img {
  display: block;
  max-width: 100%;
}

a {
  color: var(--primary);
  text-decoration: none;
}

button,
input,
textarea {
  font: inherit;
}

.container {
  width: min(1120px, 90%);
  margin: auto;
}

.narrow {
  max-width: 760px;
}

.site-header {
  position: sticky;
  top: 0;
  z-index: 100;
  background: rgba(255,255,255,.96);
  border-bottom: 1px solid var(--border);
  backdrop-filter: blur(12px);
}

.nav-container {
  min-height: 76px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
}

.brand {
  display: flex;
  align-items: center;
  color: var(--secondary);
  font-weight: 800;
  font-size: 1.2rem;
}

.brand-logo {
  max-width: 150px;
  max-height: 52px;
  object ''