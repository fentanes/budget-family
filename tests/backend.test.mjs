// Testa as funções puras do Apps Script rodando os arquivos .js num contexto isolado,
// e confere que dão o mesmo resultado das versões do app (docs/js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { advanceDate } from '../docs/js/recurring.js';
import { merchantKey } from '../docs/js/csv.js';

const gas = vm.createContext({ console });
for (const f of ['Config.js', 'Code.js', 'Data.js', 'Expenses.js', 'Recurring.js', 'Import.js', 'Auth.js', 'Setup.js']) {
  vm.runInContext(readFileSync(new URL(`../apps-script/${f}`, import.meta.url), 'utf8'), gas, { filename: f });
}

test('Apps Script: splitEqual_ igual ao app', () => {
  assert.deepEqual({ ...gas.splitEqual_(3001, 'esposa') }, { rafael: 1500, esposa: 1501 });
});

test('Apps Script: computeBalance_ com despesas e acertos em 2 moedas', () => {
  const exps = [
    { moeda: 'CAD', valor: 100, pago_por: 'rafael', parte_rafael: 50, parte_esposa: 50 },
    { moeda: 'CAD', valor: 30.01, pago_por: 'esposa', parte_rafael: 15, parte_esposa: 15.01 },
    { moeda: 'BRL', valor: 10, pago_por: 'esposa', parte_rafael: 10, parte_esposa: 0 }
  ];
  const sets = [{ moeda: 'CAD', valor: 20, de: 'esposa', para: 'rafael' }];
  const bal = JSON.parse(JSON.stringify(gas.computeBalance_(exps, sets)));
  assert.deepEqual(bal, [
    { moeda: 'BRL', rafael: -10, esposa: 10 },
    { moeda: 'CAD', rafael: 15, esposa: -15 }
  ]);
});

test('Apps Script: advanceDate_ igual ao advanceDate do app', () => {
  const starts = ['2026-01-31', '2026-02-28', '2026-03-15', '2026-12-31', '2028-02-29', '2026-06-30'];
  for (const s of starts) {
    for (const f of ['mensal', 'semanal', 'anual']) {
      const dia = Number(s.slice(8, 10));
      assert.equal(gas.advanceDate_(s, f, dia), advanceDate(s, f, dia), `${s} ${f}`);
    }
  }
});

test('Apps Script: merchantKey_ igual ao merchantKey do app', () => {
  for (const s of ['COSTCO WHOLESALE W530', 'SQ *JOE’S CAFÉ #12', 'UBER *TRIP', 'Café São João', '', '1234']) {
    assert.equal(gas.merchantKey_(s), merchantKey(s), s);
  }
});

test('Apps Script: cabeçalhos novos ficam no fim (migração segura)', () => {
  // JSON ida e volta: arrays criados no contexto do vm têm outro protótipo.
  const h = JSON.parse(JSON.stringify(gas.HEADERS));
  const d = h.Despesas;
  assert.deepEqual(d.slice(0, 15), [
    'id', 'data', 'descricao', 'categoria', 'valor', 'moeda', 'pago_por', 'divisao_tipo',
    'parte_rafael', 'parte_esposa', 'recibo_url', 'recorrente_id', 'criado_por', 'criado_em', 'atualizado_em'
  ]);
  assert.equal(d[15], 'import_id');
  assert.deepEqual(h.Recorrentes.slice(-3), ['data_fim', 'parcelas_total', 'parcelas_geradas']);
});
