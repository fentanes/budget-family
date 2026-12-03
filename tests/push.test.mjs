// Confere a assinatura VAPID (ES256) feita em JavaScript puro no Apps Script (Push.js)
// usando o crypto do Node como referência.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash, randomUUID, createPublicKey, verify } from 'node:crypto';
import vm from 'node:vm';

const props = new Map();
const toSigned = (buf) => [...buf].map((b) => (b > 127 ? b - 256 : b));
const Utilities = {
  getUuid: () => randomUUID(),
  DigestAlgorithm: { SHA_256: 'sha256' },
  Charset: { UTF_8: 'utf8' },
  computeDigest: (alg, s) => toSigned(createHash('sha256').update(String(s), 'utf8').digest()),
  base64EncodeWebSafe: (x) => (typeof x === 'string' ? Buffer.from(x, 'utf8') : Buffer.from(x.map((b) => (b + 256) % 256))).toString('base64url') + '=='
};
const PropertiesService = {
  getScriptProperties: () => ({
    getProperty: (k) => (props.has(k) ? props.get(k) : null),
    setProperty: (k, v) => props.set(k, String(v)),
    deleteProperty: (k) => props.delete(k)
  })
};
const gas = vm.createContext({ console, Utilities, PropertiesService, BigInt });
vm.runInContext(readFileSync(new URL('../apps-script/Push.js', import.meta.url), 'utf8'), gas, { filename: 'Push.js' });

const b64 = (s) => Buffer.from(s, 'base64url');

test('chave pública VAPID: ponto válido de 65 bytes na curva P-256', () => {
  const pub = gas.pushKey_().key;
  const raw = b64(pub);
  assert.equal(raw.length, 65);
  assert.equal(raw[0], 4);
  // O Node só aceita a chave se o ponto estiver na curva.
  const key = createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: raw.subarray(1, 33).toString('base64url'), y: raw.subarray(33).toString('base64url') }, format: 'jwk' });
  assert.equal(key.asymmetricKeyDetails.namedCurve, 'prime256v1');
  assert.equal(gas.pushKey_().key, pub, 'a chave fica guardada e não muda');
});

test('JWT VAPID assinado com ES256 é aceito pelo crypto do Node', () => {
  const raw = b64(gas.pushKey_().key);
  const key = createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: raw.subarray(1, 33).toString('base64url'), y: raw.subarray(33).toString('base64url') }, format: 'jwk' });
  for (let i = 0; i < 5; i++) {
    const jwt = gas.vapidJwt_('https://web.push.apple.com/QGuQyavXutnMH', gas.vapidKeys_());
    const [h, p, s] = jwt.split('.');
    assert.deepEqual(JSON.parse(b64(h)), { typ: 'JWT', alg: 'ES256' });
    const claims = JSON.parse(b64(p));
    assert.equal(claims.aud, 'https://web.push.apple.com');
    assert.ok(claims.exp > Date.now() / 1000 && claims.exp <= Date.now() / 1000 + 24 * 3600);
    const sig = b64(s);
    assert.equal(sig.length, 64);
    assert.ok(verify('sha256', Buffer.from(`${h}.${p}`), { key, dsaEncoding: 'ieee-p1363' }, sig), 'assinatura válida');
  }
});

test('texto do aviso em português e inglês', () => {
  const cfg = { moeda_padrao: 'CAD' };
  assert.equal(gas.fmtMoney_(1234.5, 'CAD', 'pt', cfg), '$1.234,50');
  assert.equal(gas.fmtMoney_(1234.5, 'CAD', 'en', cfg), '$1,234.50');
  assert.equal(gas.fmtMoney_(10, 'BRL', 'pt', cfg), 'BRL 10,00');
});
