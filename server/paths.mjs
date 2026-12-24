// KlinikRehber — veri ve proje yolları (tek kaynak).
// Testler ve dağıtım ortamları DATA_DIR'i KLINIK_DATA_DIR ile değiştirebilir.

import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const PROJECT_ROOT = path.resolve(__dirname, '..');
export const PUBLIC_DIR = path.join(PROJECT_ROOT, 'public');
export const SHARED_DIR = path.join(PROJECT_ROOT, 'shared');
export const DATA_DIR = process.env.KLINIK_DATA_DIR ? path.resolve(process.env.KLINIK_DATA_DIR) : path.join(PROJECT_ROOT, 'data');
export const CASES_DIR = path.join(DATA_DIR, 'cases');
export const CACHE_DIR = path.join(DATA_DIR, 'cache');
export const CONFIG_FILE = path.join(DATA_DIR, 'config.json');
export const AUTH_DIR = path.join(DATA_DIR, 'auth');
export const USERS_FILE = path.join(AUTH_DIR, 'users.json');
export const SESSIONS_FILE = path.join(AUTH_DIR, 'sessions.json');
export const USER_DATA_DIR = path.join(AUTH_DIR, 'users');
