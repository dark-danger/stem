const crypto = require('crypto');
const express = require('express');
const fs = require('fs');
const multer = require('multer');
const path = require('path');

const app = express();
const PORT = Number(process.env.PORT) || 3005;

const ROOT_DIR = __dirname;
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const UPLOAD_GALLERY_DIR = path.join(ROOT_DIR, 'uploads', 'gallery');

const GALLERY_DB = path.join(DATA_DIR, 'gallery.json');
const FEEDBACK_DB = path.join(DATA_DIR, 'feedback.json');
const ENQUIRIES_DB = path.join(DATA_DIR, 'enquiries.json');

const ADMIN_USER = process.env.ADMIN_USER || 'admin';
const ADMIN_PASS = process.env.ADMIN_PASS || '9211067540';
const ACTIVE_TOKENS = new Set();

const VALID_GALLERY_CATS = [
  'Students & Classroom',
  'School Lab Setup',
  'Workshops & Exhibitions',
  'Hardware & Kits',
];

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOAD_GALLERY_DIR, { recursive: true });

// Seed starter hardware lab photos if gallery.json doesn't exist yet
function initDatabases() {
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
  if (!fs.existsSync(FEEDBACK_DB)) {
    fs.writeFileSync(FEEDBACK_DB, JSON.stringify([], null, 2));
  }
  if (!fs.existsSync(ENQUIRIES_DB)) {
    fs.writeFileSync(ENQUIRIES_DB, JSON.stringify([], null, 2));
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
app.use(express.static(PUBLIC_DIR));

// Multer multi-photo upload configuration
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_GALLERY_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase() || '.jpg';
    const cleanStem = path.basename(file.originalname || 'photo', ext).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40);
    cb(null, `${Date.now()}_${crypto.randomBytes(3).toString('hex')}_${cleanStem}${ext}`);
  },
});

const uploadGallery = multer({
  storage,
  limits: { fileSize: 12 * 1024 * 1024, files: 20 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!['.jpg', '.jpeg', '.png', '.webp'].includes(ext)) {
      return cb(new Error('Only JPG, PNG, and WEBP images are allowed.'));
    }
    cb(null, true);
  },
});

function requireAdmin(req, res, next) {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!token || !ACTIVE_TOKENS.has(token)) {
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
  res.status(201).json({ ok: true, enquiry: record });
});

// ==================== ADMIN AUTH ====================
app.post('/api/admin/login', (req, res) => {
  const { username, password } = req.body || {};
  if (username === ADMIN_USER && password === ADMIN_PASS) {
    const token = crypto.randomBytes(24).toString('hex');
    ACTIVE_TOKENS.add(token);
    return res.json({ ok: true, token, user: ADMIN_USER });
  }
  res.status(401).json({ error: 'Invalid username or password.' });
});

app.post('/api/admin/logout', requireAdmin, (req, res) => {
  const token = (req.headers.authorization || '').slice(7).trim();
  ACTIVE_TOKENS.delete(token);
  res.json({ ok: true });
});

app.get('/api/admin/session', requireAdmin, (_req, res) => {
  res.json({ ok: true, user: ADMIN_USER });
});

// ==================== ADMIN GALLERY (MULTI-UPLOAD) ====================
app.post('/api/admin/gallery', requireAdmin, uploadGallery.array('photos', 20), (req, res) => {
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
  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    const autoName = path.basename(f.originalname, path.extname(f.originalname)).replace(/[_-]+/g, ' ').trim();
    const title = baseTitle ? (files.length > 1 ? `${baseTitle} (${i + 1})` : baseTitle) : (autoName || 'Lab Showcase Photo');
    const item = {
      id: `gal_${crypto.randomBytes(4).toString('hex')}`,
      filename: f.filename,
      url: `/uploads/gallery/${encodeURIComponent(f.filename)}`,
      title,
      category,
      school,
      createdAt: new Date().toISOString(),
    };
    list.unshift(item);
    added.push(item);
  }
  writeJson(GALLERY_DB, list);
  res.status(201).json({ ok: true, uploaded: added.length, items: added });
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

app.use((err, _req, res, next) => {
  if (err) return res.status(400).json({ error: err.message || 'Request failed.' });
  next();
});

app.listen(PORT, () => {
  console.log(`STEM Statics Website & Admin Panel running at http://localhost:${PORT}`);
});
