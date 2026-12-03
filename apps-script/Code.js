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
 *          NOT_FOUND, NOT_OWNER (só o dono altera o lançamento), CONFIG, BUSY, ERROR.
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
  saveRecurring: true, deleteRecurring: true, importExpenses: true, importSplitwise: true,
  createGroup: true, renameGroup: true, deleteGroup: true, saveGroup: true, restore: true
};

function route_(req) {
  var action = String(req.action || '');
  if (action === 'login') return login_(req.idToken);
  if (action === 'logout') return logout_(req.session);

  var user = requireSession_(req.session);
  var p = req.payload || {};
  var res = MUTATIONS[action] && p.req_id
    ? idempotent_(p, user, function () { return dispatch_(action, p, user); })
    : dispatch_(action, p, user);
  if (MUTATIONS[action] && p.feed && res) res.feed = getFeed_(p.feed, user);
  return res;
}

function dispatch_(action, p, user) {
  switch (action) {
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
      return withLock_(function () { return deleteRecord_(SHEETS.DESPESAS, p.id, user); });
    case 'saveSettlement':
      return withLock_(function () { return saveSettlement_(p, user); });
    case 'deleteSettlement':
      return withLock_(function () { return deleteRecord_(SHEETS.ACERTOS, p.id, user); });
    case 'getHistory':
      return getHistory_(p);
    case 'listTrash':
      return listTrash_();
    case 'restore':
      return withLock_(function () { return restore_(p, user); });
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
    case 'importSplitwise':
      return withLock_(function () { return importSplitwise_(p, user); });
    case 'updateProfile':
      return withLock_(function () { return updateProfile_(p, user); });
    case 'pushKey':
      return pushKey_();
    case 'savePush':
      return withLock_(function () { return savePush_(p, user); });
    case 'deletePush':
      return withLock_(function () { return deletePush_(p, user); });
    case 'pushInbox':
      return withLock_(function () { return pushInbox_(user); });
    case 'testPush':
      return testPush_(user);
    case 'readReceipt':
      return readReceipt_(p);
    case 'createGroup':
      return withLock_(function () { return createGroup_(p); });
    case 'renameGroup':
      return withLock_(function () { return renameGroup_(p); });
    case 'deleteGroup':
      return withLock_(function () { return deleteGroup_(p, user); });
    case 'saveGroup':
      return withLock_(function () { return saveGroup_(p); });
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

/** Cada pessoa muda o próprio nome exibido (fica na aba Config, chave nome_<pessoa>). */
function updateProfile_(p, user) {
  var nome = optText_(p.nome, 40);
  if (!nome) throw apiError_('Informe um nome.', 'BAD_REQUEST');
  var sh = sheet_(SHEETS.CONFIG);
  var key = 'nome_' + user.person;
  var rows = sh.getDataRange().getValues();
  var row = -1;
  for (var i = 1; i < rows.length; i++) if (String(rows[i][0]).trim() === key) { row = i + 1; break; }
  if (row < 0) sh.appendRow([key, cellValue_('nome', nome), 'Nome exibido no app']);
  else sh.getRange(row, 2).setNumberFormat('@').setValue(cellValue_('nome', nome));
  configCache_ = null;
  return bootstrap_(user);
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
