/**
 * Despesas, acertos, saldo e visão do mês.
 *
 * Saldo: para cada moeda, o "líquido" de cada pessoa é
 *   (o que pagou em despesas) − (a parte dela nas despesas)
 *   + (acertos que ela pagou) − (acertos que ela recebeu).
 * Líquido positivo = a outra pessoa deve esse valor a ela.
 * Os dois líquidos sempre somam zero.
 */

function saveExpense_(p, user) {
  var x = p.expense || {};
  var e = buildExpenseFields_(x, getConfig_());

  var now = new Date().toISOString();
  var row = -1;
  if (x.id) {
    var sh = sheet_(SHEETS.DESPESAS);
    row = findRow_(sh, x.id);
    if (row < 0) throw apiError_('Despesa não encontrada (talvez apagada).', 'NOT_FOUND');
    var old = getById_(SHEETS.DESPESAS, x.id);
    assertOwner_(old, user, 'alterar');
    e.id = old.id;
    e.recibo_url = old.recibo_url;
    e.recorrente_id = old.recorrente_id;
    e.import_id = old.import_id;
    e.mes_ref = old.mes_ref;
    e.criado_por = old.criado_por;
    e.criado_em = old.criado_em;
  } else {
    e.id = newId_('d');
    e.recibo_url = '';
    e.recorrente_id = '';
    e.import_id = '';
    e.mes_ref = '';
    e.criado_por = user.person;
    e.criado_em = now;
  }
  e.nota = optText_(x.nota, 500);
  e.grupo = optText_(x.grupo, 60);
  e.atualizado_em = now;
  e.atualizado_por = user.person;
  writeRow_(SHEETS.DESPESAS, e, row);
  logChange_(user, 'despesa', x.id ? 'alterou' : 'criou', x.id ? old : null, e);
  notifyOther_(user, 'despesa', e, !x.id);

  return { id: e.id, view: p.month ? getMonth_(p.month) : null };
}

/**
 * Valida os campos comuns de despesa (também usados por Recorrentes) e calcula as partes.
 * Retorna { data?, descricao, categoria, moeda, pago_por, divisao_tipo, valor, parte_rafael, parte_esposa }.
 * Com opts.noDate a data não é exigida.
 */
function buildExpenseFields_(x, cfg, opts) {
  opts = opts || {};
  var e = {
    descricao: reqText_(x.descricao, 'Descrição', 200),
    categoria: optText_(x.categoria, 60),
    moeda: currency_(x.moeda || cfg.moeda_padrao || 'CAD'),
    pago_por: person_(x.pago_por, 'Quem pagou'),
    divisao_tipo: String(x.divisao_tipo || '')
  };
  if (SPLIT_TYPES.indexOf(e.divisao_tipo) < 0) throw apiError_('Tipo de divisão inválido.', 'BAD_REQUEST');

  var total = cents_(x.valor, 'Valor');
  if (total <= 0) throw apiError_('O valor precisa ser maior que zero.', 'BAD_REQUEST');

  var parts;
  if (e.divisao_tipo === 'igual') {
    parts = splitEqual_(total, e.pago_por);
  } else {
    parts = { rafael: cents_(x.parte_rafael, 'Parte'), esposa: cents_(x.parte_esposa, 'Parte') };
    if (parts.rafael + parts.esposa !== total) {
      throw apiError_('As partes precisam somar o valor total.', 'BAD_REQUEST');
    }
  }
  e.valor = total / 100;
  e.parte_rafael = parts.rafael / 100;
  e.parte_esposa = parts.esposa / 100;
  if (!opts.noDate) e.data = reqDate_(x.data);
  return e;
}

/** Divisão igual; o centavo ímpar fica com quem pagou. */
function splitEqual_(total, payer) {
  var big = Math.ceil(total / 2);
  var small = total - big;
  return payer === 'rafael' ? { rafael: big, esposa: small } : { rafael: small, esposa: big };
}

function saveSettlement_(p, user) {
  var x = p.settlement || {};
  var cfg = getConfig_();
  var s = {
    data: reqDate_(x.data),
    de: person_(x.de, 'Quem pagou'),
    para: person_(x.para, 'Quem recebeu'),
    moeda: currency_(x.moeda || cfg.moeda_padrao || 'CAD'),
    nota: optText_(x.nota, 200)
  };
  if (s.de === s.para) throw apiError_('Quem paga e quem recebe precisam ser diferentes.', 'BAD_REQUEST');
  var total = cents_(x.valor, 'Valor');
  if (total <= 0) throw apiError_('O valor precisa ser maior que zero.', 'BAD_REQUEST');
  s.valor = total / 100;

  var now = new Date().toISOString();
  var row = -1;
  if (x.id) {
    row = findRow_(sheet_(SHEETS.ACERTOS), x.id);
    if (row < 0) throw apiError_('Acerto não encontrado (talvez apagado).', 'NOT_FOUND');
    var old = getById_(SHEETS.ACERTOS, x.id);
    assertOwner_(old, user, 'alterar');
    s.id = old.id;
    s.import_id = old.import_id;
    s.mes_ref = old.mes_ref;
    s.criado_por = old.criado_por;
    s.criado_em = old.criado_em;
  } else {
    s.id = newId_('a');
    s.import_id = '';
    s.mes_ref = '';
    s.criado_por = user.person;
    s.criado_em = now;
  }
  s.atualizado_em = now;
  s.atualizado_por = user.person;
  writeRow_(SHEETS.ACERTOS, s, row);
  logChange_(user, 'acerto', x.id ? 'alterou' : 'criou', x.id ? old : null, s);
  notifyOther_(user, 'acerto', s, !x.id);

  return { id: s.id, view: p.month ? getMonth_(p.month) : null };
}

/** Tudo que a tela principal precisa para um mês: lançamentos, totais e saldo geral. */
function getMonth_(month) {
  month = reqMonth_(month);
  var expenses = readAll_(SHEETS.DESPESAS);
  var settlements = readAll_(SHEETS.ACERTOS);

  var inMonth = function (r) { return refMonth_(r) === month; };
  var byDateDesc = function (a, b) {
    if (a.data !== b.data) return a.data < b.data ? 1 : -1;
    return a.criado_em < b.criado_em ? 1 : -1;
  };
  var mExp = expenses.filter(inMonth).sort(byDateDesc);
  var mSet = settlements.filter(inMonth).sort(byDateDesc);

  return {
    month: month,
    expenses: mExp,
    settlements: mSet,
    totals: monthTotals_(mExp),
    balance: computeBalance_(expenses, settlements)
  };
}

function monthTotals_(expenses) {
  var t = {};
  expenses.forEach(function (e) {
    var m = t[e.moeda] || (t[e.moeda] = {
      total: 0, pago: { rafael: 0, esposa: 0 }, parte: { rafael: 0, esposa: 0 }
    });
    m.total += Math.round(e.valor * 100);
    if (m.pago[e.pago_por] != null) m.pago[e.pago_por] += Math.round(e.valor * 100);
    m.parte.rafael += Math.round(e.parte_rafael * 100);
    m.parte.esposa += Math.round(e.parte_esposa * 100);
  });
  Object.keys(t).forEach(function (k) {
    var m = t[k];
    m.total /= 100;
    PEOPLE.forEach(function (p) { m.pago[p] /= 100; m.parte[p] /= 100; });
  });
  return t;
}

/** [{ moeda, rafael, esposa }] — líquido de cada pessoa por moeda. */
function computeBalance_(expenses, settlements) {
  var by = {};
  var bucket = function (m) { return by[m] || (by[m] = { rafael: 0, esposa: 0 }); };
  expenses.forEach(function (e) {
    var b = bucket(e.moeda);
    if (b[e.pago_por] == null) return;
    b[e.pago_por] += Math.round(e.valor * 100);
    b.rafael -= Math.round(e.parte_rafael * 100);
    b.esposa -= Math.round(e.parte_esposa * 100);
  });
  settlements.forEach(function (s) {
    var b = bucket(s.moeda);
    if (b[s.de] == null || b[s.para] == null) return;
    var c = Math.round(s.valor * 100);
    b[s.de] += c;
    b[s.para] -= c;
  });
  return Object.keys(by).sort().map(function (m) {
    return { moeda: m, rafael: by[m].rafael / 100, esposa: by[m].esposa / 100 };
  });
}
