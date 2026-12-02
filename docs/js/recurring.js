// Regras de recorrência no app: usadas pelo modo demonstração (mock.js) e pela
// prévia do formulário. O Apps Script tem a mesma lógica em apps-script/Recurring.js;
// tests/backend.test.mjs garante que as duas versões dão o mesmo resultado.

const pad = (n) => String(n).padStart(2, '0');

/** Próxima data. Mensal/anual respeitam o dia original (31 → último dia do mês). */
export function advanceDate(iso, freq, dia) {
  let y = Number(iso.slice(0, 4));
  let m = Number(iso.slice(5, 7));
  const d = Number(iso.slice(8, 10));
  if (freq === 'semanal') return new Date(Date.UTC(y, m - 1, d + 7)).toISOString().slice(0, 10);
  if (freq === 'anual') y += 1;
  else { m += 1; if (m > 12) { m = 1; y += 1; } }
  const want = Number(dia) || d;
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${y}-${pad(m)}-${pad(Math.min(want, last))}`;
}

/**
 * Gera as despesas devidas até `today` e devolve { created, rules } com as regras avançadas.
 * Não muda os argumentos. `existing` é um Set de "recorrente_id|data" já lançados.
 */
export function materialize(rules, today, existing = new Set(), now = new Date().toISOString()) {
  const created = [];
  const out = rules.map((r0) => {
    const r = { ...r0 };
    if (String(r.ativa).toUpperCase() !== 'TRUE') return r;
    let guard = 0;
    while (r.proxima_data && r.proxima_data <= today && guard++ < 120) {
      if (r.data_fim && r.proxima_data > r.data_fim) break;
      if (r.parcelas_total > 0 && r.parcelas_geradas >= r.parcelas_total) break;
      const n = r.parcelas_geradas + 1;
      if (!existing.has(`${r.id}|${r.proxima_data}`)) {
        created.push({
          data: r.proxima_data,
          descricao: r.descricao + (r.parcelas_total > 0 ? ` (${n}/${r.parcelas_total})` : ''),
          categoria: r.categoria, valor: r.valor, moeda: r.moeda, pago_por: r.pago_por,
          divisao_tipo: r.divisao_tipo, parte_rafael: r.parte_rafael, parte_esposa: r.parte_esposa,
          recibo_url: '', recorrente_id: r.id, import_id: '', criado_por: 'auto', criado_em: now, atualizado_em: now
        });
      }
      r.parcelas_geradas = n;
      r.proxima_data = advanceDate(r.proxima_data, r.frequencia, r.dia);
    }
    const finished = (r.parcelas_total > 0 && r.parcelas_geradas >= r.parcelas_total) ||
      (r.data_fim && r.proxima_data > r.data_fim);
    if (finished) r.ativa = 'FALSE';
    return r;
  });
  return { created, rules: out };
}

export const FREQ_LABEL = { mensal: 'mensal', semanal: 'semanal', anual: 'anual' };
