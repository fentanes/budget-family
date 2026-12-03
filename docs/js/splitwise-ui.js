// Importar do Splitwise: escolher os CSVs exportados (um por grupo) → conferir → gravar.
// Os arquivos são lidos só no aparelho; o servidor recebe apenas os lançamentos confirmados.
import * as api from './api.js';
import { fmt } from './money.js';
import { parseSplitwise } from './splitwise.js';
import { computeBalance } from './feed.js';
import { $, esc, state, hooks, plainName, other, handleError, openSheet, closeSheet, toast } from './ui.js';
import { t, LOCALE } from './i18n.js';

const BATCH = 250;

const monthName = (ym) => {
  const [y, m] = ym.split('-').map(Number);
  const s = new Intl.DateTimeFormat(LOCALE, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, 1)));
  return s.charAt(0).toUpperCase() + s.slice(1);
};

export function openSplitwiseImport() {
  renderPick([]);
}

function head(title) {
  return `<div class="sheet-head">
      <button type="button" class="link" data-close>${t('Cancelar')}</button>
      <h2>${title}</h2>
      <span class="spacer"></span>
    </div>`;
}

function renderPick(files, error = '') {
  openSheet(`
    ${head(t('Importar do Splitwise'))}
    <p class="muted small">${t('No Splitwise (site), abra cada grupo → <strong>Exportar como planilha</strong>. Depois escolha aqui todos os arquivos CSV de uma vez. Nada é gravado até você confirmar, e importar de novo não duplica.')}</p>
    <label class="btn primary block file-btn">
      <input type="file" id="sw-files" accept=".csv,text/csv" multiple>
      ${t('Escolher arquivos CSV')}
    </label>
    <p class="error-msg" id="form-error">${esc(error)}</p>`, (root) => {
    $('#sw-files', root).addEventListener('change', async (ev) => {
      const list = [...(ev.target.files || [])];
      if (!list.length) return;
      const read = await Promise.all(list.map(async (f) => ({ name: f.name, text: await f.text() })));
      renderReview(read.map((f) => parseSplitwise(f.text, f.name, state.people)));
    });
  }, { tall: true });
}

function renderReview(parsed) {
  parsed.sort((a, b) => (a.refMonth || 'zzzz' + a.name).localeCompare(b.refMonth || 'zzzz' + b.name));
  const me = state.me.key;
  const usable = (g) => g.couple && (g.expenses.length || g.settlements.length);
  const row = (g, i) => {
    const n = g.expenses.length + g.settlements.length;
    let where;
    if (!g.couple) where = g.columns.length > 2 ? t('{n} pessoas: não importa (o app é só do casal)', { n: g.columns.length }) : (g.error || t('vazio'));
    else if (!n) where = t('vazio');
    else if (g.refMonth) where = t('→ mês {m}', { m: monthName(g.refMonth) });
    else where = t('→ grupo “{g}”', { g: esc(g.grupo) });
    return `<label class="sw-row ${usable(g) ? '' : 'off'}">
        <input type="checkbox" data-i="${i}" ${usable(g) ? 'checked' : 'disabled'}>
        <span class="sw-main"><span class="sw-name">${esc(g.name)}</span><span class="sw-where">${where}</span></span>
        <span class="sw-n">${n || ''}</span>
      </label>`;
  };
  openSheet(`
    ${head(t('Importar do Splitwise'))}
    <div class="card sw-summary" id="sw-summary"></div>
    <div class="sw-list">${parsed.map(row).join('')}</div>
    <p class="error-msg" id="form-error"></p>
    <button class="btn primary block" id="sw-go"></button>
    <button class="btn block" id="sw-back">${t('Escolher outros arquivos')}</button>`, (root) => {
    const chosen = () => [...root.querySelectorAll('input[data-i]:checked')].map((c) => parsed[Number(c.dataset.i)]);
    const summary = () => {
      const gs = chosen();
      const exps = gs.flatMap((g) => g.expenses);
      const sets = gs.flatMap((g) => g.settlements);
      const bal = computeBalance(exps, sets);
      const balLine = bal.filter((b) => Math.abs(b[me]) >= 0.005).map((b) => (b[me] > 0
        ? t('{nome} te deve {v}', { nome: esc(plainName(other(me))), v: `<strong class="pos">${fmt(b[me], b.moeda)}</strong>` })
        : t('Você deve a {nome} {v}', { nome: esc(plainName(other(me))), v: `<strong class="neg">${fmt(-b[me], b.moeda)}</strong>` }))).join('<br>') || t('Vocês ficam quites');
      const cats = new Set(exps.map((e) => e.categoria)).size;
      const groups = new Set(exps.map((e) => e.grupo).filter(Boolean));
      $('#sw-summary', root).innerHTML = `
        <div class="sw-stats">
          <div><strong>${exps.length}</strong><span>${t('despesas')}</span></div>
          <div><strong>${sets.length}</strong><span>${t('acertos')}</span></div>
          <div><strong>${cats}</strong><span>${t('categorias')}</span></div>
          <div><strong>${groups.size}</strong><span>${t('grupos')}</span></div>
        </div>
        <div class="sw-bal">${t('Saldo pelo Splitwise:')} ${balLine}</div>
        <p class="muted small">${t('Grupos com mês no nome (ex.: Casa Abril 2025) entram no mês do nome, sem grupo. Os outros viram grupos no app.')}</p>`;
      const n = exps.length + sets.length;
      const go = $('#sw-go', root);
      go.textContent = t('Importar {n} lançamentos', { n });
      go.disabled = !n;
    };
    root.querySelectorAll('input[data-i]').forEach((c) => c.addEventListener('change', summary));
    summary();
    $('#sw-back', root).addEventListener('click', () => renderPick([]));
    $('#sw-go', root).addEventListener('click', (ev) => runImport(chosen(), ev.currentTarget));
  }, { tall: true });
}

async function runImport(groups, btn) {
  const exps = groups.flatMap((g) => g.expenses);
  const sets = groups.flatMap((g) => g.settlements);
  const total = exps.length + sets.length;
  btn.disabled = true;
  let done = 0, created = 0, settled = 0, skipped = 0;
  try {
    // Em lotes, para não estourar o tempo de uma chamada ao servidor.
    for (let i = 0; i < exps.length; i += BATCH) {
      const res = await api.call('importSplitwise', { expenses: exps.slice(i, i + BATCH), settlements: [] });
      created += res.created; skipped += res.skipped; done += Math.min(BATCH, exps.length - i);
      if (res.categorias) state.categorias = res.categorias;
      btn.textContent = t('Importando… {p}%', { p: Math.round((done / total) * 100) });
    }
    const res = await api.call('importSplitwise', { expenses: [], settlements: sets });
    settled += res.settled; skipped += res.skipped;
    if (res.categorias) state.categorias = res.categorias;
    closeSheet();
    toast(t('Importado: {a} despesas e {b} acertos', { a: created, b: settled }) + (skipped ? ` · ${t('{n} já existiam', { n: skipped })}` : ''), 'ok');
    state.feed = null;
    hooks.reload?.();
  } catch (err) {
    btn.disabled = false;
    btn.textContent = t('Tentar de novo');
    handleError(err);
  }
}
