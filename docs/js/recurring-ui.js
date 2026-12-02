// Telas de despesas recorrentes (parcela do carro, aluguel, assinaturas...).
import * as api from './api.js';
import { fmt } from './money.js';
import { advanceDate } from './recurring.js';
import {
  $, esc, state, todayISO, shortDate, catIcon, nameOf, handleError, openSheet, mutate, seg,
  moneyAndSplitHtml, readMoneyAndSplit, wireSplit
} from './ui.js';

const FREQS = [['mensal', 'Mensal'], ['semanal', 'Semanal'], ['anual', 'Anual']];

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
  const parts = [r.frequencia];
  if (r.parcelas_total > 0) parts.push(`${r.parcelas_geradas}/${r.parcelas_total}`);
  if (String(r.ativa).toUpperCase() === 'TRUE') parts.push(`próx. ${shortDate(r.proxima_data)}`);
  else parts.push('encerrada');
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
      <div class="item-amt"><div>${fmt(r.valor, r.moeda)}</div><div class="small muted">${esc(nameOf(r.pago_por))} paga</div></div>
    </li>`).join('');

  openSheet(`
    <div class="sheet-head">
      <button type="button" class="link" data-close>Fechar</button>
      <h2>Recorrentes</h2>
      <span class="spacer"></span>
    </div>
    <p class="muted small">Lançadas automaticamente todo dia de manhã. Ex.: parcela do carro, aluguel, assinaturas.</p>
    ${loading ? '<div class="spinner"></div>' : items
      ? `<ul class="list">${items}</ul>`
      : '<div class="empty"><div class="empty-icon">🔁</div><p>Nenhuma recorrência ainda.</p></div>'}
    <button class="btn primary block" id="r-new">+ Nova recorrência</button>`, (root) => {
    $('#r-new', root).addEventListener('click', () => openRecurringForm());
    root.querySelectorAll('[data-rid]').forEach((li) => li.addEventListener('click', () =>
      openRecurringForm(state.recurring.find((r) => r.id === li.dataset.rid))));
  }, { tall: true });
}

function openRecurringForm(r) {
  const editing = Boolean(r);
  const x = r || {
    moeda: state.moeda, pago_por: state.me.key, divisao_tipo: 'igual', categoria: '',
    frequencia: 'mensal', proxima_data: todayISO(), parcelas_total: 0, parcelas_geradas: 0, data_fim: '', ativa: 'TRUE'
  };
  const active = String(x.ativa).toUpperCase() === 'TRUE';
  const schedule = `
    <div class="field-label">Frequência</div>
    ${seg('frequencia', FREQS, x.frequencia)}
    <label class="field-label" for="r-next">${editing ? 'Próxima cobrança' : 'Primeira cobrança'}</label>
    <input id="r-next" name="proxima_data" type="date" class="field" value="${esc(x.proxima_data)}" required>
    <div class="split-grid">
      <label>Nº de parcelas <input name="parcelas_total" inputmode="numeric" placeholder="sem fim" value="${x.parcelas_total || ''}"></label>
      <label>Já lançadas/pagas <input name="parcelas_geradas" inputmode="numeric" placeholder="0" value="${x.parcelas_geradas || ''}"></label>
    </div>
    <label class="field-label" for="r-end">Termina em (opcional)</label>
    <input id="r-end" name="data_fim" type="date" class="field" value="${esc(x.data_fim || '')}">
    ${editing ? `<label class="toggle"><input type="checkbox" name="ativa" ${active ? 'checked' : ''}> Ativa</label>` : ''}
    <p class="note" id="r-preview"></p>`;

  openSheet(`
    <form id="rec-form" autocomplete="off" novalidate>
      <div class="sheet-head">
        <button type="button" class="link" id="r-back">‹ Voltar</button>
        <h2>${editing ? 'Editar recorrência' : 'Nova recorrência'}</h2>
        <span class="spacer"></span>
      </div>
      ${moneyAndSplitHtml(x, editing).replace('<!--date-->', schedule)}
      <p class="error-msg" id="form-error"></p>
      <button type="submit" class="btn primary block">Salvar</button>
      ${editing ? '<button type="button" class="btn danger block" id="btn-delete">Excluir recorrência</button>' : ''}
    </form>`, (root) => {
    const form = $('#rec-form', root);
    wireSplit(form);
    const preview = () => { $('#r-preview').innerHTML = previewText(form); };
    form.addEventListener('input', preview);
    form.addEventListener('change', preview);
    preview();
    $('#r-back', root).addEventListener('click', () => renderList(state.recurring, false));

    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const read = readForm(form);
      if (read.error) { $('#form-error').textContent = read.error; return; }
      const res = await mutate('saveRecurring', { recurring: { ...read.recurring, id: r?.id } },
        (out) => (out.created ? `Salvo · ${out.created} despesa(s) lançada(s)` : 'Recorrência salva'),
        form.querySelector('[type=submit]'), { keepOpen: true });
      if (res) { state.recurring = res.list; renderList(res.list, false); }
    });
    $('#btn-delete', root)?.addEventListener('click', async (ev) => {
      if (!confirm(`Excluir "${r.descricao}"? As despesas já lançadas continuam no histórico.`)) return;
      const res = await mutate('deleteRecurring', { id: r.id }, 'Recorrência excluída', ev.currentTarget, { keepOpen: true });
      if (res) { state.recurring = res.list; renderList(res.list, false); }
    });
  }, { tall: true });
}

function readForm(form) {
  const base = readMoneyAndSplit(form);
  if (base.error) return base;
  const total = form.parcelas_total.value.trim() === '' ? 0 : Number(form.parcelas_total.value);
  const done = form.parcelas_geradas.value.trim() === '' ? 0 : Number(form.parcelas_geradas.value);
  if (!Number.isInteger(total) || total < 0) return { error: 'Nº de parcelas inválido.' };
  if (!Number.isInteger(done) || done < 0) return { error: 'Parcelas já lançadas inválido.' };
  if (total && done >= total) return { error: 'Todas as parcelas já foram lançadas.' };
  if (!form.proxima_data.value) return { error: 'Informe a data da cobrança.' };
  if (form.data_fim.value && form.data_fim.value < form.proxima_data.value) return { error: 'A data final é antes da primeira cobrança.' };
  return {
    recurring: {
      ...base.fields,
      frequencia: form.frequencia.value,
      proxima_data: form.proxima_data.value,
      parcelas_total: total,
      parcelas_geradas: done,
      data_fim: form.data_fim.value,
      ativa: form.ativa ? form.ativa.checked : true
    }
  };
}

/** "Próximas: 15/12 (11/48), 15/01 (12/48)..." e aviso de lançamentos atrasados. */
function previewText(form) {
  const start = form.proxima_data.value;
  if (!start) return '';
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
  if (late) parts.push(`⚠️ ${late} lançamento(s) com data até hoje serão criados ao salvar.`);
  if (next.length) parts.push(`Próximas: ${next.join(', ')}${total || end ? '' : '…'}`);
  else if (!late) parts.push('Nenhuma cobrança futura.');
  return parts.map(esc).join('<br>');
}
