/**
 * Regras compartilhadas com o app (docs/js/rules.js — os testes conferem que dão o mesmo resultado):
 * - quem é o "dono" de um lançamento (só ele pode editar ou excluir);
 * - o que mudou entre duas versões de um lançamento (histórico).
 */

/**
 * Dono: quem lançou. Para o que veio do Splitwise, de extrato ou de uma recorrência,
 * o dono é quem pagou (despesa) ou quem fez o acerto.
 */
function ownerOf_(r) {
  var payer = r.pago_por || r.de || '';
  if (r.import_id || r.recorrente_id || r.criado_por === 'auto' || !r.criado_por) return payer;
  return r.criado_por;
}

/** Campos que aparecem no histórico, na ordem em que são mostrados. */
var HISTORY_FIELDS = ['descricao', 'valor', 'moeda', 'data', 'categoria', 'pago_por', 'de', 'para',
  'divisao_tipo', 'parte_rafael', 'parte_esposa', 'grupo', 'nota'];

/** { campo: [antes, depois] } só com o que mudou. */
function diffRecords_(a, b) {
  var out = {};
  HISTORY_FIELDS.forEach(function (f) {
    if (!(f in (a || {})) && !(f in (b || {}))) return;
    var x = a && a[f] != null ? String(a[f]) : '';
    var y = b && b[f] != null ? String(b[f]) : '';
    if (f === 'valor' || f === 'parte_rafael' || f === 'parte_esposa') {
      if (Math.round(Number(x || 0) * 100) === Math.round(Number(y || 0) * 100)) return;
    } else if (x === y) {
      return;
    }
    out[f] = [x, y];
  });
  return out;
}
