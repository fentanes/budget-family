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
    e.criado_por = user.person;
    e.criado_em = now;
    e.atualizado_em = now;
    e.atualizado_por = user.person;
    rows.push(e);
  });

  appendRows_(SHEETS.DESPESAS, rows);
  return { created: rows.length, skipped: skipped, view: p.month ? getMonth_(p.month) : null };
}
