const fs = require('fs');
const path = require('path');

const DEFAULT_SHEET_ID = '19CvC_ZHYGgEu1vRv_j28BAIcQcMKXEM66VysGr35iOE';
const DEFAULT_DRIVE_FOLDER_ID = '1w_7Wg62kmpL7kgEEGe539TD82geAT6-7';

function getIntegrationsConfig(dbPath) {
  let saved = {};
  try {
    if (fs.existsSync(dbPath)) {
      saved = JSON.parse(fs.readFileSync(dbPath, 'utf8'));
    }
  } catch {}
  return {
    sheetId: saved.sheetId || DEFAULT_SHEET_ID,
    driveFolderId: saved.driveFolderId || DEFAULT_DRIVE_FOLDER_ID,
    appsScriptUrl: (saved.appsScriptUrl || process.env.GOOGLE_APPS_SCRIPT_URL || '').trim(),
    lastSyncAt: saved.lastSyncAt || null,
    lastSyncError: saved.lastSyncError || null,
  };
}

function saveIntegrationsConfig(dbPath, updates) {
  const cur = getIntegrationsConfig(dbPath);
  const next = {
    sheetId: (updates.sheetId || cur.sheetId || DEFAULT_SHEET_ID).trim(),
    driveFolderId: (updates.driveFolderId || cur.driveFolderId || DEFAULT_DRIVE_FOLDER_ID).trim(),
    appsScriptUrl:
      typeof updates.appsScriptUrl === 'string' ? updates.appsScriptUrl.trim() : cur.appsScriptUrl,
    lastSyncAt: updates.lastSyncAt !== undefined ? updates.lastSyncAt : cur.lastSyncAt,
    lastSyncError: updates.lastSyncError !== undefined ? updates.lastSyncError : cur.lastSyncError,
  };
  fs.writeFileSync(dbPath, JSON.stringify(next, null, 2));
  return next;
}

function guessMime(filePath) {
  const ext = path.extname(filePath || '').toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.pdf') return 'application/pdf';
  return 'image/jpeg';
}

async function syncToGoogle(dbPath, payload) {
  const cfg = getIntegrationsConfig(dbPath);
  if (!cfg.appsScriptUrl) {
    return { synced: false, skipped: true, reason: 'Google Apps Script URL not set yet' };
  }

  let filePayload = null;
  if (payload.filePath && fs.existsSync(payload.filePath)) {
    const stat = fs.statSync(payload.filePath);
    if (stat.size <= 15 * 1024 * 1024) {
      filePayload = {
        name: payload.fileName || path.basename(payload.filePath),
        mimeType: payload.mimeType || guessMime(payload.filePath),
        base64: fs.readFileSync(payload.filePath).toString('base64'),
        subfolder: payload.subfolder || 'General',
      };
    }
  }

  const body = {
    action: payload.action || 'append',
    sheetId: cfg.sheetId,
    driveFolderId: cfg.driveFolderId,
    sheetName: payload.sheetName,
    headers: payload.headers,
    row: payload.row,
    file: filePayload,
  };

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 30000);
  try {
    const res = await fetch(cfg.appsScriptUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      redirect: 'follow',
      signal: ctrl.signal,
    });
    const text = await res.text();
    let parsed = {};
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new Error(`Unexpected response from Apps Script (status ${res.status})`);
    }
    if (!res.ok || parsed.ok === false) {
      throw new Error(parsed.error || `Apps Script error (${res.status})`);
    }
    saveIntegrationsConfig(dbPath, {
      lastSyncAt: new Date().toISOString(),
      lastSyncError: null,
    });
    return { synced: true, driveUrl: parsed.driveUrl || null };
  } catch (err) {
    const msg = err?.message || 'Google sync failed';
    saveIntegrationsConfig(dbPath, { lastSyncError: msg });
    return { synced: false, error: msg };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = {
  DEFAULT_SHEET_ID,
  DEFAULT_DRIVE_FOLDER_ID,
  getIntegrationsConfig,
  saveIntegrationsConfig,
  syncToGoogle,
};
