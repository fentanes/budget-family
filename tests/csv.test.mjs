import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  parseCSV, detectDelimiter, parseDate, detectDateFormat, parseAmount,
  autoMap, toTransactions, merchantKey, guessCategory, hash
} from '../docs/js/csv.js';

test('parseCSV: aspas, vírgula dentro de aspas, aspas escapadas e CRLF', () => {
  const rows = parseCSV('a,b,c\r\n"x, y","he said ""hi""",3\r\n\r\nlast,,\n');
  assert.deepEqual(rows, [['a', 'b', 'c'], ['x, y', 'he said "hi"', '3'], ['last', '', '']]);
});

test('parseCSV: quebra de linha dentro de aspas e BOM', () => {
  const rows = parseCSV('﻿d,desc\n2026-01-02,"linha1\nlinha2"');
  assert.deepEqual(rows, [['d', 'desc'], ['2026-01-02', 'linha1\nlinha2']]);
});

test('detectDelimiter: vírgula, ponto e vírgula, tab', () => {
  assert.equal(detectDelimiter('a,b,c\n1,2,3'), ',');
  assert.equal(detectDelimiter('Data;Valor\n01/02/2026;12,50'), ';');
  assert.equal(detectDelimiter('a\tb\n1\t2'), '\t');
});

test('parseDate: formatos comuns', () => {
  assert.equal(parseDate('2026-11-28'), '2026-11-28');
  assert.equal(parseDate('2026/1/5'), '2026-01-05');
  assert.equal(parseDate('20261128'), '2026-11-28');
  assert.equal(parseDate('11/28/2026'), '2026-11-28');
  assert.equal(parseDate('03/04/2026', 'MDY'), '2026-03-04');
  assert.equal(parseDate('03/04/2026', 'DMY'), '2026-04-03');
  assert.equal(parseDate('28/11/26', 'DMY'), '2026-11-28');
  assert.equal(parseDate('Dec 01, 2026'), '2026-12-01');
  assert.equal(parseDate('1 Dec 2026'), '2026-12-01');
  assert.equal(parseDate('01-Fev-2026'), '2026-02-01');
  assert.equal(parseDate('02/30/2026'), null);
  assert.equal(parseDate('COSTCO'), null);
  assert.equal(parseDate(''), null);
});

test('detectDateFormat: decide pelo valor > 12', () => {
  assert.equal(detectDateFormat(['11/28/2026', '11/02/2026']), 'MDY');
  assert.equal(detectDateFormat(['28/11/2026', '02/11/2026']), 'DMY');
  assert.equal(detectDateFormat(['01/02/2026']), 'MDY');
});

test('parseAmount: sinais, milhar e decimal', () => {
  assert.equal(parseAmount('-213.47'), -21347);
  assert.equal(parseAmount('$1,234.56'), 123456);
  assert.equal(parseAmount('1.234,56'), 123456);
  assert.equal(parseAmount('12,50'), 1250);
  assert.equal(parseAmount('1,234'), 123400);
  assert.equal(parseAmount('(12.30)'), -1230);
  assert.equal(parseAmount('12.30 CR'), -1230);
  assert.equal(parseAmount('-$5.00'), -500);
  assert.equal(parseAmount('R$ -5,00'), -500);
  assert.equal(parseAmount(''), null);
  assert.equal(parseAmount('abc'), null);
});

test('autoMap + toTransactions: extrato de exemplo (cabeçalho, compras negativas)', () => {
  const rows = parseCSV(readFileSync(new URL('../docs/samples/extrato-exemplo.csv', import.meta.url), 'utf8'));
  const map = autoMap(rows);
  assert.equal(map.hasHeader, true);
  assert.equal(map.headers[map.date], 'Transaction Date');
  assert.equal(map.headers[map.desc], 'Description 1');
  assert.equal(map.headers[map.amount], 'CAD$');
  assert.equal(map.dateFormat, 'MDY');
  assert.equal(map.invert, true);

  const txs = toTransactions(rows, map);
  assert.equal(txs.length, 14);
  assert.equal(txs.filter((t) => t.credit).length, 2);
  const costco = txs.find((t) => t.descricao.startsWith('COSTCO'));
  assert.deepEqual([costco.data, costco.cents, costco.credit], ['2026-11-28', 21347, false]);
  assert.equal(txs[0].data, '2026-11-28'); // mais recente primeiro
});

test('autoMap: sem cabeçalho, colunas débito/crédito (estilo TD)', () => {
  const csv = [
    '11/02/2026,LOBLAWS 1042,127.62,,1500.00',
    '11/03/2026,PAYMENT THANK YOU,,500.00,1000.00',
    '11/05/2026,TIM HORTONS,6.45,,1006.45'
  ].join('\n');
  const rows = parseCSV(csv);
  const map = autoMap(rows);
  assert.equal(map.hasHeader, false);
  assert.deepEqual([map.date, map.desc, map.amount, map.debit, map.credit], [0, 1, -1, 2, 3]);
  const txs = toTransactions(rows, map);
  assert.equal(txs.length, 3);
  assert.equal(txs.find((t) => t.descricao === 'PAYMENT THANK YOU').credit, true);
  assert.equal(txs.find((t) => t.descricao === 'LOBLAWS 1042').cents, 12762);
});

test('autoMap: extrato brasileiro com ; e DD/MM', () => {
  const csv = 'Data;Lançamento;Valor\n28/11/2026;IFOOD *RESTAURANTE;45,90\n02/11/2026;PAGAMENTO FATURA;-1.200,00';
  const rows = parseCSV(csv);
  const map = autoMap(rows);
  assert.equal(map.dateFormat, 'DMY');
  assert.equal(map.invert, false);
  const txs = toTransactions(rows, map);
  assert.deepEqual(txs.map((t) => [t.data, t.cents, t.credit]), [['2026-11-28', 4590, false], ['2026-11-02', 120000, true]]);
});

test('toTransactions: import_id estável e diferente para compras repetidas no mesmo dia', () => {
  const csv = 'Date,Description,Amount\n2026-11-01,COFFEE,4.50\n2026-11-01,COFFEE,4.50\n2026-11-02,COFFEE,4.50';
  const rows = parseCSV(csv);
  const a = toTransactions(rows, autoMap(rows));
  const b = toTransactions(parseCSV(csv), autoMap(parseCSV(csv)));
  assert.equal(new Set(a.map((t) => t.import_id)).size, 3);
  assert.deepEqual(a.map((t) => t.import_id), b.map((t) => t.import_id));
  assert.match(a[0].import_id, /^i[0-9a-f]{14}$/);
});

test('autoMap: erro claro quando não há colunas reconhecíveis', () => {
  assert.throws(() => autoMap(parseCSV('foo,bar\nx,y')), /identificar as colunas/);
});

test('merchantKey e guessCategory', () => {
  assert.equal(merchantKey('COSTCO WHOLESALE W530'), 'COSTCO WHOLESALE');
  assert.equal(merchantKey('SQ *JOE’S CAFÉ #12'), 'JOE CAFE');
  assert.equal(merchantKey('Café São João'), 'CAFE SAO');
  assert.equal(guessCategory('UBER EATS'), 'Restaurante');
  assert.equal(guessCategory('UBER *TRIP'), 'Transporte');
  assert.equal(guessCategory('LOBLAWS 1042'), 'Mercado');
  assert.equal(guessCategory('PET VALU #567'), 'Pets');
  assert.equal(guessCategory('LOBLAWS', ['Casa']), '');
  assert.equal(guessCategory('ALGUMA COISA'), '');
});

test('hash é determinístico', () => {
  assert.equal(hash('abc'), hash('abc'));
  assert.notEqual(hash('abc'), hash('abd'));
});
