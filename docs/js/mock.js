// Backend falso para o modo demonstração (?demo=1). Guarda tudo no localStorage
// deste aparelho e imita as respostas do Apps Script. Nada vai para a planilha.
import { splitEqual } from './money.js';
import { materialize } from './recurring.js';
import { merchantKey } from './csv.js';

const DB_KEY = 'bf.demo.db';
const CATS = [
  ['Mercado', '🛒'], ['Restaurante', '🍽️'], ['Casa', '🏠'], ['Contas', '💡'],
  ['Transporte', '🚗'], ['Saúde', '💊'], ['Lazer', '🎉'], ['Viagem', '✈️'],
  ['Compras', '🛍️'], ['Pets', '🐾'], ['Presentes', '🎁'], ['Outros', '📦']
].map(([nome, icone], i) => ({ id: 'c' + (i + 1), nome, icone }));

const uid = (p) => p + Math.random().toString(16).slice(2, 14);
const c = (v) => Math.round(Number(v) * 100);
const pad = (n) => String(n).padStart(2, '0');
const localISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fail = (message, code = 'BAD_REQUEST') => Object.assign(new Error(message), { code });

function seed() {
  const today = new Date();
  const ym = localISO(today).slice(0, 7);
  const now = new Date().toISOString();
  const db = { expenses: [], settlements: [], recurring: [] };
  const add = (dia, descricao, categoria, valor, pago_por) => {
    const p = splitEqual(c(valor), pago_por);
    db.expenses.push({
      id: uid('d'), data: `${ym}-${dia}`, descricao, categoria, valor, moeda: 'CAD', pago_por,
      divisao_tipo: 'igual', parte_rafael: p.rafael / 100, parte_esposa: p.esposa / 100,
      recibo_url: '', recorrente_id: '', import_id: '', criado_por: pago_por, criado_em: now, atualizado_em: now
    });
  };
  add('01', 'Aluguel', 'Casa', 2100, 'rafael');
  add('01', 'Costco', 'Mercado', 187.43, 'esposa');
  add('01', 'Jantar sushi', 'Restaurante', 64.9, 'rafael');

  // Financiamento do carro em andamento: 10 de 48 pagas, vence dia 15; começa 2 meses atrás
  // para a demonstração já mostrar as parcelas 11 e 12 lançadas automaticamente.
  const start = new Date(today.getFullYear(), today.getMonth() - 2, 15);
  db.recurring.push(rule('Parcela do carro', 'Transporte', 489.5, 'rafael', 'mensal', localISO(start), 48, 10));
  db.recurring.push(rule('Netflix', 'Lazer', 20.99, 'esposa', 'mensal', `${ym}-05`, 0, 0));
  return db;

  function rule(descricao, categoria, valor, pago_por, frequencia, proxima_data, total, geradas) {
    const p = splitEqual(c(valor), pago_por);
    return {
      id: uid('r'), descricao, categoria, valor, moeda: 'CAD', pago_por, divisao_tipo: 'igual',
      parte_rafael: p.rafael / 100, parte_esposa: p.esposa / 100, frequencia,
      dia: Number(proxima_data.slice(8, 10)), proxima_data, ativa: 'TRUE', criado_por: 'rafael',
      criado_em: now, atualizado_em: now, data_fim: '', parcelas_total: total, parcelas_geradas: geradas
    };
  }
}

function load() {
  const raw = localStorage.getItem(DB_KEY);
  const db = raw ? JSON.parse(raw) : seed();
  db.recurring ||= [];
  runRecurring(db);
  save(db);
  return db;
}
const save = (db) => localStorage.setItem(DB_KEY, JSON.stringify(db));

/** Equivalente ao gatilho diário do Apps Script: roda a cada chamada na demonstração. */
function runRecurring(db) {
  const existing = new Set(db.expenses.filter((e) => e.recorrente_id).map((e) => `${e.recorrente_id}|${e.data}`));
  const { created, rules } = materialize(db.recurring, localISO(new Date()), existing);
  db.recurring = rules;
  created.forEach((e) => db.expenses.push({ ...e, id: uid('d') }));
  return created.length;
}

function boot() {
  return {
    me: { key: 'rafael', email: 'demo@example.com', nome: 'Rafael' },
    people: [{ key: 'rafael', nome: 'Rafael' }, { key: 'esposa', nome: 'Esposa' }],
    moeda_padrao: 'CAD',
    categorias: CATS
  };
}

function month(db, m) {
  const desc = (a, b) => (a.data !== b.data ? (a.data < b.data ? 1 : -1) : (a.criado_em < b.criado_em ? 1 : -1));
  const exps = db.expenses.filter((e) => e.data.slice(0, 7) === m).sort(desc);
  const sets = db.settlements.filter((s) => s.data.slice(0, 7) === m).sort(desc);
  const totals = {};
  exps.forEach((e) => {
    const t = totals[e.moeda] ||= { total: 0, pago: { rafael: 0, esposa: 0 }, parte: { rafael: 0, esposa: 0 } };
    t.total += c(e.valor); t.pago[e.pago_por] += c(e.valor);
    t.parte.rafael += c(e.parte_rafael); t.parte.esposa += c(e.parte_esposa);
  });
  Object.values(totals).forEach((t) => {
    t.total /= 100;
    for (const p of ['rafael', 'esposa']) { t.pago[p] /= 100; t.parte[p] /= 100; }
  });
  const by = {};
  db.expenses.forEach((e) => {
    const b = by[e.moeda] ||= { rafael: 0, esposa: 0 };
    b[e.pago_por] += c(e.valor); b.rafael -= c(e.parte_rafael); b.esposa -= c(e.parte_esposa);
  });
  db.settlements.forEach((s) => {
    const b = by[s.moeda] ||= { rafael: 0, esposa: 0 };
    b[s.de] += c(s.valor); b[s.para] -= c(s.valor);
  });
  const balance = Object.keys(by).sort().map((m2) => ({ moeda: m2, rafael: by[m2].rafael / 100, esposa: by[m2].esposa / 100 }));
  return { month: m, expenses: exps, settlements: sets, totals, balance };
}

function upsert(list, item, prefix) {
  const now = new Date().toISOString();
  if (item.id) {
    const i = list.findIndex((x) => x.id === item.id);
    if (i < 0) throw fail('Registro não encontrado.', 'NOT_FOUND');
    list[i] = { ...list[i], ...item, atualizado_em: now };
    return list[i].id;
  }
  const rec = { ...item, id: uid(prefix), criado_por: 'rafael', criado_em: now, atualizado_em: now };
  list.push(rec);
  return rec.id;
}

/** Aplica divisão igual / partes como o servidor faz. */
function withParts(x) {
  x.valor = c(x.valor) / 100;
  if (x.divisao_tipo === 'igual') {
    const p = splitEqual(c(x.valor), x.pago_por);
    x.parte_rafael = p.rafael / 100; x.parte_esposa = p.esposa / 100;
  } else if (c(x.parte_rafael) + c(x.parte_esposa) !== c(x.valor)) {
    throw fail('As partes precisam somar o valor total.');
  }
  return x;
}

const sortRules = (list) => [...list].sort((a, b) => {
  const aa = a.ativa === 'TRUE', bb = b.ativa === 'TRUE';
  if (aa !== bb) return aa ? -1 : 1;
  return a.proxima_data < b.proxima_data ? -1 : 1;
});

const SAMPLE_RECEIPT = () => {
  const d = new Date(Date.now() - 864e5);
  const p = (n) => String(n).padStart(2, '0');
  return [
    'COSTCO', 'WHOLESALE', 'Prince George #255', '2555 Recplace Dr', 'Member 111234567890',
    'E 1234567 KS ORGANIC EGGS 8.99', 'E 99887 BANANAS 2.29', 'E 45678 KS PAPER TOWEL 24.99',
    'E 33221 OLIVE OIL 2L 21.49', 'SUBTOTAL 57.76', 'GST 5% 1.25', 'PST 7% 1.75', '**** TOTAL 60.76',
    'VISA 60.76', 'CHANGE 0.00', `${p(d.getMonth() + 1)}/${p(d.getDate())}/${d.getFullYear()} 14:32`,
    'TOTAL NUMBER OF ITEMS SOLD = 4', 'THANK YOU! PLEASE COME AGAIN'
  ].join('\n');
};

export async function handle({ action, payload = {} }) {
  await new Promise((r) => setTimeout(r, 250)); // simula a latência
  const db = load();
  const view = () => (payload.month ? month(db, payload.month) : null);
  switch (action) {
    case 'login': return { ...boot(), session: 'demo', exp: Date.now() + 864e5 * 60 };
    case 'bootstrap': return boot();
    case 'logout': localStorage.removeItem(DB_KEY); return { ok: true };
    case 'getMonth': return month(db, payload.month);
    case 'saveExpense': {
      const x = withParts({ ...payload.expense });
      if (!x.id) { x.recorrente_id = ''; x.import_id = ''; x.recibo_url = ''; }
      const id = upsert(db.expenses, x, 'd'); save(db); return { id, view: view() };
    }
    case 'deleteExpense':
      db.expenses = db.expenses.filter((e) => e.id !== payload.id); save(db); return { id: payload.id, view: view() };
    case 'saveSettlement': {
      const id = upsert(db.settlements, { ...payload.settlement }, 'a'); save(db); return { id, view: view() };
    }
    case 'deleteSettlement':
      db.settlements = db.settlements.filter((s) => s.id !== payload.id); save(db); return { id: payload.id, view: view() };

    case 'listRecurring': return { list: sortRules(db.recurring) };
    case 'saveRecurring': {
      const x = withParts({ ...payload.recurring });
      x.dia = Number(x.proxima_data.slice(8, 10));
      x.parcelas_total = Number(x.parcelas_total) || 0;
      x.parcelas_geradas = Number(x.parcelas_geradas) || 0;
      x.ativa = x.ativa === false ? 'FALSE' : 'TRUE';
      x.data_fim = x.data_fim || '';
      if (x.parcelas_total && x.parcelas_geradas > x.parcelas_total) throw fail('Parcelas já pagas não pode passar do total.');
      const id = upsert(db.recurring, x, 'r');
      const created = runRecurring(db);
      save(db);
      return { id, created, list: sortRules(db.recurring), view: view() };
    }
    case 'deleteRecurring':
      db.recurring = db.recurring.filter((r) => r.id !== payload.id); save(db);
      return { id: payload.id, list: sortRules(db.recurring) };

    case 'importPreview': {
      const wanted = new Set((payload.items || []).map((i) => i.import_id));
      const imported = db.expenses.filter((e) => e.import_id && wanted.has(e.import_id)).map((e) => e.import_id);
      const suggestions = {};
      [...db.expenses].sort((a, b) => (a.criado_em < b.criado_em ? 1 : -1)).forEach((e) => {
        const k = merchantKey(e.descricao);
        if (!k) return;
        const other = e.pago_por === 'rafael' ? e.parte_esposa : e.parte_rafael;
        const sug = { categoria: e.categoria, modo: other > 0 ? 'dividir' : 'meu' };
        // Chave com 2 palavras e, como reserva, só a primeira ("COSTCO").
        [k, k.split(' ')[0]].forEach((kk) => { if (!suggestions[kk]) suggestions[kk] = sug; });
      });
      return { imported, suggestions };
    }
    case 'importExpenses': {
      const have = new Set(db.expenses.map((e) => e.import_id).filter(Boolean));
      let created = 0, skipped = 0;
      const now = new Date().toISOString();
      for (const it of payload.items || []) {
        if (have.has(it.import_id)) { skipped++; continue; }
        have.add(it.import_id);
        const meu = it.modo === 'meu';
        const x = withParts({
          data: it.data, descricao: it.descricao, categoria: it.categoria, valor: it.valor, moeda: it.moeda,
          pago_por: it.pago_por, divisao_tipo: meu ? 'exato' : 'igual',
          parte_rafael: meu && it.pago_por === 'rafael' ? it.valor : 0,
          parte_esposa: meu && it.pago_por === 'esposa' ? it.valor : 0
        });
        db.expenses.push({ ...x, id: uid('d'), recibo_url: '', recorrente_id: '', import_id: it.import_id, criado_por: 'rafael', criado_em: now, atualizado_em: now });
        created++;
      }
      save(db);
      return { created, skipped, view: view() };
    }
    case 'readReceipt':
      // Demonstração: devolve o texto de um recibo de exemplo, como o OCR do Google faria.
      await new Promise((r) => setTimeout(r, 900));
      return { text: SAMPLE_RECEIPT() };
    default: throw fail('Ação desconhecida: ' + action);
  }
}
