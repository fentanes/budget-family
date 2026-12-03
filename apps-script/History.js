/**
 * Histórico de alterações e Lixeira.
 * Cada criação, alteração, exclusão e restauração vira uma linha na aba "Historico"
 * (criada sozinha na primeira vez). Exclusões guardam o registro inteiro (snapshot),
 * para "Desfazer" e para a Lixeira (30 dias).
 */
var HISTORY_SHEET = 'Historico';
var HISTORY_HEADERS = ['id', 'quando', 'por', 'tipo', 'registro_id', 'acao', 'descricao', 'mudancas', 'snapshot', 'restaurado_em'];
var TRASH_DAYS = 30;

function historySheet_() {
  var ss = SpreadsheetApp.getActive();
  var sh = ss.getSheetByName(HISTORY_SHEET);
  if (!sh) {
    sh = ss.insertSheet(HISTORY_SHEET);
    sh.getRange(1, 1, 1, HISTORY_HEADERS.length).setValues([HISTORY_HEADERS]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

function readHistory_() {
  var values = historySheet_().getDataRange().getValues();
  values.shift();
  return values.filter(function (r) { return r[0]; }).map(function (r) {
    var o = {};
    HISTORY_HEADERS.forEach(function (h, i) {
      o[h] = r[i] instanceof Date ? r[i].toISOString() : (r[i] == null ? '' : String(r[i]));
    });
    return o;
  });
}

/** tipo: 'despesa' | 'acerto'; acao: 'criou' | 'alterou' | 'excluiu' | 'restaurou'. Devolve o id da linha. */
function logChange_(user, tipo, acao, before, after) {
  var rec = after || before || {};
  var row = {
    id: newId_('h'),
    quando: new Date().toISOString(),
    por: user.person,
    tipo: tipo,
    registro_id: rec.id || '',
    acao: acao,
    descricao: tipo === 'acerto' ? 'Acerto' : String(rec.descricao || ''),
    mudancas: acao === 'alterou' ? JSON.stringify(diffRecords_(before, after)) : '',
    snapshot: acao === 'excluiu' ? JSON.stringify(before) : '',
    restaurado_em: ''
  };
  if (acao === 'alterou' && row.mudancas === '{}') return '';
  var sh = historySheet_();
  sh.appendRow(HISTORY_HEADERS.map(function (h) { return cellValue_(h, row[h]); }));
  return row.id;
}

/** Histórico de um lançamento, do mais recente para o mais antigo. */
function getHistory_(p) {
  var id = String(p.id || '');
  var list = readHistory_().filter(function (h) { return h.registro_id === id; });
  list.sort(function (a, b) { return a.quando < b.quando ? 1 : -1; });
  return {
    list: list.map(function (h) {
      return { quando: h.quando, por: h.por, acao: h.acao, mudancas: h.mudancas ? JSON.parse(h.mudancas) : {} };
    })
  };
}

/** Excluídos nos últimos 30 dias que ainda não foram restaurados. */
function listTrash_() {
  var since = new Date(Date.now() - TRASH_DAYS * 864e5).toISOString();
  var list = readHistory_().filter(function (h) {
    return h.acao === 'excluiu' && !h.restaurado_em && h.quando >= since && h.snapshot;
  });
  list.sort(function (a, b) { return a.quando < b.quando ? 1 : -1; });
  return {
    list: list.map(function (h) {
      var s = JSON.parse(h.snapshot);
      return { id: h.id, quando: h.quando, por: h.por, tipo: h.tipo, descricao: h.descricao,
        valor: s.valor, moeda: s.moeda, data: s.data, dono: ownerOf_(s) };
    })
  };
}

/** Restaura um lançamento excluído (p.id = id da linha do histórico). Só o dono pode. */
function restore_(p, user) {
  var sh = historySheet_();
  var row = findRow_(sh, p.id);
  if (row < 0) throw apiError_('Item não está mais na lixeira.', 'NOT_FOUND');
  var vals = sh.getRange(row, 1, 1, HISTORY_HEADERS.length).getValues()[0];
  var h = {};
  HISTORY_HEADERS.forEach(function (k, i) { h[k] = vals[i] == null ? '' : String(vals[i]); });
  if (h.acao !== 'excluiu' || !h.snapshot) throw apiError_('Este item não pode ser restaurado.', 'BAD_REQUEST');
  if (h.restaurado_em) throw apiError_('Este item já foi restaurado.', 'BAD_REQUEST');
  var rec = JSON.parse(h.snapshot);
  assertOwner_(rec, user, 'restaurar');
  var name = h.tipo === 'acerto' ? SHEETS.ACERTOS : SHEETS.DESPESAS;
  if (findRow_(sheet_(name), rec.id) >= 0) throw apiError_('Este lançamento já existe.', 'BAD_REQUEST');
  writeRow_(name, rec, -1);
  sh.getRange(row, HISTORY_HEADERS.indexOf('restaurado_em') + 1).setNumberFormat('@').setValue(new Date().toISOString());
  logChange_(user, h.tipo, 'restaurou', null, rec);
  return { id: rec.id, tipo: h.tipo };
}

/** Só o dono do lançamento pode mudar ou excluir. */
function assertOwner_(rec, user, verbo) {
  var dono = ownerOf_(rec);
  if (dono && dono !== user.person) {
    var nome = getConfig_()['nome_' + dono] || dono;
    throw apiError_('Só ' + nome + ' pode ' + (verbo || 'alterar') + ' este lançamento.', 'NOT_OWNER');
  }
}

/** Exclui com registro no histórico. name = SHEETS.DESPESAS | SHEETS.ACERTOS. */
function deleteRecord_(name, id, user) {
  var old = getById_(name, id);
  if (!old) throw apiError_('Registro não encontrado (talvez já excluído).', 'NOT_FOUND');
  assertOwner_(old, user, 'excluir');
  deleteById_(name, id);
  var hid = logChange_(user, name === SHEETS.ACERTOS ? 'acerto' : 'despesa', 'excluiu', old, null);
  return { id: id, undo: hid };
}

/**
 * Pedidos enviados de novo (ex.: lançamento feito sem internet e reenviado) não duplicam:
 * a resposta fica guardada 6 horas pelo req_id.
 */
function idempotent_(p, user, fn) {
  var key = p.req_id ? 'req_' + user.person + '_' + String(p.req_id).slice(0, 40) : '';
  var cache = key ? CacheService.getScriptCache() : null;
  if (cache) {
    var hit = cache.get(key);
    if (hit) return JSON.parse(hit);
  }
  var res = fn();
  if (cache) cache.put(key, JSON.stringify(res), 21600);
  return res;
}
