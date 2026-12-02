import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseMoney, splitEqual, splitPercent } from '../docs/js/money.js';
import { advanceDate, materialize } from '../docs/js/recurring.js';

test('parseMoney aceita vírgula ou ponto', () => {
  assert.equal(parseMoney('12,50'), 1250);
  assert.equal(parseMoney('12.5'), 1250);
  assert.equal(parseMoney('1.234,56'), 123456);
  assert.equal(parseMoney('1,234.56'), 123456);
  assert.equal(parseMoney(''), null);
});

test('splitEqual: centavo ímpar fica com quem pagou', () => {
  assert.deepEqual(splitEqual(3001, 'rafael'), { rafael: 1501, esposa: 1500 });
  assert.deepEqual(splitEqual(3001, 'esposa'), { rafael: 1500, esposa: 1501 });
  assert.deepEqual(splitEqual(3000, 'rafael'), { rafael: 1500, esposa: 1500 });
});

test('splitPercent soma sempre o total', () => {
  for (const [c, p] of [[4500, 66.67], [999, 33.33], [1, 50], [123456, 0], [123456, 100]]) {
    const s = splitPercent(c, p);
    assert.equal(s.rafael + s.esposa, c);
  }
});

test('advanceDate: fim de mês volta ao dia original', () => {
  assert.equal(advanceDate('2026-01-31', 'mensal', 31), '2026-02-28');
  assert.equal(advanceDate('2026-02-28', 'mensal', 31), '2026-03-31');
  assert.equal(advanceDate('2026-12-15', 'mensal', 15), '2027-01-15');
  assert.equal(advanceDate('2028-02-29', 'anual', 29), '2029-02-28');
  assert.equal(advanceDate('2026-12-29', 'semanal', 29), '2027-01-05');
});

const rule = (over = {}) => ({
  id: 'r1', descricao: 'Parcela do carro', categoria: 'Transporte', valor: 489.5, moeda: 'CAD',
  pago_por: 'rafael', divisao_tipo: 'igual', parte_rafael: 244.75, parte_esposa: 244.75,
  frequencia: 'mensal', dia: 15, proxima_data: '2026-10-15', ativa: 'TRUE',
  data_fim: '', parcelas_total: 48, parcelas_geradas: 10, ...over
});

test('materialize: lança parcelas atrasadas numeradas e avança a regra', () => {
  const { created, rules } = materialize([rule()], '2026-12-01');
  assert.deepEqual(created.map((e) => [e.data, e.descricao]), [
    ['2026-10-15', 'Parcela do carro (11/48)'],
    ['2026-11-15', 'Parcela do carro (12/48)']
  ]);
  assert.equal(created[0].recorrente_id, 'r1');
  assert.equal(rules[0].proxima_data, '2026-12-15');
  assert.equal(rules[0].parcelas_geradas, 12);
  assert.equal(rules[0].ativa, 'TRUE');
});

test('materialize: desativa na última parcela', () => {
  const { created, rules } = materialize([rule({ parcelas_total: 12 })], '2027-06-01');
  assert.equal(created.length, 2);
  assert.equal(rules[0].ativa, 'FALSE');
});

test('materialize: respeita data_fim, sem fim e regras inativas', () => {
  const open = materialize([rule({ parcelas_total: 0, parcelas_geradas: 0, data_fim: '2026-11-01' })], '2027-01-01');
  assert.equal(open.created.length, 1);
  assert.equal(open.created[0].descricao, 'Parcela do carro');
  assert.equal(open.rules[0].ativa, 'FALSE');
  assert.equal(materialize([rule({ ativa: 'FALSE' })], '2027-01-01').created.length, 0);
});

test('materialize: idempotente com despesas já existentes', () => {
  const { created } = materialize([rule()], '2026-12-01', new Set(['r1|2026-10-15']));
  assert.deepEqual(created.map((e) => e.data), ['2026-11-15']);
});
