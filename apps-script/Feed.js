/**
 * Lista contínua (feed): meses com lançamentos, do mais recente para o mais antigo,
 * paginada por "meses com dados". Também faz a busca, o filtro por grupo e a
 * atividade recente ("o que a outra pessoa lançou desde a sua última visita").
 *
 * A versão do app para o modo demonstração está em docs/js/feed.js; os testes
 * conferem que as duas dão o mesmo resultado.
 */
var FEED_PAGE = 3;
var FEED_SEARCH_LIMIT = 300;
var ACTIVITY_LIMIT = 30;

function getFeed_(p, user) {
  p = p || {};
  var expenses = readAll_(SHEETS.DESPESAS);
  var settlements = readAll_(SHEETS.ACERTOS);
  var out = buildFeed_(expenses, settlements, {
    offset: Math.max(0, Number(p.offset) || 0),
    count: Math.min(120, Math.max(1, Number(p.count) || FEED_PAGE)),
    grupo: optText_(p.grupo, 60),
    q: optText_(p.q, 100),
    today: todayISO_()
  });
  out.balance = computeBalance_(expenses, settlements);
  out.grupos = listGroups_(expenses, savedGroups_());
  var seen = PropertiesService.getScriptProperties().getProperty('seen_' + user.person) || '';
  out.activity = seen ? buildActivity_(expenses, settlements, user.person, seen) : [];
  if (!seen) markSeen_(user);
  return out;
}

function markSeen_(user) {
  PropertiesService.getScriptProperties().setProperty('seen_' + user.person, new Date().toISOString());
  return { ok: true };
}

/** Sem acentos e minúsculo, para a busca. */
function fold_(s) {
  return String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

function byDateDesc_(a, b) {
  if (a.data !== b.data) return a.data < b.data ? 1 : -1;
  return a.criado_em < b.criado_em ? 1 : (a.criado_em > b.criado_em ? -1 : 0);
}

/**
 * o = { offset, count, grupo, q, today }.
 * Retorna { months: [{ month, expenses, settlements, totals }], offset, more, grupo, q, resumo? }.
 */
function buildFeed_(expenses, settlements, o) {
  var grupo = o.grupo || '';
  var q = fold_(o.q).trim();
  var words = q ? q.split(/\s+/) : [];
  var matches = function (text) {
    var t = fold_(text);
    return words.every(function (w) { return t.indexOf(w) >= 0; });
  };
  var exps = expenses.filter(function (e) {
    if (grupo && e.grupo !== grupo) return false;
    return !words.length || matches([e.descricao, e.categoria, e.nota, e.grupo, e.valor].join(' '));
  });
  // Acertos não têm grupo: somem quando há filtro de grupo.
  var sets = grupo ? [] : settlements.filter(function (s) {
    return !words.length || matches(['acerto', s.nota, s.valor].join(' '));
  });

  var keys = {};
  exps.concat(sets).forEach(function (r) { keys[String(r.data).slice(0, 7)] = true; });
  if (!grupo && !words.length && o.today) keys[o.today.slice(0, 7)] = true; // o mês atual sempre aparece
  var all = Object.keys(keys).sort().reverse();

  var offset = o.offset || 0;
  var count = words.length ? all.length : (o.count || FEED_PAGE);
  var page = all.slice(offset, offset + count);
  var budget = FEED_SEARCH_LIMIT;

  var months = page.map(function (m) {
    var inM = function (r) { return String(r.data).slice(0, 7) === m; };
    var me = exps.filter(inM).sort(byDateDesc_);
    var ms = sets.filter(inM).sort(byDateDesc_);
    if (words.length) { me = me.slice(0, Math.max(0, budget)); budget -= me.length; }
    return { month: m, expenses: me, settlements: ms, totals: monthTotals_(me) };
  });

  var out = { months: months, meses: all, offset: offset, more: offset + count < all.length, grupo: grupo, q: o.q || '' };
  if (grupo) out.resumo = { totals: monthTotals_(exps), balance: computeBalance_(exps, []) };
  return out;
}

/**
 * Grupos para a faixa da tela principal: os criados e ainda sem despesas primeiro
 * (o mais novo antes), depois os usados, do uso mais recente para o mais antigo.
 */
function listGroups_(expenses, saved) {
  var last = {};
  expenses.forEach(function (e) {
    if (e.grupo && (!last[e.grupo] || e.data > last[e.grupo])) last[e.grupo] = e.data;
  });
  var used = Object.keys(last).sort(function (a, b) { return last[a] < last[b] ? 1 : -1; });
  var fresh = (saved || []).filter(function (n) { return !last[n]; }).reverse();
  return fresh.concat(used);
}

/** Grupos criados pelo botão "Novo grupo" (guardados nas propriedades do script). */
function savedGroups_() {
  try {
    var list = JSON.parse(PropertiesService.getScriptProperties().getProperty('grupos') || '[]');
    return Array.isArray(list) ? list : [];
  } catch (err) {
    return [];
  }
}

function createGroup_(p) {
  var nome = optText_(p.nome, 60);
  if (!nome) throw apiError_('Dê um nome ao grupo.', 'BAD_REQUEST');
  var saved = savedGroups_();
  var existing = listGroups_(readAll_(SHEETS.DESPESAS), saved).filter(function (g) { return fold_(g) === fold_(nome); })[0];
  if (existing) return { nome: existing };
  if (saved.length >= 100) throw apiError_('Grupos demais. Exclua algum vazio antes.', 'BAD_REQUEST');
  saved.push(nome);
  PropertiesService.getScriptProperties().setProperty('grupos', JSON.stringify(saved));
  return { nome: nome };
}

/** Tira o grupo da lista. Se ainda houver despesas com ele, continua aparecendo por elas. */
function deleteGroup_(p) {
  var nome = optText_(p.nome, 60);
  var saved = savedGroups_().filter(function (g) { return g !== nome; });
  PropertiesService.getScriptProperties().setProperty('grupos', JSON.stringify(saved));
  return { nome: nome };
}

/** Lançamentos criados/alterados por outra pessoa (ou pelas recorrências) depois de `seen`. */
function buildActivity_(expenses, settlements, me, seen) {
  var out = [];
  var who = function (r) { return r.atualizado_por || r.criado_por || ''; };
  expenses.forEach(function (e) {
    if (e.atualizado_em > seen && who(e) !== me) {
      out.push({ tipo: 'despesa', id: e.id, data: e.data, descricao: e.descricao, valor: e.valor,
        moeda: e.moeda, por: who(e), quando: e.atualizado_em, novo: e.criado_em > seen });
    }
  });
  settlements.forEach(function (s) {
    if (s.atualizado_em > seen && who(s) !== me) {
      out.push({ tipo: 'acerto', id: s.id, data: s.data, descricao: 'Acerto', valor: s.valor,
        moeda: s.moeda, por: who(s), quando: s.atualizado_em, novo: s.criado_em > seen });
    }
  });
  out.sort(function (a, b) { return a.quando < b.quando ? 1 : -1; });
  return out.slice(0, ACTIVITY_LIMIT);
}
