// Telas de despesas recorrentes (parcela do carro, aluguel, assinaturas...).
import * as api from './api.js';
import { fmt } from './money.js';
import { advanceDate } from './recurring.js';
import {
  $, esc, ICON_REPEAT, state, todayISO, shortDate, catIcon, nameOf, handleError, openSheet, mutate, seg,
  moneyAndSplitHtml, readMoneyAndSplit, wireSplit
} from './ui.js';
import { t } from './i18n.js';

const FREQS = [['mensal', t('Mensal')], ['semanal', t('Semanal')], ['anual', t('Anual')]];
const FREQ_NAME = { mensal: t('mensal'), semanal: t('semanal'), anual: t('anual') };

export async function openRecurringList() {
  renderList(state.recurring, !state.recurring);
  try {
    const { list } = await api.call('listRecurring');
    state.recurring = list;
    renderList(list, false);
  } catch (err) {
    handleError(err);
  }
}

function describe(r) {
  const parts = [FREQ_NAME[r.frequencia] || r.frequencia];
  if (r.parcelas_total > 0) parts.push(`${r.parcelas_geradas}/${r.parcelas_total}`);
  if (String(r.ativa).toUpperCase() === 'TRUE') parts.push(t('próx. {d}', { d: shortDate(r.proxima_data) }));
  else parts.push(t('encerrada'));
  return parts.join(' · ');
}

function renderList(list, loading) {
  const items = (list || []).map((r) => `
    <li class="item ${String(r.ativa).toUpperCase() === 'TRUE' ? '' : 'inactive'}" data-rid="${esc(r.id)}">
      <div class="item-icon">${esc(catIcon(r.categoria))}</div>
      <div class="item-main">
        <div class="item-title">${esc(r.descricao)}</div>
        <div class="item-sub">${esc(describe(r))}</div>
      </div>
      <div class="item-amt"><div>${fmt(r.valor, r.moeda)}</div><div class="small muted">${esc(r.pago_por === state.me.key ? t('Você paga') : t('{nome} paga', { nome: nameOf(r.pago_por) }))}</div></div>
    </li>`).join('');

  openSheet(`
    <div class="sheet-head">
      <button type="button" class="link" data-close>${t('Fechar')}</button>
      <h2>${t('Recorrentes')}</h2>
      <span class="spacer"></span>
    </div>
    <p class="muted small">${t('Lançadas automaticamente todo dia de manhã. Ex.: parcela do carro, aluguel, assinaturas.')}</p>
    ${loading ? '<div class="spinner"></div>' : items
      ? `<ul class="list">${items}</ul>`
      : `<div class="empty"><div class="empty-icon">${ICON_REPEAT}</div><p>${t('Nenhuma recorrência ainda.')}</p></div>`}
    <button class="btn primary block" id="r-new">${t('+ Nova recorrência')}</button>`, (root) => {
    $('#r-new', root).addEventListener('click', () => openRecurringForm());
    root.querySelectorAll('[data-rid]').forEach((li) => li.addEventListener('click', () =>
      openRecurringForm(state.recurring.find((r) => r.id === li.dataset.rid))));
  }, { tall: true });
}

export function openRecurringForm(r) {
  const editing = Boolean(r);
  const x = r || {
    moeda: state.moeda, pago_por: state.me.key, divisao_tipo: 'igual', categoria: '',
    frequencia: 'mensal', proxima_data: todayISO(), parcelas_total: 0, parcelas_geradas: 0, data_fim: '', ativa: 'TRUE'
  };
  const schedule = `
    <label class="field-label" for="r-next">${editing ? t('Próxima cobrança') : t('Primeira cobrança')}</label>
    <input id="r-next" name="proxima_data" type="date" class="field" value="${esc(x.proxima_data)}" required>
    ${scheduleHtml(x, editing)}`;

  openSheet(`
    <form id="rec-form" autocomplete="off" novalidate>
      <div class="sheet-head">
        <button type="button" class="link" id="r-back">‹ ${t('Lista')}</button>
        <h2>${editing ? t('Editar recorrência') : t('Nova recorrência')}</h2>
        <span class="spacer"></span>
      </div>
      ${moneyAndSplitHtml(x, editing).replace('<!--date-->', schedule)}
      <p class="error-msg" id="form-error"></p>
      <button type="submit" class="btn primary block">${t('Salvar')}</button>
      ${editing ? `<button type="button" class="btn danger block" id="btn-delete">${t('Excluir recorrência')}</button>` : ''}
    </form>`, (root) => {
    const form = $('#rec-form', root);
    wireSplit(form);
    wireSchedulePreview(form, 'proxima_data');
    $('#r-back', root).addEventListener('click', () => openRecurringList());

    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const read = readRecurring(form, 'proxima_data');
      if (read.error) { $('#form-error').textContent = read.error; return; }
      const res = await saveRecurring({ ...read.recurring, id: r?.id }, form.querySelector('[type=submit]'), { keepOpen: true });
      if (res) renderList(res.list, false);
    });
    $('#btn-delete', root)?.addEventListener('click', async (ev) => {
      if (!confirm(t('Excluir "{d}"? As despesas já lançadas continuam no histórico.', { d: r.descricao }))) return;
      const res = await mutate('deleteRecurring', { id: r.id }, t('Recorrência excluída'), ev.currentTarget, { keepOpen: true });
      if (res) { state.recurring = res.list; renderList(res.list, false); }
    });
  }, { tall: true });
}

/** Abre a edição da regra que gerou uma despesa (ícone de repetir). */
export async function openRecurringById(id) {
  try {
    if (!state.recurring || !state.recurring.some((r) => r.id === id)) {
      state.recurring = (await api.call('listRecurring')).list;
    }
    const rule = state.recurring.find((r) => r.id === id);
    if (rule) openRecurringForm(rule);
    else handleError(new Error(t('A recorrência desta despesa foi excluída.')));
  } catch (err) {
    handleError(err);
  }
}

/** Salva a regra e atualiza a tela. Usado aqui e em "Nova despesa". */
export async function saveRecurring(recurring, btn, opts) {
  const res = await mutate('saveRecurring', { recurring },
    (out) => (out.created ? t('Recorrência salva · {n} despesa(s) lançada(s)', { n: out.created }) : t('Recorrência salva')),
    btn, opts);
  if (res) state.recurring = res.list;
  return res;
}

/** Campos de repetição (sem a data inicial, que cada formulário põe onde quer). */
export function scheduleHtml(x, editing) {
  const active = String(x.ativa ?? 'TRUE').toUpperCase() === 'TRUE';
  return `
    <div class="field-label">${t('Frequência')}</div>
    ${seg('frequencia', FREQS, x.frequencia || 'mensal')}
    <div class="split-grid">
      <label>${t('Nº de parcelas')} <input name="parcelas_total" inputmode="numeric" placeholder="${t('sem fim')}" value="${x.parcelas_total || ''}"></label>
      <label>${t('Já lançadas/pagas')} <input name="parcelas_geradas" inputmode="numeric" placeholder="0" value="${x.parcelas_geradas || ''}"></label>
    </div>
    <label class="field-label">${t('Termina em (opcional)')}
      <input name="data_fim" type="date" class="field" value="${esc(x.data_fim || '')}"></label>
    ${editing ? `<label class="toggle"><input type="checkbox" name="ativa" ${active ? 'checked' : ''}> ${t('Ativa')}</label>` : ''}
    <p class="note" data-preview></p>`;
}

export function wireSchedulePreview(form, dateName) {
  const update = () => {
    const el = form.querySelector('[data-preview]');
    if (el) el.innerHTML = previewText(form, dateName);
  };
  form.addEventListener('input', update);
  form.addEventListener('change', update);
  update();
}

/** Lê valor/divisão + repetição. dateName = campo com a primeira/próxima cobrança. */
export function readRecurring(form, dateName) {
  const base = readMoneyAndSplit(form);
  if (base.error) return base;
  const start = form[dateName].value;
  const total = form.parcelas_total.value.trim() === '' ? 0 : Number(form.parcelas_total.value);
  const done = form.parcelas_geradas.value.trim() === '' ? 0 : Number(form.parcelas_geradas.value);
  if (!Number.isInteger(total) || total < 0) return { error: t('Nº de parcelas inválido.') };
  if (!Number.isInteger(done) || done < 0) return { error: t('Parcelas já lançadas inválido.') };
  if (total && done >= total) return { error: t('Todas as parcelas já foram lançadas.') };
  if (!start) return { error: t('Informe a data da cobrança.') };
  if (form.data_fim.value && form.data_fim.value < start) return { error: t('A data final é antes da primeira cobrança.') };
  return {
    recurring: {
      ...base.fields,
      frequencia: form.frequencia.value,
      proxima_data: start,
      parcelas_total: total,
      parcelas_geradas: done,
      data_fim: form.data_fim.value,
      ativa: form.ativa ? form.ativa.checked : true
    }
  };
}

/** "Próximas: 15/12 (11/48), 15/01 (12/48)..." e aviso de lançamentos atrasados. */
function previewText(form, dateName) {
  const start = form[dateName].value;
  if (!start || !form.frequencia) return '';
  const freq = form.frequencia.value;
  const total = Number(form.parcelas_total.value) || 0;
  let n = Number(form.parcelas_geradas.value) || 0;
  const end = form.data_fim.value;
  const today = todayISO();
  const dia = Number(start.slice(8, 10));
  let d = start;
  let late = 0;
  const next = [];
  for (let i = 0; i < 200 && next.length < 3; i++) {
    if ((total && n >= total) || (end && d > end)) break;
    n++;
    if (d <= today) late++;
    else next.push(`${shortDate(d)}${total ? ` (${n}/${total})` : ''}`);
    d = advanceDate(d, freq, dia);
  }
  const parts = [];
  if (late) parts.push(late === 1 ? t('1 lançamento com data até hoje será criado ao salvar.') : t('⚠️ {n} lançamentos com data até hoje serão criados ao salvar.', { n: late }));
  if (next.length) parts.push(t('Próximas: {lista}', { lista: next.join(', ') + (total || end ? '' : '…') }));
  else if (!late) parts.push(t('Nenhuma cobrança futura.'));
  return parts.map(esc).join('<br>');
}
