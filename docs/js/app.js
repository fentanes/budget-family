import { GOOGLE_CLIENT_ID } from './config.js';
import * as api from './api.js';
import { centsToInput, fmt, parseMoney, setDefaultCurrency, toCents } from './money.js';
import {
  $, esc, ICON_REPEAT, cap, todayISO, state, hooks, plainName, nameOf, other, catIcon,
  handleError, cachedFeed, setFeed, feedQuery, openSheet, closeSheet, sheetOpen, initSheet, mutate, toast,
  seg, currencyOptions, peopleOptions, amountHtml, descHtml, categoryChips, splitHtml, computeParts,
  readMoneyAndSplit, wireSplit, suggestCategory
} from './ui.js';
import { openRecurringById, scheduleHtml, wireSchedulePreview, readRecurring, saveRecurring } from './recurring-ui.js';
import { parseReceipt, photoToJpegBase64 } from './receipt.js';
import { openImport } from './import-ui.js';

const app = $('#app');
const ICON_SEARCH = '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 10m-7 0a7 7 0 1 0 14 0a7 7 0 1 0 -14 0"/><path d="M21 21l-6 -6"/></svg>';
const ICON_CAMERA = '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 7h1a2 2 0 0 0 2 -2a1 1 0 0 1 1 -1h6a1 1 0 0 1 1 1a2 2 0 0 0 2 2h1a2 2 0 0 1 2 2v9a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-9a2 2 0 0 1 2 -2"/><path d="M9 13a3 3 0 1 0 6 0a3 3 0 0 0 -6 0"/></svg>';
const ICON_CHART = '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 13a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v6a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1z"/><path d="M15 9a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v10a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1z"/><path d="M9 5a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v14a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1z"/></svg>';

const addMonths = (ym, n) => {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};
const monthLabel = (ym) => {
  const [y, m] = ym.split('-').map(Number);
  const label = new Intl.DateTimeFormat('pt-BR', { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, 1)));
  return y === new Date().getFullYear() ? cap(label) : `${cap(label)} ${y}`;
};
const MONTH_SHORT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const monthShort = (ym) => {
  const [y, m] = ym.split('-').map(Number);
  return MONTH_SHORT[m - 1] + (y === new Date().getFullYear() ? '' : ` ${String(y).slice(2)}`);
};
const dayLabel = (iso) => {
  if (iso === todayISO()) return 'Hoje';
  const [y, m, d] = iso.split('-').map(Number);
  return cap(new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC' })
    .format(new Date(Date.UTC(y, m - 1, d))));
};
const yesterdayISO = () => { const d = new Date(Date.now() - 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const dateChip = (iso) => (iso === todayISO() ? 'Hoje' : iso === yesterdayISO() ? 'Ontem' : `${iso.slice(8, 10)}/${iso.slice(5, 7)}`);
const whoName = (key) => (key === 'auto' ? 'Recorrência' : key === state.me?.key ? 'Você' : plainName(key));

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

hooks.renderView = renderView;
hooks.renderLogin = renderLogin;
hooks.showMonth = showMonth;
initSheet();
init();

function init() {
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  const s = api.getSession();
  if (!s) return renderLogin();
  applyBoot(s.boot);
  state.feed = cachedFeed();
  renderShell();
  loadFeed();
  api.call('bootstrap').then((boot) => { applyBoot(boot); api.updateBoot(boot); renderView(); }).catch(handleError);
}

// Ao voltar para o app (ex.: trocou de app no iPhone), atualiza os dados.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && state.me && !sheetOpen()) loadFeed();
});

/* ---------- login ---------- */

function renderLogin(message = '') {
  state.me = null;
  const demo = api.isDemo();
  const configured = api.isConfigured() && GOOGLE_CLIENT_ID;
  app.innerHTML = `
    <main class="login">
      <img src="icons/icon-192.png" alt="" class="login-logo">
      <h1>Budget Family</h1>
      <p class="muted">Despesas do casal, sem planilha na mão.</p>
      ${demo
        ? '<button class="btn primary gbtn" data-act="demo-login">Entrar na demonstração</button>'
        : '<div id="gbtn" class="gbtn"></div>'}
      ${message ? `<p class="error-msg">${esc(message)}</p>` : ''}
      ${!configured && !demo ? '<p class="muted small">Preencha API_URL e GOOGLE_CLIENT_ID em <code>js/config.js</code> (veja SETUP.md).</p>' : ''}
      ${!demo ? '<a class="link small" href="?demo=1">Experimentar o modo demonstração</a>' : ''}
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
    size: 'large', shape: 'pill', text: 'signin_with', locale: 'pt-BR', width: 260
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
      <button class="icon-btn" data-act="search" aria-label="Buscar">${ICON_SEARCH}</button>
      <button class="avatar" data-act="menu" aria-label="Menu" id="avatar"></button>
    </header>
    <div class="searchbar" id="searchbar" hidden>
      <input type="search" id="search" class="field" placeholder="Buscar: Costco, aniversário, 54,90…" autocomplete="off" enterkeyhint="search">
      <button class="link" data-act="search-close">Fechar</button>
    </div>
    <main class="content" id="content"></main>
    <button class="fab" data-act="new-expense" aria-label="Nova despesa">+</button>`;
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
  $('#avatar').textContent = (state.me?.nome || '?').charAt(0).toUpperCase();
  $('#brand').innerHTML = state.filter.grupo ? esc(state.filter.grupo) : 'Budget Family';
  $('#searchbar').hidden = !searchOpen;
  const f = state.feed;
  if (!f) { content.innerHTML = '<div class="splash"><div class="spinner"></div></div>'; return; }

  const top = state.filter.grupo ? groupCard(f) : balanceCard(f.balance);
  if (!f.months.some((m) => m.month === activeMonth)) activeMonth = f.months[0]?.month || '';
  content.innerHTML = top + activityBanner(f.activity) + groupChips(f.grupos)
    + (state.filter.q || state.filter.grupo ? '' : quickActions())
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

function quickActions() {
  return `<nav class="quick"><button class="quick-btn" data-act="import"><span>📄</span>Importar extrato</button></nav>`;
}

function balanceCard(balance) {
  const me = state.me.key;
  const open = (balance || []).filter((b) => Math.abs(b.rafael) >= 0.005);
  if (!open.length) {
    return `<section class="card balance even"><div class="balance-line">Vocês estão quites ✓</div>
      <button class="btn ghost small" data-act="settle">Registrar acerto</button></section>`;
  }
  const lines = open.map((b) => {
    const creditor = b.rafael > 0 ? 'rafael' : 'esposa';
    const debtor = other(creditor);
    const amt = fmt(Math.abs(b.rafael), b.moeda);
    if (me === debtor) return `<div class="balance-line owe">Você deve a ${esc(plainName(creditor))} <strong>${amt}</strong></div>`;
    return `<div class="balance-line owed">${esc(plainName(debtor))} te deve <strong>${amt}</strong></div>`;
  }).join('');
  return `<section class="card balance">
      <div class="card-label">Saldo geral</div>${lines}
      <button class="btn primary small" data-act="settle">Acertar contas</button>
    </section>`;
}

/** Com um grupo filtrado: quanto o grupo custou e quem deve dentro dele. */
function groupCard(f) {
  const me = state.me.key;
  const r = f.resumo || { totals: {}, balance: [] };
  const rows = Object.entries(r.totals).map(([m, t]) => {
    const b = r.balance.find((x) => x.moeda === m);
    let who = 'Dividido certinho';
    if (b && Math.abs(b.rafael) >= 0.005) {
      const creditor = b.rafael > 0 ? 'rafael' : 'esposa';
      who = creditor === me ? `${plainName(other(me))} te deve ${fmt(Math.abs(b.rafael), m)} neste grupo`
        : `Você deve ${fmt(Math.abs(b.rafael), m)} neste grupo`;
    }
    return `<div class="balance-line">Gasto total <strong>${fmt(t.total, m)}</strong></div>
      <div class="group-sub">Sua parte ${fmt(t.parte[me], m)} · ${esc(who)}</div>`;
  }).join('');
  if (!rows) {
    return `<section class="card balance">
        <div class="card-label">Grupo</div>
        <div class="balance-line">Grupo novo, ainda sem despesas.</div>
        <div class="group-sub">Toque em + para lançar a primeira despesa neste grupo.</div>
        ${groupActions()}
      </section>`;
  }
  return `<section class="card balance">
      <div class="card-label">Grupo</div>${rows}
      ${groupActions()}
    </section>`;
}

const groupActions = () => `<div class="group-actions">
    <button class="btn ghost small" data-act="group" data-g="">Ver tudo</button>
    <button class="btn ghost small" data-act="edit-group">Editar grupo</button>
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

/** Faixa de grupos, sempre visível: Todos · grupos · ＋ Novo grupo. */
function groupChips(grupos) {
  if (state.filter.q) return '';
  const g = state.filter.grupo;
  return `<div class="chips-label">Grupos</div>
    <nav class="group-chips">
      <button class="gchip ${g ? '' : 'on'}" data-act="group" data-g="">Todos</button>
      ${(grupos || []).map((x) => `<button class="gchip ${x === g ? 'on' : ''}" data-act="group" data-g="${esc(x)}">${esc(x)}</button>`).join('')}
      <button class="gchip add" data-act="new-group">＋ Novo grupo</button>
    </nav>`;
}

/** Criar (sem nome) ou editar (com nome) um grupo. Na edição: renomear e excluir. */
function openGroupForm(nome = '') {
  const editing = Boolean(nome);
  openSheet(`
    <form id="group-form" autocomplete="off" novalidate>
      <div class="sheet-head">
        <button type="button" class="link" data-close>Cancelar</button>
        <h2>${editing ? 'Editar grupo' : 'Novo grupo'}</h2>
        <span class="spacer"></span>
      </div>
      <label class="field-label" for="g-nome">Nome do grupo</label>
      <input id="g-nome" name="nome" class="field" maxlength="60" placeholder="Ex.: Férias Rio, Casa, Bebê" enterkeyhint="done" value="${esc(nome)}">
      ${editing ? '' : '<p class="muted small">As despesas do grupo continuam no saldo geral de vocês. Dentro do grupo você vê quanto ele custou e quem deve a quem só nele.</p>'}
      <p class="error-msg" id="form-error"></p>
      <button type="submit" class="btn primary block">${editing ? 'Salvar' : 'Criar grupo'}</button>
      ${editing ? '<button type="button" class="btn danger block" id="btn-delete">Excluir grupo</button>' : ''}
    </form>`, (root) => {
    const form = $('#group-form', root);
    if (!editing) form.nome.focus();
    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const novo = form.nome.value.trim();
      if (!novo) { $('#form-error', root).textContent = 'Dê um nome ao grupo.'; return; }
      const btn = form.querySelector('[type=submit]');
      if (editing) {
        if (novo === nome) return closeSheet();
        const res = await mutate('renameGroup', { de: nome, para: novo }, null, btn);
        if (res) { toast('Grupo renomeado', 'ok'); setFilter({ grupo: res.nome }); }
        return;
      }
      const res = await mutate('createGroup', { nome: novo }, null, btn);
      if (res) { toast(`Grupo “${res.nome}” pronto`, 'ok'); setFilter({ grupo: res.nome }); }
    });
    $('#btn-delete', root)?.addEventListener('click', () => openDeleteGroup(nome));
  });
}

/** Excluir grupo: se tiver despesas, a pessoa escolhe entre manter (sem grupo) ou apagar junto. */
function openDeleteGroup(nome) {
  const qtd = state.feed?.grupo === nome ? state.feed.resumo?.qtd || 0 : 0;
  const done = (res) => { if (res) setFilter({ grupo: '' }); };
  const n = qtd === 1 ? '1 despesa' : `${qtd} despesas`;
  openSheet(`
    <div class="sheet-head">
      <button type="button" class="link" data-close>Cancelar</button>
      <h2>Excluir grupo</h2>
      <span class="spacer"></span>
    </div>
    <p class="center">Excluir o grupo <strong>${esc(nome)}</strong>?</p>
    ${qtd ? `<p class="muted small center">Ele tem ${n}. Escolha o que acontece com ${qtd === 1 ? 'ela' : 'elas'}:</p>
      <button type="button" class="btn danger outline block two-line" id="del-keep"><span>Excluir só o grupo</span><span class="small">${qtd === 1 ? 'a despesa continua' : 'as despesas continuam'} no saldo, sem grupo</span></button>
      <button type="button" class="btn danger block" id="del-all">Excluir o grupo e ${qtd === 1 ? 'a despesa' : `as ${qtd} despesas`}</button>`
    : '<button type="button" class="btn danger block" id="del-keep">Excluir grupo</button>'}
  `, (root) => {
    $('#del-keep', root).addEventListener('click', async (ev) => {
      done(await mutate('deleteGroup', { nome, despesas: 'manter' }, 'Grupo excluído', ev.currentTarget));
    });
    $('#del-all', root)?.addEventListener('click', async (ev) => {
      done(await mutate('deleteGroup', { nome, despesas: 'apagar' }, (r) => `Grupo e ${r.despesas === 1 ? '1 despesa excluídos' : `${r.despesas} despesas excluídos`}`, ev.currentTarget));
    });
  });
}

function feedHtml(f) {
  const me = state.me.key;
  if (!f.months.some((m) => m.expenses.length || m.settlements.length)) {
    if (state.filter.q) return `<div class="empty"><div class="empty-icon">${ICON_SEARCH}</div><p>Nada encontrado para “${esc(state.filter.q)}”.</p></div>`;
    return `<div class="empty"><div class="empty-icon">🧾</div><p>Nenhum lançamento ainda.</p>
      <p class="muted small">Toque em + para adicionar uma despesa.</p></div>`;
  }
  let html = '';
  for (const m of f.months) {
    const items = [
      ...m.expenses.map((e) => ({ kind: 'e', ...e })),
      ...m.settlements.map((s) => ({ kind: 's', ...s }))
    ].sort((a, b) => (a.data !== b.data ? (a.data < b.data ? 1 : -1) : (a.criado_em < b.criado_em ? 1 : -1)));
    const stats = Object.entries(m.totals).map(([cur, t]) =>
      `<span>${fmt(t.total, cur)}</span><span class="muted">sua parte ${fmt(t.parte[me], cur)}</span>`).join('');
    html += `<section class="month" id="m-${m.month}">
      <div class="month-head">
        <h2>${esc(monthLabel(m.month))}</h2>
        ${m.expenses.length ? `<button class="link small cats-btn" data-act="cats" data-m="${m.month}">${ICON_CHART} Categorias</button>` : ''}
      </div>
      ${stats ? `<div class="month-stats">${stats}</div>` : ''}`;
    if (!items.length) {
      html += '<p class="muted small month-empty">Nada lançado ainda neste mês.</p>';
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
  if (f.more) html += '<div id="more-sentinel" class="more"><button class="btn ghost small" data-act="more">Carregar meses anteriores</button></div>';
  return html + '<div class="list-end"></div>';
}

function expenseItem(e) {
  const me = state.me.key;
  const mine = e[`parte_${me}`];
  const theirs = e[`parte_${other(me)}`];
  let hint;
  if (e.pago_por === me) {
    hint = theirs > 0 ? `<span class="pos">você emprestou ${fmt(theirs, e.moeda)}</span>` : '<span class="muted">só seu</span>';
  } else {
    hint = mine > 0 ? `<span class="neg">você deve ${fmt(mine, e.moeda)}</span>` : '<span class="muted">só de ' + esc(plainName(e.pago_por)) + '</span>';
  }
  const extras = [
    e.grupo && !state.filter.grupo ? `<span class="gtag">${esc(e.grupo)}</span>` : '',
    e.recorrente_id ? `<span class="tag" title="Recorrente">${ICON_REPEAT}</span>` : '',
    e.import_id ? '<span class="tag" title="Importada do extrato">📄</span>' : ''
  ].join('');
  return `<li class="item" data-act="edit-expense" data-id="${esc(e.id)}">
      <div class="item-icon">${esc(catIcon(e.categoria))}</div>
      <div class="item-main">
        <div class="item-title">${esc(e.descricao)}</div>
        <div class="item-sub">${esc(nameOf(e.pago_por))} pagou${extras}${e.nota ? ` · ${esc(e.nota)}` : ''}</div>
      </div>
      <div class="item-amt"><div>${fmt(e.valor, e.moeda)}</div><div class="small">${hint}</div></div>
    </li>`;
}

function settlementItem(s) {
  return `<li class="item settlement" data-act="edit-settlement" data-id="${esc(s.id)}">
      <div class="item-icon">💸</div>
      <div class="item-main">
        <div class="item-title">${esc(nameOf(s.de))} pagou ${esc(s.para === state.me.key ? 'você' : plainName(s.para))}</div>
        <div class="item-sub">Acerto${s.nota ? ` · ${esc(s.nota)}` : ''}</div>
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
  if (act === 'menu') return openMenu();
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
    const hora = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(when);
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
  const editing = Boolean(e);
  const me = state.me.key;
  const x = e || { data: todayISO(), moeda: state.moeda, pago_por: me, divisao_tipo: 'igual', categoria: '', grupo: state.filter.grupo || '', nota: '' };
  const payers = [[me, 'Você pagou'], [other(me), `${plainName(other(me))} pagou`]];
  const groups = state.feed?.grupos || [];
  const origin = e?.recorrente_id
    ? `<p class="note">${ICON_REPEAT} Lançada automaticamente por uma recorrência. Mudanças aqui valem só para esta parcela.
        <button type="button" class="link" id="btn-edit-rule">Editar recorrência</button></p>`
    : e?.import_id ? '<p class="note">📄 Importada do extrato do cartão.</p>' : '';

  openSheet(`
    <form id="expense-form" autocomplete="off" novalidate>
      <div class="sheet-head">
        <button type="button" class="link" data-close>Cancelar</button>
        <h2 id="expense-title">${editing ? 'Editar despesa' : 'Nova despesa'}</h2>
        ${editing ? '<span class="spacer"></span>' : `<label class="icon-btn receipt-btn" aria-label="Ler recibo pela câmera">${ICON_CAMERA}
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
      <button type="button" class="link more-toggle" id="more-toggle">Mais opções</button>
      <div id="more" class="more-box" ${editing ? '' : 'hidden'}>
        <div class="field-label">Categoria</div>
        ${categoryChips(x.categoria)}
        <label class="field-label" for="f-data" id="f-data-label">Data</label>
        <input id="f-data" name="data" type="date" class="field" value="${esc(x.data)}" required>
        ${editing ? '' : `<button type="button" class="link rec-toggle" id="rec-toggle">${ICON_REPEAT} Despesa recorrente? Clique aqui</button>
        <div id="rec-box" class="rec-box" hidden>${scheduleHtml({ frequencia: 'mensal' }, false)}</div>`}
        <label class="field-label" for="f-grupo">Grupo</label>
        <input id="f-grupo" name="grupo" class="field" list="grupos-dl" maxlength="60" placeholder="Nenhum (ex.: Férias Rio)" value="${esc(x.grupo || '')}">
        <datalist id="grupos-dl">${groups.map((g) => `<option value="${esc(g)}">`).join('')}</datalist>
        ${splitHtml(x, editing)}
        <label class="field-label" for="f-nota">Nota</label>
        <textarea id="f-nota" name="nota" class="field" rows="2" maxlength="500" placeholder="Opcional">${esc(x.nota || '')}</textarea>
      </div>
      <p class="error-msg" id="form-error"></p>
      <button type="submit" class="btn primary block">Salvar</button>
      ${editing ? '<button type="button" class="btn danger block" id="btn-delete">Excluir despesa</button>' : ''}
    </form>`, (root) => {
    const form = $('#expense-form', root);
    const submit = form.querySelector('[type=submit]');
    wireSplit(form);
    let recurring = false;
    let catTouched = editing && Boolean(x.categoria);

    const refresh = () => {
      const cat = form.categoria?.value || '';
      $('#pill-cat', root).innerHTML = cat ? `${esc(catIcon(cat))} ${esc(cat)}` : 'Categoria';
      $('#pill-cat', root).classList.toggle('empty', !cat);
      $('#pill-date', root).textContent = recurring ? `A partir de ${dateChip(form.data.value || todayISO())}` : dateChip(form.data.value || todayISO());
      const g = form.grupo.value.trim();
      $('#pill-group', root).textContent = g || 'Grupo';
      $('#pill-group', root).classList.toggle('empty', !g);
      $('#pill-group', root).hidden = !g && !groups.length && !editing;
      const c = computeParts(form);
      const cur = form.moeda.value;
      let line = '';
      if (c.parts && !c.error) {
        const mineP = c.parts[me];
        const theirs = c.parts[other(me)];
        line = form.divisao_tipo.value === 'igual'
          ? `Dividido igual · ${fmt(theirs / 100, cur)} cada`
          : `Você ${fmt(mineP / 100, cur)} · ${plainName(other(me))} ${fmt(theirs / 100, cur)}`;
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
        const t = $(target, root);
        t.scrollIntoView({ behavior: 'smooth', block: 'center' });
        if (t.matches('input')) setTimeout(() => t.focus(), 250);
      });
    }
    refresh();
    if (!editing) setTimeout(() => form.valor.focus(), 50);

    if (!editing) {
      wireSchedulePreview(form, 'data');
      $('#rec-toggle', root).addEventListener('click', (ev) => {
        recurring = !recurring;
        $('#rec-box', root).hidden = !recurring;
        ev.currentTarget.innerHTML = recurring ? '✕ Não é recorrente' : `${ICON_REPEAT} Despesa recorrente? Clique aqui`;
        $('#f-data-label', root).textContent = recurring ? 'Primeira cobrança' : 'Data';
        $('#expense-title', root).textContent = recurring ? 'Nova recorrência' : 'Nova despesa';
        submit.textContent = recurring ? 'Salvar recorrência' : 'Salvar';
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
      if (!form.data.value) { $('#form-error').textContent = 'Informe a data.'; return; }
      const expense = { ...r.fields, data: form.data.value, grupo: form.grupo.value.trim(), nota: form.nota.value.trim(), id: e?.id };
      mutate('saveExpense', { expense }, editing ? 'Despesa atualizada' : 'Despesa adicionada', submit);
    });
    $('#btn-edit-rule', root)?.addEventListener('click', () => openRecurringById(e.recorrente_id));
    $('#btn-delete', root)?.addEventListener('click', (ev) => {
      if (!confirm(`Excluir "${e.descricao}"?`)) return;
      mutate('deleteExpense', { id: e.id }, 'Despesa excluída', ev.currentTarget);
    });
  });
}

/** Abre/fecha o "Mais opções" (close = true fecha). */
function openMore(form, close) {
  const box = form.querySelector('#more');
  box.hidden = Boolean(close);
  form.querySelector('#more-toggle').textContent = close ? 'Mais opções' : 'Menos opções';
}

/** Foto do recibo → OCR no Google Drive (via Apps Script) → preenche valor, data e loja. */
async function readReceiptInto(form, file, status) {
  const show = (msg) => { status.hidden = false; status.textContent = msg; };
  const label = form.querySelector('.receipt-btn');
  label.classList.add('busy');
  show('Lendo o recibo… (leva uns segundos)');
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
        <button type="button" class="link" data-close>Cancelar</button>
        <h2>${editing ? 'Editar acerto' : 'Registrar acerto'}</h2>
        <span class="spacer"></span>
      </div>
      <div class="field-label">Quem pagou</div>
      ${seg('de', peopleOptions(), x.de)}
      <p class="muted center" id="settle-desc"></p>
      <div class="amount-row">
        <select name="moeda" class="currency">${currencyOptions(x.moeda)}</select>
        <input name="valor" class="amount" inputmode="decimal" placeholder="0,00" value="${x.valor ? centsToInput(toCents(x.valor)) : ''}">
      </div>
      <label class="field-label" for="s-data">Data</label>
      <input id="s-data" name="data" type="date" class="field" value="${esc(x.data)}">
      <input name="nota" class="field" placeholder="Observação (opcional)" maxlength="200" value="${esc(x.nota || '')}">
      <p class="error-msg" id="form-error"></p>
      <button type="submit" class="btn primary block">Salvar acerto</button>
      ${editing ? '<button type="button" class="btn danger block" id="btn-delete">Excluir acerto</button>' : ''}
    </form>`, (root) => {
    const form = $('#settle-form', root);
    const desc = () => {
      const de = form.de.value;
      const para = other(de);
      $('#settle-desc').textContent = `${nameOf(de)} → ${para === me ? 'você' : plainName(para)}`;
    };
    form.addEventListener('change', desc);
    desc();
    form.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const valor = parseMoney(form.valor.value);
      if (!valor) { $('#form-error').textContent = 'Informe o valor.'; return; }
      if (!form.data.value) { $('#form-error').textContent = 'Informe a data.'; return; }
      const settlement = {
        id: s?.id, data: form.data.value, de: form.de.value, para: other(form.de.value),
        valor: valor / 100, moeda: form.moeda.value, nota: form.nota.value.trim()
      };
      mutate('saveSettlement', { settlement }, editing ? 'Acerto atualizado' : 'Acerto registrado', form.querySelector('[type=submit]'));
    });
    $('#btn-delete', root)?.addEventListener('click', (ev) => {
      if (!confirm('Excluir este acerto?')) return;
      mutate('deleteSettlement', { id: s.id }, 'Acerto excluído', ev.currentTarget);
    });
  });
}

/* ---------- menu ---------- */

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
