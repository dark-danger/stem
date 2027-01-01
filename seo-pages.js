const SITE_URL = 'https://stemstatics.com';
const SITE_NAME = 'STEM Statics';
const DEFAULT_OG_IMG = `${SITE_URL}/uploads/gallery/real_mmis_lab_orientation.jpg`;

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function orgJsonLd() {
  return {
    '@type': 'EducationalOrganization',
    '@id': `${SITE_URL}/#organization`,
    name: 'STEM Statics',
    alternateName: 'STEM Statics — Endless Innovation',
    parentOrganization: { '@type': 'Organization', name: 'Scientific Solution' },
    url: SITE_URL,
    logo: `${SITE_URL}/assets/STEM_Statics_U7_Icon_512.png`,
    email: 'contact@stemstatics.com',
    telephone: '+91-9211067540',
    areaServed: 'IN',
    contactPoint: [
      {
        '@type': 'ContactPoint',
        telephone: '+91-9211067540',
        contactType: 'sales',
        email: 'contact@stemstatics.com',
        areaServed: 'IN',
        availableLanguage: ['en', 'hi'],
      },
      {
        '@type': 'ContactPoint',
        telephone: '+91-9466745403',
        contactType: 'customer support',
        email: 'support@stemstatics.com',
        areaServed: 'IN',
        availableLanguage: ['en', 'hi'],
      },
    ],
  };
}

function headBlock({ title, description, canonical, ogImage, ogType = 'website', keywords = [], jsonLd }) {
  const fullImg = ogImage ? (ogImage.startsWith('http') ? ogImage : `${SITE_URL}${ogImage}`) : DEFAULT_OG_IMG;
  const kwTag = keywords.length ? `<meta name="keywords" content="${esc(keywords.join(', '))}" />` : '';
  return `<!DOCTYPE html>
<html lang="en-IN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}" />
  ${kwTag}
  <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1" />
  <meta name="author" content="STEM Statics — Scientific Solution" />
  <meta name="geo.region" content="IN-HR" />
  <meta name="geo.placename" content="India" />
  <meta name="theme-color" content="#0a0a0a" />
  <link rel="canonical" href="${esc(canonical)}" />
  <link rel="alternate" hreflang="en-IN" href="${esc(canonical)}" />
  <link rel="icon" type="image/png" href="/assets/STEM_Statics_U7_Icon_512.png" />

  <meta property="og:type" content="${esc(ogType)}" />
  <meta property="og:site_name" content="${SITE_NAME}" />
  <meta property="og:locale" content="en_IN" />
  <meta property="og:title" content="${esc(title)}" />
  <meta property="og:description" content="${esc(description)}" />
  <meta property="og:url" content="${esc(canonical)}" />
  <meta property="og:image" content="${esc(fullImg)}" />

  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${esc(title)}" />
  <meta name="twitter:description" content="${esc(description)}" />
  <meta name="twitter:image" content="${esc(fullImg)}" />

  <link rel="stylesheet" href="/editorial.css?v=4" />
  <script type="application/ld+json">${JSON.stringify(jsonLd)}</script>
</head>`;
}

function renderBlogIndex(blogs) {
  const featured = blogs[0];
  const rest = blogs.slice(1);
  const canonical = `${SITE_URL}/blog`;
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      orgJsonLd(),
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_URL },
          { '@type': 'ListItem', position: 2, name: 'Blog & Workshops', item: canonical },
        ],
      },
      {
        '@type': 'Blog',
        name: 'STEM Statics Field Journal & Workshop Stories',
        description: 'Live school workshop reports, outdoor field lab stories, and Composite PCB & Robotics lab planning guides across India.',
        url: canonical,
        publisher: { '@id': `${SITE_URL}/#organization` },
        blogPost: blogs.map((b) => ({
          '@type': 'BlogPosting',
          headline: b.title,
          url: `${SITE_URL}/blog/${b.slug}`,
          datePublished: b.date,
          image: `${SITE_URL}${b.coverImage}`,
          description: b.excerpt,
        })),
      },
    ],
  };

  return `${headBlock({
    title: 'Workshops, School Case Studies & Lab Guides Blog — STEM Statics',
    description:
      'Read highlights from our Hands-On Robotics & STEM Workshop at M.M. International School, Karnal, outdoor soil-moisture field labs at DPS Jind, and 22×27 Composite Science Lab planning guides.',
    canonical,
    ogImage: featured ? featured.coverImage : undefined,
    keywords: [
      'STEM Statics blog',
      'M.M. International School Karnal robotics workshop',
      'DPS Jind STEM field lab',
      'school robotics workshop India',
      'composite science lab planning guide',
      'Haryana school robotics labs',
      'Arduino IoT workshop case study',
    ],
    jsonLd,
  })}
<body data-page="blog">
  <header id="siteHeader"></header>
  <main>
    <section class="page-banner">
      <div class="container">
        <div class="breadcrumb"><a href="/">Home</a> / Blog &amp; Workshops</div>
        <h1>Field Notes, School Workshops &amp; Lab Guides</h1>
        <p>Real stories from partner school orientations, outdoor engineering sessions, and practical planning blueprints by STEM Statics &amp; Scientific Solution.</p>
      </div>
    </section>

    ${
      featured
        ? `<section class="ed-section">
      <div class="container">
        <article class="blog-feature">
          <a class="blog-feature-img" href="/blog/${esc(featured.slug)}">
            <img src="${esc(featured.coverImage)}" alt="${esc(featured.coverAlt || featured.title)}" />
          </a>
          <div class="blog-feature-body">
            <div class="blog-meta">
              <span class="kit-badge">${esc(featured.category)}</span>
              <span>${esc(featured.displayDate)} &bull; ${esc(featured.readTime)}</span>
            </div>
            <h2><a href="/blog/${esc(featured.slug)}">${esc(featured.title)}</a></h2>
            <p class="blog-loc">${esc(featured.location)}</p>
            <p>${esc(featured.excerpt)}</p>
            <div style="margin-top:20px;">
              <a class="btn btn-primary" href="/blog/${esc(featured.slug)}">Read Full Workshop Report ↗</a>
            </div>
          </div>
        </article>
      </div>
    </section>`
        : ''
    }

    <section class="ed-section ed-section-alt">
      <div class="container">
        <div class="ed-sec-head">
          <div>
            <h2>More Stories &amp; Guides</h2>
            <p>Outdoor field testing highlights and architectural setup blueprints for Indian schools.</p>
          </div>
          <a class="btn btn-outline btn-sm" href="/topics">Browse 50 SEO Topic Hubs ↗</a>
        </div>
        <div class="blog-grid">
          ${rest
            .map(
              (b) => `
          <article class="blog-card">
            <a class="blog-card-img" href="/blog/${esc(b.slug)}">
              <img src="${esc(b.coverImage)}" alt="${esc(b.coverAlt || b.title)}" loading="lazy" />
            </a>
            <div class="blog-card-body">
              <div>
                <div class="blog-meta">
                  <span class="kit-badge">${esc(b.category)}</span>
                  <span>${esc(b.displayDate)}</span>
                </div>
                <h3><a href="/blog/${esc(b.slug)}">${esc(b.title)}</a></h3>
                <p class="blog-loc">${esc(b.location)}</p>
                <p>${esc(b.excerpt)}</p>
              </div>
              <a class="u-link" style="display:inline-block;margin-top:14px;font-size:13px;" href="/blog/${esc(b.slug)}">Read Article ↗</a>
            </div>
          </article>`
            )
            .join('')}
        </div>
      </div>
    </section>

    <section class="ed-section" style="border-bottom:none;">
      <div class="container">
        <div class="cta-band">
          <div>
            <h2>Host a STEM Statics Workshop at Your School</h2>
            <p>Book a live robotics orientation, hands-on Arduino bootcamp, or Composite PCB lab site audit with Scientific Solution.</p>
          </div>
          <div style="display:flex;gap:10px;flex-wrap:wrap;">
            <a class="btn btn-primary" href="/contact">Book School Workshop ↗</a>
            <a class="btn btn-outline" href="/gallery">View All Lab Photos</a>
          </div>
        </div>
      </div>
    </section>
  </main>
  <footer id="siteFooter"></footer>
  <script src="/layout.js?v=5"></script>
</body>
</html>`;
}

function renderBlogPost(post, allBlogs) {
  const canonical = `${SITE_URL}/blog/${post.slug}`;
  const related = allBlogs.filter((b) => b.slug !== post.slug).slice(0, 2);
  const graph = [
    orgJsonLd(),
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_URL },
        { '@type': 'ListItem', position: 2, name: 'Blog', item: `${SITE_URL}/blog` },
        { '@type': 'ListItem', position: 3, name: post.shortTitle || post.title, item: canonical },
      ],
    },
    {
      '@type': 'BlogPosting',
      headline: post.title,
      description: post.metaDescription || post.excerpt,
      image: (post.gallery || []).map((g) => `${SITE_URL}${g.src}`),
      datePublished: post.date,
      dateModified: post.date,
      author: { '@type': 'Organization', name: 'STEM Statics' },
      publisher: { '@id': `${SITE_URL}/#organization` },
      mainEntityOfPage: canonical,
      keywords: (post.keywords || []).join(', '),
      contentLocation: { '@type': 'Place', name: post.location },
    },
  ];
  if (post.faqs && post.faqs.length) {
    graph.push({
      '@type': 'FAQPage',
      mainEntity: post.faqs.map((f) => ({
        '@type': 'Question',
        name: f.q,
        acceptedAnswer: { '@type': 'Answer', text: f.a },
      })),
    });
  }

  return `${headBlock({
    title: `${post.title} — STEM Statics`,
    description: post.metaDescription || post.excerpt,
    canonical,
    ogImage: post.coverImage,
    ogType: 'article',
    keywords: post.keywords || [],
    jsonLd: { '@context': 'https://schema.org', '@graph': graph },
  })}
<body data-page="blog">
  <header id="siteHeader"></header>
  <main>
    <article>
      <section class="page-banner">
        <div class="container" style="max-width:920px;">
          <div class="breadcrumb"><a href="/">Home</a> / <a href="/blog">Blog</a> / ${esc(post.category)}</div>
          <div class="blog-meta" style="margin-bottom:14px;">
            <span class="kit-badge">${esc(post.category)}</span>
            <span>${esc(post.displayDate)} &bull; ${esc(post.readTime)} &bull; ${esc(post.author)}</span>
          </div>
          <h1 style="font-size:clamp(28px,4.4vw,46px);">${esc(post.title)}</h1>
          <p class="blog-loc" style="margin-top:8px;font-size:14.5px;">${esc(post.location)}</p>
        </div>
      </section>

      <section class="ed-section">
        <div class="container" style="max-width:920px;">
          <figure class="blog-hero-fig">
            <img src="${esc(post.coverImage)}" alt="${esc(post.coverAlt || post.title)}" />
            <figcaption>${esc((post.gallery && post.gallery[0] && post.gallery[0].caption) || post.excerpt)}</figcaption>
          </figure>

          ${
            post.highlights && post.highlights.length
              ? `<div class="ed-stats" style="margin-top:26px;">
            ${post.highlights.map((h) => `<div class="ed-stat"><strong style="font-size:15px;">${esc(h.value)}</strong><span>${esc(h.label)}</span></div>`).join('')}
          </div>`
              : ''
          }

          <div class="blog-prose">
            ${(post.sections || [])
              .map(
                (sec) => `
              <section class="blog-prose-sec">
                <h2>${esc(sec.heading)}</h2>
                ${(sec.paragraphs || []).map((p) => `<p>${esc(p)}</p>`).join('')}
                ${sec.bullets && sec.bullets.length ? `<ul>${sec.bullets.map((li) => `<li>${esc(li)}</li>`).join('')}</ul>` : ''}
              </section>`
              )
              .join('')}
          </div>

          ${
            post.gallery && post.gallery.length > 1
              ? `<div class="blog-photo-block">
            <h2>Workshop &amp; Field Photo Gallery</h2>
            <div class="blog-gal-grid${post.gallery.length === 3 ? ' cols-3' : ''}">
              ${post.gallery
                .map(
                  (g) => `
              <figure class="blog-gal-fig" data-img="${esc(g.src)}" data-title="${esc(post.shortTitle || post.title)}" data-meta="${esc(g.caption)}">
                <img src="${esc(g.src)}" alt="${esc(g.alt || post.title)}" loading="lazy" />
                <figcaption>${esc(g.caption)}</figcaption>
              </figure>`
                )
                .join('')}
            </div>
          </div>`
              : ''
          }

          ${
            post.faqs && post.faqs.length
              ? `<div style="margin-top:38px;">
            <h2 style="font-size:24px;font-weight:500;letter-spacing:-0.03em;margin-bottom:14px;">Frequently Asked Questions</h2>
            <div class="ed-faq" id="faqList">
              ${post.faqs
                .map(
                  (f, i) => `
              <div class="ed-faq-item ${i === 0 ? 'open' : ''}">
                <button type="button" class="ed-faq-q"><span>${esc(f.q)}</span><span class="ed-faq-plus">+</span></button>
                <div class="ed-faq-a">${esc(f.a)}</div>
              </div>`
                )
                .join('')}
            </div>
          </div>`
              : ''
          }
        </div>
      </section>
    </article>

    <section class="ed-section ed-section-alt">
      <div class="container">
        <div class="ed-sec-head">
          <div><h2>More From STEM Statics</h2></div>
          <a class="btn btn-outline btn-sm" href="/blog">All Articles ↗</a>
        </div>
        <div class="blog-grid" style="grid-template-columns:repeat(2,1fr);">
          ${related
            .map(
              (b) => `
          <article class="blog-card">
            <a class="blog-card-img" href="/blog/${esc(b.slug)}">
              <img src="${esc(b.coverImage)}" alt="${esc(b.coverAlt || b.title)}" loading="lazy" />
            </a>
            <div class="blog-card-body">
              <div class="blog-meta"><span class="kit-badge">${esc(b.category)}</span><span>${esc(b.displayDate)}</span></div>
              <h3><a href="/blog/${esc(b.slug)}">${esc(b.title)}</a></h3>
              <p>${esc(b.excerpt)}</p>
            </div>
          </article>`
            )
            .join('')}
        </div>
      </div>
    </section>

    <section class="ed-section" style="border-bottom:none;">
      <div class="container">
        <div class="cta-band">
          <div>
            <h2>Bring This Workshop to Your Campus</h2>
            <p>Call <strong>9211067540 / 9466745403</strong> or email <a class="u-link" href="mailto:contact@stemstatics.com">contact@stemstatics.com</a> for dates and proposals.</p>
          </div>
          <a class="btn btn-primary" href="/contact">Book School Demo ↗</a>
        </div>
      </div>
    </section>
  </main>
  <footer id="siteFooter"></footer>

  <div id="lightbox" class="modal hidden" role="dialog" aria-modal="true">
    <div class="modal-inner">
      <img id="lbImg" alt="" />
      <div class="modal-bar">
        <div>
          <strong id="lbTitle"></strong>
          <div id="lbMeta" style="font-size:12.5px;color:#666666;"></div>
        </div>
        <button type="button" class="btn btn-outline btn-sm" id="lbClose">Close</button>
      </div>
    </div>
  </div>

  <script src="/layout.js?v=5"></script>
  <script>
    document.querySelectorAll('.blog-gal-fig').forEach((fig) => {
      fig.addEventListener('click', () => {
        const lb = document.getElementById('lightbox');
        if (!lb) return;
        document.getElementById('lbImg').src = fig.dataset.img;
        document.getElementById('lbTitle').textContent = fig.dataset.title;
        document.getElementById('lbMeta').textContent = fig.dataset.meta;
        lb.classList.remove('hidden');
      });
    });
    const lbClose = document.getElementById('lbClose');
    const lb = document.getElementById('lightbox');
    if (lbClose && lb) {
      lbClose.addEventListener('click', () => lb.classList.add('hidden'));
      lb.addEventListener('click', (e) => { if (e.target === lb) lb.classList.add('hidden'); });
    }
    document.querySelectorAll('#faqList .ed-faq-q').forEach((btn) => {
      btn.addEventListener('click', () => {
        const row = btn.closest('.ed-faq-item');
        const wasOpen = row.classList.contains('open');
        document.querySelectorAll('#faqList .ed-faq-item').forEach((x) => x.classList.remove('open'));
        if (!wasOpen) row.classList.add('open');
      });
    });
  </script>
</body>
</html>`;
}

function renderTopicsPage(seoData) {
  const canonical = `${SITE_URL}/topics`;
  const categories = seoData.categories || [];
  const groups = seoData.groups || [];
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      orgJsonLd(),
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_URL },
          { '@type': 'ListItem', position: 2, name: 'STEM & Composite Lab Topics Directory', item: canonical },
        ],
      },
      {
        '@type': 'CollectionPage',
        name: 'STEM Statics 50-Category Robotics, School & Composite Science Lab Directory',
        description:
          'Complete searchable directory of 50 specialized categories and 2,500 topics covering school robotics labs, Composite PCB furniture, Arduino, ESP32 IoT, NEP 2020, ATL upgrades, workshops, and Pan-India cities.',
        url: canonical,
        mainEntity: {
          '@type': 'ItemList',
          numberOfItems: categories.length,
          itemListElement: categories.map((c, idx) => ({
            '@type': 'ListItem',
            position: idx + 1,
            name: c.title,
            description: c.description,
            url: `${canonical}#${c.slug}`,
          })),
        },
      },
    ],
  };

  return `${headBlock({
    title: '50 Categories & 2,500 Topics: Robotics, School & Composite Lab Index — STEM Statics',
    description:
      'Explore all 50 specialized categories and 2,500 curated topics across School Robotics Labs, Composite Science (PCB) Furniture, Arduino, ESP32 IoT, NEP 2020, Workshops, and India-wide school setups.',
    canonical,
    keywords: [
      'school robotics lab directory India',
      'composite science lab categories',
      'CBSE robotics and IoT topics',
      'Arduino ESP32 project topics India',
      'NEP 2020 skill lab directory',
      'STEM Statics Scientific Solution',
    ],
    jsonLd,
  })}
<body data-page="topics">
  <header id="siteHeader"></header>
  <main>
    <section class="page-banner">
      <div class="container">
        <div class="breadcrumb"><a href="/">Home</a> / Solutions &amp; Topics Directory</div>
        <h1>Robotics, School &amp; Composite Lab Topic Index</h1>
        <p>Browse <strong>${seoData.totalCategories} specialized categories</strong> &times; <strong>${seoData.keywordsPerCategory} curated topics each</strong> (<strong>${seoData.totalKeywords.toLocaleString('en-IN')} unique terms</strong>) covering labs, 384+ projects, Composite PCB setups, workshops, and regions across India.</p>

        <div class="topic-toolbar">
          <input type="search" id="topicSearch" class="topic-search" placeholder="Search any topic (e.g. Karnal, composite, ESP32, granite, ATL, Jind)..." aria-label="Search topics" />
          <div class="topic-stats" id="topicCount">${seoData.totalCategories} categories &bull; ${seoData.totalKeywords.toLocaleString('en-IN')} topics</div>
        </div>
        <div class="gal-filters" id="topicGroupFilters" style="margin-top:14px;margin-bottom:0;">
          <button type="button" class="ctab active" data-tgrp="All">All (50)</button>
          ${groups
            .map((g) => {
              const cnt = categories.filter((c) => c.group === g).length;
              return `<button type="button" class="ctab" data-tgrp="${esc(g)}">${esc(g)} (${cnt})</button>`;
            })
            .join('')}
        </div>
      </div>
    </section>

    <section class="ed-section ed-section-alt" style="border-bottom:none;">
      <div class="container">
        <div class="topic-grid" id="topicGrid">
          ${categories
            .map(
              (c) => `
          <article class="topic-card" id="${esc(c.slug)}" data-group="${esc(c.group)}" data-search="${esc((c.title + ' ' + c.group + ' ' + c.description + ' ' + c.keywords.join(' ')).toLowerCase())}">
            <div class="topic-card-head">
              <div>
                <div class="pillar-num" style="margin-bottom:4px;">${String(c.id).padStart(2, '0')} / ${esc(c.group)}</div>
                <h2>${esc(c.title)}</h2>
              </div>
              <span class="kit-badge">${c.count} Topics</span>
            </div>
            <p class="topic-desc">${esc(c.description)}</p>
            <ul class="topic-tags">
              ${c.keywords.map((kw) => `<li><a href="/contact?topic=${encodeURIComponent(kw)}">${esc(kw)}</a></li>`).join('')}
            </ul>
          </article>`
            )
            .join('')}
        </div>
        <div class="empty-box hidden" id="topicEmpty">No matching topics found. Try clearing your search or contact us on <strong>9211067540</strong>.</div>
      </div>
    </section>
  </main>
  <footer id="siteFooter"></footer>
  <script src="/layout.js?v=5"></script>
  <script>
    (function () {
      const search = document.getElementById('topicSearch');
      const countEl = document.getElementById('topicCount');
      const emptyEl = document.getElementById('topicEmpty');
      const cards = [...document.querySelectorAll('#topicGrid .topic-card')];
      const buttons = [...document.querySelectorAll('#topicGroupFilters .ctab')];
      let activeGroup = 'All';

      const params = new URLSearchParams(window.location.search);
      if (params.get('q')) search.value = params.get('q');

      function apply() {
        const q = (search.value || '').trim().toLowerCase();
        let shownCats = 0;
        let shownTags = 0;
        cards.forEach((card) => {
          const grpOk = activeGroup === 'All' || card.dataset.group === activeGroup;
          const qOk = !q || card.dataset.search.includes(q);
          const visible = grpOk && qOk;
          card.classList.toggle('hidden', !visible);
          if (visible) {
            shownCats++;
            const tags = card.querySelectorAll('.topic-tags li');
            tags.forEach((li) => {
              const match = !q || li.textContent.toLowerCase().includes(q) || card.querySelector('h2').textContent.toLowerCase().includes(q);
              li.classList.toggle('hidden', !match);
              if (match) shownTags++;
            });
          }
        });
        countEl.textContent = shownCats + ' categories • ' + shownTags.toLocaleString('en-IN') + ' topics';
        emptyEl.classList.toggle('hidden', shownCats > 0);
      }

      search.addEventListener('input', apply);
      buttons.forEach((btn) => {
        btn.addEventListener('click', () => {
          activeGroup = btn.dataset.tgrp;
          buttons.forEach((b) => b.classList.toggle('active', b === btn));
          apply();
        });
      });
      if (search.value) apply();
    })();
  </script>
</body>
</html>`;
}

function renderProjectsPage(projData) {
  const canonical = `${SITE_URL}/projects`;
  const classes = projData.classes || [];
  const club50 = projData.club50 || [];
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      orgJsonLd(),
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_URL },
          { '@type': 'ListItem', position: 2, name: '384+ School Projects', item: canonical },
        ],
      },
      {
        '@type': 'CollectionPage',
        name: 'STEM Statics — 384+ Guided School Robotics, Electronics & IoT Projects (Class 1–12)',
        description:
          'Explore all 384 guided practical hardware projects across Classes 1 to 12 (32 builds per class) plus 50 exhibition-grade Major Club Builds powered by STEM Statics & Scientific Solution.',
        url: canonical,
        mainEntity: {
          '@type': 'ItemList',
          numberOfItems: projData.totalProjects || 434,
          itemListElement: classes.map((c, i) => ({
            '@type': 'ListItem',
            position: i + 1,
            name: `Class ${c.class} (${c.band}) — ${c.count} Guided Projects`,
            url: `${canonical}#class-${c.class}`,
          })),
        },
      },
    ],
  };

  return `${headBlock({
    title: '384+ Robotics, Electronics & IoT School Projects (Class 1–12) + 50 Club Builds — STEM Statics',
    description:
      'Browse all 384 guided hands-on projects for Classes 1 to 12 (32 projects per class every year) plus 50 Major Club Exhibition Builds. Backed by wired Help Books & offline coding — STEM Statics by Scientific Solution.',
    canonical,
    ogImage: '/uploads/gallery/real_primary_smart_highway.jpg',
    keywords: [
      '384 school robotics projects',
      'Class 1 to 12 robotics projects',
      '32 projects per class STEM',
      '50 major club robotics builds',
      'Arduino ESP32 school projects India',
      'foundation explorer builder projects',
      'STEM Statics Scientific Solution',
    ],
    jsonLd,
  })}
<body data-page="projects">
  <header id="siteHeader"></header>
  <main>
    <section class="page-banner">
      <div class="container">
        <div class="breadcrumb"><a href="/">Home</a> / 384+ Projects</div>
        <h1>384+ Guided Projects.<br/>Class 1 to 12 + 50 Club Builds.</h1>
        <p>Every class completes <strong>32 real, hands-on hardware projects every year</strong> — backed by pin-to-pin wired Help Books, verified <code>.ino</code> sketches, and offline coding workflows. Plus <strong>50 Major Club Builds</strong> for annual exhibitions.</p>

        <div class="ed-stats" style="margin-top:26px;">
          <div class="ed-stat"><strong>384+</strong><span>Class 1–12 Projects</span></div>
          <div class="ed-stat"><strong>32 / Yr</strong><span>Builds Every Class</span></div>
          <div class="ed-stat"><strong>50+</strong><span>Major Club Builds</span></div>
          <div class="ed-stat"><strong>434</strong><span>Total Verified Builds</span></div>
        </div>

        <div class="topic-toolbar">
          <input type="search" id="projSearch" class="topic-search" placeholder="Search any project (e.g. radar, solar, GSM, traffic, ESP32, soil)..." aria-label="Search projects" />
          <div class="topic-stats" id="projCount">12 Classes + Club 50 &bull; 434 Builds</div>
        </div>
        <div class="gal-filters" id="projFilters" style="margin-top:14px;margin-bottom:0;">
          <button type="button" class="ctab active" data-pband="All">All (434)</button>
          <button type="button" class="ctab" data-pband="Foundation">Foundation 1–4 (128)</button>
          <button type="button" class="ctab" data-pband="Explorer">Explorer 5–8 (128)</button>
          <button type="button" class="ctab" data-pband="Builder IoT">Builder IoT 9–12 (128)</button>
          <button type="button" class="ctab" data-pband="Club 50">Club Mega Builds (50)</button>
        </div>
      </div>
    </section>

    <section class="ed-section ed-section-alt">
      <div class="container">
        <div class="proj-class-grid" id="projGrid">
          ${classes
            .map(
              (c) => `
          <article class="proj-card" id="class-${c.class}" data-band="${esc(c.band)}" data-search="${esc(('class ' + c.class + ' ' + c.band + ' ' + c.projects.join(' ')).toLowerCase())}">
            <div class="proj-card-head">
              <div>
                <div class="pillar-num" style="margin-bottom:3px;">${esc(c.band)} &bull; 10-Month Track</div>
                <h2>Class ${c.class}</h2>
              </div>
              <span class="kit-badge">${c.count} Projects</span>
            </div>
            <ol class="proj-list">
              ${c.projects.map((p, i) => `<li><span>${String(i + 1).padStart(2, '0')}</span>${esc(p)}</li>`).join('')}
            </ol>
          </article>`
            )
            .join('')}
        </div>

        <article class="proj-card proj-club-card" id="club-50" data-band="Club 50" data-search="${esc(('club 50 major exhibition builds ' + club50.join(' ')).toLowerCase())}" style="margin-top:22px;">
          <div class="proj-card-head">
            <div>
              <div class="pillar-num" style="margin-bottom:3px;">Annual Exhibitions &amp; Inter-School Competitions</div>
              <h2>50 Major Club Builds</h2>
            </div>
            <span class="kit-badge">${club50.length} Mega Projects</span>
          </div>
          <ol class="proj-list proj-club-list">
            ${club50.map((p, i) => `<li><span>${String(i + 1).padStart(2, '0')}</span>${esc(p)}</li>`).join('')}
          </ol>
        </article>
        <div class="empty-box hidden" id="projEmpty">No matching projects found. Clear your search or call <strong>9211067540</strong> for custom builds.</div>
      </div>
    </section>

    <section class="ed-section" style="border-bottom:none;">
      <div class="container">
        <div class="cta-band">
          <div>
            <h2>Bring All 384+ Projects to Your School</h2>
            <p>Request our complete Class 1–12 project proposal, sample Help Book PDF, or a live campus demo from Scientific Solution.</p>
          </div>
          <div style="display:flex;gap:10px;flex-wrap:wrap;">
            <a class="btn btn-primary" href="/contact">Request 384+ Project Proposal ↗</a>
            <a class="btn btn-outline" href="/brochure">View Brochure PDF</a>
          </div>
        </div>
      </div>
    </section>
  </main>
  <footer id="siteFooter"></footer>
  <script src="/layout.js?v=5"></script>
  <script>
    (function () {
      const search = document.getElementById('projSearch');
      const countEl = document.getElementById('projCount');
      const emptyEl = document.getElementById('projEmpty');
      const cards = [...document.querySelectorAll('.proj-card')];
      const buttons = [...document.querySelectorAll('#projFilters .ctab')];
      let activeBand = 'All';

      function apply() {
        const q = (search.value || '').trim().toLowerCase();
        let shownCards = 0;
        let shownItems = 0;
        cards.forEach((card) => {
          const bandOk = activeBand === 'All' || card.dataset.band === activeBand;
          const qOk = !q || card.dataset.search.includes(q);
          const vis = bandOk && qOk;
          card.classList.toggle('hidden', !vis);
          if (vis) {
            shownCards++;
            card.querySelectorAll('.proj-list li').forEach((li) => {
              const hit = !q || li.textContent.toLowerCase().includes(q) || card.querySelector('h2').textContent.toLowerCase().includes(q);
              li.classList.toggle('hidden', !hit);
              if (hit) shownItems++;
            });
          }
        });
        countEl.textContent = shownCards + ' track(s) • ' + shownItems + ' builds';
        emptyEl.classList.toggle('hidden', shownCards > 0);
      }
      search.addEventListener('input', apply);
      buttons.forEach((b) => {
        b.addEventListener('click', () => {
          activeBand = b.dataset.pband;
          buttons.forEach((x) => x.classList.toggle('active', x === b));
          apply();
        });
      });
    })();
  </script>
</body>
</html>`;
}

function renderSitemapXml(blogs) {
  const today = new Date().toISOString().slice(0, 10);
  const core = [
    { path: '/', priority: '1.0', changefreq: 'weekly' },
    { path: '/projects', priority: '1.0', changefreq: 'weekly' },
    { path: '/about', priority: '0.9', changefreq: 'monthly' },
    { path: '/gallery', priority: '0.85', changefreq: 'weekly' },
    { path: '/blog', priority: '0.95', changefreq: 'weekly' },
    { path: '/topics', priority: '0.9', changefreq: 'monthly' },
    { path: '/feedback', priority: '0.75', changefreq: 'monthly' },
    { path: '/contact', priority: '0.9', changefreq: 'monthly' },
    { path: '/brochure', priority: '0.8', changefreq: 'monthly' },
  ];
  const entries = [
    ...core.map(
      (c) => `  <url><loc>${SITE_URL}${c.path}</loc><lastmod>${today}</lastmod><changefreq>${c.changefreq}</changefreq><priority>${c.priority}</priority></url>`
    ),
    ...blogs.map(
      (b) => `  <url><loc>${SITE_URL}/blog/${esc(b.slug)}</loc><lastmod>${esc(b.date || today)}</lastmod><changefreq>monthly</changefreq><priority>0.9</priority></url>`
    ),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries.join('\n')}\n</urlset>\n`;
}

function renderRobotsTxt() {
  return `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\n\nSitemap: ${SITE_URL}/sitemap.xml\n`;
}

module.exports = {
  renderBlogIndex,
  renderBlogPost,
  renderTopicsPage,
  renderProjectsPage,
  renderSitemapXml,
  renderRobotsTxt,
};
