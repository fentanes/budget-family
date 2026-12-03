/**
 * Avisos no iPhone (Web Push) quando a outra pessoa lança algo.
 *
 * Como funciona:
 * 1. O app (instalado na Tela de Início) pede permissão e assina o push com a chave
 *    pública VAPID deste servidor (pushKey). A assinatura é guardada por pessoa (savePush).
 * 2. Quando alguém salva uma despesa ou acerto, notifyOther_ guarda o texto do aviso na
 *    "caixa" da outra pessoa e manda um push SEM conteúdo para os aparelhos dela.
 * 3. O service worker acorda, busca a caixa (pushInbox, com a sessão do app) e mostra o aviso.
 *
 * Push sem conteúdo dispensa a criptografia do corpo (AES-GCM, que o Apps Script não tem).
 * Só a assinatura VAPID (ES256 = ECDSA P-256 + SHA-256) é necessária; ela é feita aqui
 * em JavaScript puro com BigInt. tests/push.test.mjs confere com o crypto do Node.
 */

var PUSH_MAX_DEVICES = 5;
var PUSH_INBOX_MAX = 10;
var PUSH_CONTACT = 'mailto:rafaelfentanes@gmail.com';

/* ---------- curva P-256 ---------- */
// Constantes BigInt: o editor do Apps Script não aceita literais como B0, então usamos BigInt(0).
var B0 = BigInt(0), B1 = BigInt(1), B2 = BigInt(2), B3 = BigInt(3), B4 = BigInt(4), B8 = BigInt(8), B255 = BigInt(255);


var P256_ = {
  p: BigInt('0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff'),
  n: BigInt('0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551'),
  gx: BigInt('0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296'),
  gy: BigInt('0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5')
};

function mod_(a, m) { var r = a % m; return r < B0 ? r + m : r; }

function modPow_(b, e, m) {
  var r = B1;
  b = mod_(b, m);
  while (e > B0) {
    if (e & B1) r = (r * b) % m;
    b = (b * b) % m;
    e >>= B1;
  }
  return r;
}

function modInv_(a, m) { return modPow_(mod_(a, m), m - B2, m); } // m é primo

// Pontos em coordenadas jacobianas [X, Y, Z]; Z = 0 é o ponto no infinito.
function ecDouble_(P) {
  var p = P256_.p;
  var X = P[0], Y = P[1], Z = P[2];
  if (Z === B0 || Y === B0) return [B0, B1, B0];
  var delta = (Z * Z) % p;
  var gamma = (Y * Y) % p;
  var beta = (X * gamma) % p;
  var alpha = (B3 * mod_(X - delta, p) * ((X + delta) % p)) % p;
  var X3 = mod_(alpha * alpha - B8 * beta, p);
  var Z3 = mod_((Y + Z) * (Y + Z) - gamma - delta, p);
  var Y3 = mod_(alpha * mod_(B4 * beta - X3, p) - B8 * gamma * gamma, p);
  return [X3, Y3, Z3];
}

function ecAdd_(P, Q) {
  var p = P256_.p;
  if (P[2] === B0) return Q;
  if (Q[2] === B0) return P;
  var Z1Z1 = (P[2] * P[2]) % p;
  var Z2Z2 = (Q[2] * Q[2]) % p;
  var U1 = (P[0] * Z2Z2) % p;
  var U2 = (Q[0] * Z1Z1) % p;
  var S1 = (P[1] * Q[2] * Z2Z2) % p;
  var S2 = (Q[1] * P[2] * Z1Z1) % p;
  if (U1 === U2) return S1 === S2 ? ecDouble_(P) : [B0, B1, B0];
  var H = mod_(U2 - U1, p);
  var R = mod_(S2 - S1, p);
  var H2 = (H * H) % p;
  var H3 = (H2 * H) % p;
  var U1H2 = (U1 * H2) % p;
  var X3 = mod_(R * R - H3 - B2 * U1H2, p);
  var Y3 = mod_(R * mod_(U1H2 - X3, p) - S1 * H3, p);
  var Z3 = (H * P[2] * Q[2]) % p;
  return [X3, Y3, Z3];
}

function ecMul_(k) {
  var R = [B0, B1, B0];
  var Q = [P256_.gx, P256_.gy, B1];
  while (k > B0) {
    if (k & B1) R = ecAdd_(R, Q);
    Q = ecDouble_(Q);
    k >>= B1;
  }
  return R;
}

function ecAffine_(P) {
  var p = P256_.p;
  var zi = modInv_(P[2], p);
  var zi2 = (zi * zi) % p;
  return [(P[0] * zi2) % p, (P[1] * zi2 * zi) % p];
}

/* ---------- bytes ---------- */

function bigToBytes_(x, len) {
  var out = [];
  for (var i = 0; i < len; i++) { out.unshift(Number(x & B255)); x >>= B8; }
  return out;
}

function bytesToBig_(bytes) {
  var x = B0;
  for (var i = 0; i < bytes.length; i++) x = (x << B8) + BigInt((bytes[i] + 256) % 256);
  return x;
}

function b64url_(bytes) {
  return Utilities.base64EncodeWebSafe(bytes.map(function (b) { return b > 127 ? b - 256 : b; })).replace(/=+$/, '');
}

function b64urlText_(s) {
  return Utilities.base64EncodeWebSafe(s, Utilities.Charset.UTF_8).replace(/=+$/, '');
}

/** 32 bytes aleatórios (Utilities.getUuid usa gerador seguro) → inteiro em [1, n-1]. */
function randomScalar_() {
  var seed = Utilities.getUuid() + Utilities.getUuid() + Utilities.getUuid() + Utilities.getUuid() + Date.now();
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, seed, Utilities.Charset.UTF_8);
  return mod_(bytesToBig_(bytes), P256_.n - B1) + B1;
}

/** Assinatura ECDSA P-256/SHA-256 da mensagem (texto). Devolve 64 bytes r||s. */
function es256Sign_(message, d) {
  var n = P256_.n;
  var e = bytesToBig_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, message, Utilities.Charset.UTF_8));
  for (;;) {
    var k = randomScalar_();
    var r = mod_(ecAffine_(ecMul_(k))[0], n);
    if (r === B0) continue;
    var s = mod_(modInv_(k, n) * (e + r * d), n);
    if (s === B0) continue;
    if (s > n / B2) s = n - s; // forma "low-S"
    return bigToBytes_(r, 32).concat(bigToBytes_(s, 32));
  }
}

/* ---------- chaves VAPID (geradas uma vez e guardadas nas propriedades do script) ---------- */

function vapidKeys_() {
  var props = PropertiesService.getScriptProperties();
  var d = props.getProperty('vapid_d');
  var pub = props.getProperty('vapid_pub');
  if (d && pub) return { d: BigInt('0x' + d), pub: pub };
  var priv = randomScalar_();
  var Q = ecAffine_(ecMul_(priv));
  pub = b64url_([4].concat(bigToBytes_(Q[0], 32), bigToBytes_(Q[1], 32)));
  props.setProperty('vapid_d', priv.toString(16));
  props.setProperty('vapid_pub', pub);
  return { d: priv, pub: pub };
}

function vapidJwt_(endpoint, keys) {
  var aud = endpoint.match(/^https:\/\/[^/]+/)[0];
  var head = b64urlText_(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
  var body = b64urlText_(JSON.stringify({ aud: aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: PUSH_CONTACT }));
  var input = head + '.' + body;
  return input + '.' + b64url_(es256Sign_(input, keys.d));
}

/* ---------- ações da API ---------- */

function pushKey_() {
  return { key: vapidKeys_().pub };
}

function pushDevices_(person) {
  try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('push_' + person) || '[]'); } catch (e) { return []; }
}

function savePush_(p, user) {
  var sub = p.subscription || {};
  var endpoint = String(sub.endpoint || '');
  if (!/^https:\/\//.test(endpoint) || endpoint.length > 1000) throw apiError_('Assinatura de push inválida.', 'BAD_REQUEST');
  var list = pushDevices_(user.person).filter(function (x) { return x.endpoint !== endpoint; });
  list.push({ endpoint: endpoint, lang: p.lang === 'en' ? 'en' : 'pt', criado: new Date().toISOString() });
  while (list.length > PUSH_MAX_DEVICES) list.shift();
  PropertiesService.getScriptProperties().setProperty('push_' + user.person, JSON.stringify(list));
  return { ok: true, devices: list.length };
}

function deletePush_(p, user) {
  var endpoint = String((p.subscription && p.subscription.endpoint) || p.endpoint || '');
  var list = pushDevices_(user.person).filter(function (x) { return x.endpoint !== endpoint; });
  PropertiesService.getScriptProperties().setProperty('push_' + user.person, JSON.stringify(list));
  return { ok: true, devices: list.length };
}

/** O service worker busca aqui o texto dos avisos pendentes (e a caixa é esvaziada). */
function pushInbox_(user) {
  var props = PropertiesService.getScriptProperties();
  var key = 'inbox_' + user.person;
  var items = [];
  try { items = JSON.parse(props.getProperty(key) || '[]'); } catch (e) { items = []; }
  props.deleteProperty(key);
  return { items: items };
}

/** Teste pelo app: manda um aviso para os próprios aparelhos. */
function testPush_(user) {
  inboxAdd_(user.person, {
    pt: { title: 'Budget Family', body: 'Avisos ligados ✓ Você vai saber quando houver lançamentos novos.' },
    en: { title: 'Budget Family', body: 'Notifications on ✓ You will know when there are new entries.' }
  });
  return { sent: sendPushTo_(user.person) };
}

/* ---------- envio ---------- */

function inboxAdd_(person, msg) {
  var props = PropertiesService.getScriptProperties();
  var key = 'inbox_' + person;
  var items = [];
  try { items = JSON.parse(props.getProperty(key) || '[]'); } catch (e) { items = []; }
  msg.quando = new Date().toISOString();
  items.push(msg);
  while (items.length > PUSH_INBOX_MAX) items.shift();
  props.setProperty(key, JSON.stringify(items));
}

/** Manda o push vazio para todos os aparelhos da pessoa. Remove assinaturas vencidas. */
function sendPushTo_(person) {
  var list = pushDevices_(person);
  if (!list.length) return 0;
  var keys = vapidKeys_();
  var keep = [];
  var sent = 0;
  list.forEach(function (dev) {
    try {
      var res = UrlFetchApp.fetch(dev.endpoint, {
        method: 'post',
        payload: '',
        headers: { TTL: '86400', Urgency: 'high', Authorization: 'vapid t=' + vapidJwt_(dev.endpoint, keys) + ', k=' + keys.pub },
        muteHttpExceptions: true
      });
      var code = res.getResponseCode();
      if (code === 404 || code === 410) return; // o aparelho cancelou: some da lista
      if (code >= 200 && code < 300) sent++;
      else console.warn('Push ' + code + ': ' + res.getContentText().slice(0, 200));
      keep.push(dev);
    } catch (err) {
      console.warn('Push falhou: ' + err);
      keep.push(dev);
    }
  });
  if (keep.length !== list.length) PropertiesService.getScriptProperties().setProperty('push_' + person, JSON.stringify(keep));
  return sent;
}

/**
 * Avisa a outra pessoa. kind: 'despesa' | 'acerto' | 'extrato'. Nunca derruba a ação principal.
 */
function notifyOther_(user, kind, x, isNew) {
  try {
    var other = user.person === 'rafael' ? 'esposa' : 'rafael';
    if (!pushDevices_(other).length) return;
    var cfg = getConfig_();
    var who = cfg['nome_' + user.person] || user.person;
    var msg;
    if (kind === 'despesa') {
      var owe = Number(x['parte_' + other]) || 0;
      var pt = fmtMoney_(x.valor, x.moeda, 'pt', cfg);
      var en = fmtMoney_(x.valor, x.moeda, 'en', cfg);
      var otherPaid = x.pago_por === other;
      var theirShare = Number(x['parte_' + user.person]) || 0;
      msg = {
        pt: {
          title: who + (isNew ? ' adicionou “' : ' alterou “') + x.descricao + '”',
          body: pt + (otherPaid ? (theirShare > 0 ? ' · ' + who + ' te deve ' + fmtMoney_(theirShare, x.moeda, 'pt', cfg) : '')
            : (owe > 0 ? ' · você deve ' + fmtMoney_(owe, x.moeda, 'pt', cfg) : ''))
        },
        en: {
          title: who + (isNew ? ' added “' : ' updated “') + x.descricao + '”',
          body: en + (otherPaid ? (theirShare > 0 ? ' · ' + who + ' owes you ' + fmtMoney_(theirShare, x.moeda, 'en', cfg) : '')
            : (owe > 0 ? ' · you owe ' + fmtMoney_(owe, x.moeda, 'en', cfg) : ''))
        }
      };
    } else if (kind === 'acerto') {
      var toMe = x.para === other;
      msg = {
        pt: { title: who + ' registrou um acerto', body: fmtMoney_(x.valor, x.moeda, 'pt', cfg) + (toMe ? ' · pago para você' : '') },
        en: { title: who + ' recorded a payment', body: fmtMoney_(x.valor, x.moeda, 'en', cfg) + (toMe ? ' · paid to you' : '') }
      };
    } else {
      msg = {
        pt: { title: who + ' importou ' + x.count + ' despesas', body: 'Do extrato do cartão. Toque para ver.' },
        en: { title: who + ' imported ' + x.count + ' expenses', body: 'From the card statement. Tap to see.' }
      };
    }
    msg.tipo = kind;
    msg.id = x.id || '';
    inboxAdd_(other, msg);
    sendPushTo_(other);
  } catch (err) {
    console.warn('Aviso não enviado: ' + err);
  }
}

function fmtMoney_(v, moeda, lang, cfg) {
  var n = Math.round(Number(v) * 100) / 100;
  var parts = Math.abs(n).toFixed(2).split('.');
  var thou = lang === 'en' ? ',' : '.';
  var dec = lang === 'en' ? '.' : ',';
  var int = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, thou);
  var sym = moeda === (cfg.moeda_padrao || 'CAD') ? '$' : moeda + ' ';
  return (n < 0 ? '-' : '') + sym + int + dec + parts[1];
}
