// Importação do extrato do cartão: escolher CSV → conferir colunas → decidir
// "Dividir" / "Só meu" / "Ignorar" em cada transação → gravar tudo de uma vez.
// O arquivo é lido só no aparelho; o servidor recebe apenas o que você confirmar.
import * as api from './api.js';
import { fmt } from './money.js';
import { parseCSV, autoMap, toTransactions, merchantKey, guessCategory } from './csv.js';
import {
  $, esc, state, hooks, shortDate, plainName, handleError, openSheet, mutate, seg,
  currencyOptions, categoryOptions, peopleOptions
} from './ui.js';

const modes = (ctx) => [['dividir', 'Dividir'], ['meu', ctx.owner === state.me.key ? 'Só meu' : `Só ${plainName(ctx.owner)}`], ['ignorar', 'Ignorar']];

/** opts.grupo: importar de dentro de um grupo (as despesas entram nele). */
export function openImport(opts = {}) {
  const ctx = { owner: state.me.key, moeda: state.moeda, rows: null, map: null, fileName: '', grupo: opts.grupo || '' };
  renderPick(ctx);
}

/* ---------- passo 1: escolher arquivo e conferir colunas ---------- */

function renderPick(ctx, error = '') {
  openSheet(`
    <div class="sheet-head">
      <button type="button" class="link" data-close>Cancelar</button>
      <h2>Importar extrato</h2>
      <span class="spacer"></span>
    </div>
    ${ctx.grupo ? `<p class="note">As despesas importadas entram no grupo <strong>${esc(ctx.grupo)}</strong>.</p>` : ''}
    <p class="muted small">Baixe o extrato do cartão em <strong>CSV</strong> no site ou app do banco e escolha o arquivo.
      Nada é gravado até você confirmar.</p>
    <div class="field-label">De quem é o cartão?</div>
    ${seg('owner', peopleOptions(), ctx.owner)}
    <div class="field-label">Moeda do extrato</div>
    <select name="moeda" class="field" id="imp-moeda">${currencyOptions(ctx.moeda)}</select>
    <label class="btn primary block file-btn">
      <input type="file" id="imp-file" accept=".csv,text/csv,text/plain,application/vnd.ms-excel">
      ${ctx.rows ? 'Trocar arquivo' : 'Escolher arquivo CSV'}
    </label>
    ${api.isDemo() ? '<button type="button" class="btn block" id="imp-sample">Usar extrato de exemplo</button>' : ''}
    <p class="error-msg" id="form-error">${esc(error)}</p>
    <div id="imp-map">${ctx.rows ? mappingHtml(ctx) : ''}</div>`, (root) => {
    root.querySelectorAll('input[name=owner]').forEach((r) => r.addEventListener('change', () => { ctx.owner = r.value; }));
    $('#imp-moeda', root).addEventListener('change', (ev) => { ctx.moeda = ev.target.value; });
    $('#imp-file', root).addEventListener('change', async (ev) => {
      const file = ev.target.files[0];
      if (!file) return;
      if (file.size > 2 * 1024 * 1024) return renderPick(ctx, 'Arquivo grande demais (máx. 2 MB).');
      loadText(ctx, await file.text(), file.name);
    });
    $('#imp-sample', root)?.addEventListener('click', async () => {
      const res = await fetch('samples/extrato-exemplo.csv');
      loadText(ctx, await res.text(), 'extrato-exemplo.csv');
    });
    wireMapping(ctx, root);
  }, { tall: true });
}

function loadText(ctx, text, fileName) {
  try {
    ctx.rows = parseCSV(text);
    ctx.map = autoMap(ctx.rows);
    ctx.fileName = fileName;
    renderPick(ctx);
  } catch (err) {
    ctx.rows = null;
    renderPick(ctx, err.message || 'Não consegui ler esse arquivo.');
  }
}

function mappingHtml(ctx) {
  const { map } = ctx;
  let txs = [];
  try { txs = toTransactions(ctx.rows, map); } catch { /* mapeamento inválido */ }
  const purchases = txs.filter((t) => !t.credit);
  const dates = txs.map((t) => t.data).sort();
  const opt = (sel, allowNone) => (allowNone ? '<option value="-1">—</option>' : '') +
    map.headers.map((h, i) => `<option value="${i}" ${i === sel ? 'selected' : ''}>${esc(h || `Coluna ${i + 1}`)}</option>`).join('');
  const sample = txs.slice(0, 3).map((t) =>
    `<li>${shortDate(t.data)} · ${esc(t.descricao)} · <strong class="${t.credit ? 'pos' : ''}">${t.credit ? '−' : ''}${fmt(t.cents / 100, ctx.moeda)}</strong></li>`).join('');
  return `
    <section class="card import-summary">
      <div><strong>${esc(ctx.fileName)}</strong></div>
      <div class="muted small">${txs.length ? `${purchases.length} compra(s) e ${txs.length - purchases.length} crédito(s) · ${shortDate(dates[0])} a ${shortDate(dates[dates.length - 1])}` : 'Nenhuma transação reconhecida.'}</div>
      ${sample ? `<ul class="sample">${sample}</ul>` : ''}
      <details ${txs.length ? '' : 'open'}>
        <summary>Ajustar colunas</summary>
        <div class="map-grid">
          <label>Data <select data-k="date">${opt(map.date)}</select></label>
          <label>Formato <select data-k="dateFormat">
            <option value="MDY" ${map.dateFormat === 'MDY' ? 'selected' : ''}>Mês/Dia/Ano</option>
            <option value="DMY" ${map.dateFormat === 'DMY' ? 'selected' : ''}>Dia/Mês/Ano</option></select></label>
          <label>Descrição <select data-k="desc">${opt(map.desc)}</select></label>
          <label>Valor <select data-k="amount">${opt(map.amount, true)}</select></label>
          <label>Débito <select data-k="debit">${opt(map.debit, true)}</select></label>
          <label>Crédito <select data-k="credit">${opt(map.credit, true)}</select></label>
        </div>
        <label class="toggle"><input type="checkbox" data-k="invert" ${map.invert ? 'checked' : ''}> Compras aparecem negativas no arquivo</label>
      </details>
    </section>
    <button type="button" class="btn primary block" id="imp-next" ${purchases.length ? '' : 'disabled'}>Revisar ${purchases.length} compra(s)</button>`;
}

function wireMapping(ctx, root) {
  const box = $('#imp-map', root);
  box.addEventListener('change', (ev) => {
    const k = ev.target.dataset.k;
    if (!k) return;
    if (k === 'invert') ctx.map.invert = ev.target.checked;
    else if (k === 'dateFormat') ctx.map.dateFormat = ev.target.value;
    else {
      ctx.map[k] = Number(ev.target.value);
      if (k === 'amount' && ctx.map.amount >= 0) { ctx.map.debit = -1; ctx.map.credit = -1; }
      if ((k === 'debit' || k === 'credit') && ctx.map[k] >= 0) ctx.map.amount = -1;
    }
    const open = box.querySelector('details')?.open;
    box.innerHTML = mappingHtml(ctx);
    if (open) box.querySelector('details').open = true;
  });
  box.addEventListener('click', (ev) => {
    if (ev.target.id === 'imp-next') startReview(ctx, ev.target);
  });
}

/* ---------- passo 2: revisar ---------- */

async function startReview(ctx, btn) {
  const txs = toTransactions(ctx.rows, ctx.map);
  btn.disabled = true;
  btn.textContent = 'Conferindo…';
  let preview;
  try {
    preview = await api.call('importPreview', {
      items: txs.map((t) => ({ import_id: t.import_id, descricao: t.descricao }))
    });
  } catch (err) {
    handleError(err);
    btn.disabled = false;
    btn.textContent = 'Tentar de novo';
    return;
  }
  const imported = new Set(preview.imported);
  const cats = state.categorias.map((c) => c.nome);
  ctx.items = txs.map((t) => {
    const key = merchantKey(t.descricao);
    const sug = preview.suggestions[key] || preview.suggestions[key.split(' ')[0]];
    return {
      ...t,
      already: imported.has(t.import_id),
      categoria: (sug && sug.categoria) || guessCategory(t.descricao, cats),
      modo: t.credit ? 'ignorar' : (sug ? sug.modo : null),
      suggested: Boolean(sug)
    };
  });
  renderReview(ctx);
}

function rowHtml(ctx, it, i) {
  return `<li class="imp-row ${it.modo ? `m-${it.modo}` : 'pending'}" data-i="${i}">
      <div class="imp-top">
        <span class="imp-date">${shortDate(it.data)}</span>
        <span class="imp-desc">${esc(it.descricao)}</span>
        <span class="imp-amt ${it.credit ? 'pos' : ''}">${it.credit ? '−' : ''}${fmt(it.cents / 100, it.moeda)}</span>
      </div>
      <div class="imp-bottom">
        <select class="imp-cat" data-i="${i}" aria-label="Categoria">${categoryOptions(it.categoria)}</select>
        <div class="seg small">${modes(ctx).map(([v, label]) => `<label><input type="radio" name="m_${i}" value="${v}" ${it.modo === v ? 'checked' : ''}><span>${label}</span></label>`).join('')}</div>
      </div>
      ${it.credit ? '<div class="imp-flag">crédito/estorno · normalmente ignorar</div>' : it.suggested ? '<div class="imp-flag">sugestão pelo histórico</div>' : ''}
    </li>`;
}

function renderReview(ctx) {
  ctx.items.forEach((it) => { it.moeda = ctx.moeda; });
  const todo = ctx.items.map((it, i) => [it, i]).filter(([it]) => !it.already);
  const done = ctx.items.filter((it) => it.already);
  openSheet(`
    <div class="sheet-head">
      <button type="button" class="link" id="imp-back">‹ Voltar</button>
      <h2>Revisar</h2>
      <span class="spacer"></span>
    </div>
    <p class="muted small">Cartão de <strong>${esc(plainName(ctx.owner))}</strong>. Escolha o que é para <strong>dividir</strong> e o que é <strong>só ${ctx.owner === state.me.key ? 'seu' : 'dela/dele'}</strong>.</p>
    <div class="bulk">
      <span class="muted small">Marcar pendentes como:</span>
      <button type="button" class="btn small" data-bulk="dividir">Dividir</button>
      <button type="button" class="btn small" data-bulk="meu">${esc(modes(ctx)[1][1])}</button>
    </div>
    ${todo.length ? `<ul class="imp-list">${todo.map(([it, i]) => rowHtml(ctx, it, i)).join('')}</ul>`
      : '<div class="empty"><div class="empty-icon">✅</div><p>Tudo deste arquivo já foi importado.</p></div>'}
    ${done.length ? `<p class="muted small center">${done.length} transação(ões) já importada(s) antes foram omitidas.</p>` : ''}
    <div class="imp-footer">
      <div class="imp-counts" id="imp-counts"></div>
      <p class="error-msg" id="form-error"></p>
      <button type="button" class="btn primary block" id="imp-save">Importar</button>
    </div>`, (root) => {
    const update = () => updateFooter(ctx, root);
    root.addEventListener('change', (ev) => {
      const t = ev.target;
      if (t.classList.contains('imp-cat')) { ctx.items[Number(t.dataset.i)].categoria = t.value; return; }
      const m = t.name && t.name.match(/^m_(\d+)$/);
      if (!m) return;
      const it = ctx.items[Number(m[1])];
      it.modo = t.value;
      t.closest('.imp-row').className = `imp-row m-${it.modo}`;
      update();
    });
    root.querySelectorAll('[data-bulk]').forEach((b) => b.addEventListener('click', () => {
      ctx.items.forEach((it, i) => {
        if (it.already || it.modo) return;
        it.modo = b.dataset.bulk;
        const row = root.querySelector(`.imp-row[data-i="${i}"]`);
        row.className = `imp-row m-${it.modo}`;
        row.querySelector(`input[value="${it.modo}"]`).checked = true;
      });
      update();
    }));
    $('#imp-back', root).addEventListener('click', () => renderPick(ctx));
    $('#imp-save', root).addEventListener('click', (ev) => save(ctx, ev.currentTarget));
    update();
  }, { tall: true });
}

function updateFooter(ctx, root) {
  const live = ctx.items.filter((it) => !it.already);
  const sum = (m) => live.filter((it) => it.modo === m).reduce((s, it) => s + it.cents, 0);
  const count = (m) => live.filter((it) => it.modo === m).length;
  const pending = live.filter((it) => !it.modo).length;
  const toSave = count('dividir') + count('meu');
  $('#imp-counts', root).innerHTML = `
    <span>✂️ Dividir: <strong>${count('dividir')}</strong> · ${fmt(sum('dividir') / 100, ctx.moeda)}</span>
    <span>👤 Só ${ctx.owner === state.me.key ? 'meu' : esc(plainName(ctx.owner))}: <strong>${count('meu')}</strong> · ${fmt(sum('meu') / 100, ctx.moeda)}</span>
    ${pending ? `<span class="neg">Faltam decidir: <strong>${pending}</strong></span>` : ''}`;
  const btn = $('#imp-save', root);
  btn.disabled = pending > 0 || toSave === 0;
  btn.textContent = pending ? `Decida as ${pending} pendentes` : `Importar ${toSave} despesa(s)`;
}

async function save(ctx, btn) {
  const items = ctx.items.filter((it) => !it.already && (it.modo === 'dividir' || it.modo === 'meu')).map((it) => ({
    import_id: it.import_id,
    data: it.data,
    descricao: it.descricao,
    categoria: it.categoria,
    valor: it.cents / 100,
    moeda: ctx.moeda,
    pago_por: ctx.owner,
    modo: it.modo
  }));
  const res = await mutate('importExpenses', { items, grupo: ctx.grupo },
    (r) => `${r.created} importada(s)${r.skipped ? ` · ${r.skipped} já existia(m)` : ''}`, btn);
  if (!res) return;
  // A lista já volta atualizada; se a compra mais recente for antiga, carrega até ela.
  const latest = items.map((i) => i.data).sort().pop();
  if (latest) hooks.showMonth?.(latest.slice(0, 7));
}
