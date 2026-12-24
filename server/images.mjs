// KlinikRehber — yüklenen tetkik/görüntüleme fotoğraflarını doğrular ve normalize eder.
// Beklenen biçim: data:image/(jpeg|png|webp);base64,... (istemcide yeniden boyutlandırılıp JPEG'e çevrilir).

const DATA_URL_RE = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/;
export const MAX_IMAGES = 4;
export const MAX_IMAGE_BYTES = 1_800_000;

function cleanName(name, index, mime) {
  const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
  const raw = String(name || '').replace(/[^\p{L}\p{N}._ -]/gu, '').trim().slice(0, 90);
  return raw || `foto-${index + 1}.${ext}`;
}

export function sanitizeImages(raw, { maxCount = MAX_IMAGES, maxBytes = MAX_IMAGE_BYTES } = {}) {
  if (raw === null || raw === undefined || raw === '') return [];
  if (!Array.isArray(raw)) throw new Error('Fotoğraf verisi dizi olarak gönderilmeli.');
  const out = [];
  for (const item of raw) {
    if (out.length >= maxCount) break;
    const value = typeof item === 'string' ? item : item?.dataUrl;
    if (typeof value !== 'string') throw new Error('Geçersiz fotoğraf verisi.');
    const m = value.match(DATA_URL_RE);
    if (!m) throw new Error('Yalnızca JPEG, PNG veya WebP fotoğraflar yüklenebilir.');
    const mime = m[1] === 'image/jpg' ? 'image/jpeg' : m[1];
    const base64 = m[2].replace(/\s+/g, '');
    const bytes = Math.floor((base64.length * 3) / 4);
    if (bytes < 64) throw new Error('Fotoğraf boş veya okunamıyor.');
    if (bytes > maxBytes) throw new Error(`Fotoğraf çok büyük (en fazla ${Math.round(maxBytes / 1_000_000 * 10) / 10} MB).`);
    out.push({
      name: cleanName(item?.name, out.length, mime),
      mime,
      dataUrl: `data:${mime};base64,${base64}`,
      bytes
    });
  }
  return out;
}

export function imagePartsForPrompt(images = []) {
  return (Array.isArray(images) ? images : []).map((img) => ({
    dataUrl: img.dataUrl,
    mime: img.mime,
    name: img.name || 'foto'
  }));
}
