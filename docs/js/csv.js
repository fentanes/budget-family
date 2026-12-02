// Leitura de extratos de cartão em CSV, 100% no aparelho (nada sobe antes da confirmação).
// Funciona com os formatos mais comuns de bancos canadenses e brasileiros:
// com ou sem cabeçalho, separador , ; ou tab, valor único (com sinal) ou colunas
// Débito/Crédito, datas AAAA-MM-DD, MM/DD/AAAA, DD/MM/AAAA ou "Dec 01, 2026".
// Funções puras: testadas em tests/csv.test.mjs.

/** Texto CSV → matriz de strings (RFC 4180: aspas, aspas duplas escapadas, quebras de linha dentro de aspas). */
export function parseCSV(text) {
  text = String(text).replace(/^﻿/, '');
  const delim = detectDelimiter(text);
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
      } else cell += ch;
    } else if (ch === '"' && cell.trim() === '') {
      quoted = true; cell = '';
    } else if (ch === delim) {
      row.push(cell.trim()); cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell.trim()); cell = '';
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell.trim());
  if (row.some((c) => c !== '')) rows.push(row);
  return rows;
}

export function detectDelimiter(text) {
  const sample = text.split(/\r?\n/).slice(0, 10).join('\n');
  const count = (d) => sample.split('').filter((c) => c === d).length;
  const cands = [',', ';', '\t'].map((d) => [d, count(d)]).sort((a, b) => b[1] - a[1]);
  return cands[0][1] > 0 ? cands[0][0] : ',';
}

/* ---------- datas ---------- */

export const MONTHS = {
  jan: 1, feb: 2, fev: 2, mar: 3, apr: 4, abr: 4, may: 5, mai: 5, jun: 6, jul: 7,
  aug: 8, ago: 8, sep: 9, set: 9, oct: 10, out: 10, nov: 11, dec: 12, dez: 12
};
const pad = (n) => String(n).padStart(2, '0');
const fullYear = (y) => (y < 100 ? 2000 + y : y);

/** Monta AAAA-MM-DD validando o dia (31/02 → null). Ano com 2 dígitos = 20xx. */
export function iso(y, m, d) {
  y = fullYear(Number(y)); m = Number(m); d = Number(d);
  if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31 && y >= 1990 && y <= 2100)) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCMonth() !== m - 1) return null; // 31/02 etc.
  return `${y}-${pad(m)}-${pad(d)}`;
}

/** fmt: 'MDY' | 'DMY' (só importa para datas numéricas ambíguas como 03/04/2026). */
export function parseDate(s, fmt = 'MDY') {
  s = String(s || '').trim();
  let m;
  if ((m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/))) return iso(m[1], m[2], m[3]);
  if ((m = s.match(/^(\d{4})(\d{2})(\d{2})$/))) return iso(m[1], m[2], m[3]);
  if ((m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})\b/))) {
    return fmt === 'DMY' ? iso(m[3], m[2], m[1]) : iso(m[3], m[1], m[2]);
  }
  if ((m = s.match(/^([A-Za-z]{3})[a-z]*\.?[\s-]+(\d{1,2}),?[\s-]+(\d{2,4})/))) {
    const mo = MONTHS[m[1].toLowerCase()];
    return mo ? iso(m[3], mo, m[2]) : null;
  }
  if ((m = s.match(/^(\d{1,2})[\s-]+([A-Za-z]{3})[a-z]*\.?,?[\s-]+(\d{2,4})/))) {
    const mo = MONTHS[m[2].toLowerCase()];
    return mo ? iso(m[3], mo, m[1]) : null;
  }
  return null;
}

/** Olha todas as datas numéricas da coluna para decidir entre MM/DD e DD/MM. */
export function detectDateFormat(values) {
  let mdy = false;
  let dmy = false;
  for (const v of values) {
    const m = String(v).trim().match(/^(\d{1,2})[-/.](\d{1,2})[-/.]\d{2,4}/);
    if (!m) continue;
    if (Number(m[1]) > 12) dmy = true;
    if (Number(m[2]) > 12) mdy = true;
  }
  return dmy && !mdy ? 'DMY' : 'MDY';
}

/* ---------- valores ---------- */

/** "$1,234.56" | "-12.30" | "(12.30)" | "1.234,56" | "12.30 CR" → centavos com sinal, ou null. */
export function parseAmount(s) {
  let t = String(s ?? '').trim();
  if (!t) return null;
  let neg = false;
  if (/^\(.*\)$/.test(t)) { neg = true; t = t.slice(1, -1); }
  if (/\bCR$/i.test(t)) { neg = !neg; t = t.replace(/\s*CR$/i, ''); }
  if (/-\s*$/.test(t)) { neg = !neg; t = t.replace(/-\s*$/, ''); }
  if (/^\s*[-−]/.test(t) || /^[^\d]*-/.test(t)) neg = !neg;
  t = t.replace(/[^\d.,]/g, '');
  if (!/\d/.test(t)) return null;
  const lastComma = t.lastIndexOf(',');
  const lastDot = t.lastIndexOf('.');
  let dec = lastComma > lastDot ? ',' : '.';
  // "1,234" sem centavos: vírgula de milhar, não decimal.
  if (dec === ',' && lastDot < 0 && /,\d{3}$/.test(t)) dec = '.';
  const thou = dec === ',' ? '.' : ',';
  t = t.split(thou).join('');
  if (dec === ',') t = t.replace(',', '.');
  const n = Number(t);
  if (!isFinite(n)) return null;
  const cents = Math.round(n * 100);
  return neg ? -cents : cents;
}

/* ---------- mapeamento automático das colunas ---------- */

const H = {
  date: /(^|\s)(transaction\s*date|trans\.?\s*date|date|data|fecha|date de transaction)$/i,
  postDate: /post(ed|ing)?\s*date|data\s*de\s*lan/i,
  desc: /desc|merchant|payee|details|memo|narrative|estabelecimento|hist[oó]rico|lan[cç]amento/i,
  amount: /^(amount|valor|montant|cad\$?|value|transaction amount|valor \(r\$\)|amount \(cad\))$/i,
  debit: /debit|d[eé]bito|withdraw|charges?|sa[ií]da/i,
  credit: /credit|cr[eé]dito|deposit|payments?|entrada/i
};

const rate = (vals, fn) => {
  const ne = vals.filter((v) => String(v).trim() !== '');
  return ne.length ? ne.filter(fn).length / ne.length : 0;
};

/**
 * Descobre as colunas. Retorna
 * { hasHeader, headers, date, desc, amount, debit, credit, dateFormat, invert }
 * (índices de coluna; amount = -1 quando o extrato usa débito/crédito).
 */
export function autoMap(rows) {
  if (!rows.length) throw new Error('Arquivo vazio.');
  const width = Math.max(...rows.map((r) => r.length));
  const first = rows[0];
  const hasHeader = !first.some((c) => parseDate(c)) && first.some((c) => c && parseAmount(c) === null);
  const headers = hasHeader ? first.map((h) => h.trim()) : Array.from({ length: width }, (_, i) => `Coluna ${i + 1}`);
  const body = hasHeader ? rows.slice(1) : rows;
  const col = (i) => body.map((r) => r[i] ?? '');

  const map = { hasHeader, headers, date: -1, desc: -1, amount: -1, debit: -1, credit: -1, dateFormat: 'MDY', invert: false };

  if (hasHeader) {
    const find = (re, skip = []) => headers.findIndex((h, i) => re.test(h) && !skip.includes(i));
    map.date = headers.findIndex((h) => H.date.test(h) && !H.postDate.test(h));
    if (map.date < 0) map.date = headers.findIndex((h) => /date|data/i.test(h) && !H.postDate.test(h));
    if (map.date < 0) map.date = find(H.postDate);
    map.desc = find(H.desc, [map.date]);
    map.amount = find(H.amount);
    if (map.amount < 0) {
      map.debit = find(H.debit);
      map.credit = find(H.credit, [map.debit]);
      if (map.debit < 0 || map.credit < 0) { map.debit = -1; map.credit = -1; }
    }
  }

  // Pelo conteúdo, para o que o cabeçalho não resolveu (ou não existe).
  const stats = headers.map((_, i) => {
    const vals = col(i);
    return {
      i,
      dateRate: rate(vals, (v) => parseDate(v) !== null),
      numRate: rate(vals, (v) => parseAmount(v) !== null && !parseDate(v)),
      fill: vals.filter((v) => String(v).trim() !== '').length / Math.max(1, vals.length),
      avgLen: vals.reduce((s, v) => s + String(v).length, 0) / Math.max(1, vals.length)
    };
  });
  if (map.date < 0) {
    const best = [...stats].sort((a, b) => b.dateRate - a.dateRate)[0];
    if (best && best.dateRate > 0.6) map.date = best.i;
  }
  const numeric = stats.filter((s) => s.i !== map.date && s.numRate > 0.9);
  if (map.amount < 0 && map.debit < 0) {
    // Par débito/crédito: em cada linha só um dos dois está preenchido.
    let pair = null;
    for (let a = 0; a < numeric.length && !pair; a++) {
      for (let b = a + 1; b < numeric.length && !pair; b++) {
        const A = col(numeric[a].i), B = col(numeric[b].i);
        const exclusive = A.every((v, k) => (String(v).trim() === '') !== (String(B[k]).trim() === ''));
        if (exclusive) pair = [numeric[a].i, numeric[b].i];
      }
    }
    if (pair) [map.debit, map.credit] = pair;
    else if (numeric.length) map.amount = numeric.sort((x, y) => y.fill - x.fill || x.i - y.i)[0].i;
  }
  if (map.desc < 0) {
    const used = [map.date, map.amount, map.debit, map.credit];
    const text = stats.filter((s) => !used.includes(s.i) && s.numRate < 0.5).sort((a, b) => b.avgLen - a.avgLen)[0];
    if (text) map.desc = text.i;
  }
  if (map.date < 0 || map.desc < 0 || (map.amount < 0 && map.debit < 0)) {
    throw new Error('Não consegui identificar as colunas de data, descrição e valor.');
  }

  map.dateFormat = detectDateFormat(col(map.date));
  if (map.amount >= 0) {
    // Compras devem ficar positivas. Se a maioria é negativa, o banco usa compra = negativo.
    const amts = col(map.amount).map(parseAmount).filter((v) => v !== null && v !== 0);
    map.invert = amts.filter((v) => v < 0).length > amts.length / 2;
  }
  return map;
}

/**
 * Linhas → transações { data, descricao, cents, credit, import_id }.
 * cents é sempre positivo; credit = true para estornos/pagamentos da fatura.
 */
export function toTransactions(rows, map) {
  const body = map.hasHeader ? rows.slice(1) : rows;
  const seen = new Map();
  const out = [];
  for (const r of body) {
    const data = parseDate(r[map.date], map.dateFormat);
    if (!data) continue;
    let cents;
    if (map.amount >= 0) {
      cents = parseAmount(r[map.amount]);
      if (cents === null) continue;
      if (map.invert) cents = -cents;
    } else {
      const d = parseAmount(r[map.debit]) ?? 0;
      const c = parseAmount(r[map.credit]) ?? 0;
      if (!d && !c) continue;
      cents = Math.abs(d) - Math.abs(c);
    }
    if (!cents) continue;
    const descricao = String(r[map.desc] || '').replace(/\s+/g, ' ').trim() || '(sem descrição)';
    const base = `${data}|${descricao.toUpperCase()}|${cents}`;
    const n = (seen.get(base) || 0) + 1; // mesma compra 2x no mesmo dia → ids diferentes
    seen.set(base, n);
    out.push({ data, descricao, cents: Math.abs(cents), credit: cents < 0, import_id: 'i' + hash(`${base}|${n}`) });
  }
  return out.sort((a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : 0));
}

/** cyrb53: hash de 53 bits, estável entre aparelhos. */
export function hash(str) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, '0');
}

/* ---------- estabelecimento e categoria ---------- */

const MERCHANT_NOISE = ['SQ', 'TST', 'SP', 'PP', 'PAYPAL', 'POS', 'THE', 'INC', 'LTD', 'CO'];

/** Chave do estabelecimento ("COSTCO WHOLESALE W1234 OTTAWA" → "COSTCO WHOLESALE"). Igual a merchantKey_ no Apps Script. */
export function merchantKey(s) {
  return String(s || '').toUpperCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Z ]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 1 && !MERCHANT_NOISE.includes(w))
    .slice(0, 2)
    .join(' ');
}

// Ordem importa: o primeiro que casar vence (UBER EATS antes de UBER).
const CATEGORY_RULES = [
  ['Restaurante', /UBER\s*EATS|DOORDASH|SKIP\s*THE|RESTAURANT|RESTO|CAFE|COFFEE|TIM HORTON|STARBUCKS|MCDONALD|SUBWAY|PIZZA|SUSHI|BURGER|A&W|GRILL|BISTRO|BAKERY|PADARIA|IFOOD/],
  ['Mercado', /COSTCO|WALMART|LOBLAW|METRO|SOBEYS|NO\s*FRILLS|FOOD\s*BASICS|FRESHCO|\bIGA\b|MAXI|PROVIGO|FARM\s*BOY|T&T|SUPERSTORE|GROCER|MARKET|SUPERMERC|ZEHRS|LONGO|WHOLE\s*FOODS/],
  ['Transporte', /UBER|LYFT|PRESTO|SHELL|PETRO|ESSO|PIONEER|ULTRAMAR|IRVING|PARKING|IMPARK|GREEN\s*P|\bTTC\b|OC\s*TRANSPO|\bSTM\b|COMPASS|407\s*ETR/],
  ['Lazer', /NETFLIX|SPOTIFY|DISNEY|CINEPLEX|PRIME\s*VIDEO|CRAVE|STEAM|PLAYSTATION|XBOX|NINTENDO|TICKETMASTER|YOUTUBE/],
  ['Contas', /HYDRO|ROGERS|\bBELL\b|TELUS|FIDO|VIRGIN|KOODO|FREEDOM|ENBRIDGE|INSURANCE|SEGURO|INTERNET|ICLOUD|GOOGLE\s*STORAGE/],
  ['Saúde', /PHARM|SHOPPERS\s*DRUG|REXALL|JEAN\s*COUTU|LONDON\s*DRUGS|DENTAL|DENTIST|CLINIC|MEDICAL|PHYSIO|OPTOM|FARMACIA|DROGA/],
  ['Pets', /PET\s*VALU|PETSMART|PETLAND|\bVET\b|VETERIN/],
  ['Viagem', /AIR\s*CANADA|WESTJET|PORTER|FLAIR|AIRBNB|HOTEL|EXPEDIA|BOOKING\.COM|VIA\s*RAIL|MARRIOTT|HILTON/],
  ['Casa', /IKEA|HOME\s*DEPOT|RONA|LOWE|CANADIAN\s*TIRE|HOMESENSE|STRUCTUBE|WAYFAIR|BED\s*BATH/],
  ['Compras', /AMAZON|AMZN|BEST\s*BUY|WINNERS|MARSHALLS|DOLLARAMA|APPLE\.COM|APPLE\s*STORE|UNIQLO|H&M|ZARA|SEPHORA|INDIGO|SHEIN/]
];

export function guessCategory(desc, available = []) {
  const d = String(desc || '').toUpperCase();
  for (const [cat, re] of CATEGORY_RULES) {
    if (re.test(d) && (!available.length || available.includes(cat))) return cat;
  }
  return '';
}
