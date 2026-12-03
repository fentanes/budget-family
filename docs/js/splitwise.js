// Leitura das planilhas exportadas do Splitwise ("Exportar como planilha", um CSV por grupo).
// Cada coluna de pessoa traz (pago − devido). Com 2 pessoas, quem tem valor positivo pagou
// a despesa e o outro deve exatamente esse valor. Funções puras: testadas em tests/splitwise.test.mjs.
import { parseCSV, hash } from './csv.js';

const MESES = {
  janeiro: 1, fevereiro: 2, marco: 3, março: 3, abril: 4, maio: 5, junho: 6, julho: 7, agosto: 8,
  setembro: 9, outubro: 10, novembro: 11, dezembro: 12,
  january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8,
  september: 9, october: 10, november: 11, december: 12
};
const PAYMENT_CATS = new Set(['pagamento', 'payment']);
const cents = (s) => Math.round(Number(String(s).replace(/,/g, '')) * 100);
const first = (s) => String(s || '').trim().split(/\s+/)[0].toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/** "Casa Abril 2025 (79752860).csv" → { name: "Casa Abril 2025", id: "79752860" } */
export function groupFromFileName(fileName) {
  const base = String(fileName).replace(/\.csv$/i, '').normalize('NFC');
  const m = base.match(/^(.*)\s+\((\d+)\)$/);
  return m ? { name: m[1].trim(), id: m[2] } : { name: base.trim(), id: '' };
}

/** Mês de referência pelo nome do grupo: "Casa Abril 2025" → "2025-04". Sem ano no nome, usa o ano mais comum das datas. */
export function refMonthFromName(name, dates = []) {
  const words = String(name).toLowerCase().normalize('NFC').split(/[\s\-_/]+/);
  let mon = 0;
  let year = '';
  for (const w of words) {
    if (!mon && MESES[w]) mon = MESES[w];
    if (/^(19|20)\d{2}$/.test(w)) year = w;
  }
  if (!mon) return '';
  if (!year) {
    const count = {};
    for (const d of dates) { const y = String(d).slice(0, 4); count[y] = (count[y] || 0) + 1; }
    year = Object.keys(count).sort((a, b) => count[b] - count[a])[0] || '';
  }
  return year ? `${year}-${String(mon).padStart(2, '0')}` : '';
}

/**
 * Lê um CSV do Splitwise.
 * people: [{ key: 'rafael', nome: 'Rafael' }, { key: 'esposa', nome: 'Fernanda' }]
 * Devolve { name, id, refMonth, grupo, columns, couple, expenses[], settlements[], balance }.
 * balance = saldo do primeiro da lista (positivo: tem a receber), em unidades.
 */
export function parseSplitwise(text, fileName, people) {
  const { name, id } = groupFromFileName(fileName);
  const rows = parseCSV(text).filter((r) => r.some((c) => String(c).trim() !== ''));
  const header = rows[0] || [];
  const columns = header.slice(5).map((c) => String(c).trim());
  const data = rows.slice(1).filter((r) => r[0] && r[1] !== 'Saldo total' && r[1] !== 'Total balance');
  const refMonth = refMonthFromName(name, data.map((r) => r[0]));
  const out = { name, id, refMonth, grupo: refMonth ? '' : name, columns, couple: false, expenses: [], settlements: [], balance: 0, rowsInFile: data.length };
  if (columns.length !== 2) return out;

  // Liga cada coluna a uma pessoa do app pelo primeiro nome; se não bater, a outra coluna fica com a outra pessoa.
  const [p0, p1] = people;
  let idx0 = columns.findIndex((c) => first(c) === first(p0.nome));
  let idx1 = columns.findIndex((c) => first(c) === first(p1.nome));
  if (idx0 < 0 && idx1 >= 0) idx0 = 1 - idx1;
  if (idx1 < 0 && idx0 >= 0) idx1 = 1 - idx0;
  if (idx0 < 0 || idx1 < 0 || idx0 === idx1) return { ...out, error: `Não reconheci as pessoas: ${columns.join(', ')}` };
  out.couple = true;

  const seen = {};
  let bal = 0;
  for (const r of data) {
    const [date, desc, cat, cost, cur] = r;
    const v0 = cents(r[5 + idx0]);
    const total = cents(cost);
    if (!date || !Number.isFinite(total) || !Number.isFinite(v0)) continue;
    const base = [date, desc, total, v0].join('|');
    seen[base] = (seen[base] || 0) + 1;
    const import_id = `sw:${id || hash(name)}:${hash(base + '#' + seen[base])}`;
    const common = { data: date, moeda: (cur || 'CAD').trim(), mes_ref: refMonth, import_id };
    bal += v0;
    if (PAYMENT_CATS.has(String(cat).trim().toLowerCase())) {
      out.settlements.push({ ...common, de: v0 > 0 ? p0.key : p1.key, para: v0 > 0 ? p1.key : p0.key, valor: Math.abs(v0) / 100, nota: desc.trim() });
      continue;
    }
    // v0 > 0: p0 pagou e p1 deve v0. v0 < 0: p1 pagou e p0 deve |v0|. v0 = 0: um só pagou e ficou com tudo.
    const payer = v0 >= 0 ? p0.key : p1.key;
    const owedByOther = Math.min(Math.abs(v0), total);
    const parts = { [p0.key]: 0, [p1.key]: 0 };
    parts[payer] = total - owedByOther;
    parts[payer === p0.key ? p1.key : p0.key] = owedByOther;
    const equal = parts[p0.key] === parts[p1.key]; // centavo ímpar: 'exato', para o saldo bater com o Splitwise
    out.expenses.push({
      ...common,
      descricao: desc.trim() || '(sem descrição)',
      categoria: String(cat).trim(),
      icone: SPLITWISE_ICONS[String(cat).trim()] || '🧾',
      valor: total / 100,
      pago_por: payer,
      divisao_tipo: equal ? 'igual' : 'exato',
      [`parte_${p0.key}`]: parts[p0.key] / 100,
      [`parte_${p1.key}`]: parts[p1.key] / 100,
      grupo: out.grupo,
      nota: v0 === 0 ? 'Splitwise: sem divisão' : ''
    });
  }
  out.balance = bal / 100;
  return out;
}

/** Ícones para as categorias do Splitwise (em português e inglês). */
export const SPLITWISE_ICONS = {
  'Geral': '🧾', 'General': '🧾', 'Mercado': '🛒', 'Groceries': '🛒', 'Jantar fora': '🍽️', 'Dining out': '🍽️',
  'Produtos de limpeza': '🧴', 'Household supplies': '🧴', 'Casa - Outros': '🏠', 'Home - Other': '🏠',
  'Seguro': '🛡️', 'Insurance': '🛡️', 'Combustível': '⛽', 'Gas/fuel': '⛽', 'Animais de estimação': '🐾', 'Pets': '🐾',
  'Carro': '🚗', 'Car': '🚗', 'Bebidas alcoólicas': '🍷', 'Liquor': '🍷', 'TV/Telefone/Internet': '📡', 'TV/Phone/Internet': '📡',
  'Eletricidade': '💡', 'Electricity': '💡', 'Móveis': '🛋️', 'Furniture': '🛋️', 'Estacionamento': '🅿️', 'Parking': '🅿️',
  'Entretenimento - Outros': '🎉', 'Entertainment - Other': '🎉', 'Música': '🎵', 'Music': '🎵', 'Aluguel': '🏠', 'Rent': '🏠',
  'Presentes': '🎁', 'Gifts': '🎁', 'Táxi': '🚕', 'Taxi': '🚕', 'Serviços públicos - Outros': '🧾', 'Utilities - Other': '🧾',
  'Vestuário': '👕', 'Clothing': '👕', 'Comidas e bebidas - Outros': '🥡', 'Food and drink - Other': '🥡',
  'Esportes': '⚽', 'Sports': '⚽', 'Limpeza': '🧹', 'Cleaning': '🧹', 'Manutenção': '🔧', 'Maintenance': '🔧',
  'Bicicleta': '🚲', 'Bicycle': '🚲', 'Filmes': '🎬', 'Movies': '🎬', 'Avião': '✈️', 'Plane': '✈️',
  'Empréstimo': '💳', 'Loan': '💳', 'Aquecimento/gás': '🔥', 'Heat/gas': '🔥', 'Vida - Outros': '🌱', 'Life - Other': '🌱',
  'Transporte - Outros': '🚌', 'Transportation - Other': '🚌', 'Despesas médicas': '💊', 'Medical expenses': '💊',
  'Eletrônicos': '📱', 'Electronics': '📱', 'Impostos': '🏛️', 'Taxes': '🏛️', 'Ônibus/trem': '🚆', 'Bus/train': '🚆',
  'Hotel': '🏨', 'Água': '💧', 'Water': '💧', 'Lixo': '🗑️', 'Trash': '🗑️', 'Jogos': '🎮', 'Games': '🎮',
  'Educação': '🎓', 'Education': '🎓', 'Cuidados com crianças': '🧸', 'Childcare': '🧸', 'Hipoteca': '🏦', 'Mortgage': '🏦'
};
