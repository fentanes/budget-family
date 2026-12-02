// Leitura de recibo: o texto vem do OCR do Google Drive (Apps Script) e aqui
// tiramos dele o valor total, a data e o nome da loja. Funções puras, testadas em
// tests/receipt.test.mjs. Tudo é sugestão: o usuário confere antes de salvar.
import { parseAmount, iso, MONTHS } from './csv.js';

/** Texto do OCR → { valor (centavos) | null, data 'AAAA-MM-DD' | '', descricao | '' }. */
export function parseReceipt(text, today) {
  const lines = String(text || '')
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  return {
    valor: findTotal(lines),
    data: findDate(lines, today),
    descricao: findMerchant(lines)
  };
}

/* ---------- valor total ---------- */

// Valores com 2 casas decimais ("12.30", "1,234.56", "$ 45,90"). Inteiros soltos são quantidades/códigos.
const MONEY = /(?:^|[^\d.,])(-?\$?\s?\d{1,3}(?:[ ,.]\d{3})*[.,]\d{2})(?![\d%])/g;

export function amountsIn(line) {
  const out = [];
  for (const m of line.matchAll(MONEY)) {
    const c = parseAmount(m[1]);
    if (c !== null) out.push(Math.abs(c));
  }
  return out;
}

const STRONG = /\b(GRAND\s*TOTAL|TOTAL\s*(DUE|PAYABLE|[AÀ]\s*PAYER|TTC)|AMOUNT\s*DUE|BALANCE\s*DUE|MONTANT\s*(D[UÛ]|TOTAL|[AÀ]\s*PAYER)|TOTAL\s*CAD)\b/i;
const TOTAL = /\bTOTAL\b/i;
const WEAK = /\b(AMOUNT|MONTANT|PURCHASE|ACHAT|VISA|MASTERCARD|MASTER\s*CARD|MC|DEBIT|D[EÉ]BIT|INTERAC|AMEX|CREDIT|PAID|PAY[EÉ])\b/i;
const EXCLUDE = /SUB\s*-?\s*TOTAL|SOUS\s*-?\s*TOTAL|TOTAL\s*(SAVINGS|SAVED|DISCOUNT|TAX(ES)?|ITEMS?|NUMBER|QTY|UNITS?|POINTS|RABAIS|[EÉ]CONOMIES)|ITEMS?\s*SOLD|NB\s*ARTICLES|CHANGE|MONNAIE|RENDU|CASH\s*BACK|SUGGEST|GRATUITY\s*GUIDE|YOU\s*SAVED|POINTS|BALANCE\s*(REMAINING|AVAILABLE)|SOLDE/i;

/** Valor total em centavos. Prioriza "TOTAL" (o último, que inclui gorjeta) e ignora subtotal/troco. */
export function findTotal(lines) {
  let best = null;
  lines.forEach((line, i) => {
    if (EXCLUDE.test(line)) return;
    const weight = STRONG.test(line) ? 3 : TOTAL.test(line) ? 2 : WEAK.test(line) ? 1 : 0;
    if (!weight) return;
    let amts = amountsIn(line);
    // Muitas impressoras põem o valor na linha de baixo.
    if (!amts.length && lines[i + 1] && !/[A-Za-z]{3}/.test(lines[i + 1])) amts = amountsIn(lines[i + 1]);
    if (!amts.length) return;
    const score = weight * 10000 + i;
    if (!best || score > best.score) best = { score, cents: amts[amts.length - 1] };
  });
  if (best && best.cents > 0) return best.cents;

  // Sem palavra-chave: o maior valor que não seja troco/dinheiro entregue.
  let max = 0;
  for (const line of lines) {
    if (EXCLUDE.test(line) || /\b(CASH|TENDER|ESP[EÈ]CES|REÇU|RECU)\b/i.test(line)) continue;
    for (const c of amountsIn(line)) max = Math.max(max, c);
  }
  return max || null;
}

/* ---------- data ---------- */

const pad = (n) => String(n).padStart(2, '0');
const localToday = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const daysBetween = (a, b) => (Date.parse(b) - Date.parse(a)) / 864e5;

/** Todas as interpretações possíveis das datas do texto. */
export function dateCandidates(text) {
  const out = [];
  const push = (v) => { if (v) out.push(v); };
  for (const m of text.matchAll(/\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b/g)) push(iso(m[1], m[2], m[3]));
  for (const m of text.matchAll(/\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})\b/g)) {
    push(iso(m[3], m[1], m[2])); // MM/DD/AAAA
    push(iso(m[3], m[2], m[1])); // DD/MM/AAAA
    if (m[3].length === 2) push(iso(m[1], m[2], m[3])); // AA/MM/DD, comum no Canadá
  }
  for (const m of text.matchAll(/\b([A-Za-zÀ-ÿ]{3})[a-zà-ÿ]*\.?[\s-]+(\d{1,2}),?[\s-]+(\d{2,4})\b/g)) {
    const mo = MONTHS[m[1].toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')];
    if (mo) push(iso(m[3], mo, m[2]));
  }
  for (const m of text.matchAll(/\b(\d{1,2})[\s-]+([A-Za-zÀ-ÿ]{3})[a-zà-ÿ]*\.?,?[\s-]+(\d{2,4})\b/g)) {
    const mo = MONTHS[m[2].toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')];
    if (mo) push(iso(m[3], mo, m[1]));
  }
  return out;
}

/** A data plausível mais próxima de hoje (não no futuro, até ~13 meses atrás). */
export function findDate(lines, today = localToday()) {
  let best = '';
  let bestGap = Infinity;
  for (const d of dateCandidates(lines.join('\n'))) {
    const gap = daysBetween(d, today);
    if (gap < -1 || gap > 400) continue;
    if (Math.abs(gap) < bestGap) { best = d; bestGap = Math.abs(gap); }
  }
  return best;
}

/* ---------- loja ---------- */

const NOT_MERCHANT = /WELCOME|BIENVENUE|THANK|MERCI|RECEIPT|RE[CÇ]U|STORE\s*#|MAGASIN|TEL|PHONE|T[EÉ]L[EÉ]PHONE|WWW|HTTP|\.COM|\.CA\b|GST|HST|PST|QST|TVQ|TPS|TRANSACTION|CASHIER|CAISSE|SERVER|SERVEUR|TABLE|ORDER|INVOICE|FACTURE|MEMBER|DATE|TIME|HEURE|\b(ST|AVE|RD|ROAD|STREET|BLVD|HWY|DR|UNIT|SUITE)\b/i;

function titleCase(s) {
  if (/[a-z]/.test(s)) return s; // já tem minúsculas: deixa como veio
  return s.toLowerCase().replace(/(^|[\s'&-])(\p{L})/gu, (_, sep, ch) => sep + ch.toUpperCase());
}

/** Nome da loja: a primeira linha "de texto" do topo do recibo. */
export function findMerchant(lines) {
  for (const raw of lines.slice(0, 8)) {
    const line = raw.replace(/#\s*\d+/g, ' ').replace(/[*=_~#|]+/g, ' ').replace(/\s+/g, ' ').trim();
    const letters = (line.match(/\p{L}/gu) || []).length;
    if (letters < 3 || letters / line.length < 0.6) continue;
    if (NOT_MERCHANT.test(raw) || /^\d/.test(line)) continue;
    return titleCase(line).slice(0, 60);
  }
  return '';
}

/* ---------- imagem ---------- */

/**
 * Reduz a foto (até `max` px no maior lado) e devolve JPEG em base64, sem o prefixo data:.
 * Fotos de iPhone têm 3–5 MB; assim ficam com ~300 KB e o envio é rápido.
 */
export async function photoToJpegBase64(file, max = 2000) {
  const bitmap = await loadImage(file);
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bitmap, 0, 0, w, h);
  return canvas.toDataURL('image/jpeg', 0.85).split(',')[1];
}

async function loadImage(file) {
  if ('createImageBitmap' in window) {
    try { return await createImageBitmap(file); } catch { /* cai no <img> abaixo */ }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}
