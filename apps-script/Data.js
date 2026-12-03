/**
 * Acesso genérico às abas: cada linha vira um objeto { coluna: valor }.
 * A primeira coluna de cada aba de dados é sempre 'id'.
 */

function sheet_(name) {
  var sh = SpreadsheetApp.getActive().getSheetByName(name);
  if (!sh) throw apiError_('Aba "' + name + '" não encontrada. Rode setup() no editor.', 'CONFIG');
  return sh;
}

function readAll_(name) {
  var values = sheet_(name).getDataRange().getValues();
  var headers = values.shift().map(String);
  var out = [];
  for (var i = 0; i < values.length; i++) {
    var r = values[i];
    if (r[0] === '' || r[0] == null) continue;
    var o = {};
    for (var j = 0; j < headers.length; j++) {
      o[headers[j]] = normalizeCell_(headers[j], r[j]);
    }
    out.push(o);
  }
  return out;
}

function normalizeCell_(header, v) {
  if (v instanceof Date) {
    var tz = Session.getScriptTimeZone();
    return header === 'data' || header === 'proxima_data' || header === 'data_fim'
      ? Utilities.formatDate(v, tz, 'yyyy-MM-dd')
      : v.toISOString();
  }
  if (NUMERIC_COLUMNS[header]) return v === '' ? 0 : Number(v);
  return v == null ? '' : String(v);
}

/** Linha (1-based) do registro com esse id, ou -1. */
function findRow_(sh, id) {
  var last = sh.getLastRow();
  if (last < 2 || !id) return -1;
  var ids = sh.getRange(2, 1, last - 1, 1).getValues();
  for (var i = 0; i < ids.length; i++) {
    if (String(ids[i][0]) === String(id)) return i + 2;
  }
  return -1;
}

function getById_(name, id) {
  var sh = sheet_(name);
  var row = findRow_(sh, id);
  if (row < 0) return null;
  var headers = HEADERS[name];
  var vals = sh.getRange(row, 1, 1, headers.length).getValues()[0];
  var o = {};
  headers.forEach(function (h, j) { o[h] = normalizeCell_(h, vals[j]); });
  return o;
}

/** Grava o objeto na linha indicada (ou numa nova linha se row < 0). */
function writeRow_(name, obj, row) {
  var sh = sheet_(name);
  ensureHeaders_(sh, name);
  var headers = HEADERS[name];
  if (row < 0) row = sh.getLastRow() + 1;
  if (row > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), 50);
  var range = sh.getRange(row, 1, 1, headers.length);
  range.setNumberFormats([headers.map(function (h) { return NUMERIC_COLUMNS[h] ? '0.00' : '@'; })]);
  range.setValues([headers.map(function (h) { return cellValue_(h, obj[h]); })]);
}

/** Acrescenta vários registros de uma vez (uma única escrita na planilha). */
function appendRows_(name, objs) {
  if (!objs.length) return;
  var sh = sheet_(name);
  ensureHeaders_(sh, name);
  var headers = HEADERS[name];
  var start = sh.getLastRow() + 1;
  var needed = start + objs.length - 1 - sh.getMaxRows();
  if (needed > 0) sh.insertRowsAfter(sh.getMaxRows(), needed + 50);
  var range = sh.getRange(start, 1, objs.length, headers.length);
  var fmt = headers.map(function (h) { return NUMERIC_COLUMNS[h] ? '0.00' : '@'; });
  range.setNumberFormats(objs.map(function () { return fmt; }));
  range.setValues(objs.map(function (o) {
    return headers.map(function (h) { return cellValue_(h, o[h]); });
  }));
}

/** Colunas novas (ex.: mes_ref) entram no fim do cabeçalho sozinhas, sem precisar rodar setup(). */
var headersChecked_ = {};
function ensureHeaders_(sh, name) {
  if (headersChecked_[name]) return;
  var headers = HEADERS[name];
  if (sh.getMaxColumns() < headers.length) sh.insertColumnsAfter(sh.getMaxColumns(), headers.length - sh.getMaxColumns());
  var first = sh.getRange(1, 1, 1, headers.length).getValues()[0];
  headers.forEach(function (h, i) {
    if (first[i] === '' || first[i] == null) sh.getRange(1, i + 1).setValue(h).setFontWeight('bold');
  });
  headersChecked_[name] = true;
}

function cellValue_(header, v) {
  if (NUMERIC_COLUMNS[header]) return v === '' || v == null ? '' : Number(v);
  var s = v == null ? '' : String(v);
  // Evita que texto digitado vire fórmula na planilha.
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function deleteById_(name, id) {
  var sh = sheet_(name);
  var row = findRow_(sh, id);
  if (row < 0) throw apiError_('Registro não encontrado.', 'NOT_FOUND');
  sh.deleteRow(row);
}

function newId_(prefix) {
  return prefix + Utilities.getUuid().replace(/-/g, '').slice(0, 12);
}

/* ---------- validação ---------- */

function reqDate_(v) {
  var s = String(v || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw apiError_('Data inválida.', 'BAD_REQUEST');
  return s;
}

function reqMonth_(v) {
  var s = String(v || '');
  if (!/^\d{4}-\d{2}$/.test(s)) throw apiError_('Mês inválido.', 'BAD_REQUEST');
  return s;
}

function reqText_(v, label, max) {
  var s = String(v == null ? '' : v).trim();
  if (!s) throw apiError_(label + ' é obrigatório.', 'BAD_REQUEST');
  if (s.length > max) throw apiError_(label + ' muito longo.', 'BAD_REQUEST');
  return s;
}

function optText_(v, max) {
  return String(v == null ? '' : v).trim().slice(0, max);
}

/** Converte para centavos inteiros (>= 0). */
function cents_(v, label) {
  var n = Number(v);
  if (!isFinite(n) || n < 0) throw apiError_((label || 'Valor') + ' inválido.', 'BAD_REQUEST');
  return Math.round(n * 100);
}

function currency_(v) {
  var s = String(v || '').trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(s)) throw apiError_('Moeda inválida.', 'BAD_REQUEST');
  return s;
}

function person_(v, label) {
  if (PEOPLE.indexOf(v) < 0) throw apiError_((label || 'Pessoa') + ' inválida.', 'BAD_REQUEST');
  return v;
}
