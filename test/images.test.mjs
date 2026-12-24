import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeImages, MAX_IMAGES } from '../server/images.mjs';
import { sanitizeRequest, UserError } from '../server/pipeline.mjs';

const TINY_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

test('fotoğraf doğrulama: yalnızca jpeg/png/webp, boyut ve adet sınırı', () => {
  const ok = sanitizeImages([{ name: 'lab-foto.png', dataUrl: TINY_PNG }, { name: 'ikinci.jpg', dataUrl: TINY_PNG.replace('image/png', 'image/jpeg') }]);
  assert.equal(ok.length, 2);
  assert.equal(ok[0].mime, 'image/png');
  assert.equal(ok[0].name, 'lab-foto.png');
  assert.ok(ok[0].dataUrl.startsWith('data:image/png;base64,'));
  assert.equal(sanitizeImages([]).length, 0);
  assert.throws(() => sanitizeImages([{ dataUrl: 'data:text/plain;base64,aGVsbG8=' }]), /JPEG, PNG veya WebP/);
  assert.throws(() => sanitizeImages([{ dataUrl: 'javascript:alert(1)' }]), /Geçersiz|JPEG, PNG/);
  assert.throws(() => sanitizeImages([{ dataUrl: TINY_PNG }], { maxBytes: 10 }), /çok büyük/);
  const many = Array.from({ length: 6 }, (_, i) => ({ name: `f${i}.png`, dataUrl: TINY_PNG }));
  assert.equal(sanitizeImages(many).length, MAX_IMAGES);
  assert.equal(sanitizeImages(many).length, 4);
});

test('takip isteği yalnızca fotoğrafla da kabul edilir; geçersiz fotoğraf reddedilir', () => {
  const req = sanitizeRequest({
    mode: 'followup',
    profile: { specialty: 'acil', setting: 'acil_servis' },
    patient: { complaints: 'ateş, öksürük' },
    followupText: '',
    images: [{ name: 'akciğer-grafisi.png', dataUrl: TINY_PNG }]
  });
  assert.equal(req.followupText, '');
  assert.equal(req.images.length, 1);
  assert.ok(req.images[0].bytes > 0);
  assert.throws(() => sanitizeRequest({
    mode: 'followup', profile: {}, patient: { complaints: 'x' }, followupText: ''
  }), UserError);
  assert.throws(() => sanitizeRequest({
    mode: 'followup', profile: {}, patient: { complaints: 'x' }, followupText: '', images: [{ dataUrl: 'data:image/svg+xml;base64,PHN2Zz4=' }]
  }), (err) => err instanceof UserError && /JPEG, PNG veya WebP/.test(err.message));
});
