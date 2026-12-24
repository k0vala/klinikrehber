// OpenCode Go (DeepSeek High) yerel oturum bilgisini okur.
// Token yalnızca istek anında bellek içinde kullanılır; uygulama verisine yazılmaz.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

let DatabaseSync = null;
try {
  ({ DatabaseSync } = await import('node:sqlite'));
} catch {
  DatabaseSync = null;
}

const DB_PATH = process.env.OPENCODE_DB || path.join(os.homedir(), '.local', 'share', 'opencode', 'opencode.db');
let cache = { at: 0, value: null };

export function readOpenCodeCredential() {
  if (Date.now() - cache.at < 5000) return cache.value;
  let result = null;
  try {
    if (DatabaseSync && fs.existsSync(DB_PATH)) {
      const db = new DatabaseSync(DB_PATH, { readOnly: true });
      try {
        const row = db
          .prepare("SELECT value FROM credential WHERE integration_id = 'opencode' AND active = 1 ORDER BY time_updated DESC LIMIT 1")
          .get();
        if (row?.value) {
          const v = JSON.parse(row.value);
          const token = v.access || v.access_token || v.token || '';
          const orgId = v.metadata?.orgID || v.metadata?.orgId || v.orgID || '';
          if (token) result = { token, orgId, expires: Number(v.expires) || 0 };
        }
      } finally {
        try { db.close(); } catch { /* yoksay */ }
      }
    }
  } catch {
    result = null;
  }
  cache = { at: Date.now(), value: result };
  return result;
}

export function getDeepSeekHighAuth(cfgKey = '') {
  const cred = readOpenCodeCredential();
  if (cfgKey) {
    return { token: cfgKey, orgId: process.env.OPENCODE_GO_ORG_ID || cred?.orgId || '' };
  }
  const envKey = process.env.OPENCODE_GO_API_KEY || '';
  if (envKey) {
    return { token: envKey, orgId: process.env.OPENCODE_GO_ORG_ID || cred?.orgId || '' };
  }
  if (cred?.token) return { token: cred.token, orgId: process.env.OPENCODE_GO_ORG_ID || cred.orgId || '' };
  return null;
}

export function hasDeepSeekHighAuth(cfgKey = '') {
  return Boolean(getDeepSeekHighAuth(cfgKey));
}

export function newOpenCodeSessionId() {
  return `ses_${crypto.randomBytes(16).toString('hex')}`;
}
