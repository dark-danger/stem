const $ = (id) => document.getElementById(id);

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ==================== DYNAMIC GALLERY & HERO FEATURE ====================
let activeGalleryCat = 'All';

async function loadGallery() {
  const grid = $('galleryGrid');
  const filtersEl = $('galleryFilters');
  const heroImg = $('heroFeatureImg');
  if (!grid && !heroImg) return;

  try {
    const q = activeGalleryCat !== 'All' ? `?category=${encodeURIComponent(activeGalleryCat)}` : '';
    const res = await fetch(`/api/gallery${q}`);
    const data = await res.json();
    const allItems = data.items || [];

    if (heroImg && allItems.length && activeGalleryCat === 'All') {
      heroImg.src = allItems[0].url;
      if ($('heroFeatureTitle')) $('heroFeatureTitle').textContent = allItems[0].title;
    }

    if (filtersEl) {
      const cats = ['All', ...(data.categories || [])];
      filtersEl.innerHTML = cats
        .map(
          (cat) =>
            `<button class="ctab ${activeGalleryCat === cat ? 'active' : ''}" data-gcat="${esc(cat)}">${esc(cat)}</button>`
        )
        .join('');

      filtersEl.querySelectorAll('[data-gcat]').forEach((btn) => {
        btn.addEventListener('click', () => {
          activeGalleryCat = btn.dataset.gcat;
          loadGallery();
        });
      });
    }

    if (!grid) return;

    const limit = Number(grid.dataset.limit || 0);
    const items = limit > 0 ? allItems.slice(0, limit) : allItems;

    if (!items.length) {
      grid.innerHTML = '<div class="empty-box" style="grid-column:1/-1;">No photos in this category yet. Upload student or lab photos from the Admin Panel.</div>';
      return;
    }

    grid.innerHTML = items
      .map(
        (item) => `
        <div class="gal-card" data-img="${esc(item.url)}" data-title="${esc(item.title)}" data-meta="${esc(item.category)}${item.school ? ' • ' + esc(item.school) : ''}">
          <img src="${esc(item.url)}" alt="${esc(item.title)}" loading="lazy" />
          <div class="gal-body">
            <div class="gal-cat">${esc(item.category)}</div>
            <div class="gal-title">${esc(item.title)}</div>
            ${item.school ? `<div class="gal-school">${esc(item.school)}</div>` : ''}
          </div>
        </div>`
      )
      .join('');

    grid.querySelectorAll('.gal-card').forEach((card) => {
      card.addEventListener('click', () => {
        if (!$('lightbox')) return;
        $('lbImg').src = card.dataset.img;
        $('lbTitle').textContent = card.dataset.title;
        $('lbMeta').textContent = card.dataset.meta;
        $('lightbox').classList.remove('hidden');
      });
    });
  } catch {
    if (grid) {
      grid.innerHTML = '<div class="empty-box" style="grid-column:1/-1;">Could not load gallery.</div>';
    }
  }
}

if ($('lbClose') && $('lightbox')) {
  $('lbClose').addEventListener('click', () => $('lightbox').classList.add('hidden'));
  $('lightbox').addEventListener('click', (e) => {
    if (e.target === $('lightbox')) $('lightbox').classList.add('hidden');
  });
}

// ==================== DYNAMIC FEEDBACK ====================
async function loadFeedback() {
  const wrap = $('feedbackContainer');
  if (!wrap) return;

  try {
    const res = await fetch('/api/feedback');
    const data = await res.json();
    const limit = Number(wrap.dataset.limit || 0);
    const raw = data.items || [];
    const items = limit > 0 ? raw.slice(0, limit) : raw;

    if (!items.length) {
      wrap.innerHTML = `
        <div class="empty-box">
          School &amp; principal testimonials added from the <a href="/admin" style="color:#0d9488;font-weight:700;">Admin Panel</a> will appear here automatically.
        </div>`;
      return;
    }

    wrap.innerHTML = `<div class="fb-grid">${items
      .map(
        (f) => `
        <div class="fb-card">
          <div>
            <div class="fb-stars">${'★'.repeat(f.rating)}${'☆'.repeat(5 - f.rating)}</div>
            <p class="fb-quote" style="margin-top:8px;">“${esc(f.quote)}”</p>
          </div>
          <div class="fb-author">
            <strong>${esc(f.authorName)}</strong>
            <span>${esc(f.roleOrSchool)}${f.city ? `, ${esc(f.city)}` : ''}</span>
          </div>
        </div>`
      )
      .join('')}</div>`;
  } catch {
    wrap.innerHTML = '<div class="empty-box">Could not load feedback.</div>';
  }
}

// ==================== ENQUIRY FORM ====================
if ($('enquiryForm')) {
  $('enquiryForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('enqSubmitBtn');
    const statusEl = $('enqStatus');
    statusEl.innerHTML = '';
    btn.disabled = true;
    btn.textContent = 'Sending...';

    const payload = {
      schoolName: $('schoolName').value.trim(),
      contactName: $('contactName').value.trim(),
      phone: $('phone').value.trim(),
      city: $('city').value.trim(),
      classesInterest: $('classesInterest').value,
      studentCount: $('studentCount').value.trim(),
      message: $('message').value.trim(),
    };

    try {
      const res = await fetch('/api/enquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        statusEl.innerHTML = `<div class="form-msg err">${esc(data.error || 'Failed to submit enquiry.')}</div>`;
      } else {
        statusEl.innerHTML = `<div class="form-msg ok">Thank you! Enquiry ${esc(data.enquiry.id)} logged. Our team (9211067540) will contact you shortly.</div>`;
        $('enquiryForm').reset();
      }
    } catch {
      statusEl.innerHTML = `<div class="form-msg err">Network error — please try WhatsApp on 9211067540.</div>`;
    } finally {
      btn.disabled = false;
      btn.textContent = 'Submit Enquiry';
    }
  });
}

loadGallery();
loadFeedback();
