import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseSplitwise, refMonthFromName, groupFromFileName } from '../docs/js/splitwise.js';
import { computeBalance, buildFeed } from '../docs/js/feed.js';

const people = [{ key: 'rafael', nome: 'Rafael' }, { key: 'esposa', nome: 'Fernanda' }];
const CSV = `Data,Descrição,Categoria,Custo,Moeda,Fernanda Castro,Rafael

2025-04-30,Tennis class,Esportes,183.75,CAD,183.75,-183.75
2025-04-28,Manicure,Geral,50.00,CAD,-50.00,50.00
2025-04-26,Costco,Mercado,160.01,CAD,-80.01,80.01
2025-04-25,Liquor,Bebidas alcoólicas,31.43,CAD,0.00,0.00
2025-05-02,Rafael pagou Fernanda C.,Pagamento,100.00,CAD,-100.00,100.00

2026-12-03,Saldo total, , ,CAD,-46.26,46.26
`;

test('nome do arquivo e mês de referência', () => {
  assert.deepEqual(groupFromFileName('Casa Abril 2025 (79752860).csv'), { name: 'Casa Abril 2025', id: '79752860' });
  assert.equal(refMonthFromName('Casa Março 2024'), '2024-03');
  assert.equal(refMonthFromName('Casa Marco 2025'), '2025-03');
  assert.equal(refMonthFromName('Casa Maio', ['2024-05-03', '2024-05-31']), '2024-05');
  assert.equal(refMonthFromName('February 2024 Expenses'), '2024-02');
  assert.equal(refMonthFromName('Férias Rio'), '');
});

test('despesas, acertos e saldo iguais ao Splitwise', () => {
  const r = parseSplitwise(CSV, 'Casa Abril 2025 (79752860).csv', people);
  assert.equal(r.couple, true);
  assert.equal(r.grupo, '');
  assert.equal(r.expenses.length, 4);
  assert.equal(r.settlements.length, 1);
  const [tennis, mani, costco, liquor] = r.expenses;
  assert.equal(tennis.pago_por, 'esposa'); assert.equal(tennis.parte_rafael, 183.75); assert.equal(tennis.parte_esposa, 0);
  assert.equal(mani.pago_por, 'rafael'); assert.equal(mani.parte_esposa, 50);
  assert.equal(costco.divisao_tipo, 'exato'); assert.equal(costco.parte_rafael, 80); assert.equal(costco.parte_esposa, 80.01);
  assert.equal(liquor.parte_rafael + liquor.parte_esposa, 31.43);
  assert.deepEqual(r.settlements[0].de, 'rafael');
  const bal = computeBalance(r.expenses, r.settlements)[0];
  assert.equal(bal.rafael, 46.26);
  assert.equal(r.balance, 46.26);
  // o acerto de maio aparece em abril (mês de referência)
  const f = buildFeed(r.expenses, r.settlements, { count: 5 });
  assert.deepEqual(f.meses, ['2025-04']);
  assert.equal(f.months[0].settlements.length, 1);
});

test('ids estáveis e sem duplicar linhas iguais', () => {
  const dup = CSV.replace('2025-04-28,Manicure', '2025-04-28,Manicure,Geral,50.00,CAD,-50.00,50.00\n2025-04-28,Manicure');
  const a = parseSplitwise(dup, 'Casa Abril 2025 (1).csv', people);
  const b = parseSplitwise(dup, 'Casa Abril 2025 (1).csv', people);
  const ids = a.expenses.map((e) => e.import_id);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(ids, b.expenses.map((e) => e.import_id));
});

test('grupo com amigos não importa; grupo sem mês vira grupo', () => {
  const many = 'Data,Descrição,Categoria,Custo,Moeda,A,B,Rafael\n2024-01-01,X,Geral,3,CAD,2,-1,-1\n';
  assert.equal(parseSplitwise(many, 'CUzido (2).csv', people).couple, false);
  const trip = parseSplitwise(CSV, 'Férias Rio (3).csv', people);
  assert.equal(trip.grupo, 'Férias Rio');
  assert.equal(trip.expenses[0].mes_ref, '');
});
