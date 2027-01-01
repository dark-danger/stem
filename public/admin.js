const $ = (id) => document.getElementById(id);
let authToken = sessionStorage.getItem('stem_admin_token') || '';

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function apiFetch(url, opts = {}) {
  const headers = Object.assign({}, opts.headers || {});
  if (authToken) headers.Authorization = `Bearer ${authToken}`;
  const res = await fetch(url, { ...opts, headers });
  if (res.status === 401) {
    authToken = '';
    sessionStorage.removeItem('stem_admin_token');
    showLogin();
  }
  return res;
}

function showLogin() {
  $('loginView').classList.remove('hidden');
  $('dashView').classList.add('hidden');
  $('logoutBtn').classList.add('hidden');
  if ($('currentUserBadge')) $('currentUserBadge').classList.add('hidden');
  if ($('dbStatusBadge')) $('dbStatusBadge').classList.add('hidden');
}

function showDash(userInfo) {
  $('loginView').classList.add('hidden');
  $('dashView').classList.remove('hidden');
  $('logoutBtn').classList.remove('hidden');
  if (userInfo && userInfo.user) {
    sessionStorage.setItem('stem_admin_user', userInfo.user);
  }
  const activeUser = (userInfo && userInfo.user) || sessionStorage.getItem('stem_admin_user') || '';
  if ($('currentUserBadge') && activeUser) {
    $('currentUserBadge').textContent = `User: ${activeUser}`;
    $('currentUserBadge').classList.remove('hidden');
  }
  if ($('dbStatusBadge')) {
    $('dbStatusBadge').textContent = (userInfo && userInfo.dbConnected) ? 'Supabase Live' : 'DB Ready';
    $('dbStatusBadge').className = 'pill ok';
  }
  loadAllAdmin();
}

// ==================== AUTH ====================
window.__ADMIN_JS_READY__ = true;

$('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const errBox = $('loginErr');
  const btn = $('loginBtn');
  errBox.innerHTML = '';

  if (window.location.protocol === 'file:') {
    errBox.innerHTML = '<div class="form-msg err">Admin panel file:// par open hai — Node server se open karein: <a href="http://localhost:3005/admin" style="color:inherit;text-decoration:underline;font-weight:700;">http://localhost:3005/admin</a></div>';
    return;
  }

  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Signing in...';
  }

  try {
    const res = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: $('loginUser').value.trim(),
        password: $('loginPass').value,
      }),
    });
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) {
      errBox.innerHTML = '<div class="form-msg err">Backend API (/api/admin/login) nahi mila. Live Server / static site ki jagah Node server URL open karein: <strong>http://localhost:3005/admin</strong></div>';
      return;
    }
    const data = await res.json();
    if (!res.ok) {
      errBox.innerHTML = `<div class="form-msg err">${esc(data.error || 'Login failed')}</div>`;
      return;
    }
    authToken = data.token;
    sessionStorage.setItem('stem_admin_token', authToken);
    showDash(data);
  } catch (err) {
    errBox.innerHTML = `<div class="form-msg err">Server se connect nahi ho paya (${esc(err.message)}). Check karein server port 3005 par chal raha hai.</div>`;
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Sign In';
    }
  }
});

$('logoutBtn').addEventListener('click', async () => {
  await apiFetch('/api/admin/logout', { method: 'POST' });
  authToken = '';
  sessionStorage.removeItem('stem_admin_token');
  sessionStorage.removeItem('stem_admin_user');
  showLogin();
});

// Forgot / Master Recovery Key flow on Login Screen
if ($('forgotPassBtn')) {
  $('forgotPassBtn').addEventListener('click', () => $('forgotPanel').classList.toggle('hidden'));
}
if ($('closeForgotBtn')) {
  $('closeForgotBtn').addEventListener('click', () => $('forgotPanel').classList.add('hidden'));
}
if ($('recoverForm')) {
  $('recoverForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('recMsg').innerHTML = '';
    const res = await fetch('/api/admin/recover-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: $('recUser').value,
        recoveryKey: $('recKey').value,
        newPassword: $('recNewPass').value,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      $('recMsg').innerHTML = `<div class="form-msg err">${esc(data.error || 'Recovery failed')}</div>`;
      return;
    }
    $('recMsg').innerHTML = `<div class="form-msg ok">${esc(data.message)}</div>`;
    $('recoverForm').reset();
  });
}

// ==================== TABS ====================
const ALL_TABS = ['overview', 'expenses', 'sales', 'operations', 'employees', 'gallery', 'feedback', 'enquiries', 'audit', 'googlesync'];
document.querySelectorAll('[data-atab]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const target = btn.dataset.atab;
    document.querySelectorAll('[data-atab]').forEach((b) => b.classList.toggle('active', b === btn));
    ALL_TABS.forEach((t) => {
      if ($(`atab-${t}`)) $(`atab-${t}`).classList.toggle('hidden', t !== target);
    });
    if (target === 'audit') {
      loadAdminUsers();
      loadAuditLogs();
    }
  });
});

// ==================== MULTI-PHOTO UPLOADER ====================
const dropArea = $('dropArea');
const photoInput = $('photoInput');

dropArea.addEventListener('click', () => photoInput.click());
['dragenter', 'dragover'].forEach((ev) =>
  dropArea.addEventListener(ev, (e) => {
    e.preventDefault();
    dropArea.classList.add('drag');
  })
);
['dragleave', 'drop'].forEach((ev) =>
  dropArea.addEventListener(ev, (e) => {
    e.preventDefault();
    dropArea.classList.remove('drag');
  })
);
dropArea.addEventListener('drop', (e) => {
  if (e.dataTransfer?.files?.length) {
    photoInput.files = e.dataTransfer.files;
    renderUploadPreviews();
  }
});
photoInput.addEventListener('change', renderUploadPreviews);

function renderUploadPreviews() {
  const wrap = $('uploadPreview');
  wrap.innerHTML = '';
  const files = Array.from(photoInput.files || []);
  files.slice(0, 20).forEach((f) => {
    const img = document.createElement('img');
    img.src = URL.createObjectURL(f);
    wrap.appendChild(img);
  });
}

$('uploadForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const files = photoInput.files;
  if (!files || !files.length) {
    $('uploadMsg').innerHTML = '<div class="form-msg err">Please choose at least one photo first.</div>';
    return;
  }
  const fd = new FormData();
  for (const f of files) fd.append('photos', f);
  fd.append('category', $('galCategory').value);
  fd.append('school', $('galSchool').value.trim());
  fd.append('title', $('galTitle').value.trim());

  const btn = $('uploadBtn');
  btn.disabled = true;
  btn.textContent = `Uploading ${files.length} photo(s)...`;
  $('uploadMsg').innerHTML = '';

  try {
    const res = await apiFetch('/api/admin/gallery', { method: 'POST', body: fd });
    const data = await res.json();
    if (!res.ok) {
      $('uploadMsg').innerHTML = `<div class="form-msg err">${esc(data.error || 'Upload failed')}</div>`;
    } else {
      const syncNote = data.driveSyncedCount ? ` (${data.driveSyncedCount} synced to Google Drive & Sheet)` : '';
      $('uploadMsg').innerHTML = `<div class="form-msg ok">${data.uploaded} photo(s) uploaded to gallery!${esc(syncNote)}</div>`;
      $('uploadForm').reset();
      $('uploadPreview').innerHTML = '';
      loadAdminGallery();
    }
  } finally {
    btn.disabled = false;
    btn.textContent = 'Upload Selected Photos';
  }
});

async function loadAdminGallery() {
  const cat = $('adminGalFilter').value;
  const q = cat !== 'All' ? `?category=${encodeURIComponent(cat)}` : '';
  const res = await fetch(`/api/gallery${q}`);
  const data = await res.json();
  const items = data.items || [];
  if (cat === 'All' && $('statPhotos')) $('statPhotos').textContent = items.length;
  if (window.loadBusinessModules && cat === 'All') loadAdminOverview();

  const grid = $('adminGalGrid');
  if (!items.length) {
    grid.innerHTML = '<div class="empty-box" style="grid-column:1/-1;">No photos found.</div>';
    return;
  }

  const cats = ['Students & Classroom', 'School Lab Setup', 'Workshops & Exhibitions', 'Hardware & Kits'];
  grid.innerHTML = items
    .map(
      (i) => `
      <div class="agal-card" data-gid="${esc(i.id)}">
        <img src="${esc(i.url)}" alt="${esc(i.title)}" />
        <div class="agal-body">
          <input class="g-title" value="${esc(i.title)}" placeholder="Photo title" />
          <input class="g-school" value="${esc(i.school || '')}" placeholder="School / lab label" />
          <select class="g-cat">${cats.map((c) => `<option value="${esc(c)}" ${c === i.category ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
          ${i.driveUrl ? `<a href="${esc(i.driveUrl)}" target="_blank" rel="noopener" style="font-size:11.5px;color:var(--teal);font-weight:700;">View in Google Drive &rarr;</a>` : ''}
          <div class="row-btns">
            <button type="button" class="btn btn-teal btn-sm" style="flex:1;" data-save-gal="${esc(i.id)}">Save</button>
            <button type="button" class="btn btn-danger btn-sm" data-del-gal="${esc(i.id)}">Delete</button>
          </div>
        </div>
      </div>`
    )
    .join('');

  grid.querySelectorAll('[data-save-gal]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const card = btn.closest('.agal-card');
      const res = await apiFetch(`/api/admin/gallery/${encodeURIComponent(btn.dataset.saveGal)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: card.querySelector('.g-title').value.trim(),
          school: card.querySelector('.g-school').value.trim(),
          category: card.querySelector('.g-cat').value,
        }),
      });
      if (res.ok) {
        btn.textContent = 'Saved!';
        setTimeout(() => (btn.textContent = 'Save'), 1200);
      }
    });
  });

  grid.querySelectorAll('[data-del-gal]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Delete this photo from website gallery?')) return;
      await apiFetch(`/api/admin/gallery/${encodeURIComponent(btn.dataset.delGal)}`, { method: 'DELETE' });
      loadAdminGallery();
    });
  });
}

$('adminGalFilter').addEventListener('change', loadAdminGallery);

// ==================== FEEDBACK MANAGER ====================
$('feedbackForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('fbMsg').innerHTML = '';
  const res = await apiFetch('/api/admin/feedback', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      authorName: $('fbAuthor').value.trim(),
      roleOrSchool: $('fbRole').value.trim(),
      city: $('fbCity').value.trim(),
      rating: Number($('fbRating').value),
      quote: $('fbQuote').value.trim(),
      visible: true,
    }),
  });
  const data = await res.json();
  if (!res.ok) {
    $('fbMsg').innerHTML = `<div class="form-msg err">${esc(data.error || 'Failed')}</div>`;
  } else {
    $('fbMsg').innerHTML = '<div class="form-msg ok">Feedback published to website!</div>';
    $('feedbackForm').reset();
    loadAdminFeedback();
  }
});

async function loadAdminFeedback() {
  const res = await apiFetch('/api/admin/feedback');
  if (!res.ok) return;
  const data = await res.json();
  const items = data.items || [];
  if ($('statFeedback')) $('statFeedback').textContent = items.filter((x) => x.visible !== false).length;
  if (typeof loadAdminOverview === 'function') loadAdminOverview();

  const wrap = $('adminFbList');
  if (!items.length) {
    wrap.innerHTML = '<div class="empty-box">No custom feedback added yet.</div>';
    return;
  }

  wrap.innerHTML = items
    .map(
      (f) => `
      <div style="border:1px solid var(--border);border-radius:8px;padding:12px;display:flex;justify-content:space-between;gap:12px;align-items:flex-start;flex-wrap:wrap;">
        <div style="flex:1;min-width:240px;">
          <div style="color:var(--gold);font-size:13px;">${'★'.repeat(f.rating)}${'☆'.repeat(5 - f.rating)} &nbsp; <span style="color:${f.visible ? '#16a34a' : '#dc2626'};font-weight:700;">${f.visible ? 'Visible' : 'Hidden'}</span></div>
          <strong>${esc(f.authorName)}</strong> <span style="color:var(--muted);font-size:13px;">${esc(f.roleOrSchool)}${f.city ? ', ' + esc(f.city) : ''}</span>
          <p style="font-size:13.5px;margin-top:4px;">“${esc(f.quote)}”</p>
        </div>
        <div style="display:flex;gap:6px;">
          <button type="button" class="btn btn-outline btn-sm" data-toggle-fb="${esc(f.id)}" data-vis="${f.visible ? '1' : '0'}">${f.visible ? 'Hide' : 'Show'}</button>
          <button type="button" class="btn btn-danger btn-sm" data-del-fb="${esc(f.id)}">Delete</button>
        </div>
      </div>`
    )
    .join('');

  wrap.querySelectorAll('[data-toggle-fb]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const nextVis = btn.dataset.vis !== '1';
      await apiFetch(`/api/admin/feedback/${encodeURIComponent(btn.dataset.toggleFb)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ visible: nextVis }),
      });
      loadAdminFeedback();
    });
  });

  wrap.querySelectorAll('[data-del-fb]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Delete this feedback?')) return;
      await apiFetch(`/api/admin/feedback/${encodeURIComponent(btn.dataset.delFb)}`, { method: 'DELETE' });
      loadAdminFeedback();
    });
  });
}

// ==================== ENQUIRIES INBOX ====================
async function loadAdminEnquiries() {
  const res = await apiFetch('/api/admin/enquiries');
  if (!res.ok) return;
  const data = await res.json();
  const items = data.items || [];
  if ($('statEnquiries')) $('statEnquiries').textContent = items.length;
  if (typeof loadAdminOverview === 'function') loadAdminOverview();

  const tbody = $('adminEnqBody');
  if (!items.length) {
    tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:var(--muted);">No enquiries submitted yet.</td></tr>';
    return;
  }

  const statuses = ['New', 'Contacted', 'Demo Scheduled', 'Closed'];
  tbody.innerHTML = items
    .map((e) => {
      const waDigits = e.phone.replace(/\D/g, '').slice(-10);
      const waUrl = `https://wa.me/91${waDigits}?text=${encodeURIComponent(`Hello ${e.contactName}, thank you for contacting STEM Statics regarding ${e.schoolName}.`)}`;
      return `
      <tr>
        <td><strong>${esc(e.id)}</strong><br/><span style="font-size:11.5px;color:var(--muted);">${new Date(e.createdAt).toLocaleDateString()}</span></td>
        <td><strong>${esc(e.schoolName)}</strong><br/><span style="color:var(--muted);">${esc(e.city)}</span></td>
        <td><strong>${esc(e.contactName)}</strong><br/>${esc(e.phone)}</td>
        <td>${esc(e.classesInterest)} ${e.studentCount ? '(' + esc(e.studentCount) + ')' : ''}<br/><span style="color:var(--muted);font-size:12px;">${esc(e.message)}</span></td>
        <td>
          <select data-enq-status="${esc(e.id)}" style="padding:5px;border:1px solid #cbd5e1;border-radius:6px;">
            ${statuses.map((st) => `<option value="${esc(st)}" ${st === e.status ? 'selected' : ''}>${esc(st)}</option>`).join('')}
          </select>
        </td>
        <td>
          <div style="display:flex;gap:5px;flex-wrap:wrap;">
            <button type="button" class="btn btn-outline btn-sm" data-conv-enq="${esc(e.id)}">+ Sales Deal</button>
            <a class="btn btn-teal btn-sm" href="${esc(waUrl)}" target="_blank" rel="noopener">WhatsApp</a>
            <button type="button" class="btn btn-danger btn-sm" data-del-enq="${esc(e.id)}">Delete</button>
          </div>
        </td>
      </tr>`;
    })
    .join('');

  tbody.querySelectorAll('[data-conv-enq]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const enq = items.find((x) => x.id === btn.dataset.convEnq);
      if (!enq) return;
      const amt = prompt(`Estimated Total Deal Value (₹) for ${enq.schoolName}:`, '125000');
      if (amt === null) return;
      await apiFetch('/api/admin/sales', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          schoolName: enq.schoolName,
          city: enq.city,
          contactPerson: enq.contactName,
          phone: enq.phone,
          packageType: enq.classesInterest,
          totalAmount: Number(amt) || 0,
          receivedAmount: 0,
          stage: 'Lead',
          notes: enq.message,
        }),
      });
      await apiFetch(`/api/admin/enquiries/${encodeURIComponent(enq.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'Demo Scheduled' }),
      });
      loadAllAdmin();
      alert(`${enq.schoolName} added to Sales & Payments tab!`);
    });
  });

  tbody.querySelectorAll('[data-enq-status]').forEach((sel) => {
    sel.addEventListener('change', async () => {
      await apiFetch(`/api/admin/enquiries/${encodeURIComponent(sel.dataset.enqStatus)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: sel.value }),
      });
    });
  });

  tbody.querySelectorAll('[data-del-enq]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Delete this enquiry?')) return;
      await apiFetch(`/api/admin/enquiries/${encodeURIComponent(btn.dataset.delEnq)}`, { method: 'DELETE' });
      loadAdminEnquiries();
    });
  });
}

function fmtIST(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    });
  } catch {
    return String(iso);
  }
}

async function loadAdminUsers() {
  const tbody = $('adminUsersBody');
  if (!tbody) return;
  const res = await apiFetch('/api/admin/users');
  if (!res.ok) return;
  const data = await res.json();
  const items = data.items || [];
  tbody.innerHTML = items
    .map(
      (u) => `
      <tr>
        <td><strong>${esc(u.username)}</strong><br/><span style="font-size:11px;color:var(--muted);">${esc(u.role)}</span></td>
        <td style="font-size:12px;">${esc(fmtIST(u.last_login_at))}</td>
        <td style="font-size:12px;">${esc(fmtIST(u.updated_at))}</td>
        <td><button type="button" class="btn btn-outline btn-sm" data-reset-user="${esc(u.username)}">Reset Password</button></td>
      </tr>`
    )
    .join('');

  tbody.querySelectorAll('[data-reset-user]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const target = btn.dataset.resetUser;
      const newPass = prompt(`Enter new password for "${target}" (min 6 characters):`);
      if (newPass === null) return;
      if (newPass.length < 6) {
        $('resetUserMsg').innerHTML = '<div class="form-msg err">Password must be at least 6 characters.</div>';
        return;
      }
      const r = await apiFetch('/api/admin/users/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetUsername: target, newPassword: newPass }),
      });
      const out = await r.json();
      if (!r.ok) {
        $('resetUserMsg').innerHTML = `<div class="form-msg err">${esc(out.error || 'Failed')}</div>`;
        return;
      }
      if (out.token) {
        authToken = out.token;
        sessionStorage.setItem('stem_admin_token', authToken);
      }
      $('resetUserMsg').innerHTML = `<div class="form-msg ok">${esc(out.message)}</div>`;
      loadAdminUsers();
      loadAuditLogs();
    });
  });
}

async function loadAuditLogs() {
  const tbody = $('auditLogsBody');
  if (!tbody) return;
  const user = $('auditUserFilter') ? $('auditUserFilter').value : 'All';
  const mod = $('auditModFilter') ? $('auditModFilter').value : 'All';
  const qs = `?user=${encodeURIComponent(user)}&module=${encodeURIComponent(mod)}&limit=250`;
  const res = await apiFetch(`/api/admin/audit-logs${qs}`);
  if (!res.ok) return;
  const data = await res.json();
  const items = data.items || [];
  if (!items.length) {
    tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;color:var(--muted);">No activity logs match this filter yet.</td></tr>';
    return;
  }
  tbody.innerHTML = items
    .map((l) => {
      const actCls = l.action.includes('DELETE') || l.action.includes('FAIL') ? 'due' : (l.action === 'LOGIN' || l.action === 'CREATE' ? 'ok' : '');
      return `
      <tr>
        <td style="white-space:nowrap;font-size:11.5px;">${esc(fmtIST(l.created_at))}</td>
        <td><strong>${esc(l.username)}</strong></td>
        <td><span class="pill ${actCls}">${esc(l.action)}</span></td>
        <td style="font-size:11.5px;text-transform:uppercase;color:var(--muted);font-weight:700;">${esc(l.module)}</td>
        <td style="font-family:monospace;font-size:11.5px;">${esc(l.entity_id || '—')}</td>
        <td style="font-size:12.2px;">${esc(l.summary || '')}</td>
        <td style="font-size:11px;color:var(--muted);">${esc(l.ip || '—')}</td>
      </tr>`;
    })
    .join('');
}

if ($('changePassForm')) {
  $('changePassForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('cpMsg').innerHTML = '';
    const cur = $('cpCurrent').value;
    const nw = $('cpNew').value;
    const cf = $('cpConfirm').value;
    if (nw !== cf) {
      $('cpMsg').innerHTML = '<div class="form-msg err">New password and Confirm password do not match.</div>';
      return;
    }
    const r = await apiFetch('/api/admin/change-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentPassword: cur, newPassword: nw }),
    });
    const out = await r.json();
    if (!r.ok) {
      $('cpMsg').innerHTML = `<div class="form-msg err">${esc(out.error || 'Failed to update password')}</div>`;
      return;
    }
    if (out.token) {
      authToken = out.token;
      sessionStorage.setItem('stem_admin_token', authToken);
    }
    $('changePassForm').reset();
    $('cpMsg').innerHTML = `<div class="form-msg ok">${esc(out.message)}</div>`;
    loadAdminUsers();
    loadAuditLogs();
  });
}

if ($('auditUserFilter')) $('auditUserFilter').addEventListener('change', loadAuditLogs);
if ($('auditModFilter')) $('auditModFilter').addEventListener('change', loadAuditLogs);
if ($('auditRefreshBtn')) $('auditRefreshBtn').addEventListener('click', () => { loadAdminUsers(); loadAuditLogs(); });

function loadAllAdmin() {
  if (typeof window.loadBusinessModules === 'function') window.loadBusinessModules();
  loadAdminGallery();
  loadAdminFeedback();
  loadAdminEnquiries();
  loadAdminUsers();
  loadAuditLogs();
}

// Check saved session on load
(async () => {
  if (authToken) {
    const res = await apiFetch('/api/admin/session');
    if (res.ok) {
      const info = await res.json();
      return showDash(info);
    }
  }
  showLogin();
})();
