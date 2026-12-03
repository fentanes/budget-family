import { LOCALE, lang } from './i18n.js';
// Dinheiro sempre em centavos inteiros nos cálculos, para não ter erro de arredondamento.

export const toCents = (v) => Math.round(Number(v || 0) * 100);

/** "12,50" | "12.50" | "1.234,56" | "1,234.56" → centavos, ou null se inválido. */
export function parseMoney(input) {
  let s = String(input ?? '').replace(/[^\d.,-]/g, '');
  if (!s) return null;
  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  const decSep = lastComma > lastDot ? ',' : '.';
  const thouSep = decSep === ',' ? '.' : ',';
  s = s.split(thouSep).join('');
  if (decSep === ',') s = s.replace(',', '.');
  const n = Number(s);
  if (!isFinite(n) || n < 0) return null;
  return Math.round(n * 100);
}

export const centsToInput = (c) => (lang === 'en' ? (c / 100).toFixed(2) : (c / 100).toFixed(2).replace('.', ','));

let defaultCurrency = 'CAD';
export function setDefaultCurrency(c) { defaultCurrency = c || 'CAD'; }

const fmtCache = new Map();
/** Formata um valor em unidades (não centavos). A moeda padrão aparece só como "$". */
export function fmt(amount, moeda = defaultCurrency) {
  if (!fmtCache.has(moeda)) {
    let f;
    try {
      f = new Intl.NumberFormat(LOCALE, {
        style: 'currency',
        currency: moeda,
        currencyDisplay: moeda === defaultCurrency ? 'narrowSymbol' : 'symbol'
      });
    } catch {
      f = { format: (n) => `${moeda} ${n.toFixed(2)}` };
    }
    fmtCache.set(moeda, f);
  }
  return fmtCache.get(moeda).format(amount);
}

/** Divisão igual; o centavo ímpar fica com quem pagou (igual ao servidor). */
export function splitEqual(cents, payer) {
  const big = Math.ceil(cents / 2);
  const small = cents - big;
  return payer === 'rafael' ? { rafael: big, esposa: small } : { rafael: small, esposa: big };
}

export function splitPercent(cents, pctRafael) {
  const r = Math.round((cents * pctRafael) / 100);
  return { rafael: r, esposa: cents - r };
}
