// Lista contínua: mesma lógica de apps-script/Feed.js, usada pelo modo demonstração.
// tests/feed.test.mjs confere que as duas versões dão o mesmo resultado.
export const FEED_PAGE = 3;
const SEARCH_LIMIT = 300;
const ACTIVITY_LIMIT = 30;
const PEOPLE = ['rafael', 'esposa'];
const cents = (v) => Math.round(Number(v) * 100);
/** Mês em que o lançamento aparece: o mês de referência (ex.: grupo "Casa Abril 2025" do Splitwise) ou o mês da data. */
export const refMonth = (r) => (/^\d{4}-\d{2}$/.test(String(r.mes_ref || '')) ? r.mes_ref : String(r.data).slice(0, 7));

export const fold = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

const byDateDesc = (a, b) => {
  if (a.data !== b.data) return a.data < b.data ? 1 : -1;
  return a.criado_em < b.criado_em ? 1 : a.criado_em > b.criado_em ? -1 : 0;
};

export function monthTotals(expenses) {
  const t = {};
  for (const e of expenses) {
    const m = t[e.moeda] ||= { total: 0, pago: { rafael: 0, esposa: 0 }, parte: { rafael: 0, esposa: 0 } };
    m.total += cents(e.valor);
    if (m.pago[e.pago_por] != null) m.pago[e.pago_por] += cents(e.valor);
    m.parte.rafael += cents(e.parte_rafael);
    m.parte.esposa += cents(e.parte_esposa);
  }
  for (const m of Object.values(t)) {
    m.total /= 100;
    for (const p of PEOPLE) { m.pago[p] /= 100; m.parte[p] /= 100; }
  }
  return t;
}

export function computeBalance(expenses, settlements) {
  const by = {};
  const bucket = (m) => (by[m] ||= { rafael: 0, esposa: 0 });
  for (const e of expenses) {
    const b = bucket(e.moeda);
    if (b[e.pago_por] == null) continue;
    b[e.pago_por] += cents(e.valor);
    b.rafael -= cents(e.parte_rafael);
    b.esposa -= cents(e.parte_esposa);
  }
  for (const s of settlements) {
    const b = bucket(s.moeda);
    if (b[s.de] == null || b[s.para] == null) continue;
    b[s.de] += cents(s.valor);
    b[s.para] -= cents(s.valor);
  }
  return Object.keys(by).sort().map((m) => ({ moeda: m, rafael: by[m].rafael / 100, esposa: by[m].esposa / 100 }));
}

export function buildFeed(expenses, settlements, o) {
  const grupo = o.grupo || '';
  const words = fold(o.q).trim() ? fold(o.q).trim().split(/\s+/) : [];
  const matches = (text) => { const t = fold(text); return words.every((w) => t.includes(w)); };
  const exps = expenses.filter((e) => (!grupo || e.grupo === grupo)
    && (!words.length || matches([e.descricao, e.categoria, e.nota, e.grupo, e.valor].join(' '))));
  const sets = grupo ? [] : settlements.filter((s) => !words.length || matches(['acerto', s.nota, s.valor].join(' ')));

  const keys = new Set([...exps, ...sets].map(refMonth));
  if (!grupo && !words.length && o.today) keys.add(o.today.slice(0, 7));
  const all = [...keys].sort().reverse();

  const offset = o.offset || 0;
  const count = words.length ? all.length : (o.count || FEED_PAGE);
  let budget = SEARCH_LIMIT;
  const months = all.slice(offset, offset + count).map((m) => {
    const inM = (r) => refMonth(r) === m;
    let me = exps.filter(inM).sort(byDateDesc);
    const ms = sets.filter(inM).sort(byDateDesc);
    if (words.length) { me = me.slice(0, Math.max(0, budget)); budget -= me.length; }
    return { month: m, expenses: me, settlements: ms, totals: monthTotals(me) };
  });
  const out = { months, meses: all, offset, more: offset + count < all.length, grupo, q: o.q || '' };
  if (grupo) out.resumo = { qtd: exps.length, totals: monthTotals(exps), balance: computeBalance(exps, []) };
  return out;
}

export function listGroups(expenses, saved = []) {
  const last = {};
  for (const e of expenses) if (e.grupo && (!last[e.grupo] || e.data > last[e.grupo])) last[e.grupo] = e.data;
  const used = Object.keys(last).sort((a, b) => (last[a] < last[b] ? 1 : -1));
  return [...saved.filter((n) => !last[n]).reverse(), ...used];
}

/** Por grupo: quantas despesas, total e saldo (positivo = Rafael tem a receber), por moeda. */
export function groupStats(expenses) {
  const out = {};
  for (const e of expenses) {
    if (!e.grupo) continue;
    const g = out[e.grupo] ||= { qtd: 0, total: {}, saldo: {} };
    g.qtd++;
    g.total[e.moeda] = (g.total[e.moeda] || 0) + cents(e.valor);
    g.saldo[e.moeda] = (g.saldo[e.moeda] || 0) + (e.pago_por === 'rafael' ? cents(e.valor) : 0) - cents(e.parte_rafael);
  }
  for (const g of Object.values(out)) {
    for (const m of Object.keys(g.total)) { g.total[m] /= 100; g.saldo[m] /= 100; }
  }
  return out;
}

export function buildActivity(expenses, settlements, me, seen) {
  const who = (r) => r.atualizado_por || r.criado_por || '';
  const out = [];
  for (const e of expenses) {
    if (e.atualizado_em > seen && who(e) !== me) {
      out.push({ tipo: 'despesa', id: e.id, data: e.data, descricao: e.descricao, valor: e.valor,
        moeda: e.moeda, por: who(e), quando: e.atualizado_em, novo: e.criado_em > seen });
    }
  }
  for (const s of settlements) {
    if (s.atualizado_em > seen && who(s) !== me) {
      out.push({ tipo: 'acerto', id: s.id, data: s.data, descricao: 'Acerto', valor: s.valor,
        moeda: s.moeda, por: who(s), quando: s.atualizado_em, novo: s.criado_em > seen });
    }
  }
  out.sort((a, b) => (a.quando < b.quando ? 1 : -1));
  return out.slice(0, ACTIVITY_LIMIT);
}
