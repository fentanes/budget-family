/**
 * Despesas recorrentes (ex.: parcela do carro, aluguel, streaming).
 *
 * Cada linha da aba Recorrentes é uma regra. `proxima_data` é a data da próxima
 * despesa a ser criada. Um gatilho diário (runRecurring) cria as despesas cuja data
 * já chegou e avança `proxima_data`. Com `parcelas_total` > 0, a descrição ganha
 * "(3/48)" e a regra se desativa sozinha na última parcela. `data_fim` também encerra.
 *
 * As despesas geradas guardam `recorrente_id`; apagar a regra não apaga o histórico.
 */

function listRecurring_() {
  return readAll_(SHEETS.RECORRENTES).sort(function (a, b) {
    var aa = isActive_(a), bb = isActive_(b);
    if (aa !== bb) return aa ? -1 : 1;
    return a.proxima_data < b.proxima_data ? -1 : 1;
  });
}

function isActive_(r) {
  return String(r.ativa).toUpperCase() === 'TRUE';
}

function saveRecurring_(p, user) {
  var x = p.recurring || {};
  var r = buildExpenseFields_(x, getConfig_(), { noDate: true });

  r.frequencia = String(x.frequencia || '');
  if (FREQUENCIES.indexOf(r.frequencia) < 0) throw apiError_('Frequência inválida.', 'BAD_REQUEST');
  r.proxima_data = reqDate_(x.proxima_data);
  r.dia = Number(r.proxima_data.slice(8, 10));
  r.data_fim = x.data_fim ? reqDate_(x.data_fim) : '';
  var total = x.parcelas_total === '' || x.parcelas_total == null ? 0 : Number(x.parcelas_total);
  if (!(total >= 0 && total <= 600 && Math.floor(total) === total)) {
    throw apiError_('Número de parcelas inválido.', 'BAD_REQUEST');
  }
  r.parcelas_total = total;
  r.ativa = x.ativa === false ? 'FALSE' : 'TRUE';

  var now = new Date().toISOString();
  var row = -1;
  if (x.id) {
    row = findRow_(sheet_(SHEETS.RECORRENTES), x.id);
    if (row < 0) throw apiError_('Recorrência não encontrada.', 'NOT_FOUND');
    var old = getById_(SHEETS.RECORRENTES, x.id);
    r.id = old.id;
    r.criado_por = old.criado_por;
    r.criado_em = old.criado_em;
    // Permite ajustar "já paguei N parcelas" ao cadastrar um financiamento em andamento.
    r.parcelas_geradas = x.parcelas_geradas != null && x.parcelas_geradas !== ''
      ? Math.max(0, Math.floor(Number(x.parcelas_geradas)) || 0)
      : old.parcelas_geradas;
  } else {
    r.id = newId_('r');
    r.criado_por = user.person;
    r.criado_em = now;
    r.parcelas_geradas = Math.max(0, Math.floor(Number(x.parcelas_geradas)) || 0);
  }
  if (r.parcelas_total && r.parcelas_geradas > r.parcelas_total) {
    throw apiError_('Parcelas já pagas não pode passar do total.', 'BAD_REQUEST');
  }
  r.atualizado_em = now;
  writeRow_(SHEETS.RECORRENTES, r, row);

  var created = processRecurring_(todayISO_());
  return { id: r.id, created: created, list: listRecurring_(), view: p.month ? getMonth_(p.month) : null };
}

function deleteRecurring_(p) {
  deleteById_(SHEETS.RECORRENTES, p.id);
  return { id: p.id, list: listRecurring_() };
}

/**
 * Cria todas as despesas devidas até `today` (inclusive). Idempotente: não duplica
 * uma despesa que já exista com o mesmo recorrente_id e data. Retorna quantas criou.
 * Deve rodar dentro de withLock_.
 */
function processRecurring_(today) {
  var rules = readAll_(SHEETS.RECORRENTES);
  if (!rules.length) return 0;

  var existing = {};
  readAll_(SHEETS.DESPESAS).forEach(function (e) {
    if (e.recorrente_id) existing[e.recorrente_id + '|' + e.data] = true;
  });

  var sh = sheet_(SHEETS.RECORRENTES);
  var now = new Date().toISOString();
  var toCreate = [];

  rules.forEach(function (r) {
    if (!isActive_(r)) return;
    var changed = false;
    var guard = 0;
    while (r.proxima_data && r.proxima_data <= today && guard++ < 120) {
      if (r.data_fim && r.proxima_data > r.data_fim) break;
      if (r.parcelas_total > 0 && r.parcelas_geradas >= r.parcelas_total) break;

      var n = r.parcelas_geradas + 1;
      if (!existing[r.id + '|' + r.proxima_data]) {
        toCreate.push({
          id: newId_('d'),
          data: r.proxima_data,
          descricao: r.descricao + (r.parcelas_total > 0 ? ' (' + n + '/' + r.parcelas_total + ')' : ''),
          categoria: r.categoria,
          valor: r.valor,
          moeda: r.moeda,
          pago_por: r.pago_por,
          divisao_tipo: r.divisao_tipo,
          parte_rafael: r.parte_rafael,
          parte_esposa: r.parte_esposa,
          recibo_url: '',
          recorrente_id: r.id,
          import_id: '',
          criado_por: 'auto',
          criado_em: now,
          atualizado_em: now
        });
      }
      r.parcelas_geradas = n;
      r.proxima_data = advanceDate_(r.proxima_data, r.frequencia, r.dia);
      changed = true;
    }
    var finished = (r.parcelas_total > 0 && r.parcelas_geradas >= r.parcelas_total) ||
      (r.data_fim && r.proxima_data > r.data_fim);
    if (finished && isActive_(r)) { r.ativa = 'FALSE'; changed = true; }
    if (changed) {
      r.atualizado_em = now;
      writeRow_(SHEETS.RECORRENTES, r, findRow_(sh, r.id));
    }
  });

  appendRows_(SHEETS.DESPESAS, toCreate);
  return toCreate.length;
}

/** Próxima data. Mensal/anual respeitam o dia original (31 → último dia do mês). */
function advanceDate_(iso, freq, dia) {
  var y = Number(iso.slice(0, 4)), m = Number(iso.slice(5, 7)), d = Number(iso.slice(8, 10));
  if (freq === 'semanal') {
    var dt = new Date(Date.UTC(y, m - 1, d + 7));
    return dt.toISOString().slice(0, 10);
  }
  if (freq === 'anual') y += 1;
  else { m += 1; if (m > 12) { m = 1; y += 1; } }
  var want = Number(dia) || d;
  var last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return y + '-' + pad2_(m) + '-' + pad2_(Math.min(want, last));
}

function pad2_(n) { return (n < 10 ? '0' : '') + n; }

function todayISO_() {
  return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
}

/** Chamado pelo gatilho diário. */
function runRecurring() {
  var n = withLock_(function () { return processRecurring_(todayISO_()); });
  console.log('Recorrentes: ' + n + ' despesa(s) criada(s).');
}

/** Cria (ou recria) o gatilho diário às 6h. setup() já chama isto. */
function installTriggers() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'runRecurring') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('runRecurring').timeBased().everyDays(1).atHour(6).create();
  console.log('Gatilho diário runRecurring instalado (6h).');
}
