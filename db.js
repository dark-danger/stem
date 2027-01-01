const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

// Load local .env without overriding host/Vercel environment variables
const envPath = path.join(__dirname, '.env');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const k = trimmed.slice(0, eq).trim();
    const v = trimmed.slice(eq + 1).trim();
    if (k && process.env[k] === undefined) process.env[k] = v;
  }
}

const DATABASE_URL = process.env.DATABASE_URL || '';
const pool = DATABASE_URL
  ? new Pool({
      connectionString: DATABASE_URL,
      ssl: { rejectUnauthorized: false },
      max: 5,
      idleTimeoutMillis: 20000,
      connectionTimeoutMillis: 10000,
    })
  : null;

const SEED_ADMIN_USERS = [
  { username: 'Hitesh', displayName: 'Hitesh', password: process.env.SEED_PASS_HITESH || 'Hitesh@123', role: 'Admin' },
  { username: 'Ankush_Bansal', displayName: 'Ankush Bansal', password: process.env.SEED_PASS_ANKUSH || 'Ankush_Bansal@123', role: 'Admin' },
  { username: 'Yash', displayName: 'Yash', password: process.env.SEED_PASS_YASH || 'Yash@123', role: 'Admin' },
];

function hashPassword(plain) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(plain), salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(plain, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, keyHex] = stored.split(':');
  const derived = crypto.scryptSync(String(plain), salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

function pwVersion(stored) {
  return crypto.createHash('sha256').update(String(stored || '')).digest('hex').slice(0, 10);
}

function isDbEnabled() {
  return Boolean(pool);
}

let readyPromise = null;

async function ensureReady(seedDataDir) {
  if (!pool) return false;
  if (!readyPromise) {
    readyPromise = (async () => {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS admin_users (
          username TEXT PRIMARY KEY,
          display_name TEXT NOT NULL,
          password_hash TEXT NOT NULL,
          role TEXT NOT NULL DEFAULT 'Admin',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          last_login_at TIMESTAMPTZ
        );
      `);
      await pool.query(`
        CREATE TABLE IF NOT EXISTS admin_audit_logs (
          id BIGSERIAL PRIMARY KEY,
          username TEXT NOT NULL,
          action TEXT NOT NULL,
          module TEXT NOT NULL,
          entity_id TEXT DEFAULT '',
          summary TEXT DEFAULT '',
          ip TEXT DEFAULT '',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await pool.query(`CREATE INDEX IF NOT EXISTS idx_audit_created ON admin_audit_logs (created_at DESC);`);
      await pool.query(`CREATE INDEX IF NOT EXISTS idx_audit_user ON admin_audit_logs (username);`);
      await pool.query(`
        CREATE TABLE IF NOT EXISTS app_records (
          collection TEXT NOT NULL,
          id TEXT NOT NULL,
          payload JSONB NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (collection, id)
        );
      `);
      await pool.query(`CREATE INDEX IF NOT EXISTS idx_app_records_col_time ON app_records (collection, created_at DESC);`);
      await pool.query(`
        CREATE TABLE IF NOT EXISTS app_kv (
          key TEXT PRIMARY KEY,
          value JSONB NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);

      // Seed 3 admin accounts idempotently (never overwrites user-reset passwords)
      for (const u of SEED_ADMIN_USERS) {
        const hash = hashPassword(u.password);
        await pool.query(
          `INSERT INTO admin_users (username, display_name, password_hash, role)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (username) DO NOTHING`,
          [u.username, u.displayName, hash, u.role]
        );
      }

      // Seed existing gallery/feedback/enquiries/etc. from disk JSON only when collection is empty
      if (seedDataDir && fs.existsSync(seedDataDir)) {
        const collections = [
          ['gallery', 'gallery.json'],
          ['feedback', 'feedback.json'],
          ['enquiries', 'enquiries.json'],
          ['sales', 'sales.json'],
          ['operations', 'operations.json'],
          ['employees', 'employees.json'],
          ['expenses', 'expenses.json'],
        ];
        for (const [col, file] of collections) {
          const fp = path.join(seedDataDir, file);
          if (!fs.existsSync(fp)) continue;
          const cntRes = await pool.query(`SELECT COUNT(*)::int AS cnt FROM app_records WHERE collection = $1`, [col]);
          if (cntRes.rows[0].cnt > 0) continue;
          try {
            const arr = JSON.parse(fs.readFileSync(fp, 'utf8'));
            if (Array.isArray(arr) && arr.length) {
              for (const item of arr) {
                if (!item || !item.id) continue;
                const ts = item.createdAt ? new Date(item.createdAt) : new Date();
                const validTs = Number.isNaN(ts.getTime()) ? new Date() : ts;
                await pool.query(
                  `INSERT INTO app_records (collection, id, payload, created_at)
                   VALUES ($1, $2, $3::jsonb, $4)
                   ON CONFLICT (collection, id) DO NOTHING`,
                  [col, String(item.id), JSON.stringify(item), validTs.toISOString()]
                );
              }
            }
          } catch {}
        }
        // Seed integrations config if missing
        const igFp = path.join(seedDataDir, 'integrations.json');
        if (fs.existsSync(igFp)) {
          const existing = await pool.query(`SELECT key FROM app_kv WHERE key = 'integrations'`);
          if (!existing.rows.length) {
            try {
              const obj = JSON.parse(fs.readFileSync(igFp, 'utf8'));
              await pool.query(`INSERT INTO app_kv (key, value) VALUES ('integrations', $1::jsonb) ON CONFLICT (key) DO NOTHING`, [JSON.stringify(obj)]);
            } catch {}
          }
        }
      }
      return true;
    })().catch((err) => {
      readyPromise = null;
      throw err;
    });
  }
  return readyPromise;
}

// ==================== GENERIC RECORD CRUD ====================
async function listRecords(collection) {
  const { rows } = await pool.query(
    `SELECT payload FROM app_records WHERE collection = $1 ORDER BY created_at DESC, id DESC`,
    [collection]
  );
  return rows.map((r) => r.payload);
}

async function getRecord(collection, id) {
  const { rows } = await pool.query(
    `SELECT payload FROM app_records WHERE collection = $1 AND id = $2 LIMIT 1`,
    [collection, String(id)]
  );
  return rows.length ? rows[0].payload : null;
}

async function putRecord(collection, id, payload) {
  const ts = payload.createdAt ? new Date(payload.createdAt) : new Date();
  const validTs = Number.isNaN(ts.getTime()) ? new Date() : ts;
  await pool.query(
    `INSERT INTO app_records (collection, id, payload, created_at)
     VALUES ($1, $2, $3::jsonb, $4)
     ON CONFLICT (collection, id)
     DO UPDATE SET payload = EXCLUDED.payload`,
    [collection, String(id), JSON.stringify(payload), validTs.toISOString()]
  );
  return payload;
}

async function deleteRecord(collection, id) {
  const { rows } = await pool.query(
    `DELETE FROM app_records WHERE collection = $1 AND id = $2 RETURNING payload`,
    [collection, String(id)]
  );
  return rows.length ? rows[0].payload : null;
}

async function getKv(key, fallback = null) {
  const { rows } = await pool.query(`SELECT value FROM app_kv WHERE key = $1 LIMIT 1`, [key]);
  return rows.length ? rows[0].value : fallback;
}

async function setKv(key, value) {
  await pool.query(
    `INSERT INTO app_kv (key, value, updated_at)
     VALUES ($1, $2::jsonb, NOW())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
    [key, JSON.stringify(value)]
  );
  return value;
}

// ==================== ADMIN USERS ====================
async function findAdminUser(username) {
  const { rows } = await pool.query(
    `SELECT username, display_name, password_hash, role, created_at, updated_at, last_login_at
     FROM admin_users WHERE LOWER(username) = LOWER($1) LIMIT 1`,
    [String(username || '').trim()]
  );
  return rows[0] || null;
}

async function listAdminUsers() {
  const { rows } = await pool.query(
    `SELECT username, display_name, role, created_at, updated_at, last_login_at
     FROM admin_users ORDER BY username ASC`
  );
  return rows;
}

async function updateAdminPassword(username, newPlain) {
  const hash = hashPassword(newPlain);
  const { rows } = await pool.query(
    `UPDATE admin_users SET password_hash = $1, updated_at = NOW()
     WHERE LOWER(username) = LOWER($2)
     RETURNING username, display_name, role, updated_at`,
    [hash, String(username || '').trim()]
  );
  return rows[0] || null;
}

async function touchAdminLogin(username) {
  await pool.query(
    `UPDATE admin_users SET last_login_at = NOW() WHERE username = $1`,
    [username]
  );
}

// ==================== AUDIT LOGS ====================
async function logAudit({ username, action, module, entityId = '', summary = '', ip = '' }) {
  if (!pool) return;
  try {
    await pool.query(
      `INSERT INTO admin_audit_logs (username, action, module, entity_id, summary, ip)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        String(username || 'unknown').slice(0, 60),
        String(action || '').slice(0, 40),
        String(module || '').slice(0, 40),
        String(entityId || '').slice(0, 80),
        String(summary || '').slice(0, 500),
        String(ip || '').slice(0, 64),
      ]
    );
  } catch (e) {
    console.error('Audit log error:', e.message);
  }
}

async function listAuditLogs({ username = '', module = '', limit = 200 } = {}) {
  const clauses = [];
  const params = [];
  if (username && username !== 'All') {
    params.push(username);
    clauses.push(`username = $${params.length}`);
  }
  if (module && module !== 'All') {
    params.push(module);
    clauses.push(`module = $${params.length}`);
  }
  const lim = Math.max(1, Math.min(500, Number(limit) || 200));
  params.push(lim);
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const { rows } = await pool.query(
    `SELECT id, username, action, module, entity_id, summary, ip, created_at
     FROM admin_audit_logs ${where}
     ORDER BY created_at DESC, id DESC
     LIMIT $${params.length}`,
    params
  );
  return rows;
}

module.exports = {
  isDbEnabled,
  ensureReady,
  listRecords,
  getRecord,
  putRecord,
  deleteRecord,
  getKv,
  setKv,
  hashPassword,
  verifyPassword,
  pwVersion,
  findAdminUser,
  listAdminUsers,
  updateAdminPassword,
  touchAdminLogin,
  logAudit,
  listAuditLogs,
};
