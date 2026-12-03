import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { ownerOf, diffRecords } from '../docs/js/rules.js';

const gas = vm.createContext({});
vm.runInContext(readFileSync(new URL('../apps-script/Rules.js', import.meta.url), 'utf8'), gas, { filename: 'Rules.js' });
const plain = (x) => JSON.parse(JSON.stringify(x));

const CASES = [
  { criado_por: 'esposa', pago_por: 'rafael' },
  { criado_por: 'rafael', pago_por: 'esposa', import_id: 'sw:1' },
  { criado_por: 'auto', pago_por: 'esposa', recorrente_id: 'r1' },
  { criado_por: 'rafael', pago_por: 'rafael', recorrente_id: 'r1' },
  { criado_por: '', pago_por: 'esposa' },
  { criado_por: 'esposa', de: 'rafael', para: 'esposa' },
  { criado_por: 'rafael', de: 'esposa', para: 'rafael', import_id: 'sw:a' }
];

test('dono: quem lançou; importado, recorrência ou sem autor → quem pagou', () => {
  assert.deepEqual(CASES.map(ownerOf), ['esposa', 'esposa', 'esposa', 'rafael', 'esposa', 'esposa', 'esposa']);
  assert.deepEqual(CASES.map((c) => gas.ownerOf_(c)), CASES.map(ownerOf));
});

test('histórico: só os campos que mudaram, valores comparados em centavos', () => {
  const a = { descricao: 'Costco', valor: 10, parte_rafael: 5, parte_esposa: 5, nota: '', grupo: '', criado_em: 'x' };
  const b = { descricao: 'Costco', valor: '10.00', parte_rafael: 6, parte_esposa: 4, nota: 'oi', grupo: '', criado_em: 'y' };
  const d = diffRecords(a, b);
  assert.deepEqual(d, { parte_rafael: ['5', '6'], parte_esposa: ['5', '4'], nota: ['', 'oi'] });
  assert.deepEqual(plain(gas.diffRecords_(a, b)), d);
  assert.deepEqual(diffRecords(a, a), {});
});
