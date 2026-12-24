import fs from 'node:fs';
import path from 'node:path';
import { CASES_DIR } from './config.mjs';

const ID_RE = /^[a-zA-Z0-9_-]{8,80}$/;

function resolveCasesDir(dir) {
  return dir ? path.resolve(dir) : CASES_DIR;
}

function fileFor(id, dir) {
  if (!ID_RE.test(id)) throw new Error('Geçersiz vaka kimliği.');
  const base = resolveCasesDir(dir);
  const full = path.resolve(base, `${id}.json`);
  if (!full.startsWith(base + path.sep)) throw new Error('Geçersiz vaka kimliği.');
  return full;
}

function ensureDir(dir) {
  fs.mkdirSync(resolveCasesDir(dir), { recursive: true });
}

export function listCases(casesDir = CASES_DIR) {
  const dir = resolveCasesDir(casesDir);
  ensureDir(dir);
  const out = [];
  let files = [];
  try {
    files = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
  } catch {
    return out;
  }
  for (const f of files) {
    try {
      const c = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
      if (!c || !c.id) continue;
      const last = Array.isArray(c.entries) && c.entries.length ? c.entries[c.entries.length - 1] : null;
      out.push({
        id: c.id,
        title: c.title || 'İsimsiz vaka',
        createdAt: c.createdAt || null,
        updatedAt: c.updatedAt || c.createdAt || null,
        profile: c.profile || null,
        patientSummary: summarizePatient(c.patient),
        entryCount: Array.isArray(c.entries) ? c.entries.length : 0,
        acil: Boolean(last?.assessment?.acil_mudahale || last?.assessment?.aciliyet === 'acil'),
        aciliyet: last?.assessment?.aciliyet || null
      });
    } catch {
      /* bozuk dosyayı atla */
    }
  }
  out.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
  return out;
}

function summarizePatient(p = {}) {
  const parts = [];
  if (p.age !== '' && p.age !== undefined && p.age !== null) parts.push(`${p.age} yaş`);
  if (p.sex === 'female') parts.push('K');
  else if (p.sex === 'male') parts.push('E');
  const complaint = String(p.complaints || '').replace(/\s+/g, ' ').trim().slice(0, 70);
  return { age: p.age ?? null, sex: p.sex || '', line: [parts.join(' '), complaint].filter(Boolean).join(' · ') };
}

export function getCase(id, casesDir = CASES_DIR) {
  try {
    const c = JSON.parse(fs.readFileSync(fileFor(id, casesDir), 'utf8'));
    return c && c.id ? c : null;
  } catch {
    return null;
  }
}

export function saveCase(caseObj, casesDir = CASES_DIR) {
  if (!caseObj || typeof caseObj !== 'object') throw new Error('Geçersiz vaka verisi.');
  const id = String(caseObj.id || '');
  const dir = resolveCasesDir(casesDir);
  const file = fileFor(id, dir);
  ensureDir(dir);
  const now = new Date().toISOString();
  const clean = {
    ...caseObj,
    id,
    title: String(caseObj.title || 'İsimsiz vaka').slice(0, 140),
    createdAt: caseObj.createdAt || now,
    updatedAt: now
  };
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(clean), 'utf8');
  fs.renameSync(tmp, file);
  return clean;
}

export function deleteCase(id, casesDir = CASES_DIR) {
  try {
    fs.unlinkSync(fileFor(id, casesDir));
    return true;
  } catch {
    return false;
  }
}
