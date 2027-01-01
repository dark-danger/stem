(function () {
  const page = document.body.dataset.page || 'home';

  const navItems = [
    { num: '01', key: 'home', label: 'Story', href: '/' },
    { num: '02', key: 'about', label: 'How We Work', href: '/about' },
    { num: '03', key: 'kits', label: 'Kits & BOM', href: '/kits' },
    { num: '04', key: 'gallery', label: 'Gallery', href: '/gallery' },
    { num: '05', key: 'blog', label: 'Blog & Workshops', href: '/blog' },
    { num: '06', key: 'topics', label: '50 Topic Hubs', href: '/topics' },
    { num: '07', key: 'feedback', label: 'Feedback', href: '/feedback' },
    { num: '08', key: 'contact', label: 'Contact', href: '/contact' },
  ];

  // Minimal Top Bar + Slide-out White Editorial Drawer
  const headerMount = document.getElementById('siteHeader');
  if (headerMount) {
    headerMount.className = 'ed-topbar';
    headerMount.innerHTML = `
      <div class="container ed-topbar-inner">
        <a class="ed-brand" href="/" aria-label="STEM Statics Home">
          <img src="/assets/STEM_Statics_U7_Icon_512.png" alt="STEM Statics" />
          <span>STEM Statics.</span>
        </a>

        <div class="ed-top-right">
          <div class="ed-top-meta">Parent: <strong>Scientific Solution</strong> &nbsp;&bull;&nbsp; <a href="tel:+919211067540"><strong>9211067540</strong></a></div>
          <button type="button" class="ed-menu-btn" id="edMenuBtn" aria-label="Open menu" aria-expanded="false">
            <span></span><span></span><span></span>
          </button>
        </div>
      </div>
    `;

    const drawerBackdrop = document.createElement('div');
    drawerBackdrop.className = 'ed-drawer-backdrop hidden';
    drawerBackdrop.id = 'edDrawerBackdrop';

    const drawer = document.createElement('aside');
    drawer.className = 'ed-drawer hidden';
    drawer.id = 'edDrawer';
    drawer.setAttribute('aria-label', 'Site menu');
    drawer.innerHTML = `
      <div>
        <div class="ed-drawer-head">
          <strong style="font-size:15px;letter-spacing:-0.02em;">STEM Statics.</strong>
          <button type="button" class="ed-drawer-close" id="edDrawerClose" aria-label="Close menu">&times;</button>
        </div>
        <nav class="ed-drawer-links">
          ${navItems.map((it) => `<a href="${it.href}" class="${page === it.key ? 'active' : ''}">${it.label}<span>${it.num}</span></a>`).join('')}
          <a href="/brochure">Brochure PDF<span>↗</span></a>
        </nav>
      </div>
      <div class="ed-drawer-foot">
        <div><strong>Scientific Solution</strong> &bull; Pan India</div>
        <div><a href="tel:+919211067540">9211067540</a> / <a href="tel:+919466745403">9466745403</a></div>
        <div><a href="mailto:contact@stemstatics.com">contact@stemstatics.com</a> &bull; <a href="mailto:support@stemstatics.com">support@stemstatics.com</a></div>
        <div style="margin-top:6px;"><a href="/admin" style="font-weight:600;color:#0a0a0a;">Admin Portal &rarr;</a></div>
      </div>
    `;
    document.body.appendChild(drawerBackdrop);
    document.body.appendChild(drawer);

    const openBtn = document.getElementById('edMenuBtn');
    const closeBtn = document.getElementById('edDrawerClose');
    const setOpen = (open) => {
      drawer.classList.toggle('hidden', !open);
      drawerBackdrop.classList.toggle('hidden', !open);
      openBtn.setAttribute('aria-expanded', String(open));
    };
    openBtn.addEventListener('click', () => setOpen(true));
    closeBtn.addEventListener('click', () => setOpen(false));
    drawerBackdrop.addEventListener('click', () => setOpen(false));
  }

  // Minimal White Footer
  const footerMount = document.getElementById('siteFooter');
  if (footerMount) {
    footerMount.className = 'ed-footer';
    footerMount.innerHTML = `
      <div class="container ed-footer-inner">
        <div>
          <strong>STEM Statics</strong> &bull; Endless Innovation &nbsp;|&nbsp; Parent Company: <strong>Scientific Solution</strong><br/>
          Call / WhatsApp: <strong>9211067540 / 9466745403</strong> &nbsp;&bull;&nbsp;
          <a href="mailto:contact@stemstatics.com">contact@stemstatics.com</a> &bull;
          <a href="mailto:support@stemstatics.com">support@stemstatics.com</a>
        </div>
        <div class="ed-footer-links">
          <a href="/">Story</a>
          <a href="/about">How We Work</a>
          <a href="/kits">Kits &amp; BOM</a>
          <a href="/gallery">Gallery</a>
          <a href="/blog">Blog</a>
          <a href="/topics">50 Topic Hubs</a>
          <a href="/feedback">Feedback</a>
          <a href="/contact">Contact</a>
          <a href="/brochure">Brochure</a>
          <a href="/admin"><strong>Admin Panel</strong></a>
        </div>
      </div>
    `;
  }

  // Signature Fixed Bottom Segmented Dock Bar
  if (!document.querySelector('.ed-dock')) {
    const dock = document.createElement('nav');
    dock.className = 'ed-dock';
    dock.setAttribute('aria-label', 'Quick Navigation');
    dock.innerHTML = `
      <a href="/" class="${page === 'home' ? 'active' : ''}">Story</a>
      <a href="/about" class="${page === 'about' ? 'active' : ''}">Labs</a>
      <a href="/kits" class="${page === 'kits' ? 'active' : ''}">Kits &amp; BOM</a>
      <a href="/gallery" class="${page === 'gallery' ? 'active' : ''}">Gallery</a>
      <a href="/contact" class="dock-cta ${page === 'contact' ? 'active' : ''}">Enquire ↗</a>
    `;
    document.body.appendChild(dock);
  }

  // Floating WhatsApp Enquiry Button (cleanly positioned above dock)
  if (!document.querySelector('.wa-float')) {
    const wa = document.createElement('a');
    wa.className = 'wa-float';
    wa.href =
      'https://wa.me/919211067540?text=Hello%20STEM%20Statics%2C%20we%20want%20to%20enquire%20about%20a%20Composite%20%26%20Robotics%20Skill%20Lab%20for%20our%20school.';
    wa.target = '_blank';
    wa.rel = 'noopener';
    wa.setAttribute('aria-label', 'WhatsApp Enquiry 9211067540');
    wa.innerHTML = `
      <svg viewBox="0 0 32 32" aria-hidden="true">
        <path d="M16.04 2.67C8.69 2.67 2.72 8.64 2.72 16c0 2.35.61 4.64 1.78 6.66L2.6 29.33l6.84-1.8a13.28 13.28 0 0 0 6.6 1.75h.01c7.35 0 13.32-5.97 13.32-13.33 0-3.56-1.39-6.91-3.91-9.43A13.23 13.23 0 0 0 16.04 2.67zm7.76 18.88c-.33.92-1.91 1.76-2.64 1.87-.68.1-1.54.14-2.49-.16-.58-.18-1.32-.43-2.27-.84-3.99-1.72-6.6-5.73-6.8-6-.2-.27-1.62-2.16-1.62-4.12 0-1.96 1.03-2.92 1.39-3.32.36-.4.79-.5 1.06-.5.27 0 .53 0 .76.01.24.01.57-.09.89.68.33.79 1.12 2.73 1.22 2.93.1.2.17.43.03.7-.13.27-.2.43-.4.66-.2.23-.42.52-.6.7-.2.2-.41.42-.18.82.23.4 1.04 1.72 2.24 2.79 1.54 1.37 2.84 1.8 3.24 2 .4.2.63.17.87-.1.23-.27.99-1.15 1.25-1.55.27-.4.53-.33.89-.2.36.13 2.31 1.09 2.71 1.29.4.2.66.3.76.46.1.17.1.96-.23 1.88z"/>
      </svg>
      <span>WhatsApp</span>
    `;
    document.body.appendChild(wa);
  }
})();