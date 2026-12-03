// Regras compartilhadas com o servidor (apps-script/Rules.js; tests/rules.test.mjs confere as duas).

/** Dono do lançamento (só ele edita ou exclui): quem lançou; importados e recorrências → quem pagou. */
export function ownerOf(r) {
  const payer = r.pago_por || r.de || '';
  if (r.import_id || r.recorrente_id || r.criado_por === 'auto' || !r.criado_por) return payer;
  return r.criado_por;
}

export const HISTORY_FIELDS = ['descricao', 'valor', 'moeda', 'data', 'categoria', 'pago_por', 'de', 'para',
  'divisao_tipo', 'parte_rafael', 'parte_esposa', 'grupo', 'nota'];

/** { campo: [antes, depois] } só com o que mudou. */
export function diffRecords(a, b) {
  const out = {};
  for (const f of HISTORY_FIELDS) {
    if (!(f in (a || {})) && !(f in (b || {}))) continue;
    const x = a && a[f] != null ? String(a[f]) : '';
    const y = b && b[f] != null ? String(b[f]) : '';
    if (f === 'valor' || f === 'parte_rafael' || f === 'parte_esposa') {
      if (Math.round(Number(x || 0) * 100) === Math.round(Number(y || 0) * 100)) continue;
    } else if (x === y) continue;
    out[f] = [x, y];
  }
  return out;
}
