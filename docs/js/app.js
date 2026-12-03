import { GOOGLE_CLIENT_ID, API_URL } from './config.js';
import * as api from './api.js';
import { centsToInput, fmt, parseMoney, setDefaultCurrency, toCents } from './money.js';
import {
  $, esc, ICON_REPEAT, cap, todayISO, state, hooks, plainName, nameOf, other, catIcon,
  handleError, cachedFeed, setFeed, feedQuery, openSheet, closeSheet, sheetOpen, initSheet, mutate, toast,
  seg, currencyOptions, peopleOptions, amountHtml, descHtml, categoryChips, splitHtml, computeParts,
  readMoneyAndSplit, wireSplit, suggestCategory, pendingQueue, flushQueue
} from './ui.js';
import { ownerOf } from './rules.js';
import { openRecurringById, openRecurringList, scheduleHtml, wireSchedulePreview, readRecurring, saveRecurring } from './recurring-ui.js';
import { parseReceipt, photoToJpegBase64 } from './receipt.js';
import { openImport } from './import-ui.js';
import { t, lang, LOCALE, setLang } from './i18n.js';
import { openSplitwiseImport } from './splitwise-ui.js';
import { helpHtml } from './help.js';

const CONTACT_EMAIL = 'rafaelfentanes@gmail.com';

const app = $('#app');
const ICON_SEARCH = '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 10m-7 0a7 7 0 1 0 14 0a7 7 0 1 0 -14 0"/><path d="M21 21l-6 -6"/></svg>';
const ICON_CAMERA = '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 7h1a2 2 0 0 0 2 -2a1 1 0 0 1 1 -1h6a1 1 0 0 1 1 1a2 2 0 0 0 2 2h1a2 2 0 0 1 2 2v9a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-9a2 2 0 0 1 2 -2"/><path d="M9 13a3 3 0 1 0 6 0a3 3 0 0 0 -6 0"/></svg>';
const ICON_CHART = '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 13a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v6a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1z"/><path d="M15 9a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v10a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1z"/><path d="M9 5a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v14a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1z"/></svg>';

const ICON_RECEIPT = '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 21v-16a2 2 0 0 1 2 -2h10a2 2 0 0 1 2 2v16l-3 -2l-2 2l-2 -2l-2 2l-2 -2l-3 2"/><path d="M9 7h6M9 11h6M9 15h4"/></svg>';
const TAB_ICONS = {
  amigos: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 7a4 4 0 1 0 8 0a4 4 0 0 0 -8 0"/><path d="M6 21v-2a4 4 0 0 1 4 -4h4a4 4 0 0 1 4 4v2"/></svg>',
  grupos: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 7a4 4 0 1 0 8 0a4 4 0 1 0 -8 0"/><path d="M3 21v-2a4 4 0 0 1 4 -4h4a4 4 0 0 1 4 4v2"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/><path d="M21 21v-2a4 4 0 0 0 -3 -3.85"/></svg>',
  atividade: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2z"/><path d="M7 13l3 -3l3 4l4 -5"/></svg>'
};

const addMonths = (ym, n) => {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};
const monthLabel = (ym) => {
  const [y, m] = ym.split('-').map(Number);
  const label = new Intl.DateTimeFormat(LOCALE, { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, 1)));
  return y === new Date().getFullYear() ? cap(label) : `${cap(label)} ${y}`;
};
const MONTH_SHORT = lang === 'en' ? ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] : ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const monthShort = (ym) => {
  const [y, m] = ym.split('-').map(Number);
  return MONTH_SHORT[m - 1] + (y === new Date().getFullYear() ? '' : ` ${String(y).slice(2)}`);
};
const dayLabel = (iso) => {
  if (iso === todayISO()) return t('Hoje');
  const [y, m, d] = iso.split('-').map(Number);
  return cap(new Intl.DateTimeFormat(LOCALE, { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC' })
    .format(new Date(Date.UTC(y, m - 1, d))));
};
const yesterdayISO = () => { const d = new Date(Date.now() - 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const dateChip = (iso) => (iso === todayISO() ? t('Hoje') : iso === yesterdayISO() ? t('Ontem') : lang === 'en' ? `${iso.slice(5, 7)}/${iso.slice(8, 10)}` : `${iso.slice(8, 10)}/${iso.slice(5, 7)}`);
const whoName = (key) => (key === 'auto' ? t('Recorrência') : key === state.me?.key ? t('Você') : plainName(key));

function applyBoot(boot) {
  state.me = boot.me;
  state.people = boot.people;
  state.categorias = boot.categorias || [];
  state.moeda = boot.moeda_padrao || 'CAD';
  setDefaultCurrency(state.moeda);
}

/* ---------- inicialização ---------- */

// Estado da tela principal (declarado antes do init(), que já usa estas variáveis).
let searchOpen = false;
let searchTimer;
let loadingMore = false;
let moreObserver;
let monthObserver;
let activeMonth = '';
let jumpingUntil = 0;
let groupsMode = 'list'; // aba Grupos: 'list' (só os nomes) ou 'all' (todas as despesas)
let groupSort = 'todos'; // filtro da lista: todos · valor · devo · devem
let showArchived = false; // aba Grupos: mostrar os grupos arquivados
const TABS = [
  { id: 'amigos', label: t('Amigos'), title: t('Amigos') },
  { id: 'grupos', label: t('Grupos'), title: 'Budget Family' },
  { id: 'atividade', label: t('Atividade'), title: t('Atividade recente') },
  { id: 'conta', label: t('Conta'), title: t('Conta') }
];
const lsGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch { /* sem storage */ } };
const urlTab = new URLSearchParams(location.search).get('tab'); // ex.: ?tab=atividade ao tocar num aviso
let tab = [urlTab, lsGet('bf.tab')].find((x) => TABS.some((t) => t.id === x)) || 'grupos';
applyTheme(lsGet('bf.theme') || 'auto');

hooks.renderView = renderView;
hooks.renderLogin = renderLogin;
hooks.showMonth = showMonth;
hooks.reload = () => loadFeed();
initSheet();
initPullToRefresh();
// Só depois de todo o módulo carregar: as telas usam funções e constantes definidas mais abaixo.
queueMicrotask(init);

function init() {
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  const s = api.getSession();
  if (!s) return renderLogin();
  applyBoot(s.boot);
  syncPushAuth();
  state.feed = cachedFeed();
  renderShell();
  loadFeed();
  flushQueue();
  api.call('bootstrap').then((boot) => { applyBoot(boot); api.updateBoot(boot); renderView(); }).catch(handleError);
}

// Ao voltar para o app (ex.: trocou de app no iPhone), atualiza os dados.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && state.me && !sheetOpen()) { loadFeed(); flushQueue(); }
});
// A conexão voltou: envia o que foi lançado sem internet.
window.addEventListener('online', () => { if (state.me) flushQueue(); });

/* ---------- login ---------- */

function renderLogin(message = '') {
  state.me = null;
  const demo = api.isDemo();
  const configured = api.isConfigured() && GOOGLE_CLIENT_ID;
  app.innerHTML = `
    <main class="login">
      <img src="icons/icon-192.png" alt="" class="login-logo">
      <h1>Budget Family</h1>
      <p class="muted">${t('Despesas do casal, sem planilha na mão.')}</p>
      ${demo
        ? `<button class="btn primary gbtn" data-act="demo-login">${t('Entrar na demonstração')}</button>`
        : '<div id="gbtn" class="gbtn"></div>'}
      ${message ? `<p class="error-msg">${esc(message)}</p>` : ''}
      ${!configured && !demo ? '<p class="muted small">Preencha API_URL e GOOGLE_CLIENT_ID em <code>js/config.js</code> (veja SETUP.md).</p>' : ''}
      ${!demo ? `<a class="link small" href="?demo=1">${t('Experimentar o modo demonstração')}</a>` : ''}
    </main>`;
  if (!demo && configured) mountGoogleButton();
}

function mountGoogleButton(tries = 0) {
  const g = window.google?.accounts?.id;
  if (!g) {
    if (tries > 50) { $('#gbtn').innerHTML = '<p class="error-msg">Não consegui carregar o login do Google. Verifique a conexão.</p>'; return; }
    setTimeout(() => mountGoogleButton(tries + 1), 200);
    return;
  }
  g.initialize({ client_id: GOOGLE_CLIENT_ID, callback: onGoogleCredential, ux_mode: 'popup', itp_support: true });
  renderGoogleButton();
}

// O botão do Google acompanha o tema da página: escuro no modo escuro, contornado no claro.
// (function declaration: é chamada pelo init() antes deste ponto do módulo ser avaliado.)
function renderGoogleButton() {
  const box = $('#gbtn');
  if (!box || !window.google?.accounts?.id) return;
  const dark = window.matchMedia('(prefers-color-scheme: dark)');
  if (!renderGoogleButton.watching) {
    dark.addEventListener('change', renderGoogleButton);
    renderGoogleButton.watching = true;
  }
  box.innerHTML = '';
  window.google.accounts.id.renderButton(box, {
    theme: dark.matches ? 'filled_black' : 'outline',
    size: 'large', shape: 'pill', text: 'signin_with', locale: LOCALE, width: 260
  });
}

async function onGoogleCredential(resp) {
  $('#gbtn').innerHTML = '<div class="spinner"></div>';
  await finishLogin(resp.credential);
}

async function finishLogin(idToken) {
  try {
    const s = await api.login(idToken);
    applyBoot(s.boot);
    syncPushAuth();
    state.feed = null;
    renderShell();
    loadFeed();
  } catch (err) {
    renderLogin(err.message);
  }
}

/* ---------- tela principal: lista contínua ---------- */

function renderShell() {
  app.innerHTML = `
    <header class="topbar">
      <h1 class="brand" id="brand">Budget Family</h1>
      <button class="icon-btn" data-act="search" aria-label="${t('Buscar')}" id="search-btn">${ICON_SEARCH}</button>
    </header>
    <div class="searchbar" id="searchbar" hidden>
      <input type="search" id="search" class="field" placeholder="${t('Buscar: Costco, aniversário, 54,90…')}" autocomplete="off" enterkeyhint="search">
      <button class="link" data-act="search-close">${t('Fechar')}</button>
    </div>
    <main class="content" id="content"></main>
    <button class="fab-pill" data-act="new-expense" id="fab">${ICON_RECEIPT}<span>${t('Adicionar despesa')}</span></button>
    <nav class="tabbar" id="tabbar" aria-label="Navegação"></nav>`;
  $('#search').addEventListener('input', (ev) => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => setFilter({ q: ev.target.value.trim() }), 350);
  });
  renderView();
}

/** Recarrega a lista (os meses já carregados, com o filtro atual). */
async function loadFeed() {
  state.loading = true;
  renderView();
  const q = feedQuery();
  try {
    setFeed(await api.call('getFeed', q));
  } catch (err) {
    handleError(err);
  } finally {
    state.loading = false;
    renderView();
  }
}

async function loadMore() {
  if (loadingMore || !state.feed?.more) return;
  loadingMore = true;
  const f = state.feed;
  try {
    const page = await api.call('getFeed', { ...feedQuery(), offset: f.months.length, count: 3 });
    if (state.feed !== f) return; // a lista mudou enquanto carregava
    state.count = f.months.length + page.months.length;
    setFeed({ ...page, months: [...f.months, ...page.months], offset: 0 });
  } catch (err) {
    handleError(err);
  } finally {
    loadingMore = false;
  }
}

function setFilter(change) {
  Object.assign(state.filter, change);
  state.count = 3;
  state.feed = null;
  window.scrollTo(0, 0);
  loadFeed();
}

/** Garante que o mês apareça na lista e rola até ele (faixa de meses, depois de importar). */
async function showMonth(ym) {
  const f = state.feed;
  if (!f) return;
  if (!f.months.some((m) => m.month === ym)) {
    const idx = (f.meses || []).indexOf(ym);
    if (idx < 0 && !f.more) return;
    state.count = idx >= 0 ? Math.max(state.count, idx + 1) : 120;
    await loadFeed();
  }
  activeMonth = ym;
  jumpingUntil = Date.now() + 1000;
  markActiveMonth();
  document.getElementById(`m-${ym}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function renderView() {
  const content = $('#content');
  if (!content) return;
  const cur = TABS.find((x) => x.id === tab);
  $('#brand').innerHTML = tab === 'grupos' && state.filter.grupo ? `${esc(groupIcon(state.filter.grupo))} ${esc(state.filter.grupo)}` : cur.title;
  $('#search-btn').hidden = tab !== 'grupos';
  $('#searchbar').hidden = !searchOpen || tab !== 'grupos';
  $('#fab').hidden = tab === 'conta';
  renderTabbar();
  if (tab === 'conta') { content.innerHTML = accountView(); return; }
  const f = state.feed;
  if (!f) { content.innerHTML = '<div class="splash"><div class="spinner"></div></div>'; return; }
  if (tab === 'amigos') { content.innerHTML = pendingBanner() + friendsView(f); return; }
  if (tab === 'atividade') { content.innerHTML = activityView(f); return; }

  if (!state.filter.grupo && !state.filter.q && groupsMode === 'list') { content.innerHTML = pendingBanner() + groupsList(f); return; }
  const top = state.filter.grupo ? groupCard(f) : balanceCard(f.balance);
  if (!f.months.some((m) => m.month === activeMonth)) activeMonth = f.months[0]?.month || '';
  content.innerHTML = `<button class="link back-link" data-act="groups-list">‹ ${t('Grupos')}</button>` + pendingBanner() + top
    + monthStrip(f)
    + (state.loading ? '<div class="dot-line"><span class="dot-loading"></span></div>' : '')
    + feedHtml(f);
  observeMore();
  observeMonths();
}

/** Faixa fixa com todos os meses que têm lançamentos; tocar num mês pula para ele. */
function monthStrip(f) {
  const list = f.meses || f.months.map((m) => m.month);
  if (searchOpen || list.length < 2) return '';
  return `<nav class="month-strip" id="month-strip" aria-label="Meses">
      ${list.map((ym) => `<button class="mchip ${ym === activeMonth ? 'on' : ''}" data-act="month" data-m="${ym}">${esc(monthShort(ym))}</button>`).join('')}
    </nav>`;
}

/** Acompanha a rolagem: o mês que está no topo fica destacado na faixa. */
function observeMonths() {
  monthObserver?.disconnect();
  if (!$('#month-strip') || !('IntersectionObserver' in window)) return;
  monthObserver = new IntersectionObserver((entries) => {
    if (Date.now() < jumpingUntil) return;
    const hit = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
    if (!hit) return;
    activeMonth = hit.target.id.slice(2);
    markActiveMonth();
  }, { rootMargin: '-130px 0px -55% 0px' });
  document.querySelectorAll('section.month').forEach((el) => monthObserver.observe(el));
}

function markActiveMonth() {
  const strip = $('#month-strip');
  if (!strip) return;
  let on;
  strip.querySelectorAll('.mchip').forEach((b) => {
    const is = b.dataset.m === activeMonth;
    b.classList.toggle('on', is);
    if (is) on = b;
  });
  if (on) strip.scrollTo({ left: on.offsetLeft - strip.clientWidth / 2 + on.clientWidth / 2, behavior: 'smooth' });
}

function observeMore() {
  moreObserver?.disconnect();
  const el = $('#more-sentinel');
  if (!el || !('IntersectionObserver' in window)) return;
  moreObserver = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) loadMore(); }, { rootMargin: '400px' });
  moreObserver.observe(el);
}

function balanceCard(balance) {
  const me = state.me.key;
  const open = (balance || []).filter((b) => Math.abs(b.rafael) >= 0.005);
  if (!open.length) {
    return `<section class="card balance even"><div class="balance-line">${t('Vocês estão quites ✓')}</div>
      <button class="btn ghost small" data-act="settle">${t('Registrar acerto')}</button></section>`;
  }
  const lines = open.map((b) => {
    const creditor = b.rafael > 0 ? 'rafael' : 'esposa';
    const debtor = other(creditor);
    const amt = fmt(Math.abs(b.rafael), b.moeda);
    if (me === debtor) return `<div class="balance-line owe">${t('Você deve a {nome}', { nome: esc(plainName(creditor)) })} <strong>${amt}</strong></div>`;
    return `<div class="balance-line owed">${t('{nome} te deve', { nome: esc(plainName(debtor)) })} <strong>${amt}</strong></div>`;
  }).join('');
  return `<section class="card balance">
      <div class="card-label">${t('Saldo geral')}</div>${lines}
      <button class="btn primary small" data-act="settle">${t('Acertar contas')}</button>
    </section>`;
}

/** Com um grupo filtrado: quanto o grupo custou e quem deve dentro dele. */
function groupCard(f) {
  const me = state.me.key;
  const r = f.resumo || { totals: {}, balance: [] };
  const rows = Object.entries(r.totals).map(([m, tt]) => {
    const b = r.balance.find((x) => x.moeda === m);
    let who = t('Dividido certinho');
    if (b && Math.abs(b.rafael) >= 0.005) {
      const creditor = b.rafael > 0 ? 'rafael' : 'esposa';
      who = creditor === me ? t('{nome} te deve {v} neste grupo', { nome: plainName(other(me)), v: fmt(Math.abs(b.rafael), m) })
        : t('Você deve {v} neste grupo', { v: fmt(Math.abs(b.rafael), m) });
    }
    return `<div class="balance-line">${t('Gasto total')} <strong>${fmt(tt.total, m)}</strong></div>
      <div class="group-sub">${t('Sua parte {v}', { v: fmt(tt.parte[me], m) })} · ${esc(who)}</div>`;
  }).join('');
  if (!rows) {
    return `<section class="card balance">
        <div class="card-label">${t('Grupo')}</div>
        <div class="balance-line">${t('Grupo novo, ainda sem despesas.')}</div>
        <div class="group-sub">${t('Toque em + para lançar a primeira despesa neste grupo.')}</div>
        ${groupActions()}
      </section>`;
  }
  return `<section class="card balance">
      <div class="card-label">${t('Grupo')}</div>${rows}
      ${groupActions()}
    </section>`;
}

const groupActions = () => `<div class="group-actions">
    <button class="btn ghost small" data-act="import-group">📄 ${t('Importar extrato')}</button>
    <button class="btn ghost small" data-act="edit-group">${t('Editar grupo')}</button>
  </div>`;

function activityBanner(list) {
  if (!list?.length || state.filter.q || state.filter.grupo) return '';
  const people = [...new Set(list.map((a) => whoName(a.por)))];
  const n = list.length;
  return `<button class="activity" data-act="activity">
      <span class="activity-dot"></span>
      <span><strong>${esc(people.join(' e '))}</strong> ${people.length > 1 ? 'fizeram' : 'fez'} ${n === 1 ? '1 lançamento' : `${n} lançamentos`} desde sua última visita</span>
      <span class="activity-go">Ver ›</span>
    </button>`;
}

/** Aba Grupos: só os nomes, um embaixo do outro, com filtros por valor e por quem deve. */
function groupsList(f) {
  const me = state.me.key;
  const info = f.gruposInfo || {};
  const mine = (g) => Object.values(info[g]?.saldo || {}).map((v) => (me === 'rafael' ? v : -v));
  const total = (g) => { const tt = info[g]?.total || {}; return tt[state.moeda] ?? Object.values(tt)[0] ?? 0; };
  const cfg = f.gruposCfg || {};
  const archived = (f.grupos || []).filter((g) => cfg[g]?.arquivado);
  let list = (f.grupos || []).filter((g) => showArchived || !cfg[g]?.arquivado);
  if (groupSort === 'valor') list.sort((a, b) => total(b) - total(a));
  if (groupSort === 'devo') list = list.filter((g) => mine(g).some((v) => v < -0.005));
  if (groupSort === 'devem') list = list.filter((g) => mine(g).some((v) => v > 0.005));
  const chips = [['todos', t('Todos')], ['valor', t('Maior valor')], ['devo', t('Você deve')], ['devem', t('Te devem')]]
    .map(([k, label]) => `<button class="gchip ${groupSort === k ? 'on' : ''}" data-act="group-sort" data-k="${k}">${label}</button>`).join('');
  const empty = !f.grupos?.length ? t('Nenhum grupo ainda.')
    : groupSort === 'devo' ? t('Você não deve em nenhum grupo.')
      : groupSort === 'devem' ? t('Ninguém te deve em nenhum grupo.')
        : archived.length && !showArchived ? t('Todos os grupos estão arquivados.') : '';
  return `<nav class="group-chips">${chips}</nav>
    ${list.length ? `<ul class="glist">${list.map((g) => `<li><button class="glist-item ${cfg[g]?.arquivado ? 'archived' : ''}" data-act="group" data-g="${esc(g)}"><span class="glist-ic">${esc(groupIcon(g))}</span>${esc(g)}${cfg[g]?.arquivado ? `<span class="gtag">${t('arquivado')}</span>` : ''}</button></li>`).join('')}</ul>`
      : `<p class="muted center glist-empty">${empty}</p>`}
    <button class="btn ghost block" data-act="new-group">${t('＋ Novo grupo')}</button>
    ${archived.length ? `<button class="link glist-all" data-act="toggle-archived">${showArchived ? t('Esconder arquivados') : t('Mostrar arquivados ({n})', { n: archived.length })}</button>` : ''}
    <button class="link glist-all" data-act="all-expenses">${t('Ver todas as despesas')} ›</button>`;
}

const GROUP_ICONS = ['👥', '🏠', '✈️', '🏖️', '🚢', '🚚', '🛒', '🍽️', '🎉', '💍', '👶', '🐾', '🚗', '🎓', '🏥', '🎁'];
function groupIcon(g) { return state.feed?.gruposCfg?.[g]?.icone || '👥'; }

/** Novo grupo (sem nome) ou configurações do grupo: nome, ícone, moeda, divisão padrão, arquivar, excluir. */
function openGroupForm(nome = '') {
  const editing = Boolean(nome);
  const cfg = (editing && state.feed?.gruposCfg?.[nome]) || {};
  const icon = cfg.icone || '👥';
  const me = state.me.key;
  const custom = cfg.pct != null;
  const pctMe = custom ? (me === 'rafael' ? cfg.pct : 100 - cfg.pct) : 50;
  openSheet(`
    <form id="group-form" autocomplete="off" novalidate>
      <div class="sheet-head">
        <button type="button" class="link" data-close>${t('Cancelar')}</button>
        <h2>${editing ? t('Configurações do grupo') : t('Novo grupo')}</h2>
        <span class="spacer"></span>
      </div>
      <label class="field-label" for="g-nome">${t('Nome do grupo')}</label>
      <input id="g-nome" name="nome" class="field" maxlength="60" placeholder="${t('Ex.: Férias Rio, Casa, Bebê')}" enterkeyhint="done" value="${esc(nome)}">
      <div class="field-label">${t('Ícone')}</div>
      <div class="icon-grid">${GROUP_ICONS.map((i) => `<label class="icon-opt"><input type="radio" name="icone" value="${i}" ${i === icon ? 'checked' : ''}><span>${i}</span></label>`).join('')}</div>
      <label class="field-label" for="g-moeda">${t('Moeda padrão do grupo')}</label>
      <select id="g-moeda" name="moeda" class="field">
        <option value="">${t('A do app ({m})', { m: esc(state.moeda) })}</option>
        ${[...new Set([state.moeda, 'CAD', 'BRL', 'USD', 'EUR', cfg.moeda].filter(Boolean))].map((m) => `<option value="${esc(m)}" ${m === cfg.moeda ? 'selected' : ''}>${esc(m)}</option>`).join('')}
      </select>
      <div class="field-label">${t('Divisão padrão das despesas novas')}</div>
      ${seg('g_split', [['igual', t('Igual (50/50)')], ['pct', t('Personalizada')]], custom ? 'pct' : 'igual')}
      <div id="g-pct-box" class="split-grid" ${custom ? '' : 'hidden'}>
        <label>${t('Sua parte')} <span class="pct-input"><input name="pct_me" inputmode="decimal" value="${esc(String(pctMe))}">%</span></label>
        <label>${esc(plainName(other(me)))} <span id="g-pct-other">${esc(String(100 - pctMe))}%</span></label>
      </div>
      ${editing ? `<label class="toggle"><input type="checkbox" name="arquivado" ${cfg.arquivado ? 'checked' : ''}> ${t('Arquivar grupo (sai da lista, nada é apagado)')}</label>` : ''}
      ${editing ? '' : `<p class="muted small">${t('As despesas do grupo continuam no saldo geral de vocês. Dentro do grupo você vê quanto ele custou e quem deve a quem só nele.')}</p>`}
      <p class="error-msg" id="form-error"></p>
      <button type="submit" class="btn primary block">${editing ? t('Salvar') : t('Criar grupo')}</button>
      ${editing ? `<button type="button" class="btn danger block" id="btn-delete">${t('Excluir grupo')}</button>` : ''}
    </form>`, (root) => {
    const form = $('#group-form', root);
    if (!editing) form.nome.focus();
    const box = $('#g-pct-box', root);
    const pctOf = () => Number(String(form.pct_me.value).replace(',', '.'));
    form.addEventListener('change', () => { box.hidden = form.g_split.value !== 'pct'; });
    form.pct_me.addEventListener('input', () => {
      const v = pctOf();
      $('#g-pct-other', root).textContent = v >= 0 && v <= 100 ? `${Math.round((100 - v) * 100) / 100}%` : '—';
    });
    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const novo = form.nome.value.trim();
      if (!novo) { $('#form-error', root).textContent = t('Dê um nome ao grupo.'); return; }
      let pct = '';
      if (form.g_split.value === 'pct') {
        const v = pctOf();
        if (!(v >= 0 && v <= 100)) { $('#form-error', root).textContent = t('A sua parte precisa estar entre 0 e 100%.'); return; }
        pct = me === 'rafael' ? v : 100 - v; // guardado sempre como a parte do Rafael
      }
      const cfgOut = { icone: form.icone.value, moeda: form.moeda.value, pct, arquivado: Boolean(form.arquivado?.checked) };
      const res = await mutate('saveGroup', { nome, novoNome: novo, cfg: cfgOut }, null, form.querySelector('[type=submit]'));
      if (!res) return;
      toast(editing ? t('Grupo atualizado') : t('Grupo “{nome}” pronto', { nome: res.nome }), 'ok');
      if (cfgOut.arquivado) { groupsMode = 'list'; setFilter({ grupo: '' }); } else setFilter({ grupo: res.nome });
    });
    $('#btn-delete', root)?.addEventListener('click', () => openDeleteGroup(nome));
  }, { tall: true });
}

/** Excluir grupo: se tiver despesas, a pessoa escolhe entre manter (sem grupo) ou apagar junto. */
function openDeleteGroup(nome) {
  const qtd = state.feed?.grupo === nome ? state.feed.resumo?.qtd || 0 : 0;
  const done = (res) => { if (res) { groupsMode = 'list'; setFilter({ grupo: '' }); } };
  openSheet(`
    <div class="sheet-head">
      <button type="button" class="link" data-close>${t('Cancelar')}</button>
      <h2>${t('Excluir grupo')}</h2>
      <span class="spacer"></span>
    </div>
    <p class="center">${t('Excluir o grupo {nome}?', { nome: `<strong>${esc(nome)}</strong>` })}</p>
    ${qtd ? `<p class="muted small center">${t(qtd === 1 ? 'Ele tem 1 despesa. Escolha o que acontece com ela:' : 'Ele tem {n} despesas. Escolha o que acontece com elas:', { n: qtd })}</p>
      <button type="button" class="btn danger outline block two-line" id="del-keep"><span>${t('Excluir só o grupo')}</span><span class="small">${t(qtd === 1 ? 'a despesa continua no saldo, sem grupo' : 'as despesas continuam no saldo, sem grupo')}</span></button>
      <button type="button" class="btn danger block" id="del-all">${t(qtd === 1 ? 'Excluir o grupo e a despesa' : 'Excluir o grupo e as {n} despesas', { n: qtd })}</button>
      <p class="muted small center">${t('Só dá para apagar junto se todas as despesas do grupo forem suas. Elas ficam 30 dias na Lixeira.')}</p>`
    : `<button type="button" class="btn danger block" id="del-keep">${t('Excluir grupo')}</button>`}
    <p class="error-msg" id="form-error"></p>
  `, (root) => {
    $('#del-keep', root).addEventListener('click', async (ev) => {
      done(await mutate('deleteGroup', { nome, despesas: 'manter' }, t('Grupo excluído'), ev.currentTarget));
    });
    $('#del-all', root)?.addEventListener('click', async (ev) => {
      done(await mutate('deleteGroup', { nome, despesas: 'apagar' }, (r) => t(r.despesas === 1 ? 'Grupo e 1 despesa excluídos' : 'Grupo e {n} despesas excluídos', { n: r.despesas }), ev.currentTarget));
    });
  });
}

/* ---------- lançamentos de outra pessoa, histórico, lixeira e fila offline ---------- */

const isMine = (r) => ownerOf(r) === state.me.key;

function pendingBanner() {
  const q = pendingQueue();
  if (!q.length) return '';
  const items = q.map((i) => {
    const x = i.payload.expense || i.payload.settlement || {};
    return `<li>${esc(i.payload.expense ? x.descricao : t('Acerto'))} · ${fmt(x.valor, x.moeda)}</li>`;
  }).join('');
  return `<section class="pending">
      <div class="pending-head">⏳ ${t(q.length === 1 ? '1 lançamento aguardando internet' : '{n} lançamentos aguardando internet', { n: q.length })}</div>
      <ul>${items}</ul>
      <button class="link small" data-act="flush">${t('Tentar enviar agora')}</button>
    </section>`;
}

function fmtStamp(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }).format(d);
}
const whoKey = (k) => (k === state.me.key ? t('Você') : k === 'auto' ? t('Recorrência') : plainName(k));

const FIELD_LABELS = {
  descricao: 'Descrição', valor: 'Valor', moeda: 'Moeda', data: 'Data', categoria: 'Categoria', pago_por: 'Quem pagou',
  de: 'Quem pagou', para: 'Quem recebeu', divisao_tipo: 'Divisão', parte_rafael: 'Parte de {nome}', parte_esposa: 'Parte de {nome}',
  grupo: 'Grupo', nota: 'Nota'
};
function fieldValue(f, v, moeda) {
  if (v === '') return '—';
  if (f === 'valor' || f === 'parte_rafael' || f === 'parte_esposa') return fmt(Number(v), moeda);
  if (f === 'pago_por' || f === 'de' || f === 'para') return plainName(v);
  if (f === 'divisao_tipo') return t({ igual: 'Igual', percentual: '%', exato: 'Exato' }[v] || v);
  if (f === 'data') return shortDateLong(v);
  return v;
}
function shortDateLong(iso) {
  const [y, m, d] = String(iso).split('-').map(Number);
  if (!y) return iso;
  return new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, d)));
}

/** Quem criou, quem mudou o quê (antes → depois) e quando. */
async function openHistory(tipo, rec) {
  const head = `<div class="sheet-head">
      <button type="button" class="link" data-close>${t('Fechar')}</button>
      <h2>${t('Histórico')}</h2>
      <span class="spacer"></span>
    </div>
    <p class="muted small center">${esc(tipo === 'acerto' ? t('Acerto') : rec.descricao)}</p>`;
  openSheet(head + '<div class="spinner"></div>', null, { tall: true });
  let list = [];
  try { list = (await api.call('getHistory', { id: rec.id })).list; } catch (err) { handleError(err); return; }
  const verbs = { criou: 'criou', alterou: 'alterou', excluiu: 'excluiu', restaurou: 'restaurou' };
  const rows = list.map((h) => {
    const changes = Object.entries(h.mudancas || {}).map(([f, [a, b]]) => {
      const label = t(FIELD_LABELS[f] || f, { nome: plainName(f.replace('parte_', '')) });
      return `<li><span class="muted">${esc(label)}:</span> ${esc(fieldValue(f, a, rec.moeda))} → <strong>${esc(fieldValue(f, b, rec.moeda))}</strong></li>`;
    }).join('');
    return `<li class="hist-item"><div><strong>${esc(whoKey(h.por))}</strong> ${t(verbs[h.acao] || h.acao)}</div>
        <div class="act-when">${esc(fmtStamp(h.quando))}</div>${changes ? `<ul class="hist-changes">${changes}</ul>` : ''}</li>`;
  }).join('');
  const origin = `<li class="hist-item"><div><strong>${esc(whoKey(rec.criado_por || ownerOf(rec)))}</strong> ${t(rec.import_id ? 'importou' : rec.criado_por === 'auto' ? 'lançou automaticamente' : 'criou')}</div>
      <div class="act-when">${esc(fmtStamp(rec.criado_em))}</div></li>`;
  const hasCreate = list.some((h) => h.acao === 'criou');
  openSheet(head + `<ul class="hist">${rows}${hasCreate ? '' : origin}</ul>
    ${list.length ? '' : `<p class="muted small center">${t('O histórico detalhado começa a partir desta versão do app.')}</p>`}`, null, { tall: true });
}

/** Despesa de outra pessoa: só visualizar. */
function openExpenseView(e) {
  const me = state.me.key;
  const dono = ownerOf(e);
  const row = (label, value) => `<div class="view-row"><span class="muted">${label}</span><span>${value}</span></div>`;
  openSheet(`
    <div class="sheet-head">
      <button type="button" class="link" data-close>${t('Fechar')}</button>
      <h2>${t('Despesa')}</h2>
      <span class="spacer"></span>
    </div>
    <div class="view-amount">${fmt(e.valor, e.moeda)}</div>
    <div class="view-title">${esc(catIcon(e.categoria))} ${esc(e.descricao)}</div>
    <div class="card view-card">
      ${row(t('Data'), esc(shortDateLong(e.data)))}
      ${row(t('Categoria'), esc(e.categoria || '—'))}
      ${row(t('Quem pagou'), esc(nameOf(e.pago_por)))}
      ${row(t('Sua parte'), fmt(e[`parte_${me}`], e.moeda))}
      ${row(t('Parte de {nome}', { nome: esc(plainName(other(me))) }), fmt(e[`parte_${other(me)}`], e.moeda))}
      ${e.grupo ? row(t('Grupo'), esc(e.grupo)) : ''}
      ${e.nota ? row(t('Nota'), esc(e.nota)) : ''}
    </div>
    <p class="note">🔒 ${t('Lançada por {nome}. Só {nome} pode editar ou excluir.', { nome: esc(plainName(dono)) })}</p>
    <button type="button" class="btn block" id="btn-hist">${t('Ver histórico')}</button>`, (root) => {
    $('#btn-hist', root).addEventListener('click', () => openHistory('despesa', e));
  });
}

function openSettlementView(s) {
  const dono = ownerOf(s);
  openSheet(`
    <div class="sheet-head">
      <button type="button" class="link" data-close>${t('Fechar')}</button>
      <h2>${t('Acerto')}</h2>
      <span class="spacer"></span>
    </div>
    <div class="view-amount">${fmt(s.valor, s.moeda)}</div>
    <div class="view-title">💸 ${esc(nameOf(s.de))} → ${esc(nameOf(s.para))}</div>
    <div class="card view-card">
      <div class="view-row"><span class="muted">${t('Data')}</span><span>${esc(shortDateLong(s.data))}</span></div>
      ${s.nota ? `<div class="view-row"><span class="muted">${t('Nota')}</span><span>${esc(s.nota)}</span></div>` : ''}
    </div>
    <p class="note">🔒 ${t('Lançado por {nome}. Só {nome} pode editar ou excluir.', { nome: esc(plainName(dono)) })}</p>
    <button type="button" class="btn block" id="btn-hist">${t('Ver histórico')}</button>`, (root) => {
    $('#btn-hist', root).addEventListener('click', () => openHistory('acerto', s));
  });
}

/** Excluir com "Desfazer" no aviso (o servidor guarda uma cópia na Lixeira). */
async function deleteWithUndo(action, id, msg, btn) {
  const res = await mutate(action, { id }, null, btn);
  if (!res) return;
  toast(msg, 'ok', res.undo ? { label: t('Desfazer'), fn: () => restoreItem(res.undo) } : null);
}

async function restoreItem(historyId, btn) {
  const res = await mutate('restore', { id: historyId }, t('Restaurado'), btn, { keepOpen: Boolean(btn) });
  return res;
}

async function openTrash() {
  const head = `<div class="sheet-head">
      <button type="button" class="link" data-close>${t('Fechar')}</button>
      <h2>${t('Lixeira')}</h2>
      <span class="spacer"></span>
    </div>
    <p class="muted small">${t('Lançamentos excluídos nos últimos 30 dias. Só quem é dono do lançamento pode restaurar.')}</p>`;
  openSheet(head + '<div class="spinner"></div>', null, { tall: true });
  let list = [];
  try { list = (await api.call('listTrash')).list; } catch (err) { handleError(err); return; }
  const rows = list.map((x) => `<li class="item trash-item">
      <div class="item-icon">${x.tipo === 'acerto' ? '💸' : '🧾'}</div>
      <div class="item-main">
        <div class="item-title">${esc(x.descricao)}</div>
        <div class="item-sub">${t('{quem} excluiu · {quando}', { quem: esc(whoKey(x.por)), quando: esc(fmtStamp(x.quando)) })}</div>
      </div>
      <div class="item-amt"><div>${fmt(x.valor, x.moeda)}</div>
        ${x.dono === state.me.key ? `<button type="button" class="link small" data-restore="${esc(x.id)}">${t('Restaurar')}</button>`
          : `<div class="small muted">${t('de {nome}', { nome: esc(plainName(x.dono)) })}</div>`}</div>
    </li>`).join('');
  openSheet(head + (rows ? `<ul class="list">${rows}</ul>` : `<div class="empty"><div class="empty-icon">🗑️</div><p>${t('A lixeira está vazia.')}</p></div>`)
    + '<p class="error-msg" id="form-error"></p>', (root) => {
    root.querySelectorAll('[data-restore]').forEach((b) => b.addEventListener('click', async () => {
      const res = await restoreItem(b.dataset.restore, b);
      if (res) b.closest('li').remove();
    }));
  }, { tall: true });
}

function feedHtml(f) {
  const me = state.me.key;
  if (!f.months.some((m) => m.expenses.length || m.settlements.length)) {
    if (state.filter.q) return `<div class="empty"><div class="empty-icon">${ICON_SEARCH}</div><p>${t('Nada encontrado para “{q}”.', { q: esc(state.filter.q) })}</p></div>`;
    return `<div class="empty"><div class="empty-icon">🧾</div><p>${t('Nenhum lançamento ainda.')}</p>
      <p class="muted small">${t('Toque em + para adicionar uma despesa.')}</p></div>`;
  }
  let html = '';
  for (const m of f.months) {
    const items = [
      ...m.expenses.map((e) => ({ kind: 'e', ...e })),
      ...m.settlements.map((s) => ({ kind: 's', ...s }))
    ].sort((a, b) => (a.data !== b.data ? (a.data < b.data ? 1 : -1) : (a.criado_em < b.criado_em ? 1 : -1)));
    const stats = Object.entries(m.totals).map(([cur, tt]) =>
      `<span>${fmt(tt.total, cur)}</span><span class="muted">${t('sua parte {v}', { v: fmt(tt.parte[me], cur) })}</span>`).join('');
    html += `<section class="month" id="m-${m.month}">
      <div class="month-head">
        <h2>${esc(monthLabel(m.month))}</h2>
        ${m.expenses.length ? `<button class="link small cats-btn" data-act="cats" data-m="${m.month}">${ICON_CHART} ${t('Categorias')}</button>` : ''}
      </div>
      ${stats ? `<div class="month-stats">${stats}</div>` : ''}`;
    if (!items.length) {
      html += `<p class="muted small month-empty">${t('Nada lançado ainda neste mês.')}</p>`;
    } else {
      let lastDay = '';
      for (const it of items) {
        if (it.data !== lastDay) {
          if (lastDay) html += '</ul>';
          html += `<h3 class="day">${esc(dayLabel(it.data))}</h3><ul class="list">`;
          lastDay = it.data;
        }
        html += it.kind === 'e' ? expenseItem(it) : settlementItem(it);
      }
      html += '</ul>';
    }
    html += '</section>';
  }
  if (f.more) html += '<div id="more-sentinel" class="more"><button class="btn ghost small" data-act="more">' + t('Carregar meses anteriores') + '</button></div>';
  return html + '<div class="list-end"></div>';
}

function expenseItem(e) {
  const me = state.me.key;
  const mine = e[`parte_${me}`];
  const theirs = e[`parte_${other(me)}`];
  let hint;
  if (e.pago_por === me) {
    hint = theirs > 0 ? `<span class="pos">${t('você emprestou {v}', { v: fmt(theirs, e.moeda) })}</span>` : `<span class="muted">${t('só seu')}</span>`;
  } else {
    hint = mine > 0 ? `<span class="neg">${t('você deve {v}', { v: fmt(mine, e.moeda) })}</span>` : `<span class="muted">${t('só de {nome}', { nome: esc(plainName(e.pago_por)) })}</span>`;
  }
  const extras = [
    e.grupo && !state.filter.grupo ? `<span class="gtag">${esc(e.grupo)}</span>` : '',
    e.recorrente_id ? `<span class="tag" title="${t('Recorrente')}">${ICON_REPEAT}</span>` : '',
    e.import_id ? `<span class="tag" title="${e.import_id.startsWith('sw:') ? 'Splitwise' : t('Importada do extrato')}">${e.import_id.startsWith('sw:') ? '<span class="sw-tag">S</span>' : '📄'}</span>` : ''
  ].join('');
  return `<li class="item" data-act="edit-expense" data-id="${esc(e.id)}">
      <div class="item-icon">${esc(catIcon(e.categoria))}</div>
      <div class="item-main">
        <div class="item-title">${esc(e.descricao)}</div>
        <div class="item-sub">${e.pago_por === me ? t('Você pagou') : t('{nome} pagou', { nome: esc(plainName(e.pago_por)) })}${extras}${e.nota ? ` · ${esc(e.nota)}` : ''}</div>
      </div>
      <div class="item-amt"><div>${fmt(e.valor, e.moeda)}</div><div class="small">${hint}</div></div>
    </li>`;
}

function settlementItem(s) {
  return `<li class="item settlement" data-act="edit-settlement" data-id="${esc(s.id)}">
      <div class="item-icon">💸</div>
      <div class="item-main">
        <div class="item-title">${t('{de} pagou {para}', { de: esc(nameOf(s.de) === 'Você' ? t('Você') : nameOf(s.de)), para: esc(s.para === state.me.key ? t('você') : plainName(s.para)) })}</div>
        <div class="item-sub">${t('Acerto')}${s.nota ? ` · ${esc(s.nota)}` : ''}</div>
      </div>
      <div class="item-amt"><div>${fmt(s.valor, s.moeda)}</div></div>
    </li>`;
}

const findExpense = (id) => state.feed?.months.flatMap((m) => m.expenses).find((x) => x.id === id);
const findSettlement = (id) => state.feed?.months.flatMap((m) => m.settlements).find((x) => x.id === id);

/* ---------- ações ---------- */

app.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-act]');
  if (!el) return;
  const act = el.dataset.act;
  if (act === 'demo-login') return finishLogin('demo');
  if (act === 'search') {
    searchOpen = !searchOpen;
    renderView();
    if (searchOpen) $('#search').focus();
    else if (state.filter.q) { $('#search').value = ''; setFilter({ q: '' }); }
    return;
  }
  if (act === 'search-close') { searchOpen = false; $('#search').value = ''; if (state.filter.q) setFilter({ q: '' }); else renderView(); return; }
  if (act === 'group') return setFilter({ grupo: el.dataset.g || '' });
  if (act === 'groups-list') { groupsMode = 'list'; searchOpen = false; $('#search').value = ''; return setFilter({ grupo: '', q: '' }); }
  if (act === 'all-expenses') { groupsMode = 'all'; return setFilter({ grupo: '' }); }
  if (act === 'group-sort') { groupSort = el.dataset.k; return renderView(); }
  if (act === 'toggle-archived') { showArchived = !showArchived; return renderView(); }
  if (act === 'flush') return flushQueue();
  if (act === 'import-group') return openImport({ grupo: state.filter.grupo });
  if (act === 'more') return loadMore();
  if (act === 'month') return showMonth(el.dataset.m);
  if (act === 'new-group') return openGroupForm();
  if (act === 'edit-group') return openGroupForm(state.filter.grupo);
  if (act === 'new-expense') return openExpenseForm();
  if (act === 'edit-expense') return openExpenseForm(findExpense(el.dataset.id));
  if (act === 'settle') return openSettlementForm();
  if (act === 'edit-settlement') return openSettlementForm(findSettlement(el.dataset.id));
  if (act === 'cats') return openCategories(el.dataset.m);
  if (act === 'activity') return openActivity();
  if (act === 'import') return openImport();
  if (act === 'menu' || act === 'tab') return setTab(el.dataset.tab || 'conta');
  if (act === 'mark-seen') return markSeen();
  if (act === 'see-expenses') { groupsMode = 'all'; setTab('grupos'); return setFilter({ grupo: '' }); }
  if (act === 'acc') return accountAction(el.dataset.k);
});

/* ---------- categorias do mês ---------- */

function openCategories(month, mode = 'total') {
  const me = state.me.key;
  const m = state.feed.months.find((x) => x.month === month);
  const prev = state.feed.months.find((x) => x.month === addMonths(month, -1));
  const cur = Object.keys(m.totals).includes(state.moeda) ? state.moeda : Object.keys(m.totals)[0];
  const sum = (list) => {
    const out = {};
    for (const e of list || []) {
      if (e.moeda !== cur) continue;
      const k = e.categoria || 'Sem categoria';
      out[k] = (out[k] || 0) + toCents(mode === 'total' ? e.valor : e[`parte_${me}`]);
    }
    return out;
  };
  const now = sum(m.expenses);
  const before = prev ? sum(prev.expenses) : null;
  const rows = Object.entries(now).sort((a, b) => b[1] - a[1]);
  const max = rows[0]?.[1] || 1;
  const total = rows.reduce((s, [, v]) => s + v, 0);
  const bars = rows.map(([cat, v]) => {
    let delta = '';
    if (before) {
      const d = v - (before[cat] || 0);
      delta = d === 0 ? '<span class="muted">igual</span>'
        : `<span class="${d > 0 ? 'neg' : 'pos'}">${d > 0 ? '▲' : '▼'} ${fmt(Math.abs(d) / 100, cur)}</span>`;
    }
    return `<li class="bar-row">
        <div class="bar-top"><span>${esc(catIcon(cat === 'Sem categoria' ? '' : cat))} ${esc(cat)}</span><strong>${fmt(v / 100, cur)}</strong></div>
        <div class="bar"><span style="width:${Math.max(2, Math.round((v / max) * 100))}%"></span></div>
        <div class="bar-sub"><span class="muted">${Math.round((v / total) * 100)}% do mês</span>${delta ? `${delta}<span class="muted"> vs ${esc(monthLabel(prev.month).toLowerCase())}</span>` : ''}</div>
      </li>`;
  }).join('');

  openSheet(`
    <div class="sheet-head">
      <button type="button" class="link" data-close>Fechar</button>
      <h2>${esc(monthLabel(month))}</h2>
      <span class="spacer"></span>
    </div>
    <form id="cat-mode">${seg('modo', [['total', 'Total do casal'], ['minha', 'Sua parte']], mode)}</form>
    <p class="cat-total">${fmt(total / 100, cur)}</p>
    <ul class="bars">${bars}</ul>
    ${before ? '' : '<p class="muted small">Role a lista até o mês anterior para ver a comparação.</p>'}`, (root) => {
    $('#cat-mode', root).addEventListener('change', (ev) => openCategories(month, ev.target.value));
  }, { tall: true });
}

/* ---------- atividade recente ---------- */

function openActivity() {
  const list = state.feed?.activity || [];
  const items = list.map((a) => {
    const when = new Date(a.quando);
    const hora = new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(when);
    const verb = a.tipo === 'acerto' ? (a.novo ? 'registrou um acerto' : 'alterou um acerto')
      : a.por === 'auto' ? 'lançou automaticamente' : a.novo ? 'adicionou' : 'alterou';
    return `<li class="item" data-aid="${esc(a.id)}" data-tipo="${a.tipo}">
        <div class="item-icon">${a.tipo === 'acerto' ? '💸' : a.por === 'auto' ? ICON_REPEAT : '🧾'}</div>
        <div class="item-main">
          <div class="item-title">${esc(a.descricao)}</div>
          <div class="item-sub">${esc(whoName(a.por))} ${verb} · ${esc(hora)}</div>
        </div>
        <div class="item-amt"><div>${fmt(a.valor, a.moeda)}</div></div>
      </li>`;
  }).join('');
  openSheet(`
    <div class="sheet-head">
      <button type="button" class="link" data-close>Fechar</button>
      <h2>Novidades</h2>
      <span class="spacer"></span>
    </div>
    <ul class="list">${items}</ul>
    <button class="btn primary block" id="act-ok">Ok, vi tudo</button>`, (root) => {
    root.querySelectorAll('[data-aid]').forEach((li) => li.addEventListener('click', () => {
      const x = li.dataset.tipo === 'acerto' ? findSettlement(li.dataset.aid) : findExpense(li.dataset.aid);
      if (!x) return toast('Este lançamento está num mês ainda não carregado.');
      if (li.dataset.tipo === 'acerto') openSettlementForm(x); else openExpenseForm(x);
    }));
    $('#act-ok', root).addEventListener('click', () => { closeSheet(); markSeen(); });
  }, { tall: true });
}

function markSeen() {
  if (state.feed) { state.feed = { ...state.feed, activity: [] }; renderView(); }
  api.call('markSeen').catch(() => {});
}

/* ---------- formulário de despesa (lançamento rápido) ---------- */

function openExpenseForm(e) {
  if (e && !isMine(e)) return openExpenseView(e);
  const editing = Boolean(e);
  const me = state.me.key;
  const gcfg = (!e && state.filter.grupo && state.feed?.gruposCfg?.[state.filter.grupo]) || {};
  const x = e || {
    data: todayISO(), moeda: gcfg.moeda || state.moeda, pago_por: me, categoria: '', grupo: state.filter.grupo || '', nota: '',
    divisao_tipo: gcfg.pct != null ? 'percentual' : 'igual', pct_padrao: gcfg.pct
  };
  const payers = [[me, t('Você pagou')], [other(me), t('{nome} pagou', { nome: plainName(other(me)) })]];
  const groups = state.feed?.grupos || [];
  const origin = e?.recorrente_id
    ? `<p class="note">${ICON_REPEAT} ${t('Lançada automaticamente por uma recorrência. Mudanças aqui valem só para esta parcela.')}
        <button type="button" class="link" id="btn-edit-rule">${t('Editar recorrência')}</button></p>`
    : e?.import_id ? `<p class="note">${t('📄 Importada do extrato do cartão.')}</p>` : '';

  openSheet(`
    <form id="expense-form" autocomplete="off" novalidate>
      <div class="sheet-head">
        <button type="button" class="link" data-close>${t('Cancelar')}</button>
        <h2 id="expense-title">${editing ? t('Editar despesa') : t('Nova despesa')}</h2>
        ${editing ? '<span class="spacer"></span>' : `<label class="icon-btn receipt-btn" aria-label="${t('Ler recibo pela câmera')}">${ICON_CAMERA}
          <input type="file" id="receipt-file" accept="image/*" capture="environment" hidden></label>`}
      </div>
      ${origin}
      <p class="note small" id="receipt-status" hidden></p>
      ${amountHtml(x, editing)}
      ${descHtml(x)}
      <div class="pills">
        <button type="button" class="pill" id="pill-cat"></button>
        <button type="button" class="pill" id="pill-date"></button>
        <button type="button" class="pill" id="pill-group"></button>
      </div>
      ${seg('pago_por', payers, x.pago_por)}
      <p class="split-line" id="split-line"></p>
      <button type="button" class="link more-toggle" id="more-toggle">${t('Mais opções')}</button>
      <div id="more" class="more-box" ${editing ? '' : 'hidden'}>
        <div class="field-label">${t('Categoria')}</div>
        ${categoryChips(x.categoria)}
        <label class="field-label" for="f-data" id="f-data-label">${t('Data')}</label>
        <input id="f-data" name="data" type="date" class="field" value="${esc(x.data)}" required>
        ${editing ? '' : `<button type="button" class="link rec-toggle" id="rec-toggle">${ICON_REPEAT} ${t('Despesa recorrente? Clique aqui')}</button>
        <div id="rec-box" class="rec-box" hidden>${scheduleHtml({ frequencia: 'mensal' }, false)}</div>`}
        <label class="field-label" for="f-grupo">${t('Grupo')}</label>
        <input id="f-grupo" name="grupo" class="field" list="grupos-dl" maxlength="60" placeholder="${t('Nenhum (ex.: Férias Rio)')}" value="${esc(x.grupo || '')}">
        <datalist id="grupos-dl">${groups.map((g) => `<option value="${esc(g)}">`).join('')}</datalist>
        ${splitHtml(x, editing)}
        <label class="field-label" for="f-nota">${t('Nota')}</label>
        <textarea id="f-nota" name="nota" class="field" rows="2" maxlength="500" placeholder="${t('Opcional')}">${esc(x.nota || '')}</textarea>
      </div>
      <p class="error-msg" id="form-error"></p>
      <button type="submit" class="btn primary block">${t('Salvar')}</button>
      ${editing ? `<button type="button" class="btn danger block" id="btn-delete">${t('Excluir despesa')}</button>
        <button type="button" class="link hist-link" id="btn-hist">${t('Ver histórico')}</button>` : ''}
    </form>`, (root) => {
    const form = $('#expense-form', root);
    const submit = form.querySelector('[type=submit]');
    wireSplit(form);
    let recurring = false;
    let catTouched = editing && Boolean(x.categoria);

    const refresh = () => {
      const cat = form.categoria?.value || '';
      $('#pill-cat', root).innerHTML = cat ? `${esc(catIcon(cat))} ${esc(cat)}` : t('Categoria');
      $('#pill-cat', root).classList.toggle('empty', !cat);
      $('#pill-date', root).textContent = recurring ? t('A partir de {d}', { d: dateChip(form.data.value || todayISO()) }) : dateChip(form.data.value || todayISO());
      const g = form.grupo.value.trim();
      $('#pill-group', root).textContent = g || t('Grupo');
      $('#pill-group', root).classList.toggle('empty', !g);
      $('#pill-group', root).hidden = !g && !groups.length && !editing;
      const c = computeParts(form);
      const cur = form.moeda.value;
      let line = '';
      if (c.parts && !c.error) {
        const mineP = c.parts[me];
        const theirs = c.parts[other(me)];
        line = form.divisao_tipo.value === 'igual'
          ? t('Dividido igual · {v} cada', { v: fmt(theirs / 100, cur) })
          : t('Você {a} · {nome} {b}', { a: fmt(mineP / 100, cur), nome: plainName(other(me)), b: fmt(theirs / 100, cur) });
      } else if (c.error && c.total) line = c.error;
      $('#split-line', root).textContent = line;
    };
    form.addEventListener('input', refresh);
    form.addEventListener('change', (ev) => { if (ev.target.name === 'categoria') catTouched = true; refresh(); });
    // Sugere a categoria pelo nome (histórico do casal ou regras), até a pessoa escolher uma.
    form.descricao.addEventListener('input', () => {
      if (catTouched) return;
      const sug = suggestCategory(form.descricao.value);
      form.querySelectorAll('input[name=categoria]').forEach((r) => { r.checked = r.value === sug; });
      refresh();
    });
    const toggleMore = () => openMore(form, $('#more', root).hidden === false);
    $('#more-toggle', root).addEventListener('click', toggleMore);
    for (const [pill, target] of [['#pill-cat', '.chips'], ['#pill-date', '#f-data'], ['#pill-group', '#f-grupo']]) {
      $(pill, root).addEventListener('click', () => {
        openMore(form, false);
        const el = $(target, root);
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        if (el.matches('input')) setTimeout(() => el.focus(), 250);
      });
    }
    refresh();
    if (!editing) setTimeout(() => form.valor.focus(), 50);

    if (!editing) {
      wireSchedulePreview(form, 'data');
      $('#rec-toggle', root).addEventListener('click', (ev) => {
        recurring = !recurring;
        $('#rec-box', root).hidden = !recurring;
        ev.currentTarget.innerHTML = recurring ? t('✕ Não é recorrente') : `${ICON_REPEAT} ${t('Despesa recorrente? Clique aqui')}`;
        $('#f-data-label', root).textContent = recurring ? t('Primeira cobrança') : t('Data');
        $('#expense-title', root).textContent = recurring ? t('Nova recorrência') : t('Nova despesa');
        submit.textContent = recurring ? t('Salvar recorrência') : t('Salvar');
        $('#form-error').textContent = '';
        refresh();
      });
      $('#receipt-file', root).addEventListener('change', (ev) => {
        const file = ev.target.files?.[0];
        ev.target.value = ''; // permite escolher a mesma foto de novo
        if (file) readReceiptInto(form, file, $('#receipt-status', root)).then(refresh);
      });
    }

    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      if (recurring) {
        const read = readRecurring(form, 'data');
        if (read.error) { $('#form-error').textContent = read.error; return; }
        await saveRecurring(read.recurring, submit);
        return;
      }
      const r = readMoneyAndSplit(form);
      if (r.error) { $('#form-error').textContent = r.error; return; }
      if (!form.data.value) { $('#form-error').textContent = t('Informe a data.'); return; }
      const expense = { ...r.fields, data: form.data.value, grupo: form.grupo.value.trim(), nota: form.nota.value.trim(), id: e?.id };
      mutate('saveExpense', { expense }, editing ? t('Despesa atualizada') : t('Despesa adicionada'), submit);
    });
    $('#btn-edit-rule', root)?.addEventListener('click', () => openRecurringById(e.recorrente_id));
    $('#btn-delete', root)?.addEventListener('click', (ev) => {
      if (!confirm(t('Excluir "{d}"?', { d: e.descricao }))) return;
      deleteWithUndo('deleteExpense', e.id, t('Despesa excluída'), ev.currentTarget);
    });
    $('#btn-hist', root)?.addEventListener('click', () => openHistory('despesa', e));
  });
}

/** Abre/fecha o "Mais opções" (close = true fecha). */
function openMore(form, close) {
  const box = form.querySelector('#more');
  box.hidden = Boolean(close);
  form.querySelector('#more-toggle').textContent = close ? t('Mais opções') : t('Menos opções');
}

/** Foto do recibo → OCR no Google Drive (via Apps Script) → preenche valor, data e loja. */
async function readReceiptInto(form, file, status) {
  const show = (msg) => { status.hidden = false; status.textContent = msg; };
  const label = form.querySelector('.receipt-btn');
  label.classList.add('busy');
  show(t('Lendo o recibo… (leva uns segundos)'));
  $('#form-error').textContent = '';
  try {
    const image = await photoToJpegBase64(file);
    const { text } = await api.call('readReceipt', { image, mimeType: 'image/jpeg' });
    const r = parseReceipt(text, todayISO());
    const got = [];
    if (r.valor) { form.valor.value = centsToInput(r.valor); got.push('valor'); }
    if (r.data) { form.data.value = r.data; got.push('data'); }
    if (r.descricao && !form.descricao.value.trim()) { form.descricao.value = r.descricao; got.push('loja'); }
    form.descricao.dispatchEvent(new Event('input', { bubbles: true })); // sugere categoria e atualiza a divisão
    show(got.length
      ? `✓ Preenchido: ${got.join(', ')}. Confira antes de salvar.`
      : 'Não consegui achar o total nesta foto. Tente com o recibo reto e bem iluminado, ou digite.');
  } catch (err) {
    status.hidden = true;
    handleError(err);
  } finally {
    label.classList.remove('busy');
  }
}

/* ---------- formulário de acerto ---------- */

function openSettlementForm(s) {
  if (s && !isMine(s)) return openSettlementView(s);
  const editing = Boolean(s);
  const me = state.me.key;
  let x = s;
  if (!x) {
    // Sugere o acerto que zera o saldo na moeda padrão (ou na primeira em aberto).
    const open = (state.feed?.balance || []).filter((b) => Math.abs(b.rafael) >= 0.005);
    const b = open.find((o) => o.moeda === state.moeda) || open[0];
    x = b
      ? { de: b.rafael > 0 ? 'esposa' : 'rafael', valor: Math.abs(b.rafael), moeda: b.moeda }
      : { de: me, valor: 0, moeda: state.moeda };
    x.data = todayISO();
    x.nota = '';
  }

  openSheet(`
    <form id="settle-form" autocomplete="off" novalidate>
      <div class="sheet-head">
        <button type="button" class="link" data-close>${t('Cancelar')}</button>
        <h2>${editing ? t('Editar acerto') : t('Registrar acerto')}</h2>
        <span class="spacer"></span>
      </div>
      <div class="field-label">${t('Quem pagou')}</div>
      ${seg('de', peopleOptions(), x.de)}
      <p class="muted center" id="settle-desc"></p>
      <div class="amount-row">
        <select name="moeda" class="currency">${currencyOptions(x.moeda)}</select>
        <input name="valor" class="amount" inputmode="decimal" placeholder="${lang === 'en' ? '0.00' : '0,00'}" value="${x.valor ? centsToInput(toCents(x.valor)) : ''}">
      </div>
      <label class="field-label" for="s-data">${t('Data')}</label>
      <input id="s-data" name="data" type="date" class="field" value="${esc(x.data)}">
      <input name="nota" class="field" placeholder="${t('Observação (opcional)')}" maxlength="200" value="${esc(x.nota || '')}">
      <p class="error-msg" id="form-error"></p>
      <button type="submit" class="btn primary block">${t('Salvar acerto')}</button>
      ${editing ? `<button type="button" class="btn danger block" id="btn-delete">${t('Excluir acerto')}</button>
        <button type="button" class="link hist-link" id="btn-hist">${t('Ver histórico')}</button>` : ''}
    </form>`, (root) => {
    const form = $('#settle-form', root);
    const desc = () => {
      const de = form.de.value;
      const para = other(de);
      $('#settle-desc').textContent = `${de === me ? t('Você') : plainName(de)} → ${para === me ? t('você') : plainName(para)}`;
    };
    form.addEventListener('change', desc);
    desc();
    form.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const valor = parseMoney(form.valor.value);
      if (!valor) { $('#form-error').textContent = t('Informe o valor.'); return; }
      if (!form.data.value) { $('#form-error').textContent = t('Informe a data.'); return; }
      const settlement = {
        id: s?.id, data: form.data.value, de: form.de.value, para: other(form.de.value),
        valor: valor / 100, moeda: form.moeda.value, nota: form.nota.value.trim()
      };
      mutate('saveSettlement', { settlement }, editing ? t('Acerto atualizado') : t('Acerto registrado'), form.querySelector('[type=submit]'));
    });
    $('#btn-delete', root)?.addEventListener('click', (ev) => {
      if (!confirm(t('Excluir este acerto?'))) return;
      deleteWithUndo('deleteSettlement', s.id, t('Acerto excluído'), ev.currentTarget);
    });
    $('#btn-hist', root)?.addEventListener('click', () => openHistory('acerto', s));
  });
}

/* ---------- barra de abas (estilo Splitwise) ---------- */

function setTab(id) {
  if (!TABS.some((t) => t.id === id)) return;
  if (id === 'grupos' && tab === 'grupos' && (state.filter.grupo || groupsMode !== 'list' || state.filter.q)) {
    groupsMode = 'list'; searchOpen = false; $('#search').value = '';
    return setFilter({ grupo: '', q: '' });
  }
  if (id !== 'grupos') searchOpen = false;
  tab = id;
  lsSet('bf.tab', id);
  window.scrollTo(0, 0);
  renderView();
}

function renderTabbar() {
  const bar = $('#tabbar');
  if (!bar) return;
  const novos = state.feed?.activity?.length || 0;
  const initial = esc((state.me?.nome || '?').charAt(0).toUpperCase());
  bar.innerHTML = TABS.map((t) => {
    const icon = t.id === 'conta' ? `<span class="tab-avatar">${initial}</span>` : TAB_ICONS[t.id];
    const badge = t.id === 'atividade' && novos ? `<span class="tab-badge">${novos > 9 ? '9+' : novos}</span>` : '';
    return `<button class="tab ${t.id === tab ? 'on' : ''}" data-act="tab" data-tab="${t.id}" ${t.id === tab ? 'aria-current="page"' : ''}>
        <span class="tab-icon">${icon}${badge}</span><span class="tab-label">${t.label}</span>
      </button>`;
  }).join('');
}

/* ---------- aba Amigos: saldo com a outra pessoa ---------- */

function friendsView(f) {
  const me = state.me.key;
  const friend = other(me);
  const open = (f.balance || []).filter((b) => Math.abs(b.rafael) >= 0.005);
  const lines = open.map((b) => {
    const iAmCreditor = (b.rafael > 0 ? 'rafael' : 'esposa') === me;
    return { owed: iAmCreditor, amt: fmt(Math.abs(b.rafael), b.moeda) };
  });
  const overall = !lines.length ? `<span class="pos">${t('vocês estão quites')}</span>`
    : lines.map((l) => (l.owed ? t('você tem a receber {v}', { v: `<span class="pos">${l.amt}</span>` }) : t('você deve {v} no total', { v: `<span class="neg">${l.amt}</span>` }))).join(' · ');
  const right = !lines.length ? `<div class="friend-amt"><span class="muted small">${t('quites')}</span></div>`
    : `<div class="friend-amt">${lines.map((l) => `<span class="small ${l.owed ? 'pos' : 'neg'}">${l.owed ? t('te deve') : t('você deve')}</span><strong class="${l.owed ? 'pos' : 'neg'}">${l.amt}</strong>`).join('')}</div>`;
  const subs = lines.map((l) => (l.owed
    ? `<li>${t('{nome} te deve {v}', { nome: esc(plainName(friend)), v: `<span class="pos">${l.amt}</span>` })}</li>`
    : `<li>${t('Você deve a {nome} {v}', { nome: esc(plainName(friend)), v: `<span class="neg">${l.amt}</span>` })}</li>`)).join('');
  const groups = (f.grupos || []).length;
  return `<h2 class="overall">${t('No geral, ')}${overall}</h2>
    <section class="card friend">
      <div class="friend-row">
        <span class="friend-avatar">${esc(plainName(friend).charAt(0).toUpperCase())}</span>
        <div class="friend-name">${esc(plainName(friend))}</div>
        ${right}
      </div>
      ${subs ? `<ul class="friend-tree">${subs}${groups ? `<li class="muted">${t('Inclui {n} e as despesas sem grupo', { n: groups === 1 ? t('1 grupo') : t('{n} grupos', { n: groups }) })}</li>` : ''}</ul>` : ''}
      <div class="friend-actions">
        <button class="btn primary small" data-act="settle">${lines.length ? t('Acertar contas') : t('Registrar acerto')}</button>
        <button class="btn ghost small" data-act="see-expenses">${t('Ver despesas')}</button>
      </div>
    </section>`;
}

/* ---------- aba Atividade: tudo o que foi lançado ou alterado ---------- */

function activityView(f) {
  const me = state.me.key;
  const novos = new Set((f.activity || []).map((a) => a.id));
  const who = (r) => r.atualizado_por || r.criado_por || '';
  const when = (r) => r.atualizado_em || r.criado_em || r.data;
  const rows = [
    ...f.months.flatMap((m) => m.expenses).map((e) => ({ k: 'e', r: e })),
    ...f.months.flatMap((m) => m.settlements).map((s) => ({ k: 's', r: s }))
  ].sort((a, b) => (when(a.r) < when(b.r) ? 1 : -1)).slice(0, 60);
  if (!rows.length) {
    return '<div class="empty"><div class="empty-icon">🕑</div><p>' + t('Nenhuma atividade ainda.') + '</p></div>';
  }
  const fmtWhen = (iso) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }).format(d);
  };
  const items = rows.map(({ k, r }) => {
    const por = who(r);
    const nome = por === me ? t('Você') : por === 'auto' ? t('Recorrência') : plainName(por);
    const created = !r.atualizado_em || r.atualizado_em === r.criado_em;
    let text, line, icon;
    if (k === 'e') {
      const verb = t(por === 'auto' ? 'lançou' : created ? 'adicionou' : 'alterou');
      text = `<strong>${esc(nome)}</strong> ${verb} “<strong>${esc(r.descricao)}</strong>”${r.grupo ? ` ${t('em')} “<strong>${esc(r.grupo)}</strong>”` : ''}.`;
      const mine = r[`parte_${me}`];
      const theirs = r[`parte_${other(me)}`];
      line = r.pago_por === me
        ? (theirs > 0 ? `<span class="pos">${t('Você recebe de volta {v}', { v: fmt(theirs, r.moeda) })}</span>` : `<span class="muted">${t('Só seu')}</span>`)
        : (mine > 0 ? `<span class="neg">${cap(t('você deve {v}', { v: fmt(mine, r.moeda) }))}</span>` : `<span class="muted">${t('Não envolve você')}</span>`);
      icon = por === 'auto' ? ICON_REPEAT : catIcon(r.categoria);
    } else {
      text = t('{de} pagou {para}', { de: `<strong>${esc(r.de === me ? t('Você') : plainName(r.de))}</strong>`, para: `<strong>${esc(r.para === me ? t('você') : plainName(r.para))}</strong>` }) + '.';
      line = `<span class="${r.para === me ? 'pos' : 'neg'}">${fmt(r.valor, r.moeda)}</span>`;
      icon = '💸';
    }
    const isNew = novos.has(r.id);
    return `<li class="act-item ${isNew ? 'new' : ''}" data-act="${k === 'e' ? 'edit-expense' : 'edit-settlement'}" data-id="${esc(r.id)}">
        <div class="item-icon">${k === 'e' && por === 'auto' ? icon : esc(icon)}</div>
        <div class="act-main">
          <div class="act-text">${text}</div>
          <div class="act-line">${line}</div>
          <div class="act-when">${esc(fmtWhen(when(r)))}${isNew ? ` · <span class="act-new">${t('novo')}</span>` : ''}</div>
        </div>
      </li>`;
  }).join('');
  const banner = novos.size
    ? `<div class="act-banner"><span>${t(novos.size === 1 ? '{n} novidade desde sua última visita' : '{n} novidades desde sua última visita', { n: `<strong>${novos.size}</strong>` })}</span>
        <button class="link small" data-act="mark-seen">${t('Marcar como visto')}</button></div>` : '';
  return banner + `<ul class="act-list">${items}</ul>`
    + (f.more ? `<p class="muted small center">${t('Mostrando os meses já carregados. Role a aba Grupos para carregar meses anteriores.')}</p>` : '');
}

/* ---------- aba Conta: mesmas seções do Splitwise ---------- */

function accRow(k, label, icon = '', extra = '') {
  return `<button class="acc-row" data-act="acc" data-k="${k}">${icon ? `<span class="acc-ic">${icon}</span>` : ''}<span class="acc-label">${label}</span>${extra}<span class="acc-chev">›</span></button>`;
}

function accountView() {
  const me = state.me;
  const theme = t({ auto: 'Automática', light: 'Clara', dark: 'Escura' }[lsGet('bf.theme') || 'auto']);
  const idioma = lang === 'en' ? 'English' : 'Português';
  return `<section class="acc-profile">
      <span class="acc-avatar">${esc((me.nome || '?').charAt(0).toUpperCase())}</span>
      <div class="acc-id"><div class="acc-name">${esc(me.nome)}</div><div class="acc-email">${esc(me.email || '')}</div></div>
      <button class="link acc-edit" data-act="acc" data-k="edit">${t('Editar')}</button>
    </section>
    <div class="acc-group">
      ${accRow('invite', t('Convidar {nome}', { nome: esc(plainName(other(me.key))) }), '🔗')}
      ${accRow('plan', 'Budget Family', '💎', `<span class="acc-tag">${t('tudo liberado')}</span>`)}
    </div>
    <h3 class="acc-head">${t('Ferramentas')}</h3>
    <div class="acc-group">
      ${accRow('import', t('Importar extrato'), '📄')}
      ${accRow('splitwise', t('Importar do Splitwise'), '🟢')}
      ${accRow('recurring', t('Despesas recorrentes'), ICON_REPEAT)}
      ${accRow('trash', t('Lixeira'), '🗑️')}
      ${accRow('refresh', t('Atualizar dados'), '🔄')}
      ${api.isDemo() ? accRow('reset', t('Recomeçar demonstração'), '🧪') : ''}
    </div>
    <h3 class="acc-head">${t('Preferências')}</h3>
    <div class="acc-group">
      ${accRow('notifications', t('Notificações'), '', `<span class="acc-value">${lsGet('bf.push') === '1' ? t('Ligados') : t('Desligados')}</span>`)}
      ${accRow('security', t('Segurança'))}
      ${accRow('appearance', t('Aparência'), '', `<span class="acc-value">${theme}</span>`)}
      ${accRow('language', t('Idioma'), '', `<span class="acc-value">${idioma}</span>`)}
    </div>
    <h3 class="acc-head">${t('Ajuda e suporte')}</h3>
    <div class="acc-group">
      ${accRow('help', t('Central de ajuda'))}
      ${accRow('contact', t('Fale conosco'), '', `<span class="acc-value acc-mail">${CONTACT_EMAIL}</span>`)}
    </div>
    <button class="acc-logout" data-act="acc" data-k="logout">${t('Sair')}</button>
    <p class="muted small center">Budget Family${api.isDemo() ? ` · ${t('modo demonstração')}` : ''}</p>`;
}

function infoSheet(title, body, wire) {
  openSheet(`
    <div class="sheet-head">
      <button type="button" class="link" data-close>${t('Fechar')}</button>
      <h2>${title}</h2>
      <span class="spacer"></span>
    </div>${body}`, wire);
}

function accountAction(k) {
  const me = state.me;
  if (k === 'import') return openImport();
  if (k === 'splitwise') return openSplitwiseImport();
  if (k === 'recurring') return openRecurringList();
  if (k === 'trash') return openTrash();
  if (k === 'refresh') { toast(t('Atualizando…')); return loadFeed(); }
  if (k === 'reset') {
    localStorage.removeItem('bf.demo.db');
    Object.keys(localStorage).filter((x) => x.startsWith('bf.view.') || x === 'bf.feed').forEach((x) => localStorage.removeItem(x));
    state.feed = null;
    toast(t('Demonstração recomeçada'), 'ok');
    return loadFeed();
  }
  if (k === 'logout') {
    api.call('logout').catch(() => {});
    window.google?.accounts?.id?.disableAutoSelect();
    api.clearSession();
    caches?.delete('bf-auth').catch(() => {});
    if (location.search && !api.isDemo()) history.replaceState(null, '', location.pathname);
    return renderLogin();
  }
  if (k === 'appearance') {
    const cur = lsGet('bf.theme') || 'auto';
    const opt = (v, l, d) => `<button class="acc-row" data-theme-v="${v}"><span class="acc-label">${t(l)}<span class="muted small acc-desc">${t(d)}</span></span><span class="acc-check">${cur === v ? '✓' : ''}</span></button>`;
    openSheet(`
      <div class="sheet-head"><button type="button" class="link" data-close>${t('Fechar')}</button><h2>${t('Aparência')}</h2><span class="spacer"></span></div>
      <div class="acc-group">${opt('auto', 'Automática', 'Segue o iPhone')}${opt('light', 'Clara', 'Sempre creme')}${opt('dark', 'Escura', 'Sempre escuro')}</div>`, (root) => {
      root.querySelectorAll('[data-theme-v]').forEach((b) => b.addEventListener('click', () => {
        lsSet('bf.theme', b.dataset.themeV);
        applyTheme(b.dataset.themeV);
        closeSheet();
        renderView();
      }));
    });
    return;
  }
  if (k === 'language') {
    const opt = (v, l, d) => `<button class="acc-row" data-lang-v="${v}"><span class="acc-label">${l}<span class="muted small acc-desc">${d}</span></span><span class="acc-check">${lang === v ? '✓' : ''}</span></button>`;
    openSheet(`
      <div class="sheet-head"><button type="button" class="link" data-close>${t('Fechar')}</button><h2>${t('Idioma')}</h2><span class="spacer"></span></div>
      <div class="acc-group">${opt('pt', 'Português', 'Português (Brasil)')}${opt('en', 'English', 'English (Canada)')}</div>`, (root) => {
      root.querySelectorAll('[data-lang-v]').forEach((b) => b.addEventListener('click', () => {
        if (b.dataset.langV === lang) return closeSheet();
        setLang(b.dataset.langV);
      }));
    });
    return;
  }
  if (k === 'edit') {
    openSheet(`
      <form id="profile-form" autocomplete="off" novalidate>
        <div class="sheet-head"><button type="button" class="link" data-close>${t('Cancelar')}</button><h2>${t('Seu perfil')}</h2><span class="spacer"></span></div>
        <p class="center"><span class="acc-avatar big" id="pf-av">${esc((me.nome || '?').charAt(0).toUpperCase())}</span></p>
        <label class="field-label" for="pf-nome">${t('Nome no app')}</label>
        <input id="pf-nome" name="nome" class="field" maxlength="40" value="${esc(me.nome)}" enterkeyhint="done">
        <p class="muted small">${t('É o nome que a outra pessoa vê nos lançamentos e avisos. O e-mail ({e}) vem da sua conta Google.', { e: esc(me.email || '') })}</p>
        <p class="error-msg" id="form-error"></p>
        <button type="submit" class="btn primary block">${t('Salvar')}</button>
      </form>`, (root) => {
      const form = $('#profile-form', root);
      form.nome.addEventListener('input', () => { $('#pf-av', root).textContent = (form.nome.value.trim() || '?').charAt(0).toUpperCase(); });
      form.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const nome = form.nome.value.trim();
        if (!nome) { $('#form-error', root).textContent = t('Informe um nome.'); return; }
        const res = await mutate('updateProfile', { nome }, t('Nome atualizado'), form.querySelector('[type=submit]'));
        if (res) { applyBoot(res); api.updateBoot(res); renderView(); }
      });
    });
    return;
  }
  if (k === 'invite') {
    return infoSheet(t('Convidar {nome}', { nome: esc(plainName(other(me.key))) }), `
      <p>${t('Para {nome} usar o app no iPhone:', { nome: esc(plainName(other(me.key))) })}</p>
      <ol class="acc-steps"><li>${t('Abra o link do app no Safari.')}</li><li>${t('Toque em Compartilhar → <strong>Adicionar à Tela de Início</strong>.')}</li><li>${t('Entre com a conta Google autorizada.')}</li></ol>
      <button class="btn primary block" id="copy-link">${t('Copiar link do app')}</button>`, (root) => {
      $('#copy-link', root).addEventListener('click', async () => {
        const url = location.origin + location.pathname;
        try { await navigator.clipboard.writeText(url); toast(t('Link copiado'), 'ok'); } catch { toast(url); }
      });
    });
  }
  if (k === 'plan') {
    return infoSheet('Budget Family', `
      <p class="center">💎</p>
      <p class="center">${t('Sem assinatura, sem limite de despesas por dia e sem anúncios. Busca, recibos, recorrências, categorias e importação já estão incluídos.')}</p>`);
  }
  if (k === 'notifications') return openNotifications();
  if (k === 'security') {
    return infoSheet(t('Segurança'), `<ul class="acc-steps"><li>${t('Login com a conta Google: o app não guarda senha.')}</li>
      <li>${t('Só 2 e-mails autorizados conseguem ler ou gravar dados.')}</li>
      <li>${t('Os dados ficam na sua planilha no Google Drive.')}</li></ul>
      <p class="muted small">${t('Conectado como {v}.', { v: esc(me.email || me.nome) })}</p>`);
  }
  if (k === 'help') {
    return openSheet(`
      <div class="sheet-head"><button type="button" class="link" data-close>${t('Fechar')}</button><h2>${t('Central de ajuda')}</h2><span class="spacer"></span></div>
      <p class="muted small">${t('Um passo a passo de tudo o que o app faz. Toque num tópico para abrir.')}</p>
      ${helpHtml()}
      <button type="button" class="btn block" data-act-contact>${t('Ainda com dúvida? Fale conosco')}</button>`, (root) => {
      root.querySelector('[data-act-contact]').addEventListener('click', () => accountAction('contact'));
    }, { tall: true });
  }
  if (k === 'contact') {
    const subject = encodeURIComponent('Budget Family');
    return infoSheet(t('Fale conosco'), `
      <p>${t('Dúvidas, ideias ou algo que não funcionou? Mande um e-mail:')}</p>
      <a class="btn primary block" href="mailto:${CONTACT_EMAIL}?subject=${subject}">✉️ ${CONTACT_EMAIL}</a>
      <button type="button" class="btn block" id="copy-mail">${t('Copiar e-mail')}</button>
      <p class="muted small">${t('Conte o que aconteceu e, se puder, mande um print da tela.')}</p>`, (root) => {
      $('#copy-mail', root).addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(CONTACT_EMAIL); toast(t('E-mail copiado'), 'ok'); } catch { toast(CONTACT_EMAIL); }
      });
    });
  }

}

function applyTheme(v) {
  const root = document.documentElement;
  if (v === 'light' || v === 'dark') root.dataset.theme = v; else delete root.dataset.theme;
  const meta = document.querySelectorAll('meta[name="theme-color"]');
  meta.forEach((m) => {
    const own = (m.getAttribute('media') || '').includes('dark') ? '#1a1d14' : '#f4ede0';
    m.setAttribute('content', v === 'auto' ? own : v === 'dark' ? '#1a1d14' : '#f4ede0');
  });
}

/* ---------- menu (antigo) ---------- */

function openMenu() {
  openSheet(`
    <div class="sheet-head"><span class="spacer"></span><h2>${esc(state.me.nome)}</h2>
      <button type="button" class="link" data-close>Fechar</button></div>
    <p class="muted center small">${esc(state.me.email)}${api.isDemo() ? ' · modo demonstração' : ''}</p>
    <div class="menu">
      <button class="btn block" id="m-refresh">Atualizar dados</button>
      ${api.isDemo() ? '<button class="btn block" id="m-reset">Recomeçar demonstração</button>' : ''}
      <button class="btn danger outline block" id="m-logout">Sair</button>
    </div>`, (root) => {
    $('#m-refresh', root).addEventListener('click', () => { closeSheet(); loadFeed(); });
    $('#m-reset', root)?.addEventListener('click', () => {
      localStorage.removeItem('bf.demo.db');
      Object.keys(localStorage).filter((k) => k.startsWith('bf.view.') || k === 'bf.feed').forEach((k) => localStorage.removeItem(k));
      state.feed = null;
      closeSheet();
      loadFeed();
    });
    $('#m-logout', root).addEventListener('click', async () => {
      closeSheet();
      api.call('logout').catch(() => {});
      window.google?.accounts?.id?.disableAutoSelect();
      api.clearSession();
      if (location.search) history.replaceState(null, '', location.pathname);
      renderLogin();
    });
  });
}

/* ---------- puxar para atualizar ---------- */

function initPullToRefresh() {
  const ind = document.createElement('div');
  ind.className = 'ptr';
  ind.setAttribute('aria-hidden', 'true');
  ind.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14"/><path d="M6 13l6 6l6 -6"/></svg><span class="ptr-spin"></span>';
  document.body.appendChild(ind);
  const TRIGGER = 64;
  let y0 = null;
  let pull = 0;
  let busy = false;
  const place = (d) => {
    ind.style.transform = `translate(-50%, ${Math.round(d - 56)}px)`;
    ind.style.opacity = String(Math.min(1, d / 40));
    ind.classList.toggle('ready', d >= TRIGGER);
  };
  const reset = () => { ind.classList.remove('spinning', 'ready'); ind.style.transition = 'transform .25s, opacity .25s'; place(0); setTimeout(() => { ind.style.transition = ''; }, 260); };
  window.addEventListener('touchstart', (e) => {
    y0 = null;
    if (busy || !state.me || sheetOpen() || window.scrollY > 0 || e.touches.length !== 1 || !$('#content')) return;
    y0 = e.touches[0].clientY;
    pull = 0;
  }, { passive: true });
  window.addEventListener('touchmove', (e) => {
    if (y0 == null) return;
    const dy = e.touches[0].clientY - y0;
    if (dy <= 0 || window.scrollY > 0) { pull = 0; place(0); return; }
    pull = Math.min(dy * 0.5, 110); // resistência, como no iOS
    place(pull);
  }, { passive: true });
  window.addEventListener('touchend', async () => {
    if (y0 == null) return;
    y0 = null;
    if (pull < TRIGGER) { reset(); return; }
    busy = true;
    ind.classList.add('spinning');
    place(TRIGGER);
    navigator.vibrate?.(10);
    try {
      await Promise.all([
        loadFeed(),
        api.call('bootstrap').then((boot) => { applyBoot(boot); api.updateBoot(boot); }).catch(() => {})
      ]);
      renderView();
      toast(t('Atualizado'), 'ok');
    } finally {
      busy = false;
      reset();
    }
  });
}

/* ---------- avisos no iPhone (Web Push) ---------- */

const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const isStandalone = () => window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;

/** O service worker precisa da sessão para buscar o texto dos avisos. */
function syncPushAuth() {
  const s = api.getSession();
  if (!s || api.isDemo() || !('caches' in window)) return;
  caches.open('bf-auth').then((c) => c.put('auth', new Response(JSON.stringify({ session: s.token, api: API_URL, lang }),
    { headers: { 'Content-Type': 'application/json' } }))).catch(() => {});
}

async function currentPushSub() {
  if (!pushSupported()) return null;
  try {
    // getRegistration não fica esperando quando ainda não há service worker (ready ficaria).
    const reg = await navigator.serviceWorker.getRegistration();
    return reg ? await reg.pushManager.getSubscription() : null;
  } catch { return null; }
}

function b64ToBytes(s) {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(b, (ch) => ch.charCodeAt(0));
}

async function openNotifications() {
  const other = esc(plainName(other_()));
  const head = `<div class="sheet-head"><button type="button" class="link" data-close>${t('Fechar')}</button><h2>${t('Notificações')}</h2><span class="spacer"></span></div>`;
  let body;
  const sub = api.isDemo() ? null : await currentPushSub();
  const on = Boolean(sub) && window.Notification?.permission === 'granted';
  if (api.isDemo()) {
    body = `<p>${t('Na demonstração os avisos ficam desligados. No app de verdade você recebe um aviso no iPhone quando {nome} lançar algo.', { nome: other })}</p>`;
  } else if (!pushSupported() || !isStandalone()) {
    body = `<p>${t('Para receber avisos, o app precisa estar na Tela de Início:')}</p>
      <ol class="acc-steps"><li>${t('Abra o link do app no Safari.')}</li><li>${t('Toque em Compartilhar → <strong>Adicionar à Tela de Início</strong>.')}</li><li>${t('Abra pelo ícone e volte aqui.')}</li></ol>
      <p class="muted small">${t('Precisa do iOS 16.4 ou mais novo.')}</p>`;
  } else if (window.Notification.permission === 'denied') {
    body = `<p>${t('Os avisos estão bloqueados para o Budget. Ative em Ajustes do iPhone → Notificações → Budget e volte aqui.')}</p>`;
  } else {
    body = `<div class="push-state ${on ? 'on' : ''}"><span class="push-dot"></span>${on ? t('Avisos ligados neste iPhone') : t('Avisos desligados')}</div>
      <p>${t('Você recebe um aviso quando {nome} adicionar ou mudar uma despesa ou registrar um acerto.', { nome: other })}</p>
      ${on ? `<button class="btn block" id="push-test">${t('Enviar aviso de teste')}</button>
        <button class="btn danger outline block" id="push-off">${t('Desligar avisos')}</button>`
        : `<button class="btn primary block" id="push-on">${t('Ligar avisos')}</button>`}
      <p class="muted small">${t('Cada pessoa liga no próprio iPhone.')}</p>`;
  }
  openSheet(head + body, (root) => {
    $('#push-on', root)?.addEventListener('click', async (ev) => {
      const btn = ev.currentTarget;
      btn.disabled = true;
      try {
        const perm = await Notification.requestPermission();
        if (perm !== 'granted') { toast(t('Permissão negada.'), 'error'); return openNotifications(); }
        const { key } = await api.call('pushKey');
        const reg = await navigator.serviceWorker.ready;
        const s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(key) });
        await api.call('savePush', { subscription: s.toJSON(), lang });
        syncPushAuth();
        lsSet('bf.push', '1');
        toast(t('Avisos ligados'), 'ok');
        api.call('testPush').catch(() => {});
        openNotifications();
        renderView();
      } catch (err) {
        btn.disabled = false;
        handleError(err);
      }
    });
    $('#push-test', root)?.addEventListener('click', async (ev) => {
      ev.currentTarget.disabled = true;
      try {
        const r = await api.call('testPush');
        toast(r.sent ? t('Aviso enviado. Ele chega em alguns segundos.') : t('Nenhum aparelho recebeu. Desligue e ligue de novo.'), r.sent ? 'ok' : 'error');
      } catch (err) { handleError(err); }
      ev.currentTarget.disabled = false;
    });
    $('#push-off', root)?.addEventListener('click', async () => {
      const s = await currentPushSub();
      try { if (s) { await api.call('deletePush', { subscription: { endpoint: s.endpoint } }); await s.unsubscribe(); } } catch (err) { handleError(err); }
      lsSet('bf.push', '0');
      toast(t('Avisos desligados'));
      openNotifications();
      renderView();
    });
  });
}

function other_() { return state.me?.key === 'rafael' ? 'esposa' : 'rafael'; }

// Toque no aviso com o app aberto: o service worker pede para mostrar a Atividade.
navigator.serviceWorker?.addEventListener('message', (ev) => {
  if (ev.data?.type === 'open-tab' && state.me) { setTab(ev.data.tab || 'atividade'); loadFeed(); }
});
