(function () {
  const page = document.body.dataset.page || 'home';

  const navItems = [
    { key: 'home', label: 'Home', href: '/' },
    { key: 'about', label: 'About', href: '/about' },
    { key: 'kits', label: 'Kits & BOM', href: '/kits' },
    { key: 'gallery', label: 'Gallery', href: '/gallery' },
    { key: 'feedback', label: 'Feedback', href: '/feedback' },
    { key: 'contact', label: 'Contact', href: '/contact' },
  ];

  const headerMount = document.getElementById('siteHeader');
  if (headerMount) {
    const linksHtml = navItems
      .map(
        (item) =>
          `<a href="${item.href}" class="${page === item.key ? 'active' : ''}">${item.label}</a>`
      )
      .join('');

    headerMount.className = 'topbar';
    headerMount.innerHTML = `
      <div class="container topbar-inner">
        <a href="/" aria-label="STEM Statics Home">
          <img class="brand-logo" src="/assets/STEM_Statics_U7_Transparent_BG.png" alt="STEM Statics - Endless Innovation" />
        </a>

        <nav class="nav" aria-label="Main navigation">${linksHtml}</nav>

        <div class="topbar-right">
          <a class="btn btn-primary btn-sm" href="/contact">Book School Demo</a>
          <button type="button" class="nav-toggle" id="mobileNavToggle" aria-label="Toggle menu" aria-expanded="false">
            <span></span><span></span><span></span>
          </button>
        </div>
      </div>
      <div class="mobile-nav hidden" id="mobileNav">${linksHtml}</div>
    `;

    const toggleBtn = document.getElementById('mobileNavToggle');
    const mobileNav = document.getElementById('mobileNav');
    if (toggleBtn && mobileNav) {
      toggleBtn.addEventListener('click', () => {
        const isHidden = mobileNav.classList.toggle('hidden');
        toggleBtn.setAttribute('aria-expanded', String(!isHidden));
      });
    }
  }

  const footerMount = document.getElementById('siteFooter');
  if (footerMount) {
    footerMount.className = 'footer';
    footerMount.innerHTML = `
      <div class="container footer-inner">
        <div>
          <strong>STEM Statics</strong> &bull; Endless Innovation &nbsp;|&nbsp; Parent Company: <strong>Scientific Solution</strong>
        </div>
        <div class="footer-links">
          <a href="/">Home</a>
          <a href="/about">About</a>
          <a href="/kits">Kits &amp; BOM</a>
          <a href="/gallery">Gallery</a>
          <a href="/feedback">Feedback</a>
          <a href="/contact">Contact</a>
        </div>
        <div>
          Call / WhatsApp: <strong>9211067540 / 9466745403</strong> &nbsp;&bull;&nbsp;
          <a href="mailto:contact@stemstatics.com">contact@stemstatics.com</a> &bull;
          <a href="mailto:support@stemstatics.com">support@stemstatics.com</a> &nbsp;&bull;&nbsp;
          <a class="admin-link" href="/admin">Admin Panel</a>
        </div>
      </div>
    `;
  }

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
      <span>WhatsApp Enquiry</span>
    `;
    document.body.appendChild(wa);
  }
})();
