import { GOOGLE_CLIENT_ID } from './config.js';
import * as api from './api.js';
import { centsToInput, fmt, parseMoney, setDefaultCurrency, toCents } from './money.js';
import {
  $, esc, cap, todayISO, currentMonth, state, hooks, plainName, nameOf, other, catIcon,
  handleError, cachedView, setView, openSheet, closeSheet, sheetOpen, initSheet, mutate,
  seg, currencyOptions, peopleOptions, moneyAndSplitHtml, readMoneyAndSplit, wireSplit
} from './ui.js';
import { openRecurringList, openRecurringById, scheduleHtml, wireSchedulePreview, readRecurring, saveRecurring } from './recurring-ui.js';
import { parseReceipt, photoToJpegBase64 } from './receipt.js';
import { openImport } from './import-ui.js';

const app = $('#app');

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
const dayLabel = (iso) => {
  if (iso === todayISO()) return 'Hoje';
  const [y, m, d] = iso.split('-').map(Number);
  return cap(new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC' })
    .format(new Date(Date.UTC(y, m - 1, d))));
};

function applyBoot(boot) {
  state.me = boot.me;
  state.people = boot.people;
  state.categorias = boot.categorias || [];
  state.moeda = boot.moeda_padrao || 'CAD';
  setDefaultCurrency(state.moeda);
}

/* ---------- inicialização ---------- */

hooks.renderView = renderView;
hooks.renderLogin = renderLogin;
hooks.goToMonth = (month) => { state.month = month; state.view = null; loadMonth(); };
initSheet();
init();

function init() {
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  const s = api.getSession();
  if (!s) return renderLogin();
  applyBoot(s.boot);
  renderShell();
  loadMonth();
  api.call('bootstrap').then((boot) => { applyBoot(boot); api.updateBoot(boot); renderView(); }).catch(handleError);
}

// Ao voltar para o app (ex.: trocou de app no iPhone), atualiza os dados.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && state.me && !sheetOpen()) loadMonth();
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
    state.month = currentMonth();
    state.view = null;
    renderShell();
    loadMonth();
  } catch (err) {
    renderLogin(err.message);
  }
}

/* ---------- tela principal ---------- */

function renderShell() {
  app.innerHTML = `
    <header class="topbar">
      <button class="icon-btn" data-act="prev-month" aria-label="Mês anterior">‹</button>
      <button class="month-title" data-act="this-month" id="month-title"></button>
      <button class="icon-btn" data-act="next-month" aria-label="Próximo mês">›</button>
      <button class="avatar" data-act="menu" aria-label="Menu" id="avatar"></button>
    </header>
    <main class="content" id="content"></main>
    <button class="fab" data-act="new-expense" aria-label="Nova despesa">+</button>`;
  renderView();
}

async function loadMonth() {
  const month = state.month;
  if (!state.view || state.view.month !== month) state.view = cachedView(month);
  state.loading = true;
  renderView();
  try {
    const view = await api.call('getMonth', { month });
    if (month === state.month) state.loading = false;
    setView(view);
  } catch (err) {
    state.loading = false;
    renderView();
    handleError(err);
  }
}

function renderView() {
  const content = $('#content');
  if (!content) return;
  $('#month-title').innerHTML = `${esc(monthLabel(state.month))}${state.loading ? ' <span class="dot-loading"></span>' : ''}`;
  $('#avatar').textContent = (state.me?.nome || '?').charAt(0).toUpperCase();
  const v = state.view;
  if (!v) { content.innerHTML = '<div class="splash"><div class="spinner"></div></div>'; return; }
  content.innerHTML = balanceCard(v.balance) + quickActions() + summaryCard(v.totals) + listHtml(v);
}

function quickActions() {
  return `<nav class="quick">
      <button class="quick-btn" data-act="import"><span>📄</span>Importar extrato</button>
    </nav>`;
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
    if (me === debtor) return `<div class="balance-line owe">Você deve <strong>${amt}</strong> a ${esc(plainName(creditor))}</div>`;
    return `<div class="balance-line owed">${esc(plainName(debtor))} te deve <strong>${amt}</strong></div>`;
  }).join('');
  return `<section class="card balance">
      <div class="card-label">Saldo geral</div>${lines}
      <button class="btn primary small" data-act="settle">Acertar contas</button>
    </section>`;
}

function summaryCard(totals) {
  const moedas = Object.keys(totals || {});
  if (!moedas.length) return '';
  const me = state.me.key;
  const rows = moedas.map((m) => {
    const t = totals[m];
    return `<div class="summary-row">
        <div><span class="muted small">Total do mês</span><strong>${fmt(t.total, m)}</strong></div>
        <div><span class="muted small">Sua parte</span><strong>${fmt(t.parte[me], m)}</strong></div>
        <div><span class="muted small">Você pagou</span><strong>${fmt(t.pago[me], m)}</strong></div>
      </div>`;
  }).join('');
  return `<section class="card summary">${rows}</section>`;
}

function listHtml(v) {
  const items = [
    ...v.expenses.map((e) => ({ kind: 'e', ...e })),
    ...v.settlements.map((s) => ({ kind: 's', ...s }))
  ].sort((a, b) => (a.data !== b.data ? (a.data < b.data ? 1 : -1) : (a.criado_em < b.criado_em ? 1 : -1)));

  if (!items.length) {
    return `<div class="empty"><div class="empty-icon">🧾</div><p>Nenhum lançamento em ${esc(monthLabel(v.month).toLowerCase())}.</p>
      <p class="muted small">Toque em + para adicionar uma despesa.</p></div>`;
  }

  let html = '';
  let lastDay = '';
  for (const it of items) {
    if (it.data !== lastDay) {
      if (lastDay) html += '</ul>';
      html += `<h3 class="day">${esc(dayLabel(it.data))}</h3><ul class="list">`;
      lastDay = it.data;
    }
    html += it.kind === 'e' ? expenseItem(it) : settlementItem(it);
  }
  return html + '</ul><div class="list-end"></div>';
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
  const tags = [
    e.recorrente_id ? '<span class="tag" title="Recorrente">🔁</span>' : '',
    e.import_id ? '<span class="tag" title="Importada do extrato">📄</span>' : '',
    e.divisao_tipo !== 'igual' && (mine > 0 && theirs > 0) ? ` · ${esc(e.divisao_tipo)}` : ''
  ].join('');
  return `<li class="item" data-act="edit-expense" data-id="${esc(e.id)}">
      <div class="item-icon">${esc(catIcon(e.categoria))}</div>
      <div class="item-main">
        <div class="item-title">${esc(e.descricao)}</div>
        <div class="item-sub">${esc(nameOf(e.pago_por))} pagou${tags}</div>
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

/* ---------- ações ---------- */

app.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-act]');
  if (!el) return;
  const act = el.dataset.act;
  if (act === 'demo-login') return finishLogin('demo');
  if (act === 'prev-month' || act === 'next-month' || act === 'this-month') {
    state.month = act === 'this-month' ? currentMonth() : addMonths(state.month, act === 'prev-month' ? -1 : 1);
    state.view = null;
    return loadMonth();
  }
  if (act === 'new-expense') return openExpenseForm();
  if (act === 'edit-expense') return openExpenseForm(state.view.expenses.find((x) => x.id === el.dataset.id));
  if (act === 'settle') return openSettlementForm();
  if (act === 'edit-settlement') return openSettlementForm(state.view.settlements.find((x) => x.id === el.dataset.id));
  if (act === 'recurring') return openRecurringList();
  if (act === 'import') return openImport();
  if (act === 'menu') return openMenu();
});

/* ---------- formulário de despesa ---------- */

function openExpenseForm(e) {
  const editing = Boolean(e);
  const x = e || { data: todayISO(), moeda: state.moeda, pago_por: state.me.key, divisao_tipo: 'igual', categoria: '' };
  // Só numa despesa nova dá para transformá-la em recorrência (link abaixo da data).
  const recurringBlock = editing ? '' : `
    <button type="button" class="link rec-toggle" id="rec-toggle">🔁 Despesa recorrente? Clique aqui</button>
    <div id="rec-box" class="rec-box" hidden>${scheduleHtml({ frequencia: 'mensal' }, false)}</div>`;
  const fields = moneyAndSplitHtml(x, editing).replace('<!--date-->', `
    <label class="field-label" for="f-data" id="f-data-label">Data</label>
    <input id="f-data" name="data" type="date" class="field" value="${esc(x.data)}" required>
    ${recurringBlock}`);
  const origin = e?.recorrente_id
    ? `<p class="note">🔁 Lançada automaticamente por uma recorrência. Mudanças aqui valem só para esta parcela.
        <button type="button" class="link" id="btn-edit-rule">Editar recorrência</button></p>`
    : e?.import_id ? '<p class="note">📄 Importada do extrato do cartão.</p>' : '';
  const receipt = editing ? '' : `
    <label class="btn block receipt-btn">📷 Ler recibo (foto)
      <input type="file" id="receipt-file" accept="image/*" capture="environment" hidden></label>
    <p class="note small" id="receipt-status" hidden></p>`;

  openSheet(`
    <form id="expense-form" autocomplete="off" novalidate>
      <div class="sheet-head">
        <button type="button" class="link" data-close>Cancelar</button>
        <h2 id="expense-title">${editing ? 'Editar despesa' : 'Nova despesa'}</h2>
        <span class="spacer"></span>
      </div>
      ${origin}
      ${receipt}
      ${fields}
      <p class="error-msg" id="form-error"></p>
      <button type="submit" class="btn primary block">Salvar</button>
      ${editing ? '<button type="button" class="btn danger block" id="btn-delete">Excluir despesa</button>' : ''}
    </form>`, (root) => {
    const form = $('#expense-form', root);
    const submit = form.querySelector('[type=submit]');
    wireSplit(form);
    let recurring = false;

    if (!editing) {
      wireSchedulePreview(form, 'data');
      $('#rec-toggle', root).addEventListener('click', (ev) => {
        recurring = !recurring;
        $('#rec-box', root).hidden = !recurring;
        ev.currentTarget.textContent = recurring ? '✕ Não é recorrente' : '🔁 Despesa recorrente? Clique aqui';
        $('#f-data-label', root).textContent = recurring ? 'Primeira cobrança' : 'Data';
        $('#expense-title', root).textContent = recurring ? 'Nova recorrência' : 'Nova despesa';
        submit.textContent = recurring ? 'Salvar recorrência' : 'Salvar';
        $('#form-error').textContent = '';
      });
      $('#receipt-file', root).addEventListener('change', (ev) => {
        const file = ev.target.files?.[0];
        ev.target.value = ''; // permite escolher a mesma foto de novo
        if (file) readReceiptInto(form, file, $('#receipt-status', root));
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
      mutate('saveExpense', { expense: { ...r.fields, data: form.data.value, id: e?.id } },
        editing ? 'Despesa atualizada' : 'Despesa adicionada', submit);
    });
    $('#btn-edit-rule', root)?.addEventListener('click', () => openRecurringById(e.recorrente_id));
    $('#btn-delete', root)?.addEventListener('click', (ev) => {
      if (!confirm(`Excluir "${e.descricao}"?`)) return;
      mutate('deleteExpense', { id: e.id }, 'Despesa excluída', ev.currentTarget);
    });
  });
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
    form.dispatchEvent(new Event('input')); // atualiza a prévia da divisão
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
    const open = (state.view?.balance || []).filter((b) => Math.abs(b.rafael) >= 0.005);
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
      <button class="btn block" id="m-recurring">🔁 Despesas recorrentes</button>
      <button class="btn block" id="m-refresh">Atualizar dados</button>
      ${api.isDemo() ? '<button class="btn block" id="m-reset">Recomeçar demonstração</button>' : ''}
      <button class="btn danger block" id="m-logout">Sair</button>
    </div>`, (root) => {
    $('#m-recurring', root).addEventListener('click', () => openRecurringList());
    $('#m-refresh', root).addEventListener('click', () => { closeSheet(); loadMonth(); });
    $('#m-reset', root)?.addEventListener('click', () => {
      localStorage.removeItem('bf.demo.db');
      Object.keys(localStorage).filter((k) => k.startsWith('bf.view.')).forEach((k) => localStorage.removeItem(k));
      state.view = null;
      closeSheet();
      loadMonth();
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
