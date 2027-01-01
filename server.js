const crypto = require('crypto');
const express = require('express');
const fs = require('fs');
const multer = require('multer');
const path = require('path');

const db = require('./db');
const {
  getIntegrationsConfig,
  saveIntegrationsConfig,
  syncToGoogle,
} = require('./google-sync');
const {
  renderBlogIndex,
  renderBlogPost,
  renderTopicsPage,
  renderProjectsPage,
  renderSitemapXml,
  renderRobotsTxt,
} = require('./seo-pages');

const app = express();
const PORT = Number(process.env.PORT) || 3005;

const ROOT_DIR = __dirname;
const IS_VERCEL = Boolean(process.env.VERCEL || process.env.NOW_REGION);
const RUNTIME_DIR = IS_VERCEL ? '/tmp/stemstatics' : ROOT_DIR;
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const SEED_DATA_DIR = path.join(ROOT_DIR, 'data');
const SEED_UPLOADS_DIR = path.join(ROOT_DIR, 'uploads');
const DATA_DIR = path.join(RUNTIME_DIR, 'data');
const UPLOAD_GALLERY_DIR = path.join(RUNTIME_DIR, 'uploads', 'gallery');
const UPLOAD_BILLS_DIR = path.join(RUNTIME_DIR, 'uploads', 'bills');
const UPLOAD_RECEIPTS_DIR = path.join(RUNTIME_DIR, 'uploads', 'receipts');

const GALLERY_DB = path.join(DATA_DIR, 'gallery.json');
const FEEDBACK_DB = path.join(DATA_DIR, 'feedback.json');
const ENQUIRIES_DB = path.join(DATA_DIR, 'enquiries.json');
const SALES_DB = path.join(DATA_DIR, 'sales.json');
const OPERATIONS_DB = path.join(DATA_DIR, 'operations.json');
const EMPLOYEES_DB = path.join(DATA_DIR, 'employees.json');
const EXPENSES_DB = path.join(DATA_DIR, 'expenses.json');
const INTEGRATIONS_DB = path.join(DATA_DIR, 'integrations.json');

const BLOGS_DB = path.join(SEED_DATA_DIR, 'blogs.json');
const SEO_TOPICS_DB = path.join(SEED_DATA_DIR, 'seo-topics.json');
const PROJECTS_DB = path.join(SEED_DATA_DIR, 'projects.json');

const TOKEN_SECRET =
  process.env.ADMIN_TOKEN_SECRET ||
  crypto.createHash('sha256').update(`${process.env.DATABASE_URL || 'local'}:stemstatics-v3-auth`).digest('hex');
const MASTER_RESET_KEY = process.env.ADMIN_RESET_KEY || '';
const REVOKED_TOKENS = new Set();

function issueAdminToken(userObj) {
  const payload = Buffer.from(
    JSON.stringify({
      u: userObj.username,
      pv: db.pwVersion(userObj.password_hash),
      exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
    })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', TOKEN_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function parseAdminToken(token) {
  if (!token || REVOKED_TOKENS.has(token)) return null;
  const parts = String(token).split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expected = crypto.createHmac('sha256', TOKEN_SECRET).update(payload).digest('base64url');
  if (sig.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!data || !data.u || Date.now() > Number(data.exp || 0)) return null;
    return data;
  } catch {
    return null;
  }
}

function clientIp(req) {
  return String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '')
    .split(',')[0]
    .trim()
    .slice(0, 64);
}

const VALID_GALLERY_CATS = [
  'Students & Classroom',
  'School Lab Setup',
  'Workshops & Exhibitions',
  'Hardware & Kits',
];

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOAD_GALLERY_DIR, { recursive: true });
fs.mkdirSync(UPLOAD_BILLS_DIR, { recursive: true });
fs.mkdirSync(UPLOAD_RECEIPTS_DIR, { recursive: true });

function copyDirIfMissing(srcDir, dstDir) {
  if (!fs.existsSync(srcDir)) return;
  for (const name of fs.readdirSync(srcDir)) {
    const s = path.join(srcDir, name);
    const d = path.join(dstDir, name);
    if (fs.statSync(s).isFile() && !fs.existsSync(d)) {
      try { fs.copyFileSync(s, d); } catch {}
    }
  }
}

function initLocalFallbacks() {
  if (IS_VERCEL) {
    copyDirIfMissing(SEED_DATA_DIR, DATA_DIR);
    copyDirIfMissing(path.join(SEED_UPLOADS_DIR, 'gallery'), UPLOAD_GALLERY_DIR);
  }
  for (const dbPath of [GALLERY_DB, FEEDBACK_DB, ENQUIRIES_DB, SALES_DB, OPERATIONS_DB, EMPLOYEES_DB, EXPENSES_DB]) {
    if (!fs.existsSync(dbPath)) {
      fs.writeFileSync(dbPath, JSON.stringify([], null, 2));
    }
  }
}
initLocalFallbacks();

function readJson(filePath, fallback = []) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}
function writeJson(filePath, data) {
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
}

// Unified storage helpers (Supabase Postgres primary, JSON fallback if DATABASE_URL unset)
const COLLECTION_FILES = {
  gallery: GALLERY_DB,
  feedback: FEEDBACK_DB,
  enquiries: ENQUIRIES_DB,
  sales: SALES_DB,
  operations: OPERATIONS_DB,
  employees: EMPLOYEES_DB,
  expenses: EXPENSES_DB,
};

async function colList(collection) {
  if (db.isDbEnabled()) {
    await db.ensureReady(SEED_DATA_DIR);
    return db.listRecords(collection);
  }
  return readJson(COLLECTION_FILES[collection], []);
}

async function colGet(collection, id) {
  if (db.isDbEnabled()) {
    await db.ensureReady(SEED_DATA_DIR);
    return db.getRecord(collection, id);
  }
  const list = readJson(COLLECTION_FILES[collection], []);
  return list.find((x) => x.id === id) || null;
}

async function colSave(collection, item) {
  if (db.isDbEnabled()) {
    await db.ensureReady(SEED_DATA_DIR);
    return db.putRecord(collection, item.id, item);
  }
  const fp = COLLECTION_FILES[collection];
  const list = readJson(fp, []);
  const idx = list.findIndex((x) => x.id === item.id);
  if (idx === -1) list.unshift(item);
  else list[idx] = item;
  writeJson(fp, list);
  return item;
}

async function colDelete(collection, id) {
  if (db.isDbEnabled()) {
    await db.ensureReady(SEED_DATA_DIR);
    return db.deleteRecord(collection, id);
  }
  const fp = COLLECTION_FILES[collection];
  const list = readJson(fp, []);
  const idx = list.findIndex((x) => x.id === id);
  if (idx === -1) return null;
  const [removed] = list.splice(idx, 1);
  writeJson(fp, list);
  return removed;
}

async function getGoogleConfigSynced() {
  if (db.isDbEnabled()) {
    await db.ensureReady(SEED_DATA_DIR);
    const kv = await db.getKv('integrations', null);
    if (kv && typeof kv === 'object') {
      try { saveIntegrationsConfig(INTEGRATIONS_DB, kv); } catch {}
    }
  }
  return getIntegrationsConfig(INTEGRATIONS_DB);
}

// Middleware
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));
app.use('/uploads/gallery', express.static(UPLOAD_GALLERY_DIR));
if (IS_VERCEL) {
  app.use('/uploads/gallery', express.static(path.join(SEED_UPLOADS_DIR, 'gallery')));
}
app.use('/uploads/bills', express.static(UPLOAD_BILLS_DIR));
app.use('/uploads/receipts', express.static(UPLOAD_RECEIPTS_DIR));
app.use((req, res, next) => {
  if (req.path === '/admin' || req.path === '/admin.html' || req.path === '/admin.js' || req.path === '/admin-business.js') {
    res.setHeader('Cache-Control', 'no-store, max-age=0');
  }
  next();
});
app.use(express.static(PUBLIC_DIR));

function makeUploader(destDir, maxFiles, allowPdf) {
  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, destDir),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase() || '.jpg';
      const cleanStem = path.basename(file.originalname || 'file', ext).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40);
      cb(null, `${Date.now()}_${crypto.randomBytes(3).toString('hex')}_${cleanStem}${ext}`);
    },
  });
  const allowed = allowPdf ? ['.jpg', '.jpeg', '.png', '.webp', '.pdf'] : ['.jpg', '.jpeg', '.png', '.webp'];
  return multer({
    storage,
    limits: { fileSize: 12 * 1024 * 1024, files: maxFiles },
    fileFilter: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase();
      if (!allowed.includes(ext)) {
        return cb(new Error(`Allowed formats: ${allowed.join(', ')}`));
      }
      cb(null, true);
    },
  });
}

const uploadGallery = makeUploader(UPLOAD_GALLERY_DIR, 20, false);
const uploadBillPhoto = makeUploader(UPLOAD_BILLS_DIR, 1, true);
const uploadReceiptPhoto = makeUploader(UPLOAD_RECEIPTS_DIR, 1, true);

// Shared Google Sheet row formatter per module
const SHEET_SCHEMAS = {
  expenses: {
    sheetName: 'Expenses & Bills',
    headers: ['ID', 'Date', 'Category', 'Description', 'Vendor / Paid To', 'Payment Mode', 'Paid By', 'Amount (INR)', 'Drive Bill Link', 'Created At'],
    toRow: (x) => [x.id, x.date, x.category, x.title, x.vendorOrPerson, x.paymentMode, x.paidBy, x.amount, x.driveUrl || '__DRIVE_URL__', x.createdAt],
  },
  sales: {
    sheetName: 'Sales & Payments',
    headers: ['ID', 'Deal Date', 'School Name', 'City', 'Contact Person', 'Phone', 'Package', 'Kits', 'Total (INR)', 'Paid (INR)', 'Due (INR)', 'Stage', 'Notes', 'Drive Proof Link', 'Created At'],
    toRow: (s) => [s.id, s.dealDate, s.schoolName, s.city, s.contactPerson, s.phone, s.packageType, s.kitsCount, s.totalAmount, s.receivedAmount, s.balanceDue, s.stage, s.notes, s.driveUrl || '__DRIVE_URL__', s.createdAt],
  },
  gallery: {
    sheetName: 'Gallery',
    headers: ['ID', 'Title', 'Category', 'School / Label', 'Drive Photo Link', 'Created At'],
    toRow: (g) => [g.id, g.title, g.category, g.school || '', g.driveUrl || '__DRIVE_URL__', g.createdAt],
  },
  operations: {
    sheetName: 'Lab Management',
    headers: ['ID', 'School / Lab', 'Task Title', 'Assigned To', 'Checklist / Kits', 'Target Date', 'Stage', 'Notes', 'Created At'],
    toRow: (o) => [o.id, o.schoolName, o.taskTitle, o.assignedTo, o.kitsOrItems, o.targetDate, o.stage, o.notes, o.createdAt],
  },
  employees: {
    sheetName: 'Employees',
    headers: ['ID', 'Name', 'Role', 'Phone', 'Monthly Salary (INR)', 'Location', 'Joining Date', 'Status', 'Notes', 'Created At'],
    toRow: (e) => [e.id, e.name, e.role, e.phone, e.monthlySalary, e.assignedLocation, e.joiningDate, e.status, e.notes, e.createdAt],
  },
  enquiries: {
    sheetName: 'Enquiries',
    headers: ['ID', 'School Name', 'Contact Person', 'Phone', 'City', 'Lab Scope', 'Students / Batches', 'Message', 'Status', 'Created At'],
    toRow: (q) => [q.id, q.schoolName, q.contactName, q.phone, q.city, q.classesInterest, q.studentCount, q.message, q.status, q.createdAt],
  },
};

function removeLocalFile(dirPath, filename) {
  if (!filename) return;
  const fp = path.join(dirPath, path.basename(filename));
  try { if (fs.existsSync(fp)) fs.unlinkSync(fp); } catch {}
}

async function requireAdmin(req, res, next) {
  try {
    const auth = req.headers.authorization || '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
    const parsed = parseAdminToken(token);
    if (!parsed) {
      return res.status(401).json({ error: 'Unauthorized. Please log in to Admin Panel.' });
    }
    if (db.isDbEnabled()) {
      await db.ensureReady(SEED_DATA_DIR);
      const userObj = await db.findAdminUser(parsed.u);
      if (!userObj) return res.status(401).json({ error: 'Account not found.' });
      // Invalidate old tokens immediately after a password reset/change
      if (parsed.pv !== db.pwVersion(userObj.password_hash)) {
        return res.status(401).json({ error: 'Password was changed. Please sign in again.' });
      }
      req.adminUser = userObj;
    } else {
      req.adminUser = { username: parsed.u, display_name: parsed.u, role: 'Admin' };
    }
    next();
  } catch (err) {
    console.error('Auth error:', err.message);
    res.status(500).json({ error: 'Authentication service unavailable.' });
  }
}

async function audit(req, action, moduleName, entityId, summary) {
  if (!db.isDbEnabled()) return;
  const username = req.adminUser?.username || 'system';
  await db.logAudit({
    username,
    action,
    module: moduleName,
    entityId: entityId || '',
    summary: summary || '',
    ip: clientIp(req),
  });
}

// ==================== PUBLIC ROUTES ====================
const PAGE_ROUTES = {
  '/': 'index.html',
  '/about': 'about.html',
  '/gallery': 'gallery.html',
  '/feedback': 'feedback.html',
  '/contact': 'contact.html',
  '/brochure': 'brochure.html',
  '/admin': 'admin.html',
};

app.get('/kits', (_req, res) => {
  res.redirect(301, '/projects');
});

Object.entries(PAGE_ROUTES).forEach(([route, file]) => {
  app.get(route, (_req, res) => {
    res.sendFile(path.join(PUBLIC_DIR, file));
  });
});

app.get('/robots.txt', (_req, res) => {
  res.type('text/plain').send(renderRobotsTxt());
});

app.get('/sitemap.xml', (_req, res) => {
  const blogs = readJson(BLOGS_DB, []);
  res.type('application/xml').send(renderSitemapXml(blogs));
});

app.get('/blog', (_req, res) => {
  const blogs = readJson(BLOGS_DB, []);
  res.type('html').send(renderBlogIndex(blogs));
});

app.get('/blog/:slug', (req, res) => {
  const blogs = readJson(BLOGS_DB, []);
  const post = blogs.find((b) => b.slug === req.params.slug);
  if (!post) return res.status(404).type('html').send(renderBlogIndex(blogs));
  res.type('html').send(renderBlogPost(post, blogs));
});

app.get('/topics', (_req, res) => {
  const seoData = readJson(SEO_TOPICS_DB, { totalCategories: 0, keywordsPerCategory: 50, totalKeywords: 0, groups: [], categories: [] });
  res.type('html').send(renderTopicsPage(seoData));
});

app.get('/projects', (_req, res) => {
  const projData = readJson(PROJECTS_DB, { totalClassProjects: 384, totalClubProjects: 50, totalProjects: 434, classes: [], club50: [] });
  res.type('html').send(renderProjectsPage(projData));
});

app.get('/api/projects', (_req, res) => {
  res.json(readJson(PROJECTS_DB, { totalClassProjects: 384, totalClubProjects: 50, totalProjects: 434, classes: [], club50: [] }));
});

app.get('/api/blogs', (_req, res) => {
  res.json({ items: readJson(BLOGS_DB, []) });
});

app.get('/api/seo-topics', (_req, res) => {
  res.json(readJson(SEO_TOPICS_DB, { totalCategories: 0, keywordsPerCategory: 50, totalKeywords: 0, groups: [], categories: [] }));
});

app.get('/api/gallery', async (req, res) => {
  try {
    const cat = (req.query.category || '').trim();
    let items = await colList('gallery');
    if (cat && cat !== 'All') {
      items = items.filter((i) => i.category === cat);
    }
    res.json({ categories: VALID_GALLERY_CATS, items });
  } catch (err) {
    res.status(500).json({ error: 'Could not load gallery.' });
  }
});

app.get('/api/feedback', async (_req, res) => {
  try {
    const items = (await colList('feedback')).filter((f) => f.visible !== false);
    res.json({ items });
  } catch {
    res.status(500).json({ error: 'Could not load testimonials.' });
  }
});

app.post('/api/enquiries', async (req, res) => {
  try {
    const { schoolName, contactName, phone, city, classesInterest, studentCount, message } = req.body || {};
    if (!schoolName || !contactName || !phone) {
      return res.status(400).json({ error: 'School Name, Contact Person, and Phone are required.' });
    }
    const cleanPhone = String(phone).replace(/[^\d+]/g, '').slice(0, 15);
    if (cleanPhone.length < 10) {
      return res.status(400).json({ error: 'Please enter a valid 10-digit mobile number.' });
    }
    const list = await colList('enquiries');
    const record = {
      id: `ENQ-${String(list.length + 1).padStart(4, '0')}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
      schoolName: String(schoolName).trim().slice(0, 120),
      contactName: String(contactName).trim().slice(0, 80),
      phone: cleanPhone,
      city: String(city || '').trim().slice(0, 60),
      classesInterest: String(classesInterest || 'Class 1 to 12').trim().slice(0, 60),
      studentCount: String(studentCount || '').trim().slice(0, 30),
      message: String(message || '').trim().slice(0, 600),
      status: 'New',
      createdAt: new Date().toISOString(),
    };
    await colSave('enquiries', record);
    if (db.isDbEnabled()) {
      await db.logAudit({
        username: 'public-form',
        action: 'ENQUIRY_SUBMIT',
        module: 'enquiries',
        entityId: record.id,
        summary: `New enquiry from ${record.schoolName} (${record.contactName}, ${record.phone})`,
        ip: clientIp(req),
      });
    }
    getGoogleConfigSynced()
      .then(() =>
        syncToGoogle(INTEGRATIONS_DB, {
          ...SHEET_SCHEMAS.enquiries,
          row: SHEET_SCHEMAS.enquiries.toRow(record),
        })
      )
      .catch(() => {});
    res.status(201).json({ ok: true, enquiry: record });
  } catch (err) {
    console.error('Enquiry error:', err.message);
    res.status(500).json({ error: 'Could not submit enquiry.' });
  }
});

// ==================== ADMIN AUTH (3 NAMED USERS + SUPABASE + AUDIT LOGS) ====================
app.post('/api/admin/login', async (req, res) => {
  try {
    const { username, password } = req.body || {};
    const cleanUser = String(username || '').trim();
    const cleanPass = String(password || '');
    if (!cleanUser || !cleanPass) {
      return res.status(400).json({ error: 'Username and password are required.' });
    }
    if (!db.isDbEnabled()) {
      return res.status(503).json({ error: 'Database not configured. Please set DATABASE_URL.' });
    }
    await db.ensureReady(SEED_DATA_DIR);
    const userObj = await db.findAdminUser(cleanUser);
    if (!userObj || !db.verifyPassword(cleanPass, userObj.password_hash)) {
      await db.logAudit({
        username: cleanUser.slice(0, 60),
        action: 'LOGIN_FAILED',
        module: 'auth',
        summary: `Failed login attempt for "${cleanUser.slice(0, 60)}"`,
        ip: clientIp(req),
      });
      return res.status(401).json({ error: 'Invalid username or password.' });
    }
    const token = issueAdminToken(userObj);
    await db.touchAdminLogin(userObj.username);
    await db.logAudit({
      username: userObj.username,
      action: 'LOGIN',
      module: 'auth',
      entityId: userObj.username,
      summary: `${userObj.username} signed in to Admin Panel`,
      ip: clientIp(req),
    });
    res.json({
      ok: true,
      token,
      user: userObj.username,
      displayName: userObj.display_name,
      role: userObj.role,
      dbConnected: true,
    });
  } catch (err) {
    console.error('Login error:', err.message);
    res.status(500).json({ error: 'Login failed due to database error.' });
  }
});

app.post('/api/admin/logout', requireAdmin, async (req, res) => {
  const token = (req.headers.authorization || '').slice(7).trim();
  if (token) REVOKED_TOKENS.add(token);
  await audit(req, 'LOGOUT', 'auth', req.adminUser.username, `${req.adminUser.username} signed out`);
  res.json({ ok: true });
});

app.get('/api/admin/session', requireAdmin, (_req, res) => {
  res.json({
    ok: true,
    user: _req.adminUser.username,
    displayName: _req.adminUser.display_name,
    role: _req.adminUser.role,
    dbConnected: db.isDbEnabled(),
  });
});

// Self-service Change Password (requires current password)
app.post('/api/admin/change-password', requireAdmin, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    if (!currentPassword || !newPassword) {
      return res.status(400).json({ error: 'Current password and new password are required.' });
    }
    if (String(newPassword).length < 6) {
      return res.status(400).json({ error: 'New password must be at least 6 characters.' });
    }
    const userObj = await db.findAdminUser(req.adminUser.username);
    if (!userObj || !db.verifyPassword(currentPassword, userObj.password_hash)) {
      await audit(req, 'PASSWORD_CHANGE_FAILED', 'auth', req.adminUser.username, 'Incorrect current password entered');
      return res.status(400).json({ error: 'Current password is incorrect.' });
    }
    const updated = await db.updateAdminPassword(userObj.username, newPassword);
    const freshUser = await db.findAdminUser(updated.username);
    const newToken = issueAdminToken(freshUser);
    await audit(req, 'PASSWORD_CHANGE', 'auth', userObj.username, `${userObj.username} changed their own password`);
    res.json({ ok: true, token: newToken, message: 'Password updated successfully.' });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Could not update password.' });
  }
});

// Admin Users list & Reset Password (by another logged-in admin)
app.get('/api/admin/users', requireAdmin, async (_req, res) => {
  try {
    await db.ensureReady(SEED_DATA_DIR);
    const users = await db.listAdminUsers();
    res.json({ items: users, dbConnected: db.isDbEnabled() });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/admin/users/reset-password', requireAdmin, async (req, res) => {
  try {
    const { targetUsername, newPassword } = req.body || {};
    if (!targetUsername || !newPassword) {
      return res.status(400).json({ error: 'Target username and new password are required.' });
    }
    if (String(newPassword).length < 6) {
      return res.status(400).json({ error: 'New password must be at least 6 characters.' });
    }
    const target = await db.findAdminUser(targetUsername);
    if (!target) return res.status(404).json({ error: 'Admin user not found.' });
    await db.updateAdminPassword(target.username, newPassword);
    await audit(
      req,
      'PASSWORD_RESET',
      'auth',
      target.username,
      `${req.adminUser.username} reset password for ${target.username}`
    );
    let newToken = null;
    if (target.username === req.adminUser.username) {
      const fresh = await db.findAdminUser(target.username);
      newToken = issueAdminToken(fresh);
    }
    res.json({ ok: true, target: target.username, token: newToken, message: `Password reset for ${target.username}.` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Optional Forgot Password via Master Recovery Key (ADMIN_RESET_KEY env var on Vercel)
app.post('/api/admin/recover-password', async (req, res) => {
  try {
    if (!MASTER_RESET_KEY) {
      return res.status(403).json({
        error: 'Self-recovery key is not configured on this server. Please ask Hitesh, Ankush_Bansal, or Yash to reset your password inside Team & Activity Logs.',
      });
    }
    const { username, recoveryKey, newPassword } = req.body || {};
    if (!username || !recoveryKey || !newPassword) {
      return res.status(400).json({ error: 'Username, Recovery Key, and New Password are required.' });
    }
    if (String(newPassword).length < 6) {
      return res.status(400).json({ error: 'New password must be at least 6 characters.' });
    }
    const a = Buffer.from(String(recoveryKey));
    const b = Buffer.from(String(MASTER_RESET_KEY));
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      await db.logAudit({
        username: String(username).slice(0, 60),
        action: 'PASSWORD_RECOVER_FAILED',
        module: 'auth',
        summary: `Invalid recovery key used for ${String(username).slice(0, 60)}`,
        ip: clientIp(req),
      });
      return res.status(401).json({ error: 'Invalid Master Recovery Key.' });
    }
    await db.ensureReady(SEED_DATA_DIR);
    const target = await db.findAdminUser(username);
    if (!target) return res.status(404).json({ error: 'User not found.' });
    await db.updateAdminPassword(target.username, newPassword);
    await db.logAudit({
      username: target.username,
      action: 'PASSWORD_RESET',
      module: 'auth',
      entityId: target.username,
      summary: `Password recovered using Master Recovery Key for ${target.username}`,
      ip: clientIp(req),
    });
    res.json({ ok: true, message: `Password reset for ${target.username}. You can sign in now.` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Audit Logs viewer
app.get('/api/admin/audit-logs', requireAdmin, async (req, res) => {
  try {
    await db.ensureReady(SEED_DATA_DIR);
    const items = await db.listAuditLogs({
      username: String(req.query.user || '').trim(),
      module: String(req.query.module || '').trim(),
      limit: Number(req.query.limit || 200),
    });
    res.json({ items, dbConnected: db.isDbEnabled() });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==================== ADMIN GALLERY ====================
app.post('/api/admin/gallery', requireAdmin, uploadGallery.array('photos', 20), async (req, res) => {
  try {
    const files = req.files || [];
    if (!files.length) {
      return res.status(400).json({ error: 'Please select at least 1 photo to upload.' });
    }
    const category = VALID_GALLERY_CATS.includes(req.body.category)
      ? req.body.category
      : 'Students & Classroom';
    const baseTitle = String(req.body.title || '').trim().slice(0, 120);
    const school = String(req.body.school || '').trim().slice(0, 100);

    const added = [];
    let driveSyncedCount = 0;

    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const autoName = path.basename(f.originalname, path.extname(f.originalname)).replace(/[_-]+/g, ' ').trim();
      const title = baseTitle ? (files.length > 1 ? `${baseTitle} (${i + 1})` : baseTitle) : (autoName || 'Lab Showcase Photo');
      const item = {
        id: `gal_${crypto.randomBytes(4).toString('hex')}`,
        filename: f.filename,
        url: `/uploads/gallery/${encodeURIComponent(f.filename)}`,
        driveUrl: '',
        title,
        category,
        school,
        createdBy: req.adminUser.username,
        createdAt: new Date().toISOString(),
      };
      await getGoogleConfigSynced().catch(() => {});
      const syncRes = await syncToGoogle(INTEGRATIONS_DB, {
        ...SHEET_SCHEMAS.gallery,
        row: SHEET_SCHEMAS.gallery.toRow(item),
        filePath: f.path,
        fileName: f.originalname || f.filename,
        mimeType: f.mimetype,
        subfolder: 'Gallery_Photos',
      });
      if (syncRes.synced) {
        driveSyncedCount++;
        if (syncRes.driveUrl) item.driveUrl = syncRes.driveUrl;
      }
      await colSave('gallery', item);
      added.push(item);
    }
    await audit(req, 'CREATE', 'gallery', added.map((a) => a.id).join(','), `Uploaded ${added.length} photo(s) to "${category}"${school ? ` (${school})` : ''}`);
    res.status(201).json({ ok: true, uploaded: added.length, driveSyncedCount, items: added });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/admin/gallery/:id', requireAdmin, async (req, res) => {
  try {
    const item = await colGet('gallery', req.params.id);
    if (!item) return res.status(404).json({ error: 'Photo not found.' });
    if (typeof req.body.title === 'string') item.title = req.body.title.trim().slice(0, 120);
    if (typeof req.body.school === 'string') item.school = req.body.school.trim().slice(0, 100);
    if (VALID_GALLERY_CATS.includes(req.body.category)) item.category = req.body.category;
    item.updatedBy = req.adminUser.username;
    item.updatedAt = new Date().toISOString();
    await colSave('gallery', item);
    await audit(req, 'UPDATE', 'gallery', item.id, `Updated gallery photo "${item.title}"`);
    res.json({ ok: true, item });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/admin/gallery/:id', requireAdmin, async (req, res) => {
  try {
    const removed = await colDelete('gallery', req.params.id);
    if (!removed) return res.status(404).json({ error: 'Photo not found.' });
    if (removed.filename) removeLocalFile(UPLOAD_GALLERY_DIR, removed.filename);
    await audit(req, 'DELETE', 'gallery', removed.id, `Deleted gallery photo "${removed.title || removed.id}"`);
    res.json({ ok: true, deleted: removed.id });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==================== ADMIN CUSTOM FEEDBACK ====================
app.get('/api/admin/feedback', requireAdmin, async (_req, res) => {
  res.json({ items: await colList('feedback') });
});

app.post('/api/admin/feedback', requireAdmin, async (req, res) => {
  const { authorName, roleOrSchool, city, rating, quote, visible } = req.body || {};
  if (!authorName || !quote) {
    return res.status(400).json({ error: 'Author Name and Feedback Quote are required.' });
  }
  const stars = Math.max(1, Math.min(5, Number(rating) || 5));
  const item = {
    id: `fb_${crypto.randomBytes(4).toString('hex')}`,
    authorName: String(authorName).trim().slice(0, 80),
    roleOrSchool: String(roleOrSchool || '').trim().slice(0, 120),
    city: String(city || '').trim().slice(0, 60),
    rating: stars,
    quote: String(quote).trim().slice(0, 600),
    visible: visible !== false,
    createdBy: req.adminUser.username,
    createdAt: new Date().toISOString(),
  };
  await colSave('feedback', item);
  await audit(req, 'CREATE', 'feedback', item.id, `Added testimonial by ${item.authorName} (${item.roleOrSchool || '—'})`);
  res.status(201).json({ ok: true, item });
});

app.patch('/api/admin/feedback/:id', requireAdmin, async (req, res) => {
  const item = await colGet('feedback', req.params.id);
  if (!item) return res.status(404).json({ error: 'Feedback not found.' });
  if (typeof req.body.visible === 'boolean') item.visible = req.body.visible;
  if (typeof req.body.authorName === 'string') item.authorName = req.body.authorName.trim().slice(0, 80);
  if (typeof req.body.roleOrSchool === 'string') item.roleOrSchool = req.body.roleOrSchool.trim().slice(0, 120);
  if (typeof req.body.city === 'string') item.city = req.body.city.trim().slice(0, 60);
  if (typeof req.body.quote === 'string') item.quote = req.body.quote.trim().slice(0, 600);
  if (req.body.rating !== undefined) item.rating = Math.max(1, Math.min(5, Number(req.body.rating) || 5));
  item.updatedBy = req.adminUser.username;
  item.updatedAt = new Date().toISOString();
  await colSave('feedback', item);
  await audit(req, 'UPDATE', 'feedback', item.id, `Updated testimonial by ${item.authorName} (visible: ${item.visible})`);
  res.json({ ok: true, item });
});

app.delete('/api/admin/feedback/:id', requireAdmin, async (req, res) => {
  const removed = await colDelete('feedback', req.params.id);
  if (!removed) return res.status(404).json({ error: 'Feedback not found.' });
  await audit(req, 'DELETE', 'feedback', removed.id, `Deleted testimonial by ${removed.authorName || removed.id}`);
  res.json({ ok: true });
});

// ==================== ADMIN ENQUIRIES ====================
app.get('/api/admin/enquiries', requireAdmin, async (_req, res) => {
  res.json({ items: await colList('enquiries') });
});

app.patch('/api/admin/enquiries/:id', requireAdmin, async (req, res) => {
  const item = await colGet('enquiries', req.params.id);
  if (!item) return res.status(404).json({ error: 'Enquiry not found.' });
  const prevStatus = item.status;
  if (typeof req.body.status === 'string') item.status = req.body.status.trim().slice(0, 30);
  item.updatedBy = req.adminUser.username;
  item.updatedAt = new Date().toISOString();
  await colSave('enquiries', item);
  await audit(req, 'UPDATE', 'enquiries', item.id, `Status of ${item.schoolName}: ${prevStatus} → ${item.status}`);
  res.json({ ok: true, item });
});

app.delete('/api/admin/enquiries/:id', requireAdmin, async (req, res) => {
  const removed = await colDelete('enquiries', req.params.id);
  if (!removed) return res.status(404).json({ error: 'Enquiry not found.' });
  await audit(req, 'DELETE', 'enquiries', removed.id, `Deleted enquiry from ${removed.schoolName || removed.id}`);
  res.json({ ok: true });
});

// ==================== BUSINESS ERP (SALES, OPS, EMPLOYEES, EXPENSES) ====================
const num = (v) => Math.max(0, Number(v) || 0);
const txt = (v, max = 120) => String(v || '').trim().slice(0, max);

function registerCrudRoutes(slug, prefix, normalizeFn, updateFn, describeFn, opts = {}) {
  const {
    uploadMiddleware = null,
    uploadDir = null,
    urlPrefix = '',
    subfolder = 'Uploads',
    fileProp = 'fileUrl',
    filenameProp = 'fileName',
    schemaKey = null,
  } = opts;

  app.get(`/api/admin/${slug}`, requireAdmin, async (_req, res) => {
    res.json({ items: await colList(slug) });
  });

  const postMiddlewares = uploadMiddleware ? [requireAdmin, uploadMiddleware] : [requireAdmin];
  app.post(`/api/admin/${slug}`, ...postMiddlewares, async (req, res) => {
    try {
      const result = normalizeFn(req.body || {});
      if (result.error) {
        if (req.file && uploadDir) removeLocalFile(uploadDir, req.file.filename);
        return res.status(400).json({ error: result.error });
      }
      const item = {
        id: `${prefix}_${crypto.randomBytes(4).toString('hex')}`,
        ...result.data,
        driveUrl: '',
        createdBy: req.adminUser.username,
        createdAt: new Date().toISOString(),
      };
      if (req.file && urlPrefix) {
        item[filenameProp] = req.file.filename;
        item[fileProp] = `${urlPrefix}/${encodeURIComponent(req.file.filename)}`;
      }

      let googleSync = { synced: false };
      if (schemaKey && SHEET_SCHEMAS[schemaKey]) {
        await getGoogleConfigSynced().catch(() => {});
        const schema = SHEET_SCHEMAS[schemaKey];
        googleSync = await syncToGoogle(INTEGRATIONS_DB, {
          ...schema,
          row: schema.toRow(item),
          filePath: req.file ? req.file.path : null,
          fileName: req.file ? req.file.originalname || req.file.filename : null,
          mimeType: req.file ? req.file.mimetype : null,
          subfolder,
        });
        if (googleSync.driveUrl) item.driveUrl = googleSync.driveUrl;
      }

      await colSave(slug, item);
      await audit(req, 'CREATE', slug, item.id, describeFn('CREATE', item, req.body));
      res.status(201).json({ ok: true, item, googleSync });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.patch(`/api/admin/${slug}/:id`, requireAdmin, async (req, res) => {
    try {
      const item = await colGet(slug, req.params.id);
      if (!item) return res.status(404).json({ error: 'Record not found.' });
      updateFn(item, req.body || {});
      item.updatedBy = req.adminUser.username;
      item.updatedAt = new Date().toISOString();
      await colSave(slug, item);
      await audit(req, 'UPDATE', slug, item.id, describeFn('UPDATE', item, req.body));

      if (schemaKey && SHEET_SCHEMAS[schemaKey] && (req.body?.addPayment || req.body?.stage)) {
        const schema = SHEET_SCHEMAS[schemaKey];
        getGoogleConfigSynced()
          .then(() =>
            syncToGoogle(INTEGRATIONS_DB, {
              ...schema,
              row: schema.toRow({ ...item, notes: `[Updated by ${req.adminUser.username}] ${item.notes || ''}`.trim() }),
            })
          )
          .catch(() => {});
      }
      res.json({ ok: true, item });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.delete(`/api/admin/${slug}/:id`, requireAdmin, async (req, res) => {
    try {
      const removed = await colDelete(slug, req.params.id);
      if (!removed) return res.status(404).json({ error: 'Record not found.' });
      if (uploadDir && removed[filenameProp]) removeLocalFile(uploadDir, removed[filenameProp]);
      await audit(req, 'DELETE', slug, removed.id, describeFn('DELETE', removed, {}));
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });
}

// 1. Sales & School Deals
registerCrudRoutes(
  'sales',
  'sal',
  (b) => {
    const schoolName = txt(b.schoolName, 120);
    if (!schoolName) return { error: 'School / Client Name is required.' };
    const totalAmount = num(b.totalAmount);
    const receivedAmount = Math.min(totalAmount, num(b.receivedAmount));
    return {
      data: {
        schoolName,
        city: txt(b.city, 60),
        contactPerson: txt(b.contactPerson, 80),
        phone: txt(b.phone, 20),
        packageType: txt(b.packageType || 'Complete Class 1-12 Lab', 80),
        kitsCount: num(b.kitsCount),
        totalAmount,
        receivedAmount,
        balanceDue: Math.max(0, totalAmount - receivedAmount),
        stage: txt(b.stage || 'Lead', 40),
        dealDate: txt(b.dealDate || new Date().toISOString().slice(0, 10), 20),
        notes: txt(b.notes, 400),
      },
    };
  },
  (item, b) => {
    if (b.stage !== undefined) item.stage = txt(b.stage, 40);
    if (b.totalAmount !== undefined) item.totalAmount = num(b.totalAmount);
    if (b.receivedAmount !== undefined) item.receivedAmount = num(b.receivedAmount);
    if (b.addPayment !== undefined) item.receivedAmount = num(item.receivedAmount) + num(b.addPayment);
    if (b.notes !== undefined) item.notes = txt(b.notes, 400);
    item.balanceDue = Math.max(0, num(item.totalAmount) - num(item.receivedAmount));
  },
  (op, it, b) =>
    op === 'CREATE'
      ? `Added sale "${it.schoolName}" (Total ₹${it.totalAmount}, Paid ₹${it.receivedAmount}, Stage: ${it.stage})`
      : op === 'UPDATE'
      ? `Updated sale "${it.schoolName}"${b.addPayment ? ` (+₹${num(b.addPayment)} payment)` : ''}${b.stage ? ` (Stage: ${it.stage})` : ''} — Due ₹${it.balanceDue}`
      : `Deleted sale "${it.schoolName}" (₹${it.totalAmount})`,
  {
    uploadMiddleware: uploadReceiptPhoto.single('receiptPhoto'),
    uploadDir: UPLOAD_RECEIPTS_DIR,
    urlPrefix: '/uploads/receipts',
    subfolder: 'Sales_Receipts',
    fileProp: 'receiptUrl',
    filenameProp: 'receiptFilename',
    schemaKey: 'sales',
  }
);

// 2. Lab Operations
registerCrudRoutes(
  'operations',
  'ops',
  (b) => {
    const taskTitle = txt(b.taskTitle, 140);
    const schoolName = txt(b.schoolName, 120);
    if (!taskTitle || !schoolName) return { error: 'Task Title and School / Unit Name are required.' };
    return {
      data: {
        schoolName,
        taskTitle,
        assignedTo: txt(b.assignedTo, 80),
        kitsOrItems: txt(b.kitsOrItems, 160),
        stage: txt(b.stage || 'Planned', 40),
        targetDate: txt(b.targetDate, 20),
        notes: txt(b.notes, 400),
      },
    };
  },
  (item, b) => {
    if (b.stage !== undefined) item.stage = txt(b.stage, 40);
    if (b.assignedTo !== undefined) item.assignedTo = txt(b.assignedTo, 80);
    if (b.kitsOrItems !== undefined) item.kitsOrItems = txt(b.kitsOrItems, 160);
    if (b.notes !== undefined) item.notes = txt(b.notes, 400);
  },
  (op, it) =>
    op === 'CREATE'
      ? `Created ops task "${it.taskTitle}" for ${it.schoolName} (${it.stage})`
      : op === 'UPDATE'
      ? `Updated ops task "${it.taskTitle}" (${it.schoolName}) → ${it.stage}`
      : `Deleted ops task "${it.taskTitle}" (${it.schoolName})`,
  { schemaKey: 'operations' }
);

// 3. Employees & Trainers
registerCrudRoutes(
  'employees',
  'emp',
  (b) => {
    const name = txt(b.name, 80);
    if (!name) return { error: 'Employee Name is required.' };
    return {
      data: {
        name,
        role: txt(b.role || 'Robotics Trainer', 60),
        phone: txt(b.phone, 20),
        monthlySalary: num(b.monthlySalary),
        joiningDate: txt(b.joiningDate || new Date().toISOString().slice(0, 10), 20),
        assignedLocation: txt(b.assignedLocation, 100),
        status: txt(b.status || 'Active', 30),
        notes: txt(b.notes, 300),
      },
    };
  },
  (item, b) => {
    if (b.status !== undefined) item.status = txt(b.status, 30);
    if (b.monthlySalary !== undefined) item.monthlySalary = num(b.monthlySalary);
    if (b.assignedLocation !== undefined) item.assignedLocation = txt(b.assignedLocation, 100);
    if (b.role !== undefined) item.role = txt(b.role, 60);
  },
  (op, it) =>
    op === 'CREATE'
      ? `Added employee "${it.name}" (${it.role}, ₹${it.monthlySalary}/mo)`
      : op === 'UPDATE'
      ? `Updated employee "${it.name}" (${it.status}, ₹${it.monthlySalary}/mo)`
      : `Deleted employee "${it.name}"`,
  { schemaKey: 'employees' }
);

// 4. Expenses & Bills
registerCrudRoutes(
  'expenses',
  'exp',
  (b) => {
    const title = txt(b.title, 140);
    const amount = num(b.amount);
    if (!title || amount <= 0) return { error: 'Expense Description and Amount (> 0) are required.' };
    return {
      data: {
        date: txt(b.date || new Date().toISOString().slice(0, 10), 20),
        category: txt(b.category || 'Components & Kits Purchase', 60),
        title,
        vendorOrPerson: txt(b.vendorOrPerson, 100),
        amount,
        paymentMode: txt(b.paymentMode || 'UPI', 30),
        paidBy: txt(b.paidBy || 'Scientific Solution', 60),
        notes: txt(b.notes, 300),
      },
    };
  },
  (item, b) => {
    if (b.category !== undefined) item.category = txt(b.category, 60);
    if (b.amount !== undefined) item.amount = num(b.amount);
    if (b.paymentMode !== undefined) item.paymentMode = txt(b.paymentMode, 30);
    if (b.notes !== undefined) item.notes = txt(b.notes, 300);
  },
  (op, it) =>
    op === 'CREATE'
      ? `Logged expense "${it.title}" — ₹${it.amount} (${it.category}, paid by ${it.paidBy})`
      : op === 'UPDATE'
      ? `Updated expense "${it.title}" — ₹${it.amount}`
      : `Deleted expense "${it.title}" (₹${it.amount})`,
  {
    uploadMiddleware: uploadBillPhoto.single('billPhoto'),
    uploadDir: UPLOAD_BILLS_DIR,
    urlPrefix: '/uploads/bills',
    subfolder: 'Bills_And_Expenses',
    fileProp: 'billUrl',
    filenameProp: 'billFilename',
    schemaKey: 'expenses',
  }
);

// 5. Business Overview & P&L Summary
app.get('/api/admin/overview', requireAdmin, async (_req, res) => {
  try {
    const [sales, ops, employees, expenses, enquiries, gallery, feedback] = await Promise.all([
      colList('sales'),
      colList('operations'),
      colList('employees'),
      colList('expenses'),
      colList('enquiries'),
      colList('gallery'),
      colList('feedback'),
    ]);

    const totalSales = sales.reduce((s, d) => s + num(d.totalAmount), 0);
    const totalCollected = sales.reduce((s, d) => s + num(d.receivedAmount), 0);
    const totalPending = sales.reduce((s, d) => s + Math.max(0, num(d.totalAmount) - num(d.receivedAmount)), 0);
    const totalExpense = expenses.reduce((s, x) => s + num(x.amount), 0);
    const netProfitCollected = totalCollected - totalExpense;
    const activeEmployees = employees.filter((e) => e.status === 'Active');
    const monthlyPayroll = activeEmployees.reduce((s, e) => s + num(e.monthlySalary), 0);

    const expenseByCategory = {};
    for (const x of expenses) {
      const cat = x.category || 'Misc / Other';
      expenseByCategory[cat] = (expenseByCategory[cat] || 0) + num(x.amount);
    }

    res.json({
      totalSales,
      totalCollected,
      totalPending,
      totalExpense,
      netProfitCollected,
      dealsCount: sales.length,
      activeOpsCount: ops.filter((o) => o.stage !== 'Live & Handover').length,
      totalOpsCount: ops.length,
      activeEmployeesCount: activeEmployees.length,
      monthlyPayroll,
      newEnquiriesCount: enquiries.filter((e) => e.status === 'New').length,
      totalEnquiriesCount: enquiries.length,
      galleryCount: gallery.length,
      feedbackCount: feedback.length,
      expenseByCategory,
      recentPendingSales: sales.filter((d) => num(d.balanceDue) > 0).slice(0, 5),
      recentExpenses: expenses.slice(0, 5),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==================== GOOGLE SHEETS & DRIVE SYNC ROUTES ====================
app.get('/api/admin/google-sync', requireAdmin, async (_req, res) => {
  res.json(await getGoogleConfigSynced());
});

app.post('/api/admin/google-sync', requireAdmin, async (req, res) => {
  const { sheetId, driveFolderId, appsScriptUrl } = req.body || {};
  const saved = saveIntegrationsConfig(INTEGRATIONS_DB, { sheetId, driveFolderId, appsScriptUrl });
  if (db.isDbEnabled()) {
    await db.ensureReady(SEED_DATA_DIR);
    await db.setKv('integrations', saved);
  }
  await audit(req, 'UPDATE', 'integrations', 'google-sync', 'Updated Google Sheet & Drive integration config');
  let pingResult = null;
  if (saved.appsScriptUrl) {
    pingResult = await syncToGoogle(INTEGRATIONS_DB, { action: 'ping' });
  }
  res.json({ ok: true, config: await getGoogleConfigSynced(), ping: pingResult });
});

app.get('/api/admin/google-script', requireAdmin, (_req, res) => {
  const gsPath = path.join(ROOT_DIR, 'GoogleAppsScript_Code.gs');
  const code = fs.existsSync(gsPath) ? fs.readFileSync(gsPath, 'utf8') : '';
  res.json({ code });
});

app.post('/api/admin/google-sync/all', requireAdmin, async (req, res) => {
  const cfg = await getGoogleConfigSynced();
  if (!cfg.appsScriptUrl) {
    return res.status(400).json({ error: 'Please paste and save your Google Apps Script Web App URL first.' });
  }
  let synced = 0;
  let failed = 0;
  const sets = [
    { key: 'expenses', dir: UPLOAD_BILLS_DIR, fileKey: 'billFilename', sub: 'Bills_And_Expenses' },
    { key: 'sales', dir: UPLOAD_RECEIPTS_DIR, fileKey: 'receiptFilename', sub: 'Sales_Receipts' },
    { key: 'gallery', dir: UPLOAD_GALLERY_DIR, fileKey: 'filename', sub: 'Gallery_Photos' },
    { key: 'operations' },
    { key: 'employees' },
    { key: 'enquiries' },
  ];
  for (const s of sets) {
    const list = await colList(s.key);
    const schema = SHEET_SCHEMAS[s.key];
    for (const item of list) {
      if (item.googleSyncedAt) continue;
      const fp = s.dir && item[s.fileKey] ? path.join(s.dir, path.basename(item[s.fileKey])) : null;
      const r = await syncToGoogle(INTEGRATIONS_DB, {
        ...schema,
        row: schema.toRow(item),
        filePath: fp && !item.driveUrl ? fp : null,
        fileName: item[s.fileKey],
        subfolder: s.sub || 'General',
      });
      if (r.synced) {
        synced++;
        item.googleSyncedAt = new Date().toISOString();
        if (r.driveUrl) item.driveUrl = r.driveUrl;
        await colSave(s.key, item);
      } else {
        failed++;
      }
    }
  }
  await audit(req, 'SYNC_ALL', 'integrations', 'google-sync', `Bulk sync to Google Sheet/Drive (synced: ${synced}, failed: ${failed})`);
  res.json({ ok: true, synced, failed });
});

app.use((err, _req, res, next) => {
  if (err) return res.status(400).json({ error: err.message || 'Request failed.' });
  next();
});

if (require.main === module && !IS_VERCEL) {
  app.listen(PORT, () => {
    console.log(`STEM Statics Website & Admin Panel running at http://localhost:${PORT} (Supabase DB: ${db.isDbEnabled() ? 'ENABLED' : 'JSON fallback'})`);
  });
}

module.exports = app;
