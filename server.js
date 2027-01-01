const crypto = require('crypto');
const express = require('express');
const fs = require('fs');
const multer = require('multer');
const path = require('path');

const {
  getIntegrationsConfig,
  saveIntegrationsConfig,
  syncToGoogle,
} = require('./google-sync');
const {
  renderBlogIndex,
  renderBlogPost,
  renderTopicsPage,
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

const ADMIN_USER = process.env.ADMIN_USER || 'admin';
const ADMIN_PASS = process.env.ADMIN_PASS || '9211067540';
const TOKEN_SECRET =
  process.env.ADMIN_TOKEN_SECRET ||
  crypto.createHash('sha256').update(`${ADMIN_USER}:${ADMIN_PASS}:stemstatics-v2`).digest('hex');
const REVOKED_TOKENS = new Set();

function issueAdminToken(user) {
  const payload = Buffer.from(
    JSON.stringify({ u: user, exp: Date.now() + 7 * 24 * 60 * 60 * 1000 })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', TOKEN_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyAdminToken(token) {
  if (!token || REVOKED_TOKENS.has(token)) return null;
  const parts = String(token).split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expected = crypto.createHmac('sha256', TOKEN_SECRET).update(payload).digest('base64url');
  if (sig.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!data || data.u !== ADMIN_USER || Date.now() > Number(data.exp || 0)) return null;
    return data;
  } catch {
    return null;
  }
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

// Seed starter hardware lab photos if gallery.json doesn't exist yet
function initDatabases() {
  if (IS_VERCEL) {
    copyDirIfMissing(SEED_DATA_DIR, DATA_DIR);
    copyDirIfMissing(path.join(SEED_UPLOADS_DIR, 'gallery'), UPLOAD_GALLERY_DIR);
  }
  if (!fs.existsSync(GALLERY_DB)) {
    const seedSrcDir = path.join(ROOT_DIR, '..', 'Help_Books', 'Gemini_Lab_Photos');
    const seeds = [
      { src: 'Class_6_Gemini_Lab_Photo.jpg', title: '4WD Ultrasonic Autonomous Robot Build', category: 'Hardware & Kits', school: 'STEM Statics Lab Kit' },
      { src: 'Class_7_Gemini_Lab_Photo.jpg', title: 'Multi-Sensor Line Follower Chassis', category: 'Hardware & Kits', school: 'STEM Statics Lab Kit' },
      { src: 'Class_4_Gemini_Lab_Photo.jpg', title: 'Automated Ultrasonic Toll Barrier Prototype', category: 'Workshops & Exhibitions', school: 'Foundation Kit (Class 1-4)' },
      { src: 'Class_3_Gemini_Lab_Photo.jpg', title: 'Traffic Signal Controller on Breadboard', category: 'Students & Classroom', school: 'Foundation Kit (Class 1-4)' },
      { src: 'Class_2_Gemini_Lab_Photo.jpg', title: 'RGB Push-Button Night Lamp Circuit', category: 'Hardware & Kits', school: 'Starter Kit Build' },
    ];
    const initial = [];
    for (const item of seeds) {
      const sPath = path.join(seedSrcDir, item.src);
      if (fs.existsSync(sPath)) {
        const dstName = `seed_${item.src}`;
        fs.copyFileSync(sPath, path.join(UPLOAD_GALLERY_DIR, dstName));
        initial.push({
          id: `gal_${crypto.randomBytes(4).toString('hex')}`,
          filename: dstName,
          url: `/uploads/gallery/${dstName}`,
          title: item.title,
          category: item.category,
          school: item.school,
          createdAt: new Date().toISOString(),
        });
      }
    }
    fs.writeFileSync(GALLERY_DB, JSON.stringify(initial, null, 2));
  }
  for (const dbPath of [FEEDBACK_DB, ENQUIRIES_DB, SALES_DB, OPERATIONS_DB, EMPLOYEES_DB, EXPENSES_DB]) {
    if (!fs.existsSync(dbPath)) {
      fs.writeFileSync(dbPath, JSON.stringify([], null, 2));
    }
  }
}
initDatabases();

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
    headers: ['ID', 'School Name', 'Contact Person', 'Phone', 'City', 'Lab Scope', 'Students / Kits', 'Message', 'Status', 'Created At'],
    toRow: (q) => [q.id, q.schoolName, q.contactName, q.phone, q.city, q.classesInterest, q.studentCount, q.message, q.status, q.createdAt],
  },
};

function removeLocalFile(dirPath, filename) {
  if (!filename) return;
  const fp = path.join(dirPath, path.basename(filename));
  try { if (fs.existsSync(fp)) fs.unlinkSync(fp); } catch {}
}

function requireAdmin(req, res, next) {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!verifyAdminToken(token)) {
    return res.status(401).json({ error: 'Unauthorized. Please log in to Admin Panel.' });
  }
  next();
}

// ==================== PUBLIC ROUTES ====================
const PAGE_ROUTES = {
  '/': 'index.html',
  '/about': 'about.html',
  '/kits': 'kits.html',
  '/gallery': 'gallery.html',
  '/feedback': 'feedback.html',
  '/contact': 'contact.html',
  '/brochure': 'brochure.html',
  '/admin': 'admin.html',
};

Object.entries(PAGE_ROUTES).forEach(([route, file]) => {
  app.get(route, (_req, res) => {
    res.sendFile(path.join(PUBLIC_DIR, file));
  });
});

const BLOGS_DB = path.join(SEED_DATA_DIR, 'blogs.json');
const SEO_TOPICS_DB = path.join(SEED_DATA_DIR, 'seo-topics.json');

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

app.get('/api/blogs', (_req, res) => {
  res.json({ items: readJson(BLOGS_DB, []) });
});

app.get('/api/seo-topics', (_req, res) => {
  res.json(readJson(SEO_TOPICS_DB, { totalCategories: 0, keywordsPerCategory: 50, totalKeywords: 0, groups: [], categories: [] }));
});

app.get('/api/gallery', (req, res) => {
  const cat = (req.query.category || '').trim();
  let items = readJson(GALLERY_DB, []);
  if (cat && cat !== 'All') {
    items = items.filter((i) => i.category === cat);
  }
  res.json({ categories: VALID_GALLERY_CATS, items });
});

app.get('/api/feedback', (_req, res) => {
  const items = readJson(FEEDBACK_DB, []).filter((f) => f.visible !== false);
  res.json({ items });
});

app.post('/api/enquiries', (req, res) => {
  const { schoolName, contactName, phone, city, classesInterest, studentCount, message } = req.body || {};
  if (!schoolName || !contactName || !phone) {
    return res.status(400).json({ error: 'School Name, Contact Person, and Phone are required.' });
  }
  const cleanPhone = String(phone).replace(/[^\d+]/g, '').slice(0, 15);
  if (cleanPhone.length < 10) {
    return res.status(400).json({ error: 'Please enter a valid 10-digit mobile number.' });
  }
  const list = readJson(ENQUIRIES_DB, []);
  const record = {
    id: `ENQ-${String(list.length + 1).padStart(4, '0')}`,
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
  list.unshift(record);
  writeJson(ENQUIRIES_DB, list);
  syncToGoogle(INTEGRATIONS_DB, {
    ...SHEET_SCHEMAS.enquiries,
    row: SHEET_SCHEMAS.enquiries.toRow(record),
  }).catch(() => {});
  res.status(201).json({ ok: true, enquiry: record });
});

// ==================== ADMIN AUTH ====================
app.post('/api/admin/login', (req, res) => {
  const { username, password } = req.body || {};
  if (username === ADMIN_USER && password === ADMIN_PASS) {
    const token = issueAdminToken(ADMIN_USER);
    return res.json({ ok: true, token, user: ADMIN_USER });
  }
  res.status(401).json({ error: 'Invalid username or password.' });
});

app.post('/api/admin/logout', requireAdmin, (req, res) => {
  const token = (req.headers.authorization || '').slice(7).trim();
  if (token) REVOKED_TOKENS.add(token);
  res.json({ ok: true });
});

app.get('/api/admin/session', requireAdmin, (_req, res) => {
  res.json({ ok: true, user: ADMIN_USER });
});

// ==================== ADMIN GALLERY (MULTI-UPLOAD + GOOGLE DRIVE/SHEET SYNC) ====================
app.post('/api/admin/gallery', requireAdmin, uploadGallery.array('photos', 20), async (req, res) => {
  const files = req.files || [];
  if (!files.length) {
    return res.status(400).json({ error: 'Please select at least 1 photo to upload.' });
  }
  const category = VALID_GALLERY_CATS.includes(req.body.category)
    ? req.body.category
    : 'Students & Classroom';
  const baseTitle = String(req.body.title || '').trim().slice(0, 120);
  const school = String(req.body.school || '').trim().slice(0, 100);

  const list = readJson(GALLERY_DB, []);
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
      createdAt: new Date().toISOString(),
    };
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
    list.unshift(item);
    added.push(item);
  }
  writeJson(GALLERY_DB, list);
  res.status(201).json({ ok: true, uploaded: added.length, driveSyncedCount, items: added });
});

app.patch('/api/admin/gallery/:id', requireAdmin, (req, res) => {
  const list = readJson(GALLERY_DB, []);
  const item = list.find((i) => i.id === req.params.id);
  if (!item) return res.status(404).json({ error: 'Photo not found.' });
  if (typeof req.body.title === 'string') item.title = req.body.title.trim().slice(0, 120);
  if (typeof req.body.school === 'string') item.school = req.body.school.trim().slice(0, 100);
  if (VALID_GALLERY_CATS.includes(req.body.category)) item.category = req.body.category;
  writeJson(GALLERY_DB, list);
  res.json({ ok: true, item });
});

app.delete('/api/admin/gallery/:id', requireAdmin, (req, res) => {
  const list = readJson(GALLERY_DB, []);
  const idx = list.findIndex((i) => i.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Photo not found.' });
  const [removed] = list.splice(idx, 1);
  writeJson(GALLERY_DB, list);
  if (removed.filename) {
    const fp = path.join(UPLOAD_GALLERY_DIR, path.basename(removed.filename));
    try { if (fs.existsSync(fp)) fs.unlinkSync(fp); } catch {}
  }
  res.json({ ok: true, deleted: removed.id });
});

// ==================== ADMIN CUSTOM FEEDBACK ====================
app.get('/api/admin/feedback', requireAdmin, (_req, res) => {
  res.json({ items: readJson(FEEDBACK_DB, []) });
});

app.post('/api/admin/feedback', requireAdmin, (req, res) => {
  const { authorName, roleOrSchool, city, rating, quote, visible } = req.body || {};
  if (!authorName || !quote) {
    return res.status(400).json({ error: 'Author Name and Feedback Quote are required.' });
  }
  const stars = Math.max(1, Math.min(5, Number(rating) || 5));
  const list = readJson(FEEDBACK_DB, []);
  const item = {
    id: `fb_${crypto.randomBytes(4).toString('hex')}`,
    authorName: String(authorName).trim().slice(0, 80),
    roleOrSchool: String(roleOrSchool || '').trim().slice(0, 120),
    city: String(city || '').trim().slice(0, 60),
    rating: stars,
    quote: String(quote).trim().slice(0, 600),
    visible: visible !== false,
    createdAt: new Date().toISOString(),
  };
  list.unshift(item);
  writeJson(FEEDBACK_DB, list);
  res.status(201).json({ ok: true, item });
});

app.patch('/api/admin/feedback/:id', requireAdmin, (req, res) => {
  const list = readJson(FEEDBACK_DB, []);
  const item = list.find((f) => f.id === req.params.id);
  if (!item) return res.status(404).json({ error: 'Feedback not found.' });
  if (typeof req.body.visible === 'boolean') item.visible = req.body.visible;
  if (typeof req.body.authorName === 'string') item.authorName = req.body.authorName.trim().slice(0, 80);
  if (typeof req.body.roleOrSchool === 'string') item.roleOrSchool = req.body.roleOrSchool.trim().slice(0, 120);
  if (typeof req.body.city === 'string') item.city = req.body.city.trim().slice(0, 60);
  if (typeof req.body.quote === 'string') item.quote = req.body.quote.trim().slice(0, 600);
  if (req.body.rating !== undefined) item.rating = Math.max(1, Math.min(5, Number(req.body.rating) || 5));
  writeJson(FEEDBACK_DB, list);
  res.json({ ok: true, item });
});

app.delete('/api/admin/feedback/:id', requireAdmin, (req, res) => {
  const list = readJson(FEEDBACK_DB, []);
  const idx = list.findIndex((f) => f.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Feedback not found.' });
  list.splice(idx, 1);
  writeJson(FEEDBACK_DB, list);
  res.json({ ok: true });
});

// ==================== ADMIN ENQUIRIES ====================
app.get('/api/admin/enquiries', requireAdmin, (_req, res) => {
  res.json({ items: readJson(ENQUIRIES_DB, []) });
});

app.patch('/api/admin/enquiries/:id', requireAdmin, (req, res) => {
  const list = readJson(ENQUIRIES_DB, []);
  const item = list.find((e) => e.id === req.params.id);
  if (!item) return res.status(404).json({ error: 'Enquiry not found.' });
  if (typeof req.body.status === 'string') item.status = req.body.status.trim().slice(0, 30);
  writeJson(ENQUIRIES_DB, list);
  res.json({ ok: true, item });
});

app.delete('/api/admin/enquiries/:id', requireAdmin, (req, res) => {
  const list = readJson(ENQUIRIES_DB, []);
  const idx = list.findIndex((e) => e.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Enquiry not found.' });
  list.splice(idx, 1);
  writeJson(ENQUIRIES_DB, list);
  res.json({ ok: true });
});

// ==================== BUSINESS ERP (SALES, MANAGEMENT, EMPLOYEES, EXPENSES) ====================
const num = (v) => Math.max(0, Number(v) || 0);
const txt = (v, max = 120) => String(v || '').trim().slice(0, max);

function registerCrudRoutes(slug, dbFile, prefix, normalizeFn, updateFn, opts = {}) {
  const {
    uploadMiddleware = null,
    uploadDir = null,
    urlPrefix = '',
    subfolder = 'Uploads',
    fileProp = 'fileUrl',
    filenameProp = 'fileName',
    schemaKey = null,
  } = opts;

  app.get(`/api/admin/${slug}`, requireAdmin, (_req, res) => {
    res.json({ items: readJson(dbFile, []) });
  });

  const postMiddlewares = uploadMiddleware ? [requireAdmin, uploadMiddleware] : [requireAdmin];
  app.post(`/api/admin/${slug}`, ...postMiddlewares, async (req, res) => {
    const result = normalizeFn(req.body || {});
    if (result.error) {
      if (req.file && uploadDir) removeLocalFile(uploadDir, req.file.filename);
      return res.status(400).json({ error: result.error });
    }
    const list = readJson(dbFile, []);
    const item = {
      id: `${prefix}_${crypto.randomBytes(4).toString('hex')}`,
      ...result.data,
      driveUrl: '',
      createdAt: new Date().toISOString(),
    };
    if (req.file && urlPrefix) {
      item[filenameProp] = req.file.filename;
      item[fileProp] = `${urlPrefix}/${encodeURIComponent(req.file.filename)}`;
    }

    let googleSync = { synced: false };
    if (schemaKey && SHEET_SCHEMAS[schemaKey]) {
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

    list.unshift(item);
    writeJson(dbFile, list);
    res.status(201).json({ ok: true, item, googleSync });
  });

  app.patch(`/api/admin/${slug}/:id`, requireAdmin, async (req, res) => {
    const list = readJson(dbFile, []);
    const item = list.find((x) => x.id === req.params.id);
    if (!item) return res.status(404).json({ error: 'Record not found.' });
    updateFn(item, req.body || {});
    item.updatedAt = new Date().toISOString();
    writeJson(dbFile, list);

    if (schemaKey && SHEET_SCHEMAS[schemaKey] && (req.body?.addPayment || req.body?.stage)) {
      const schema = SHEET_SCHEMAS[schemaKey];
      syncToGoogle(INTEGRATIONS_DB, {
        ...schema,
        row: schema.toRow({ ...item, notes: `[Updated] ${item.notes || ''}`.trim() }),
      }).catch(() => {});
    }
    res.json({ ok: true, item });
  });

  app.delete(`/api/admin/${slug}/:id`, requireAdmin, (req, res) => {
    const list = readJson(dbFile, []);
    const idx = list.findIndex((x) => x.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Record not found.' });
    const [removed] = list.splice(idx, 1);
    writeJson(dbFile, list);
    if (uploadDir && removed[filenameProp]) {
      removeLocalFile(uploadDir, removed[filenameProp]);
    }
    res.json({ ok: true });
  });
}

// 1. Sales & School Deals (with optional payment screenshot / proposal PDF + Google Sync)
registerCrudRoutes(
  'sales',
  SALES_DB,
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

// 2. Lab Operations & Inventory / Setup Management
registerCrudRoutes(
  'operations',
  OPERATIONS_DB,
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
  { schemaKey: 'operations' }
);

// 3. Employees & Trainers
registerCrudRoutes(
  'employees',
  EMPLOYEES_DB,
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
  { schemaKey: 'employees' }
);

// 4. Expenses & Bills Tracker (with Bill Photo / PDF upload + Google Sync)
registerCrudRoutes(
  'expenses',
  EXPENSES_DB,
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
app.get('/api/admin/overview', requireAdmin, (_req, res) => {
  const sales = readJson(SALES_DB, []);
  const ops = readJson(OPERATIONS_DB, []);
  const employees = readJson(EMPLOYEES_DB, []);
  const expenses = readJson(EXPENSES_DB, []);
  const enquiries = readJson(ENQUIRIES_DB, []);
  const gallery = readJson(GALLERY_DB, []);
  const feedback = readJson(FEEDBACK_DB, []);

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
});

// ==================== GOOGLE SHEETS & DRIVE SYNC ROUTES ====================
app.get('/api/admin/google-sync', requireAdmin, (_req, res) => {
  res.json(getIntegrationsConfig(INTEGRATIONS_DB));
});

app.post('/api/admin/google-sync', requireAdmin, async (req, res) => {
  const { sheetId, driveFolderId, appsScriptUrl } = req.body || {};
  const saved = saveIntegrationsConfig(INTEGRATIONS_DB, { sheetId, driveFolderId, appsScriptUrl });
  let pingResult = null;
  if (saved.appsScriptUrl) {
    pingResult = await syncToGoogle(INTEGRATIONS_DB, { action: 'ping' });
  }
  res.json({ ok: true, config: getIntegrationsConfig(INTEGRATIONS_DB), ping: pingResult });
});

app.get('/api/admin/google-script', requireAdmin, (_req, res) => {
  const gsPath = path.join(ROOT_DIR, 'GoogleAppsScript_Code.gs');
  const code = fs.existsSync(gsPath) ? fs.readFileSync(gsPath, 'utf8') : '';
  res.json({ code });
});

app.post('/api/admin/google-sync/all', requireAdmin, async (_req, res) => {
  const cfg = getIntegrationsConfig(INTEGRATIONS_DB);
  if (!cfg.appsScriptUrl) {
    return res.status(400).json({ error: 'Please paste and save your Google Apps Script Web App URL first.' });
  }
  let synced = 0;
  let failed = 0;

  const sets = [
    { key: 'expenses', db: EXPENSES_DB, dir: UPLOAD_BILLS_DIR, fileKey: 'billFilename', sub: 'Bills_And_Expenses' },
    { key: 'sales', db: SALES_DB, dir: UPLOAD_RECEIPTS_DIR, fileKey: 'receiptFilename', sub: 'Sales_Receipts' },
    { key: 'gallery', db: GALLERY_DB, dir: UPLOAD_GALLERY_DIR, fileKey: 'filename', sub: 'Gallery_Photos' },
    { key: 'operations', db: OPERATIONS_DB },
    { key: 'employees', db: EMPLOYEES_DB },
    { key: 'enquiries', db: ENQUIRIES_DB },
  ];

  for (const s of sets) {
    const list = readJson(s.db, []);
    const schema = SHEET_SCHEMAS[s.key];
    let dirty = false;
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
        dirty = true;
      } else {
        failed++;
      }
    }
    if (dirty) writeJson(s.db, list);
  }
  res.json({ ok: true, synced, failed });
});

app.use((err, _req, res, next) => {
  if (err) return res.status(400).json({ error: err.message || 'Request failed.' });
  next();
});

if (require.main === module && !IS_VERCEL) {
  app.listen(PORT, () => {
    console.log(`STEM Statics Website & Admin Panel running at http://localhost:${PORT}`);
  });
}

module.exports = app;
