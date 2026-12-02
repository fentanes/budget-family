/**
 * Autenticação.
 *
 * 1. O app faz login com Google Identity Services e manda o ID token (JWT).
 * 2. Validamos o token no endpoint tokeninfo do Google: assinatura, expiração,
 *    audience (= nosso Client ID), emissor e e-mail verificado.
 * 3. O e-mail precisa ser email_rafael ou email_esposa da aba Config.
 * 4. Emitimos um token de sessão próprio (aleatório, 60 dias), guardado com hash
 *    nas Script Properties. Assim o iPhone não precisa refazer login com Google
 *    a cada hora (o ID token do Google expira em 1h).
 *
 * Remover um e-mail da aba Config revoga as sessões dele na próxima chamada.
 */

function login_(idToken) {
  if (!idToken) throw apiError_('Token do Google ausente.', 'AUTH');
  var cfg = getConfig_();
  var clientId = cfg.google_client_id;
  if (!clientId) throw apiError_('Preencha google_client_id na aba Config.', 'CONFIG');

  var res = UrlFetchApp.fetch(
    'https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(idToken),
    { muteHttpExceptions: true }
  );
  if (res.getResponseCode() !== 200) throw apiError_('Token do Google inválido.', 'AUTH');
  var info = JSON.parse(res.getContentText());

  if (info.aud !== clientId) throw apiError_('Token emitido para outro app.', 'AUTH');
  if (info.iss !== 'accounts.google.com' && info.iss !== 'https://accounts.google.com') {
    throw apiError_('Emissor do token inválido.', 'AUTH');
  }
  if (String(info.email_verified) !== 'true') throw apiError_('E-mail não verificado.', 'AUTH');
  if (Number(info.exp) * 1000 < Date.now()) throw apiError_('Token expirado.', 'AUTH');

  var email = String(info.email).toLowerCase();
  var person = personByEmail_(email, cfg);
  if (!person) throw apiError_('O e-mail ' + email + ' não está autorizado.', 'FORBIDDEN');

  var token = randomToken_();
  var exp = Date.now() + SESSION_DAYS * 24 * 3600 * 1000;
  var props = PropertiesService.getScriptProperties();
  purgeExpiredSessions_(props);
  props.setProperty(SESSION_PREFIX + sha256Hex_(token), JSON.stringify({ email: email, person: person, exp: exp }));

  var user = { email: email, person: person };
  var boot = bootstrap_(user);
  boot.session = token;
  boot.exp = exp;
  return boot;
}

/** Retorna { email, person } ou lança AUTH. */
function requireSession_(token) {
  if (!token || typeof token !== 'string') throw apiError_('Faça login.', 'AUTH');
  var key = SESSION_PREFIX + sha256Hex_(token);
  var props = PropertiesService.getScriptProperties();
  var raw = props.getProperty(key);
  if (!raw) throw apiError_('Sessão expirada. Faça login de novo.', 'AUTH');
  var s = JSON.parse(raw);
  if (s.exp < Date.now()) {
    props.deleteProperty(key);
    throw apiError_('Sessão expirada. Faça login de novo.', 'AUTH');
  }
  // Revalida a whitelist a cada chamada.
  if (personByEmail_(s.email, getConfig_()) !== s.person) {
    props.deleteProperty(key);
    throw apiError_('Acesso revogado.', 'AUTH');
  }
  return { email: s.email, person: s.person };
}

function logout_(token) {
  if (token) PropertiesService.getScriptProperties().deleteProperty(SESSION_PREFIX + sha256Hex_(token));
  return { ok: true };
}

function purgeExpiredSessions_(props) {
  var all = props.getProperties();
  var now = Date.now();
  Object.keys(all).forEach(function (k) {
    if (k.indexOf(SESSION_PREFIX) !== 0) return;
    try {
      if (JSON.parse(all[k]).exp < now) props.deleteProperty(k);
    } catch (e) {
      props.deleteProperty(k);
    }
  });
}

/** Encerra todas as sessões (rode no editor se perder um celular). */
function revokeAllSessions() {
  var props = PropertiesService.getScriptProperties();
  var all = props.getProperties();
  Object.keys(all).forEach(function (k) {
    if (k.indexOf(SESSION_PREFIX) === 0) props.deleteProperty(k);
  });
  console.log('Todas as sessões foram encerradas.');
}

function randomToken_() {
  // Utilities.getUuid() usa um gerador criptograficamente seguro.
  return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
}

function sha256Hex_(s) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8);
  return bytes.map(function (b) { return ((b + 256) % 256).toString(16).padStart(2, '0'); }).join('');
}
