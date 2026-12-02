/**
 * Leitura de recibo (autopreenchimento da despesa pela foto).
 *
 * O app manda a foto já reduzida (JPEG em base64). Aqui ela vira um Google Doc
 * temporário com OCR do próprio Google Drive (grátis), o texto é extraído e o
 * arquivo é apagado na hora — a foto não fica guardada em lugar nenhum.
 * A interpretação do texto (total, data, loja) é feita no app (docs/js/receipt.js).
 *
 * Precisa do serviço avançado "Drive API" (já declarado no appsscript.json) e da
 * permissão drive.file, que só dá acesso aos arquivos criados por este script.
 */
var RECEIPT_MAX_BASE64 = 8 * 1024 * 1024; // ~6 MB de imagem; o app manda ~300 KB
var RECEIPT_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic'];

function readReceipt_(p) {
  var image = String(p.image || '');
  var mimeType = String(p.mimeType || 'image/jpeg');
  if (!image) throw apiError_('Foto não recebida.', 'BAD_REQUEST');
  if (image.length > RECEIPT_MAX_BASE64) throw apiError_('Foto grande demais.', 'BAD_REQUEST');
  if (RECEIPT_TYPES.indexOf(mimeType) < 0) throw apiError_('Formato de imagem não suportado.', 'BAD_REQUEST');

  var bytes;
  try {
    bytes = Utilities.base64Decode(image);
  } catch (e) {
    throw apiError_('Foto inválida.', 'BAD_REQUEST');
  }
  var blob = Utilities.newBlob(bytes, mimeType, 'recibo.jpg');

  var fileId = null;
  try {
    var file = Drive.Files.create(
      { name: 'Budget Family - recibo temporário', mimeType: 'application/vnd.google-apps.document' },
      blob,
      { ocrLanguage: 'en', fields: 'id' }
    );
    fileId = file.id;
    var res = UrlFetchApp.fetch(
      'https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(fileId) + '/export?mimeType=text%2Fplain',
      { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true }
    );
    if (res.getResponseCode() !== 200) throw new Error('export ' + res.getResponseCode());
    return { text: res.getContentText('UTF-8').slice(0, 20000) };
  } catch (e) {
    if (e && e.code) throw e; // já é um apiError_
    console.error('readReceipt_: ' + (e && e.stack || e));
    throw apiError_('Não consegui ler o recibo agora. Tente de novo ou digite os dados.', 'ERROR');
  } finally {
    if (fileId) {
      try { Drive.Files.remove(fileId); } catch (e) { console.error('readReceipt_ remove: ' + e); }
    }
  }
}

/**
 * Rode no editor (menu de funções → testarRecibo → Executar) para autorizar o
 * acesso ao Drive e checar se o OCR funciona. O resultado aparece no registro.
 */
function testarRecibo() {
  var blob = Utilities.newBlob('COSTCO\nTOTAL 12.34\n11/28/2026', 'text/plain', 'teste.txt');
  var file = Drive.Files.create(
    { name: 'Budget Family - teste temporário', mimeType: 'application/vnd.google-apps.document' },
    blob, { fields: 'id' }
  );
  try {
    var res = UrlFetchApp.fetch(
      'https://www.googleapis.com/drive/v3/files/' + file.id + '/export?mimeType=text%2Fplain',
      { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true }
    );
    console.log('Export HTTP ' + res.getResponseCode() + ': ' + res.getContentText().slice(0, 200));
    if (res.getResponseCode() !== 200) throw new Error('Falhou ao exportar o texto (HTTP ' + res.getResponseCode() + ').');
    console.log('✅ Leitura de recibo pronta para usar.');
  } finally {
    Drive.Files.remove(file.id);
  }
}
