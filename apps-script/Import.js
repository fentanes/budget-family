/**
 * Importação do extrato do cartão (CSV).
 *
 * O CSV é lido e interpretado no próprio celular (docs/js/csv.js). O servidor:
 * - importPreview: diz quais transações já foram importadas (import_id) e sugere,
 *   pelo histórico, categoria e modo ("dividir" ou "meu") para cada estabelecimento;
 * - importExpenses: grava as transações confirmadas numa única escrita, ignorando
 *   as que já existem.
 *
 * import_id é um hash calculado no app a partir de data|descrição|valor|ocorrência.
 */

/** Mesma regra de docs/js/csv.js → merchantKey(). Mantenha as duas iguais. */
function merchantKey_(s) {
  var words = String(s || '').toUpperCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Z ]+/g, ' ')
    .split(/\s+/)
    .filter(function (w) { return w.length > 1 && MERCHANT_NOISE.indexOf(w) < 0; });
  return words.slice(0, 2).join(' ');
}

var MERCHANT_NOISE = ['SQ', 'TST', 'SP', 'PP', 'PAYPAL', 'POS', 'THE', 'INC', 'LTD', 'CO'];

function importPreview_(p) {
  var items = Array.isArray(p.items) ? p.items.slice(0, IMPORT_MAX_ITEMS) : [];
  var wanted = {};
  items.forEach(function (it) { wanted[String(it.import_id)] = true; });

  var expenses = readAll_(SHEETS.DESPESAS);
  var imported = [];
  expenses.forEach(function (e) {
    if (e.import_id && wanted[e.import_id]) imported.push(e.import_id);
  });

  // Mais recentes primeiro: a última decisão para um estabelecimento vence.
  expenses.sort(function (a, b) { return a.criado_em < b.criado_em ? 1 : -1; });
  var suggestions = {};
  expenses.forEach(function (e) {
    var k = merchantKey_(e.descricao);
    if (!k) return;
    var otherPart = e.pago_por === 'rafael' ? e.parte_esposa : e.parte_rafael;
    var sug = { categoria: e.categoria, modo: otherPart > 0 ? 'dividir' : 'meu' };
    // Chave com 2 palavras e, como reserva, só a primeira ("COSTCO").
    [k, k.split(' ')[0]].forEach(function (kk) { if (!suggestions[kk]) suggestions[kk] = sug; });
  });

  return { imported: imported, suggestions: suggestions };
}

function importExpenses_(p, user) {
  var items = Array.isArray(p.items) ? p.items : [];
  if (!items.length) throw apiError_('Nada para importar.', 'BAD_REQUEST');
  if (items.length > IMPORT_MAX_ITEMS) {
    throw apiError_('Máximo de ' + IMPORT_MAX_ITEMS + ' transações por vez.', 'BAD_REQUEST');
  }
  var cfg = getConfig_();

  var existing = {};
  readAll_(SHEETS.DESPESAS).forEach(function (e) { if (e.import_id) existing[e.import_id] = true; });

  var now = new Date().toISOString();
  var grupo = optText_(p.grupo, 60); // importado de dentro de um grupo
  var rows = [];
  var skipped = 0;
  items.forEach(function (it, i) {
    var importId = optText_(it.import_id, 64);
    if (!importId) throw apiError_('Linha ' + (i + 1) + ': import_id ausente.', 'BAD_REQUEST');
    if (existing[importId]) { skipped++; return; }
    existing[importId] = true;

    var payer = person_(it.pago_por, 'Quem pagou');
    var modo = String(it.modo);
    if (modo !== 'dividir' && modo !== 'meu') throw apiError_('Linha ' + (i + 1) + ': modo inválido.', 'BAD_REQUEST');

    var x = {
      data: it.data, descricao: it.descricao, categoria: it.categoria, valor: it.valor,
      moeda: it.moeda, pago_por: payer, divisao_tipo: modo === 'dividir' ? 'igual' : 'exato',
      parte_rafael: modo === 'meu' && payer === 'rafael' ? it.valor : 0,
      parte_esposa: modo === 'meu' && payer === 'esposa' ? it.valor : 0
    };
    var e;
    try {
      e = buildExpenseFields_(x, cfg);
    } catch (err) {
      throw apiError_('Linha ' + (i + 1) + ' (' + String(it.descricao).slice(0, 40) + '): ' + err.message, 'BAD_REQUEST');
    }
    e.id = newId_('d');
    e.recibo_url = '';
    e.recorrente_id = '';
    e.import_id = importId;
    e.grupo = grupo;
    e.criado_por = user.person;
    e.criado_em = now;
    e.atualizado_em = now;
    e.atualizado_por = user.person;
    rows.push(e);
  });

  appendRows_(SHEETS.DESPESAS, rows);
  if (rows.length) notifyOther_(user, 'extrato', { count: rows.length }, true);
  return { created: rows.length, skipped: skipped, view: p.month ? getMonth_(p.month) : null };
}

/**
 * Importação das planilhas do Splitwise (lidas no app por docs/js/splitwise.js).
 * p = { expenses: [...], settlements: [...] }, cada item com import_id "sw:...".
 * As partes vêm exatas (como no Splitwise), o grupo e o mês de referência também.
 * Categorias que não existem são criadas na aba Categorias. Nada é duplicado.
 * A atividade fica na data original e em nome de quem pagou.
 */
function importSplitwise_(p, user) {
  var exps = Array.isArray(p.expenses) ? p.expenses : [];
  var sets = Array.isArray(p.settlements) ? p.settlements : [];
  if (exps.length + sets.length > IMPORT_MAX_ITEMS) {
    throw apiError_('Máximo de ' + IMPORT_MAX_ITEMS + ' lançamentos por vez.', 'BAD_REQUEST');
  }
  var cfg = getConfig_();
  var existing = {};
  readAll_(SHEETS.DESPESAS).concat(readAll_(SHEETS.ACERTOS)).forEach(function (r) {
    if (r.import_id) existing[r.import_id] = true;
  });
  var known = {};
  var cats = readAll_(SHEETS.CATEGORIAS);
  cats.forEach(function (c) { known[c.nome] = true; });
  var newCats = [];
  var order = cats.reduce(function (m, c) { return Math.max(m, Number(c.ordem) || 0); }, 0);

  var month = function (v) { return /^\d{4}-\d{2}$/.test(String(v || '')) ? String(v) : ''; };
  var when = function (d) { return d + 'T20:00:00.000Z'; };
  var expRows = [];
  var setRows = [];
  var skipped = 0;

  exps.forEach(function (it, i) {
    var importId = optText_(it.import_id, 64);
    if (!/^sw:/.test(importId)) throw apiError_('Linha ' + (i + 1) + ': import_id inválido.', 'BAD_REQUEST');
    if (existing[importId]) { skipped++; return; }
    existing[importId] = true;
    var e;
    try {
      e = buildExpenseFields_({
        data: it.data, descricao: it.descricao, categoria: it.categoria, valor: it.valor, moeda: it.moeda,
        pago_por: it.pago_por, divisao_tipo: it.divisao_tipo === 'igual' ? 'igual' : 'exato',
        parte_rafael: it.parte_rafael, parte_esposa: it.parte_esposa
      }, cfg);
    } catch (err) {
      throw apiError_('Linha ' + (i + 1) + ' (' + String(it.descricao).slice(0, 40) + '): ' + err.message, 'BAD_REQUEST');
    }
    if (e.categoria && !known[e.categoria]) {
      known[e.categoria] = true;
      newCats.push({ id: newId_('c'), nome: e.categoria, icone: optText_(it.icone, 8) || '🧾', ordem: ++order, ativa: 'TRUE' });
    }
    e.id = newId_('d');
    e.recibo_url = '';
    e.recorrente_id = '';
    e.import_id = importId;
    e.nota = optText_(it.nota, 500);
    e.grupo = optText_(it.grupo, 60);
    e.mes_ref = month(it.mes_ref);
    e.criado_por = e.pago_por;
    e.criado_em = when(e.data);
    e.atualizado_em = e.criado_em;
    e.atualizado_por = e.pago_por;
    expRows.push(e);
  });

  sets.forEach(function (it, i) {
    var importId = optText_(it.import_id, 64);
    if (!/^sw:/.test(importId)) throw apiError_('Acerto ' + (i + 1) + ': import_id inválido.', 'BAD_REQUEST');
    if (existing[importId]) { skipped++; return; }
    existing[importId] = true;
    var s = {
      data: reqDate_(it.data),
      de: person_(it.de, 'Quem pagou'),
      para: person_(it.para, 'Quem recebeu'),
      moeda: currency_(it.moeda || cfg.moeda_padrao || 'CAD'),
      nota: optText_(it.nota, 200),
      valor: cents_(it.valor, 'Valor') / 100
    };
    if (s.de === s.para || s.valor <= 0) throw apiError_('Acerto ' + (i + 1) + ' inválido.', 'BAD_REQUEST');
    s.id = newId_('a');
    s.import_id = importId;
    s.mes_ref = month(it.mes_ref);
    s.criado_por = s.de;
    s.criado_em = when(s.data);
    s.atualizado_em = s.criado_em;
    s.atualizado_por = s.de;
    setRows.push(s);
  });

  appendRows_(SHEETS.CATEGORIAS, newCats);
  appendRows_(SHEETS.DESPESAS, expRows);
  appendRows_(SHEETS.ACERTOS, setRows);
  return { created: expRows.length, settled: setRows.length, skipped: skipped, categorias: listCategories_() };
}
