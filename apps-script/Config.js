/**
 * Constantes e esquema da planilha.
 * As pessoas são sempre identificadas pelas chaves 'rafael' e 'esposa'
 * (iguais aos nomes das colunas parte_rafael / parte_esposa).
 * Os nomes exibidos e os e-mails autorizados ficam na aba Config.
 */

var SHEETS = {
  DESPESAS: 'Despesas',
  ACERTOS: 'Acertos',
  RECORRENTES: 'Recorrentes',
  CATEGORIAS: 'Categorias',
  CONFIG: 'Config'
};

var HEADERS = {
  Despesas: [
    'id', 'data', 'descricao', 'categoria', 'valor', 'moeda', 'pago_por',
    'divisao_tipo', 'parte_rafael', 'parte_esposa', 'recibo_url',
    'recorrente_id', 'criado_por', 'criado_em', 'atualizado_em',
    // Colunas adicionadas depois do MVP (setup() acrescenta no fim se faltarem):
    'import_id', 'nota', 'grupo', 'atualizado_por',
    // mes_ref: mês em que o lançamento aparece (ex.: grupos "Casa Abril 2025" do Splitwise).
    'mes_ref'
  ],
  Acertos: [
    'id', 'data', 'de', 'para', 'valor', 'moeda', 'nota',
    'criado_por', 'criado_em', 'atualizado_em',
    'atualizado_por', 'import_id', 'mes_ref'
  ],
  Recorrentes: [
    'id', 'descricao', 'categoria', 'valor', 'moeda', 'pago_por',
    'divisao_tipo', 'parte_rafael', 'parte_esposa', 'frequencia', 'dia',
    'proxima_data', 'ativa', 'criado_por', 'criado_em', 'atualizado_em',
    'data_fim', 'parcelas_total', 'parcelas_geradas'
  ],
  Categorias: ['id', 'nome', 'icone', 'ordem', 'ativa'],
  Config: ['chave', 'valor', 'descricao']
};

/** Colunas numéricas (formato 0.00). Todas as outras são texto puro. */
var NUMERIC_COLUMNS = {
  valor: true, parte_rafael: true, parte_esposa: true, ordem: true, dia: true,
  parcelas_total: true, parcelas_geradas: true
};

var PEOPLE = ['rafael', 'esposa'];
var SPLIT_TYPES = ['igual', 'percentual', 'exato'];
var FREQUENCIES = ['mensal', 'semanal', 'anual'];
var IMPORT_MAX_ITEMS = 500;
var SESSION_DAYS = 60;
var SESSION_PREFIX = 'sess_';

var DEFAULT_CONFIG = [
  ['nome_rafael', 'Rafael', 'Nome exibido no app'],
  ['email_rafael', '', 'Gmail do Rafael (autorizado a entrar)'],
  ['nome_esposa', 'Esposa', 'Nome exibido no app'],
  ['email_esposa', '', 'Gmail da esposa (autorizado a entrar)'],
  ['moeda_padrao', 'CAD', 'Código ISO da moeda padrão'],
  ['google_client_id', '', 'OAuth Client ID (termina em .apps.googleusercontent.com)']
];

var DEFAULT_CATEGORIES = [
  ['Mercado', '🛒'], ['Restaurante', '🍽️'], ['Casa', '🏠'], ['Contas', '💡'],
  ['Transporte', '🚗'], ['Saúde', '💊'], ['Lazer', '🎉'], ['Viagem', '✈️'],
  ['Compras', '🛍️'], ['Pets', '🐾'], ['Presentes', '🎁'], ['Outros', '📦']
];

/** Lê a aba Config como objeto { chave: valor }. Memorizado por execução. */
var configCache_ = null;
function getConfig_() {
  if (configCache_) return configCache_;
  var rows = sheet_(SHEETS.CONFIG).getDataRange().getValues();
  var cfg = {};
  for (var i = 1; i < rows.length; i++) {
    var k = String(rows[i][0] || '').trim();
    if (k) cfg[k] = String(rows[i][1] == null ? '' : rows[i][1]).trim();
  }
  configCache_ = cfg;
  return cfg;
}

function personByEmail_(email, cfg) {
  var e = String(email || '').trim().toLowerCase();
  if (!e) return null;
  for (var i = 0; i < PEOPLE.length; i++) {
    var p = PEOPLE[i];
    if (String(cfg['email_' + p] || '').trim().toLowerCase() === e) return p;
  }
  return null;
}

function peopleInfo_(cfg) {
  return PEOPLE.map(function (p) {
    return { key: p, nome: cfg['nome_' + p] || p };
  });
}
