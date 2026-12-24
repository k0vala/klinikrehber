// KlinikRehber — çok kullanıcılı hesap, oturum ve parola yönetimi.
// Bağımlılık yoktur: scrypt parola özeti, rastgele oturum jetonu (disk üzerinde yalnızca SHA-256'sı).

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { AUTH_DIR, USERS_FILE, SESSIONS_FILE, USER_DATA_DIR } from './paths.mjs';

const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 gün
export const SESSION_COOKIE = 'kr_session';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const USER_ID_RE = /^[a-f0-9]{16,40}$/;

function ensureAuthDirs() {
  fs.mkdirSync(AUTH_DIR, { recursive: true });
  fs.mkdirSync(USER_DATA_DIR, { recursive: true });
}

function readJsonFile(file, fallback) {
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function writeJsonFile(file, obj) {
  ensureAuthDirs();
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmp, file);
  try { fs.chmodSync(file, 0o600); } catch { /* yoksay */ }
}

function loadUsers() {
  const raw = readJsonFile(USERS_FILE, { users: [] });
  return Array.isArray(raw.users) ? raw.users : [];
}

function saveUsers(users) {
  writeJsonFile(USERS_FILE, { users });
}

function loadSessions() {
  const raw = readJsonFile(SESSIONS_FILE, { sessions: {} });
  return raw.sessions && typeof raw.sessions === 'object' ? raw.sessions : {};
}

function saveSessions(sessions) {
  const now = Date.now();
  for (const [hash, data] of Object.entries(sessions)) {
    if (!data || Number(data.expiresAt) <= now) delete sessions[hash];
  }
  writeJsonFile(SESSIONS_FILE, { sessions });
}

export function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

export function publicUser(user) {
  if (!user) return null;
  return { id: user.id, email: user.email, name: user.name || '', createdAt: user.createdAt || null };
}

export function validateUserId(userId) {
  if (!USER_ID_RE.test(String(userId || ''))) throw new Error('Geçersiz kullanıcı kimliği.');
  return userId;
}

export function userDirFor(userId) {
  validateUserId(userId);
  return path.join(USER_DATA_DIR, userId);
}

export function userCasesDir(userId) {
  return path.join(userDirFor(userId), 'cases');
}

function hashPassword(password, salt) {
  return crypto.scryptSync(String(password), salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }).toString('hex');
}

function passwordMatches(password, user) {
  try {
    const expected = Buffer.from(user.passwordHash, 'hex');
    const actual = Buffer.from(hashPassword(password, user.passwordSalt), 'hex');
    return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

export function getAuthPolicy() {
  const registrationOpen = process.env.KLINIK_ALLOW_REGISTRATION !== '0';
  const inviteCode = String(process.env.KLINIK_INVITE_CODE || '');
  const maxUsers = Number.parseInt(process.env.KLINIK_MAX_USERS || '0', 10) || 0;
  return { registrationOpen, inviteRequired: Boolean(inviteCode), inviteCode, maxUsers };
}

export function createUser({ email, password, name = '', inviteCode = '', acceptTerms = false }) {
  const policy = getAuthPolicy();
  if (!policy.registrationOpen) throw Object.assign(new Error('Yeni kayıtlar şu anda kapalı.'), { status: 403 });
  if (acceptTerms !== true) throw Object.assign(new Error('Kullanım koşullarını ve gizlilik metnini kabul etmelisiniz.'), { status: 400 });
  const cleanEmail = normalizeEmail(email);
  if (!EMAIL_RE.test(cleanEmail) || cleanEmail.length > 254) throw Object.assign(new Error('Geçerli bir e-posta adresi girin.'), { status: 400 });
  const pw = String(password || '');
  if (pw.length < 8 || pw.length > 200) throw Object.assign(new Error('Şifre en az 8, en fazla 200 karakter olmalıdır.'), { status: 400 });
  const cleanName = String(name || '').trim().slice(0, 80);
  if (policy.inviteRequired) {
    const given = Buffer.from(String(inviteCode || ''));
    const expected = Buffer.from(policy.inviteCode);
    const ok = given.length === expected.length && crypto.timingSafeEqual(given, expected);
    if (!ok) throw Object.assign(new Error('Davet kodu geçersiz.'), { status: 403 });
  }
  const users = loadUsers();
  if (policy.maxUsers > 0 && users.length >= policy.maxUsers) throw Object.assign(new Error('Kullanıcı kontenjanı doldu.'), { status: 403 });
  if (users.some((u) => normalizeEmail(u.email) === cleanEmail)) throw Object.assign(new Error('Bu e-posta adresiyle kayıtlı bir hesap var.'), { status: 409 });
  const salt = crypto.randomBytes(16).toString('hex');
  const user = {
    id: crypto.randomBytes(12).toString('hex'),
    email: cleanEmail,
    name: cleanName,
    passwordSalt: salt,
    passwordHash: hashPassword(pw, salt),
    createdAt: new Date().toISOString()
  };
  users.push(user);
  saveUsers(users);
  fs.mkdirSync(userCasesDir(user.id), { recursive: true });
  return publicUser(user);
}

export function authenticateUser({ email, password }) {
  const cleanEmail = normalizeEmail(email);
  const user = loadUsers().find((u) => normalizeEmail(u.email) === cleanEmail);
  // Kullanıcı yoksa da benzer süre harcayarak zamanlama farkını azalt
  const ok = user ? passwordMatches(password, user) : passwordMatches(password || 'x', { passwordHash: '00'.repeat(64), passwordSalt: '00'.repeat(16) });
  if (!user || !ok) throw Object.assign(new Error('E-posta veya şifre hatalı.'), { status: 401 });
  return publicUser(user);
}

export function verifyUserPassword(userId, password) {
  const user = loadUsers().find((u) => u.id === userId);
  if (!user || !passwordMatches(password, user)) throw Object.assign(new Error('Şifre hatalı.'), { status: 401 });
  return publicUser(user);
}

export function createSession(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const sessions = loadSessions();
  const now = Date.now();
  sessions[hashToken(token)] = { userId, createdAt: now, expiresAt: now + SESSION_TTL_MS };
  saveSessions(sessions);
  return { token, maxAgeSec: Math.floor(SESSION_TTL_MS / 1000) };
}

export function getSessionUser(token) {
  if (!token) return null;
  const sessions = loadSessions();
  const key = hashToken(token);
  const session = sessions[key];
  if (!session) return null;
  if (Number(session.expiresAt) <= Date.now()) {
    delete sessions[key];
    saveSessions(sessions);
    return null;
  }
  const user = loadUsers().find((u) => u.id === session.userId);
  return user ? publicUser(user) : null;
}

export function destroySession(token) {
  if (!token) return;
  const sessions = loadSessions();
  const key = hashToken(token);
  if (sessions[key]) {
    delete sessions[key];
    saveSessions(sessions);
  }
}

export function deleteUserAccount(userId, password) {
  verifyUserPassword(userId, password);
  const users = loadUsers();
  const idx = users.findIndex((u) => u.id === userId);
  if (idx < 0) throw Object.assign(new Error('Hesap bulunamadı.'), { status: 404 });
  users.splice(idx, 1);
  saveUsers(users);
  const sessions = loadSessions();
  for (const [hash, data] of Object.entries(sessions)) {
    if (data?.userId === userId) delete sessions[hash];
  }
  saveSessions(sessions);
  try { fs.rmSync(userDirFor(userId), { recursive: true, force: true }); } catch { /* yoksay */ }
}

// --- Çerez yardımcıları ------------------------------------

export function parseCookieHeader(header) {
  const out = {};
  for (const part of String(header || '').split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const key = part.slice(0, i).trim();
    const val = part.slice(i + 1).trim();
    if (key) {
      try { out[key] = decodeURIComponent(val); } catch { out[key] = val; }
    }
  }
  return out;
}

export function sessionTokenFromRequest(req) {
  return parseCookieHeader(req.headers.cookie)[SESSION_COOKIE] || '';
}

export function sessionCookie(token, { secure = true, maxAgeSec = Math.floor(SESSION_TTL_MS / 1000) } = {}) {
  const parts = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSec}`
  ];
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

export function clearSessionCookie({ secure = true } = {}) {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure ? '; Secure' : ''}`;
}
