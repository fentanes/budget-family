import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseReceipt, findTotal, amountsIn, dateCandidates, findMerchant } from '../docs/js/receipt.js';

const TODAY = '2026-12-01';

test('Costco: total depois de subtotal e impostos; ignora troco e nº de itens', () => {
  const text = `COSTCO
WHOLESALE
Prince George #255
2555 Recplace Dr
E 1234567 KS ORGANIC EGGS 8.99
SUBTOTAL 57.76
GST 5% 1.25
**** TOTAL 60.76
VISA 60.76
CHANGE 0.00
11/28/2026 14:32
TOTAL NUMBER OF ITEMS SOLD = 4`;
  assert.deepEqual(parseReceipt(text, TODAY), { valor: 6076, data: '2026-11-28', descricao: 'Costco' });
});

test('restaurante: o último TOTAL (com gorjeta) vence; ignora guia de gorjeta', () => {
  const text = `The Twisted Cork
Server: Amy  Table 12
Subtotal 84.00
GST 4.20
Total 88.20
Suggested tip 15% 13.23
Tip 15.00
TOTAL 103.20
2026-11-30`;
  const r = parseReceipt(text, TODAY);
  assert.equal(r.valor, 10320);
  assert.equal(r.data, '2026-11-30');
  assert.equal(r.descricao, 'The Twisted Cork');
});

test('valor na linha de baixo do TOTAL', () => {
  assert.equal(findTotal(['SUBTOTAL', '10.00', 'TOTAL', '$11.20']), 1120);
});

test('sem palavra-chave: maior valor, ignorando dinheiro entregue', () => {
  assert.equal(findTotal(['CAFE 4.50', 'MUFFIN 3.25', 'CASH 20.00', '7.75']), 775);
  assert.equal(findTotal(['nada aqui']), null);
});

test('amountsIn: formatos com vírgula, milhar e cifrão; ignora inteiros e %', () => {
  assert.deepEqual(amountsIn('TOTAL $1,234.56'), [123456]);
  assert.deepEqual(amountsIn('Total 45,90'), [4590]);
  assert.deepEqual(amountsIn('GST 5% 1.25'), [125]);
  assert.deepEqual(amountsIn('Member 111234567890'), []);
});

test('datas: várias formas, escolhe a plausível mais próxima de hoje', () => {
  assert.ok(dateCandidates('Nov 28, 2026').includes('2026-11-28'));
  assert.ok(dateCandidates('28 NOV 2026').includes('2026-11-28'));
  assert.ok(dateCandidates('26/11/28').includes('2026-11-28'));
  // 05/11/2026: 11 de maio ou 5 de novembro → novembro é mais perto de hoje
  assert.equal(parseReceipt('X\n05/11/2026', TODAY).data, '2026-11-05');
  // datas no futuro ou muito antigas são descartadas
  assert.equal(parseReceipt('X\n12/25/2026', TODAY).data, '');
  assert.equal(parseReceipt('X\n01/01/2020', TODAY).data, '');
});

test('loja: pula linhas de boas-vindas, endereço e telefone', () => {
  assert.equal(findMerchant(['WELCOME TO', '*** SAVE-ON-FOODS ***', '123 Main St']), 'Save-On-Foods');
  assert.equal(findMerchant(['Tel: 250-555-1234', 'Tim Hortons #123']), 'Tim Hortons');
  assert.equal(findMerchant(['12345', '----']), '');
});
