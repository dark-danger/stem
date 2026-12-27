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
const SALES_DB = path.join(DATA_DIR, 'sales.json');
const OPERATIONS_DB = path.join(DATA_DIR, 'operations.json');
const EMPLOYEES_DB = path.join(DATA_DIR, 'employees.json');
const EXPENSES_DB = path.join(DATA_DIR, 'expenses.json');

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

// ==================== BUSINESS ERP (SALES, MANAGEMENT, EMPLOYEES, EXPENSES) ====================
const num = (v) => Math.max(0, Number(v) || 0);
const txt = (v, max = 120) => String(v || '').trim().slice(0, max);

function registerCrudRoutes(slug, dbFile, prefix, normalizeFn, updateFn) {
  app.get(`/api/admin/${slug}`, requireAdmin, (_req, res) => {
    res.json({ items: readJson(dbFile, []) });
  });

  app.post(`/api/admin/${slug}`, requireAdmin, (req, res) => {
    const result = normalizeFn(req.body || {});
    if (result.error) return res.status(400).json({ error: result.error });
    const list = readJson(dbFile, []);
    const item = {
      id: `${prefix}_${crypto.randomBytes(4).toString('hex')}`,
      ...result.data,
      createdAt: new Date().toISOString(),
    };
    list.unshift(item);
    writeJson(dbFile, list);
    res.status(201).json({ ok: true, item });
  });

  app.patch(`/api/admin/${slug}/:id`, requireAdmin, (req, res) => {
    const list = readJson(dbFile, []);
    const item = list.find((x) => x.id === req.params.id);
    if (!item) return res.status(404).json({ error: 'Record not found.' });
    updateFn(item, req.body || {});
    item.updatedAt = new Date().toISOString();
    writeJson(dbFile, list);
    res.json({ ok: true, item });
  });

  app.delete(`/api/admin/${slug}/:id`, requireAdmin, (req, res) => {
    const list = readJson(dbFile, []);
    const idx = list.findIndex((x) => x.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Record not found.' });
    list.splice(idx, 1);
    writeJson(dbFile, list);
    res.json({ ok: true });
  });
}

// 1. Sales & School Deals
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
  }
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
  }
);

// 4. Expenses & Financial Tracker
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

app.use((err, _req, res, next) => {
  if (err) return res.status(400).json({ error: err.message || 'Request failed.' });
  next();
});

app.listen(PORT, () => {
  console.log(`STEM Statics Website & Admin Panel running at http://localhost:${PORT}`);
});
