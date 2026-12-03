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
  out.gruposCfg = groupsCfg_();
  out.gruposInfo = groupStats_(expenses);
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

/**
 * Por grupo: quantas despesas, total e saldo (positivo = Rafael tem a receber), por moeda.
 * Usado pela lista de grupos (ordenar por valor, filtrar "você deve" / "te devem").
 */
function groupStats_(expenses) {
  var out = {};
  expenses.forEach(function (e) {
    if (!e.grupo) return;
    var g = out[e.grupo] || (out[e.grupo] = { qtd: 0, total: {}, saldo: {} });
    var c = function (v) { return Math.round(Number(v) * 100); };
    g.qtd++;
    g.total[e.moeda] = (g.total[e.moeda] || 0) + c(e.valor);
    // Mesmo cálculo de computeBalance_: o que o Rafael pagou menos a parte dele.
    g.saldo[e.moeda] = (g.saldo[e.moeda] || 0) + (e.pago_por === 'rafael' ? c(e.valor) : 0) - c(e.parte_rafael);
  });
  Object.keys(out).forEach(function (k) {
    var g = out[k];
    Object.keys(g.total).forEach(function (m) { g.total[m] /= 100; g.saldo[m] /= 100; });
  });
  return out;
}

/** Mês em que o lançamento aparece: mes_ref (AAAA-MM) ou o mês da data. Igual a refMonth() de docs/js/feed.js. */
function refMonth_(r) {
  return /^\d{4}-\d{2}$/.test(String(r.mes_ref || '')) ? r.mes_ref : String(r.data).slice(0, 7);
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
  exps.concat(sets).forEach(function (r) { keys[refMonth_(r)] = true; });
  if (!grupo && !words.length && o.today) keys[o.today.slice(0, 7)] = true; // o mês atual sempre aparece
  var all = Object.keys(keys).sort().reverse();

  var offset = o.offset || 0;
  var count = words.length ? all.length : (o.count || FEED_PAGE);
  var page = all.slice(offset, offset + count);
  var budget = FEED_SEARCH_LIMIT;

  var months = page.map(function (m) {
    var inM = function (r) { return refMonth_(r) === m; };
    var me = exps.filter(inM).sort(byDateDesc_);
    var ms = sets.filter(inM).sort(byDateDesc_);
    if (words.length) { me = me.slice(0, Math.max(0, budget)); budget -= me.length; }
    return { month: m, expenses: me, settlements: ms, totals: monthTotals_(me) };
  });

  var out = { months: months, meses: all, offset: offset, more: offset + count < all.length, grupo: grupo, q: o.q || '' };
  if (grupo) out.resumo = { qtd: exps.length, totals: monthTotals_(exps), balance: computeBalance_(exps, []) };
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

/** Renomeia o grupo em todas as despesas dele. p = { de, para }. */
function renameGroup_(p) {
  var de = optText_(p.de, 60);
  var para = optText_(p.para, 60);
  if (!para) throw apiError_('Dê um nome ao grupo.', 'BAD_REQUEST');
  if (para === de) return { nome: para };
  var saved = savedGroups_();
  var clash = listGroups_(readAll_(SHEETS.DESPESAS), saved).filter(function (g) {
    return g !== de && fold_(g) === fold_(para);
  })[0];
  if (clash) throw apiError_('Já existe um grupo chamado "' + clash + '".', 'BAD_REQUEST');
  updateGroupColumn_(de, para);
  var cfg = groupsCfg_();
  if (cfg[de]) { cfg[para] = cfg[de]; delete cfg[de]; saveGroupsCfg_(cfg); }
  var next = saved.filter(function (g) { return g !== de; });
  next.push(para);
  PropertiesService.getScriptProperties().setProperty('grupos', JSON.stringify(next));
  return { nome: para };
}

/**
 * Exclui o grupo. p = { nome, despesas: 'manter' | 'apagar' }.
 * 'manter' (padrão): as despesas ficam no saldo geral, só sem grupo. 'apagar': some com elas.
 */
function deleteGroup_(p, user) {
  var nome = optText_(p.nome, 60);
  if (!nome) throw apiError_('Grupo não informado.', 'BAD_REQUEST');
  var removed = 0;
  if (p.despesas === 'apagar') {
    // Só apaga junto se todas as despesas do grupo forem de quem está excluindo.
    var mine = readAll_(SHEETS.DESPESAS).filter(function (e) { return e.grupo === nome; });
    mine.forEach(function (e) { assertOwner_(e, user, 'excluir'); });
    var sh = sheet_(SHEETS.DESPESAS);
    var col = HEADERS[SHEETS.DESPESAS].indexOf('grupo');
    var last = sh.getLastRow();
    if (last >= 2) {
      var vals = sh.getRange(2, col + 1, last - 1, 1).getValues();
      for (var i = vals.length - 1; i >= 0; i--) {
        if (String(vals[i][0]) === nome) { sh.deleteRow(i + 2); removed++; }
      }
    }
    mine.forEach(function (e) { logChange_(user, 'despesa', 'excluiu', e, null); });
  } else {
    removed = updateGroupColumn_(nome, '');
  }
  var saved = savedGroups_().filter(function (g) { return g !== nome; });
  PropertiesService.getScriptProperties().setProperty('grupos', JSON.stringify(saved));
  var cfg = groupsCfg_();
  delete cfg[nome];
  saveGroupsCfg_(cfg);
  return { nome: nome, despesas: removed };
}

/** Configurações de cada grupo: { nome: { icone, pct, moeda, arquivado } }. */
function groupsCfg_() {
  try {
    var o = JSON.parse(PropertiesService.getScriptProperties().getProperty('grupos_cfg') || '{}');
    return o && typeof o === 'object' && !Array.isArray(o) ? o : {};
  } catch (err) {
    return {};
  }
}

function saveGroupsCfg_(cfg) {
  PropertiesService.getScriptProperties().setProperty('grupos_cfg', JSON.stringify(cfg));
}

/** Valida as configurações vindas do app. */
function cleanGroupCfg_(x) {
  x = x || {};
  var out = {};
  var icone = optText_(x.icone, 8);
  if (icone) out.icone = icone;
  if (x.pct !== '' && x.pct != null) {
    var pct = Math.round(Number(x.pct) * 100) / 100;
    if (!(pct >= 0 && pct <= 100)) throw apiError_('Divisão padrão inválida (0 a 100%).', 'BAD_REQUEST');
    out.pct = pct;
  }
  if (x.moeda) out.moeda = currency_(x.moeda);
  if (x.arquivado === true || x.arquivado === 'true') out.arquivado = true;
  return out;
}

/**
 * Cria ou atualiza um grupo com suas configurações.
 * p = { nome (atual; vazio = novo), novoNome, cfg: { icone, pct, moeda, arquivado } }.
 */
function saveGroup_(p) {
  var cfgIn = cleanGroupCfg_(p.cfg);
  var nome = optText_(p.nome, 60);
  var novo = optText_(p.novoNome, 60) || nome;
  var res = nome ? renameGroup_({ de: nome, para: novo }) : createGroup_({ nome: novo });
  var all = groupsCfg_();
  all[res.nome] = cfgIn;
  saveGroupsCfg_(all);
  return { nome: res.nome };
}

/** Troca o valor da coluna "grupo" de `de` para `para` (uma única escrita). Devolve quantas mudaram. */
function updateGroupColumn_(de, para) {
  var sh = sheet_(SHEETS.DESPESAS);
  var col = HEADERS[SHEETS.DESPESAS].indexOf('grupo') + 1;
  var last = sh.getLastRow();
  if (last < 2 || !de) return 0;
  var range = sh.getRange(2, col, last - 1, 1);
  var vals = range.getValues();
  var n = 0;
  var out = vals.map(function (r) {
    if (String(r[0]) === de) { n++; return [cellValue_('grupo', para)]; }
    return [r[0]];
  });
  if (n) { range.setNumberFormat('@'); range.setValues(out); }
  return n;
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
