// Backend falso para o modo demonstração (?demo=1). Guarda tudo no localStorage
// deste aparelho e imita as respostas do Apps Script. Nada vai para a planilha.
import { splitEqual } from './money.js';
import { materialize } from './recurring.js';
import { merchantKey } from './csv.js';
import { buildFeed, buildActivity, listGroups, groupStats, computeBalance, fold, refMonth } from './feed.js';
import { SPLITWISE_ICONS } from './splitwise.js';
import { ownerOf, diffRecords } from './rules.js';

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
  // "Última visita" uma hora atrás: o que a esposa lançou aparece como atividade recente.
  const db = { expenses: [], settlements: [], recurring: [], seen: new Date(Date.now() - 36e5).toISOString() };
  const monthAgo = (n) => localISO(new Date(today.getFullYear(), today.getMonth() - n, 1)).slice(0, 7);
  const add = (data, descricao, categoria, valor, pago_por, extra = {}) => {
    const p = splitEqual(c(valor), pago_por);
    const when = data.slice(0, 7) === ym ? now : `${data}T12:00:00.000Z`;
    db.expenses.push({
      id: uid('d'), data, descricao, categoria, valor, moeda: 'CAD', pago_por,
      divisao_tipo: 'igual', parte_rafael: p.rafael / 100, parte_esposa: p.esposa / 100,
      recibo_url: '', recorrente_id: '', import_id: '', nota: '', grupo: '',
      criado_por: pago_por, criado_em: when, atualizado_em: when, atualizado_por: pago_por, ...extra
    });
  };
  add(`${ym}-01`, 'Aluguel', 'Casa', 2100, 'rafael');
  add(`${ym}-01`, 'Costco', 'Mercado', 187.43, 'esposa', { nota: 'Compras do mês' });
  add(`${ym}-01`, 'Jantar sushi', 'Restaurante', 64.9, 'rafael');
  add(`${monthAgo(1)}-27`, 'Hydro', 'Contas', 55, 'esposa');
  add(`${monthAgo(1)}-24`, 'Superstore', 'Mercado', 144.32, 'esposa');
  add(`${monthAgo(1)}-18`, 'Cheryl\'s place', 'Restaurante', 51.06, 'rafael');
  add(`${monthAgo(1)}-01`, 'Aluguel', 'Casa', 2100, 'rafael');
  add(`${monthAgo(2)}-12`, 'Hotel Copacabana', 'Viagem', 620, 'rafael', { grupo: 'Férias Rio' });
  add(`${monthAgo(2)}-10`, 'Passagens', 'Viagem', 1480, 'esposa', { grupo: 'Férias Rio' });
  add(`${monthAgo(2)}-03`, 'Costco', 'Mercado', 226.66, 'esposa');
  add(`${monthAgo(2)}-01`, 'Aluguel', 'Casa', 2100, 'rafael');
  add(`${monthAgo(3)}-15`, 'Walmart', 'Compras', 44, 'esposa');
  add(`${monthAgo(3)}-01`, 'Aluguel', 'Casa', 2100, 'rafael');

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
    me: { key: 'rafael', email: 'demo@example.com', nome: load().nome_rafael || 'Rafael' },
    people: [{ key: 'rafael', nome: load().nome_rafael || 'Rafael' }, { key: 'esposa', nome: 'Esposa' }],
    moeda_padrao: 'CAD',
    categorias: [...CATS, ...(load().categoriasExtra || [])]
  };
}

function month(db, m) {
  const desc = (a, b) => (a.data !== b.data ? (a.data < b.data ? 1 : -1) : (a.criado_em < b.criado_em ? 1 : -1));
  const exps = db.expenses.filter((e) => refMonth(e) === m).sort(desc);
  const sets = db.settlements.filter((s) => refMonth(s) === m).sort(desc);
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
    list[i] = { ...list[i], ...item, atualizado_em: now, atualizado_por: 'rafael' };
    return list[i].id;
  }
  const rec = { ...item, id: uid(prefix), criado_por: 'rafael', criado_em: now, atualizado_em: now, atualizado_por: 'rafael' };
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
  const res = await dispatch(action, payload, db);
  const mutations = ['saveExpense', 'deleteExpense', 'saveSettlement', 'deleteSettlement', 'saveRecurring', 'deleteRecurring', 'importExpenses', 'importSplitwise', 'createGroup', 'renameGroup', 'deleteGroup', 'saveGroup', 'restore'];
  if (res && payload.feed && mutations.includes(action)) res.feed = feed(load(), payload.feed);
  return res;
}

function feed(db, p = {}) {
  const out = buildFeed(db.expenses, db.settlements, {
    offset: Number(p.offset) || 0, count: Number(p.count) || 3, grupo: p.grupo || '', q: p.q || '', today: localISO(new Date())
  });
  out.balance = computeBalance(db.expenses, db.settlements);
  out.grupos = listGroups(db.expenses, db.grupos || []);
  out.gruposInfo = groupStats(db.expenses);
  out.gruposCfg = db.gruposCfg || {};
  out.activity = db.seen ? buildActivity(db.expenses, db.settlements, 'rafael', db.seen) : [];
  return out;
}

// O usuário da demonstração é sempre o Rafael.
const ME = 'rafael';
const NAMES = { rafael: 'Rafael', esposa: 'Esposa' };
function assertOwner(rec, verbo = 'alterar') {
  const dono = ownerOf(rec);
  if (dono && dono !== ME) throw fail(`Só ${NAMES[dono] || dono} pode ${verbo} este lançamento.`, 'NOT_OWNER');
}
function log(db, tipo, acao, before, after) {
  const rec = after || before || {};
  const h = {
    id: uid('h'), quando: new Date().toISOString(), por: ME, tipo, registro_id: rec.id || '', acao,
    descricao: tipo === 'acerto' ? 'Acerto' : rec.descricao || '',
    mudancas: acao === 'alterou' ? diffRecords(before, after) : {},
    snapshot: acao === 'excluiu' ? { ...before } : null, restaurado_em: ''
  };
  if (acao === 'alterou' && !Object.keys(h.mudancas).length) return '';
  (db.history ||= []).push(h);
  return h.id;
}
function removeRecord(db, key, tipo, id) {
  const old = db[key].find((r) => r.id === id);
  if (!old) throw fail('Registro não encontrado (talvez já excluído).', 'NOT_FOUND');
  assertOwner(old, 'excluir');
  db[key] = db[key].filter((r) => r.id !== id);
  const undo = log(db, tipo, 'excluiu', old, null);
  save(db);
  return { id, undo };
}

async function dispatch(action, payload, db) {
  const view = () => (payload.month ? month(db, payload.month) : null);
  switch (action) {
    case 'getFeed': return feed(db, payload);
    case 'createGroup': {
      const nome = String(payload.nome || '').trim().slice(0, 60);
      if (!nome) throw fail('Dê um nome ao grupo.');
      const all = listGroups(db.expenses, db.grupos || []);
      const existing = all.find((g) => fold(g) === fold(nome));
      if (existing) return { nome: existing };
      db.grupos = [...(db.grupos || []), nome];
      save(db);
      return { nome };
    }
    case 'renameGroup': {
      const de = String(payload.de || '').trim();
      const para = String(payload.para || '').trim().slice(0, 60);
      if (!para) throw fail('Dê um nome ao grupo.');
      if (para === de) return { nome: para };
      const clash = listGroups(db.expenses, db.grupos || []).find((g) => g !== de && fold(g) === fold(para));
      if (clash) throw fail(`Já existe um grupo chamado "${clash}".`);
      for (const e of db.expenses) if (e.grupo === de) e.grupo = para;
      db.grupos = [...(db.grupos || []).filter((g) => g !== de), para];
      save(db);
      return { nome: para };
    }
    case 'saveGroup': {
      const cfg = {};
      const x = payload.cfg || {};
      if (x.icone) cfg.icone = String(x.icone).slice(0, 8);
      if (x.pct !== '' && x.pct != null) {
        const pct = Math.round(Number(x.pct) * 100) / 100;
        if (!(pct >= 0 && pct <= 100)) throw fail('Divisão padrão inválida (0 a 100%).');
        cfg.pct = pct;
      }
      if (x.moeda) cfg.moeda = x.moeda;
      if (x.arquivado) cfg.arquivado = true;
      const novo = String(payload.novoNome || payload.nome || '').trim();
      const res = payload.nome
        ? await dispatch('renameGroup', { de: payload.nome, para: novo }, db)
        : await dispatch('createGroup', { nome: novo }, db);
      db.gruposCfg ||= {};
      if (payload.nome && payload.nome !== res.nome) delete db.gruposCfg[payload.nome];
      db.gruposCfg[res.nome] = cfg;
      save(db);
      return res;
    }
    case 'deleteGroup': {
      const nome = payload.nome;
      const before = db.expenses.length;
      let n = 0;
      if (db.gruposCfg) delete db.gruposCfg[nome];
      if (payload.despesas === 'apagar') {
        const doGrupo = db.expenses.filter((e) => e.grupo === nome);
        doGrupo.forEach((e) => assertOwner(e, 'excluir'));
        db.expenses = db.expenses.filter((e) => e.grupo !== nome);
        doGrupo.forEach((e) => log(db, 'despesa', 'excluiu', e, null));
      }
      else for (const e of db.expenses) if (e.grupo === nome) { e.grupo = ''; n++; }
      db.grupos = (db.grupos || []).filter((g) => g !== nome);
      save(db);
      return { nome, despesas: payload.despesas === 'apagar' ? before - db.expenses.length : n };
    }
    case 'markSeen': db.seen = new Date().toISOString(); save(db); return { ok: true };
    case 'login': return { ...boot(), session: 'demo', exp: Date.now() + 864e5 * 60 };
    case 'bootstrap': return boot();
    case 'logout': localStorage.removeItem(DB_KEY); return { ok: true };
    case 'getMonth': return month(db, payload.month);
    case 'saveExpense': {
      const x = withParts({ ...payload.expense });
      if (!x.id) { x.recorrente_id = ''; x.import_id = ''; x.recibo_url = ''; }
      const old = x.id ? db.expenses.find((e) => e.id === x.id) : null;
      if (old) assertOwner(old);
      const before = old ? { ...old } : null;
      const id = upsert(db.expenses, x, 'd');
      log(db, 'despesa', before ? 'alterou' : 'criou', before, db.expenses.find((e) => e.id === id));
      save(db); return { id, view: view() };
    }
    case 'deleteExpense': return removeRecord(db, 'expenses', 'despesa', payload.id);
    case 'saveSettlement': {
      const old = payload.settlement.id ? db.settlements.find((r) => r.id === payload.settlement.id) : null;
      if (old) assertOwner(old);
      const before = old ? { ...old } : null;
      const id = upsert(db.settlements, { ...payload.settlement }, 'a');
      log(db, 'acerto', before ? 'alterou' : 'criou', before, db.settlements.find((r) => r.id === id));
      save(db); return { id, view: view() };
    }
    case 'deleteSettlement': return removeRecord(db, 'settlements', 'acerto', payload.id);
    case 'getHistory': {
      const list = (db.history || []).filter((h) => h.registro_id === payload.id)
        .sort((a, b) => (a.quando < b.quando ? 1 : -1))
        .map((h) => ({ quando: h.quando, por: h.por, acao: h.acao, mudancas: h.mudancas || {} }));
      return { list };
    }
    case 'listTrash': {
      const since = new Date(Date.now() - 30 * 864e5).toISOString();
      const list = (db.history || []).filter((h) => h.acao === 'excluiu' && !h.restaurado_em && h.quando >= since && h.snapshot)
        .sort((a, b) => (a.quando < b.quando ? 1 : -1))
        .map((h) => ({ id: h.id, quando: h.quando, por: h.por, tipo: h.tipo, descricao: h.descricao,
          valor: h.snapshot.valor, moeda: h.snapshot.moeda, data: h.snapshot.data, dono: ownerOf(h.snapshot) }));
      return { list };
    }
    case 'restore': {
      const h = (db.history || []).find((x) => x.id === payload.id);
      if (!h || h.acao !== 'excluiu' || !h.snapshot) throw fail('Item não está mais na lixeira.', 'NOT_FOUND');
      if (h.restaurado_em) throw fail('Este item já foi restaurado.');
      assertOwner(h.snapshot, 'restaurar');
      const key = h.tipo === 'acerto' ? 'settlements' : 'expenses';
      if (db[key].some((r) => r.id === h.snapshot.id)) throw fail('Este lançamento já existe.');
      db[key].push({ ...h.snapshot });
      h.restaurado_em = new Date().toISOString();
      log(db, h.tipo, 'restaurou', null, h.snapshot);
      save(db);
      return { id: h.snapshot.id, tipo: h.tipo };
    }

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
        db.expenses.push({ ...x, grupo: String(payload.grupo || '').slice(0, 60), id: uid('d'), recibo_url: '', recorrente_id: '', import_id: it.import_id, criado_por: 'rafael', criado_em: now, atualizado_em: now });
        created++;
      }
      save(db);
      return { created, skipped, view: view() };
    }
    case 'importSplitwise': {
      // Planilhas do Splitwise: despesas com as partes exatas, acertos, grupo e mês de referência.
      const have = new Set([...db.expenses, ...db.settlements].map((x) => x.import_id).filter(Boolean));
      let created = 0, settled = 0, skipped = 0;
      const known = new Set([...CATS, ...(db.categoriasExtra || [])].map((k) => k.nome));
      for (const it of payload.expenses || []) {
        if (have.has(it.import_id)) { skipped++; continue; }
        have.add(it.import_id);
        if (it.categoria && !known.has(it.categoria)) {
          known.add(it.categoria);
          (db.categoriasExtra ||= []).push({ id: uid('c'), nome: it.categoria, icone: SPLITWISE_ICONS[it.categoria] || '🧾' });
        }
        const x = withParts({ ...it, divisao_tipo: it.divisao_tipo === 'igual' ? 'igual' : 'exato' });
        // Atividade na data original e em nome de quem pagou (o Splitwise não diz quem lançou).
        const when = `${it.data}T20:00:00.000Z`;
        db.expenses.push({ ...x, id: uid('d'), recibo_url: '', recorrente_id: '', criado_por: x.pago_por, criado_em: when, atualizado_em: when, atualizado_por: x.pago_por });
        created++;
      }
      for (const it of payload.settlements || []) {
        if (have.has(it.import_id)) { skipped++; continue; }
        have.add(it.import_id);
        const when = `${it.data}T20:00:00.000Z`;
        db.settlements.push({ ...it, id: uid('a'), criado_por: it.de, criado_em: when, atualizado_em: when, atualizado_por: it.de });
        settled++;
      }
      save(db);
      return { created, settled, skipped, categorias: [...CATS, ...(db.categoriasExtra || [])] };
    }
    case 'updateProfile':
      db.nome_rafael = String(payload.nome || '').trim().slice(0, 40) || 'Rafael'; save(db); return boot();
    case 'pushKey': case 'savePush': case 'deletePush': case 'testPush':
      throw fail('Na demonstração os avisos ficam desligados.');
    case 'pushInbox': return { items: [] };
    case 'readReceipt':
      // Demonstração: devolve o texto de um recibo de exemplo, como o OCR do Google faria.
      await new Promise((r) => setTimeout(r, 900));
      return { text: SAMPLE_RECEIPT() };
    default: throw fail('Ação desconhecida: ' + action);
  }
}
