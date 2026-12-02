/**
 * API JSON do Budget Family.
 *
 * Todas as chamadas são POST com corpo JSON enviado como text/plain
 * (evita o preflight de CORS):
 *   { action: 'login', idToken: '...' }
 *   { action: '<ação>', session: '<token de sessão>', payload: {...} }
 *
 * Resposta: { ok: true, data: ... } ou { ok: false, error: 'mensagem', code: 'CODIGO' }
 * Códigos: AUTH (sessão inválida/expirada → refazer login), FORBIDDEN, BAD_REQUEST,
 *          NOT_FOUND, CONFIG, BUSY, ERROR.
 */

function doGet() {
  return json_({ ok: true, data: { app: 'budget-family', time: new Date().toISOString() } });
}

function doPost(e) {
  var req;
  try {
    req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch (err) {
    return json_({ ok: false, error: 'Requisição inválida', code: 'BAD_REQUEST' });
  }
  try {
    return json_({ ok: true, data: route_(req) });
  } catch (err) {
    var code = err.code || 'ERROR';
    if (code === 'ERROR') console.error(err && err.stack ? err.stack : err);
    return json_({ ok: false, error: err.message || String(err), code: code });
  }
}

// Ações que alteram dados: com payload.feed, a resposta já traz a lista atualizada.
var MUTATIONS = {
  saveExpense: true, deleteExpense: true, saveSettlement: true, deleteSettlement: true,
  saveRecurring: true, deleteRecurring: true, importExpenses: true,
  createGroup: true, renameGroup: true, deleteGroup: true
};

function route_(req) {
  var action = String(req.action || '');
  if (action === 'login') return login_(req.idToken);

  var user = requireSession_(req.session);
  var p = req.payload || {};
  var res = dispatch_(action, p, user);
  if (MUTATIONS[action] && p.feed && res) res.feed = getFeed_(p.feed, user);
  return res;
}

function dispatch_(action, p, user) {
  switch (action) {
    case 'logout':
      return logout_(req.session);
    case 'bootstrap':
      return bootstrap_(user);
    case 'getFeed':
      return getFeed_(p, user);
    case 'markSeen':
      return markSeen_(user);
    case 'getMonth':
      return getMonth_(p.month);
    case 'saveExpense':
      return withLock_(function () { return saveExpense_(p, user); });
    case 'deleteExpense':
      return withLock_(function () {
        deleteById_(SHEETS.DESPESAS, p.id);
        return { id: p.id, view: p.month ? getMonth_(p.month) : null };
      });
    case 'saveSettlement':
      return withLock_(function () { return saveSettlement_(p, user); });
    case 'deleteSettlement':
      return withLock_(function () {
        deleteById_(SHEETS.ACERTOS, p.id);
        return { id: p.id, view: p.month ? getMonth_(p.month) : null };
      });
    case 'listRecurring':
      return { list: listRecurring_() };
    case 'saveRecurring':
      return withLock_(function () { return saveRecurring_(p, user); });
    case 'deleteRecurring':
      return withLock_(function () { return deleteRecurring_(p); });
    case 'importPreview':
      return importPreview_(p);
    case 'importExpenses':
      return withLock_(function () { return importExpenses_(p, user); });
    case 'readReceipt':
      return readReceipt_(p);
    case 'createGroup':
      return withLock_(function () { return createGroup_(p); });
    case 'renameGroup':
      return withLock_(function () { return renameGroup_(p); });
    case 'deleteGroup':
      return withLock_(function () { return deleteGroup_(p); });
    default:
      throw apiError_('Ação desconhecida: ' + action, 'BAD_REQUEST');
  }
}

/** Dados iniciais para o app: quem sou eu, nomes, moeda, categorias. */
function bootstrap_(user) {
  var cfg = getConfig_();
  return {
    me: { key: user.person, email: user.email, nome: cfg['nome_' + user.person] || user.person },
    people: peopleInfo_(cfg),
    moeda_padrao: cfg.moeda_padrao || 'CAD',
    categorias: listCategories_()
  };
}

function listCategories_() {
  return readAll_(SHEETS.CATEGORIAS)
    .filter(function (c) { return String(c.ativa).toUpperCase() !== 'FALSE' && c.nome; })
    .sort(function (a, b) { return (Number(a.ordem) || 0) - (Number(b.ordem) || 0); })
    .map(function (c) { return { id: c.id, nome: c.nome, icone: c.icone || '' }; });
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function apiError_(message, code) {
  var err = new Error(message);
  err.code = code || 'ERROR';
  return err;
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) throw apiError_('Servidor ocupado, tente de novo.', 'BUSY');
  try {
    return fn();
  } finally {
    SpreadsheetApp.flush();
    lock.releaseLock();
  }
}
