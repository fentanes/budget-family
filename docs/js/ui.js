import { t, lang } from './i18n.js';
// Estado e utilidades de interface compartilhados pelas telas.
import * as api from './api.js';
import { parseMoney, fmt, splitEqual, splitPercent, centsToInput, toCents } from './money.js';
import { guessCategory, merchantKey } from './csv.js';

export const $ = (sel, el = document) => el.querySelector(sel);
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

/** Ícone de recorrência (Tabler Icons "repeat", licença MIT). Herda cor e tamanho do texto. */
export const ICON_REPEAT = '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12v-3a3 3 0 0 1 3 -3h13m-3 -3l3 3l-3 3"/><path d="M20 12v3a3 3 0 0 1 -3 3h-13m3 3l-3 -3l3 -3"/></svg>';

export const pad = (n) => String(n).padStart(2, '0');
export const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
export const currentMonth = () => todayISO().slice(0, 7);
export const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
export const shortDate = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/* ---------- estado ---------- */

export const state = {
  me: null,          // { key, nome, email }
  people: [],        // [{ key, nome }]
  categorias: [],
  moeda: 'CAD',
  feed: null,        // resposta de getFeed: { months, more, balance, grupos, activity, resumo? }
  filter: { grupo: '', q: '' },
  count: 3,          // quantos meses (com dados) estão carregados na lista
  loading: false,
  recurring: null    // cache da lista de recorrências
};

/** Ganchos preenchidos pelo app.js (evita import circular). */
export const hooks = { renderView: () => {}, renderLogin: () => {} };

export const plainName = (key) => state.people.find((p) => p.key === key)?.nome || key;
export const nameOf = (key) => (key === state.me?.key ? t('Você') : plainName(key));
export const other = (key) => (key === 'rafael' ? 'esposa' : 'rafael');
export const catIcon = (nome) => state.categorias.find((c) => c.nome === nome)?.icone || '🧾';

/* ---------- avisos e erros ---------- */

let toastTimer;
/** Aviso rápido. action = { label, fn } mostra um botão (ex.: "Desfazer") por 6 segundos. */
export function toast(msg, kind = '', action = null) {
  const el = $('#toast');
  el.textContent = msg;
  el.className = `toast show ${kind}${action ? ' has-action' : ''}`;
  if (action) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'toast-action';
    b.textContent = action.label;
    b.addEventListener('click', () => { el.className = 'toast'; action.fn(); }, { once: true });
    el.append(' ', b);
  }
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = 'toast'; }, action ? 6000 : 3200);
}

export function handleError(err) {
  if (err.code === 'AUTH' || err.code === 'FORBIDDEN') {
    api.clearSession();
    if (sheet().open) sheet().close();
    hooks.renderLogin(err.message);
    return;
  }
  const msg = err.message || t('Algo deu errado.');
  // Com um formulário aberto, o toast ficaria atrás do <dialog>: mostra no próprio formulário.
  const formError = sheet().open && $('#form-error', sheet());
  if (formError) formError.textContent = msg;
  else toast(msg, 'error');
}

/* ---------- dados do mês ---------- */

const FEED_CACHE = 'bf.feed';
const unfiltered = () => !state.filter.grupo && !state.filter.q;

/** O que pedir ao servidor para redesenhar a lista como está agora. */
export const feedQuery = () => ({ offset: 0, count: state.count, grupo: state.filter.grupo, q: state.filter.q });

export function cachedFeed() {
  try { return JSON.parse(localStorage.getItem(FEED_CACHE) || 'null'); } catch { return null; }
}

/** Guarda a resposta de getFeed (se ainda for do filtro atual) e redesenha. */
export function setFeed(feed) {
  if (!feed) return;
  if ((feed.grupo || '') !== state.filter.grupo || (feed.q || '') !== state.filter.q) return; // resposta velha
  state.feed = feed;
  if (unfiltered()) {
    try { localStorage.setItem(FEED_CACHE, JSON.stringify(feed)); } catch { /* cheio: ignora */ }
  }
  hooks.renderView();
}

/** Todas as despesas carregadas (para sugestões a partir do histórico). */
export const loadedExpenses = () => (state.feed?.months || []).flatMap((m) => m.expenses);

/** Categoria sugerida pela descrição: primeiro o histórico do casal, depois as regras. */
export function suggestCategory(desc) {
  const key = merchantKey(desc);
  if (key) {
    const first = key.split(' ')[0];
    const hit = loadedExpenses().find((e) => e.categoria && merchantKey(e.descricao) === key)
      || loadedExpenses().find((e) => e.categoria && merchantKey(e.descricao).split(' ')[0] === first);
    if (hit) return hit.categoria;
  }
  return guessCategory(desc, state.categorias.map((c) => c.nome));
}

/* ---------- bottom sheet ---------- */

const sheet = () => $('#sheet');

export function openSheet(html, onReady, { tall = false } = {}) {
  const s = sheet();
  s.classList.toggle('tall', tall);
  s.innerHTML = `<div class="sheet-inner">${html}</div>`;
  if (!s.open) s.showModal();
  // O iPhone foca o primeiro botão ao abrir (ex.: "Cancelar") e desenha um contorno azul nele.
  if (document.activeElement?.matches('button, a, .link')) document.activeElement.blur();
  onReady?.(s);
}

export const closeSheet = () => sheet().close();
export const sheetOpen = () => sheet().open;

export function initSheet() {
  sheet().addEventListener('click', (ev) => {
    if (ev.target === sheet()) closeSheet(); // toque fora do conteúdo
    if (ev.target.closest('[data-close]')) closeSheet();
  });
}

/* ---------- sem internet: fila de lançamentos novos ---------- */

const QUEUE_KEY = 'bf.queue';
const QUEUEABLE = { saveExpense: 'expense', saveSettlement: 'settlement' };

export function pendingQueue() {
  try { return JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]'); } catch { return []; }
}
function setQueue(q) {
  try { localStorage.setItem(QUEUE_KEY, JSON.stringify(q)); } catch { /* cheio */ }
}
/** Só lançamentos novos (despesa ou acerto) podem esperar a conexão voltar. */
const canQueue = (action, payload) => QUEUEABLE[action] && !payload[QUEUEABLE[action]]?.id;

function enqueue(action, payload) {
  const req_id = `q${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  setQueue([...pendingQueue(), { req_id, action, payload, at: new Date().toISOString() }]);
}

let flushing = false;
/** Envia o que ficou guardado. O req_id evita duplicar se um envio anterior chegou ao servidor. */
export async function flushQueue() {
  if (flushing || !pendingQueue().length || navigator.onLine === false) return;
  flushing = true;
  let sent = 0;
  try {
    for (const item of pendingQueue()) {
      try {
        await api.call(item.action, { ...item.payload, req_id: item.req_id });
        sent++;
      } catch (err) {
        if (err.code === 'OFFLINE') break;
        if (err.code === 'AUTH') { handleError(err); break; }
        toast(t('Não deu para enviar um lançamento guardado: {msg}', { msg: err.message }), 'error');
      }
      setQueue(pendingQueue().filter((q) => q.req_id !== item.req_id));
    }
  } finally {
    flushing = false;
  }
  if (sent) {
    toast(t(sent === 1 ? '1 lançamento guardado foi enviado' : '{n} lançamentos guardados foram enviados', { n: sent }), 'ok');
    hooks.reload?.();
  } else {
    hooks.renderView();
  }
}

/** Chama a API com o mês atual, fecha o formulário e atualiza a tela. */
export async function mutate(action, payload, okMsg, btn, { keepOpen = false } = {}) {
  const label = btn?.textContent;
  if (btn) { btn.disabled = true; btn.textContent = t('Salvando…'); }
  const queueIt = () => {
    enqueue(action, payload);
    closeSheet();
    toast(t('Sem internet: guardado no aparelho. Envio assim que a conexão voltar.'), 'ok');
    hooks.renderView();
    return { queued: true };
  };
  try {
    if (navigator.onLine === false && canQueue(action, payload)) return queueIt();
    const res = await api.call(action, { ...payload, feed: feedQuery() });
    if (!keepOpen) closeSheet();
    setFeed(res.feed);
    if (okMsg) toast(typeof okMsg === 'function' ? okMsg(res) : okMsg, 'ok');
    return res;
  } catch (err) {
    if (err.code === 'OFFLINE' && canQueue(action, payload)) return queueIt();
    handleError(err);
    return null;
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = label; }
  }
}

/* ---------- pedaços de formulário ---------- */

export const seg = (name, options, value) => `<div class="seg">${options.map(([v, label]) =>
  `<label><input type="radio" name="${name}" value="${esc(v)}" ${v === value ? 'checked' : ''}><span>${esc(label)}</span></label>`).join('')}</div>`;

export function currencyOptions(selected) {
  const list = [...new Set([state.moeda, 'CAD', 'BRL', 'USD', 'EUR', selected].filter(Boolean))];
  return list.map((m) => `<option ${m === selected ? 'selected' : ''}>${esc(m)}</option>`).join('');
}

export function categoryChips(selected) {
  return `<div class="chips">${state.categorias.map((c) => `
    <label class="chip"><input type="radio" name="categoria" value="${esc(c.nome)}" ${c.nome === selected ? 'checked' : ''}>
      <span>${esc(c.icone)} ${esc(c.nome)}</span></label>`).join('')}</div>`;
}

export function categoryOptions(selected) {
  return `<option value="">${t('Sem categoria')}</option>` + state.categorias.map((c) =>
    `<option value="${esc(c.nome)}" ${c.nome === selected ? 'selected' : ''}>${esc(c.icone)} ${esc(c.nome)}</option>`).join('');
}

export const peopleOptions = () => state.people.map((p) => [p.key, p.key === state.me.key ? t('Você') : p.nome]);

/** Campos de valor + quem pagou + divisão, usados por despesa e recorrência. x = registro existente ou padrão. */
export function moneyAndSplitHtml(x, editing) {
  return `
    ${amountHtml(x, editing)}
    ${descHtml(x)}
    <div class="field-label">${t('Categoria')}</div>
    ${categoryChips(x.categoria)}
    <!--date-->
    <div class="field-label">${t('Quem paga')}</div>
    ${seg('pago_por', peopleOptions(), x.pago_por)}
    ${splitHtml(x, editing)}`;
}

export const amountHtml = (x, editing) => `
    <div class="amount-row">
      <select name="moeda" class="currency">${currencyOptions(x.moeda)}</select>
      <input name="valor" class="amount" inputmode="decimal" placeholder="${lang === 'en' ? '0.00' : '0,00'}" value="${editing ? centsToInput(toCents(x.valor)) : ''}" required>
    </div>`;

export const descHtml = (x) =>
  `<input name="descricao" class="field" placeholder="${t('Descrição (ex.: Costco)')}" maxlength="200" value="${esc(x.descricao || '')}" autocomplete="off" required>`;

/** Tipo de divisão (Igual / % / Exato) com os campos de cada um. */
export function splitHtml(x, editing) {
  const total = editing ? toCents(x.valor) : 0;
  const pct = editing && total ? Math.round((toCents(x.parte_rafael) / total) * 10000) / 100 : (x.pct_padrao ?? 50);
  return `
    <div class="field-label">${t('Divisão')}</div>
    ${seg('divisao_tipo', [['igual', t('Igual')], ['percentual', '%'], ['exato', t('Exato')]], x.divisao_tipo)}
    <div class="split-box">
      <div data-split="igual" class="split-preview"></div>
      <div data-split="percentual">
        <div class="split-grid">
          <label>${esc(plainName('rafael'))} <span class="pct-input"><input name="pct_rafael" inputmode="decimal" value="${esc(String(pct).replace('.', ','))}">%</span></label>
          <label>${esc(plainName('esposa'))} <span class="pct-other"></span></label>
        </div>
        <div class="split-preview"></div>
      </div>
      <div data-split="exato">
        <div class="split-grid">
          <label>${esc(plainName('rafael'))} <input name="parte_rafael" inputmode="decimal" placeholder="${lang === 'en' ? '0.00' : '0,00'}" value="${editing ? centsToInput(toCents(x.parte_rafael)) : ''}"></label>
          <label>${esc(plainName('esposa'))} <input name="parte_esposa" inputmode="decimal" placeholder="${lang === 'en' ? '0.00' : '0,00'}" value="${editing ? centsToInput(toCents(x.parte_esposa)) : ''}"></label>
        </div>
        <div class="split-preview"></div>
      </div>
    </div>`;
}

/** Calcula as partes a partir do formulário. Retorna { parts, total } ou { error }. */
export function computeParts(form) {
  const total = parseMoney(form.valor.value);
  const tipo = form.divisao_tipo.value;
  const payer = form.pago_por.value;
  if (!total) return { total: 0, error: t('Informe o valor.') };
  if (tipo === 'igual') return { total, parts: splitEqual(total, payer) };
  if (tipo === 'percentual') {
    const pct = Number(String(form.pct_rafael.value).replace(',', '.'));
    if (!isFinite(pct) || pct < 0 || pct > 100) return { total, error: t('Percentual deve ficar entre 0 e 100.') };
    return { total, pct, parts: splitPercent(total, pct) };
  }
  const r = parseMoney(form.parte_rafael.value) ?? 0;
  const s = parseMoney(form.parte_esposa.value) ?? 0;
  if (r + s !== total) {
    const diff = total - r - s;
    return { total, parts: { rafael: r, esposa: s }, error: diff > 0 ? t('Faltam {v}', { v: fmt(diff / 100, form.moeda.value) }) : t('Passou {v}', { v: fmt(-diff / 100, form.moeda.value) }) };
  }
  return { total, parts: { rafael: r, esposa: s } };
}

export function updateSplitPreview(form) {
  const tipo = form.divisao_tipo.value;
  form.querySelectorAll('[data-split]').forEach((el) => { el.hidden = el.dataset.split !== tipo; });
  const box = form.querySelector(`[data-split="${tipo}"]`);
  const preview = box.classList.contains('split-preview') ? box : box.querySelector('.split-preview');
  const moeda = form.moeda.value;
  if (tipo === 'percentual') {
    const pct = Number(String(form.pct_rafael.value).replace(',', '.'));
    form.querySelector('.pct-other').textContent = isFinite(pct) ? `${String(Math.round((100 - pct) * 100) / 100).replace('.', ',')}%` : '—';
  }
  const c = computeParts(form);
  const err = $('#form-error');
  if (err) err.textContent = '';
  if (c.error && !c.parts) { preview.textContent = ''; return; }
  const line = `${plainName('rafael')}: ${fmt(c.parts.rafael / 100, moeda)} · ${plainName('esposa')}: ${fmt(c.parts.esposa / 100, moeda)}`;
  preview.innerHTML = c.error ? `<span class="neg">${esc(c.error)}</span>` : esc(line);
}

/** Lê os campos comuns. Retorna { fields } ou { error }. */
export function readMoneyAndSplit(form) {
  const descricao = form.descricao.value.trim();
  if (!descricao) return { error: t('Informe a descrição.') };
  const c = computeParts(form);
  if (c.error) return { error: c.error };
  return {
    fields: {
      descricao,
      categoria: form.categoria?.value || '',
      valor: c.total / 100,
      moeda: form.moeda.value,
      pago_por: form.pago_por.value,
      divisao_tipo: form.divisao_tipo.value,
      parte_rafael: c.parts.rafael / 100,
      parte_esposa: c.parts.esposa / 100
    }
  };
}

export function wireSplit(form) {
  const update = () => updateSplitPreview(form);
  form.addEventListener('input', update);
  form.addEventListener('change', update);
  update();
}
