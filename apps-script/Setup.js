/**
 * Rode setup() UMA vez pelo editor do Apps Script (Executar ▶).
 * - cria as abas e os cabeçalhos que faltarem (não apaga nada existente);
 * - preenche Config e Categorias com valores iniciais se estiverem vazias;
 * - dispara a tela de autorização do Google (necessária antes do deploy).
 * Pode ser rodado de novo sem problema.
 */
function setup() {
  var ss = SpreadsheetApp.getActive();

  Object.keys(HEADERS).forEach(function (name) {
    ensureSheet_(ss, name, HEADERS[name]);
  });

  var config = ss.getSheetByName(SHEETS.CONFIG);
  if (config.getLastRow() < 2) {
    config.getRange(2, 1, DEFAULT_CONFIG.length, 3).setValues(DEFAULT_CONFIG);
    config.autoResizeColumns(1, 3);
  }

  var cats = ss.getSheetByName(SHEETS.CATEGORIAS);
  if (cats.getLastRow() < 2) {
    var rows = DEFAULT_CATEGORIES.map(function (c, i) {
      return ['c' + (i + 1), c[0], c[1], i + 1, 'TRUE'];
    });
    cats.getRange(2, 1, rows.length, 5).setValues(rows);
  }

  // Remove a aba padrão vazia ("Página1"/"Sheet1"), se existir.
  ss.getSheets().forEach(function (sh) {
    if (!HEADERS[sh.getName()] && sh.getLastRow() === 0 && ss.getSheets().length > 1) {
      ss.deleteSheet(sh);
    }
  });

  installTriggers();
  checkConfig();
}

function ensureSheet_(ss, name, headers) {
  var sh = ss.getSheetByName(name) || ss.insertSheet(name);
  if (sh.getMaxColumns() < headers.length) {
    sh.insertColumnsAfter(sh.getMaxColumns(), headers.length - sh.getMaxColumns());
  }
  var first = sh.getRange(1, 1, 1, headers.length).getValues()[0];
  var empty = first.every(function (v) { return v === ''; });
  if (empty) {
    sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sh.setFrozenRows(1);
  } else {
    // Migração: colunas novas entram sempre no fim. Completa as que faltarem.
    var mismatch = false;
    headers.forEach(function (h, i) {
      if (String(first[i]) === h) return;
      if (first[i] === '' && !mismatch) {
        sh.getRange(1, i + 1).setValue(h).setFontWeight('bold');
        console.log('Aba ' + name + ': coluna "' + h + '" adicionada.');
      } else {
        mismatch = true;
      }
    });
    if (mismatch) {
      console.warn('Aba ' + name + ': cabeçalho diferente do esperado. Esperado: ' + headers.join(', '));
    }
  }
  // Formato das colunas: texto puro, exceto valores numéricos.
  var maxRows = sh.getMaxRows();
  if (maxRows > 1) {
    headers.forEach(function (h, i) {
      sh.getRange(2, i + 1, maxRows - 1, 1).setNumberFormat(NUMERIC_COLUMNS[h] ? '0.00' : '@');
    });
  }
}

/** Mostra no log o que ainda falta configurar. */
function checkConfig() {
  configCache_ = null;
  var cfg = getConfig_();
  var problems = [];
  PEOPLE.forEach(function (p) {
    if (!/@/.test(cfg['email_' + p] || '')) problems.push('email_' + p + ' vazio');
  });
  if (!/\.apps\.googleusercontent\.com$/.test(cfg.google_client_id || '')) {
    problems.push('google_client_id vazio ou inválido');
  }
  if (!/^[A-Z]{3}$/.test(cfg.moeda_padrao || '')) problems.push('moeda_padrao inválida');
  // Toca no UrlFetch para que a autorização peça esse escopo já no setup.
  UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=x', { muteHttpExceptions: true });

  if (problems.length) {
    console.log('Falta configurar na aba Config: ' + problems.join('; '));
  } else {
    console.log('Config OK ✔');
  }
  return problems;
}
