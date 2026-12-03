// Servidor (Apps Script) × app: mês de referência e importação do Splitwise.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import vm from 'node:vm';
import { buildFeed } from '../docs/js/feed.js';
import { parseSplitwise } from '../docs/js/splitwise.js';

const plain = (x) => JSON.parse(JSON.stringify(x));
const gas = vm.createContext({ console, Utilities: { getUuid: () => randomUUID() } });
for (const f of ['Config.js', 'Code.js', 'Data.js', 'Expenses.js', 'Feed.js', 'Import.js', 'Push.js']) {
  vm.runInContext(readFileSync(new URL(`../apps-script/${f}`, import.meta.url), 'utf8'), gas, { filename: f });
}

const CSV = `Data,Descrição,Categoria,Custo,Moeda,Fernanda Castro,Rafael

2024-06-19,Market,Mercado,133.63,CAD,-66.82,66.82
2024-07-01,Picanha,Geral,68.00,CAD,-34.00,34.00
2025-12-07,Rafael pagou Fernanda C.,Pagamento,11.58,CAD,-11.58,11.58

2026-12-03,Saldo total, , ,CAD,0.00,0.00
`;
const people = [{ key: 'rafael', nome: 'Rafael' }, { key: 'esposa', nome: 'Fernanda' }];

test('feed com mes_ref: app e Apps Script iguais', () => {
  const r = parseSplitwise(CSV, 'Casa Junho 2024 (66163500).csv', people);
  const exps = r.expenses.map((e, i) => ({ ...e, id: 'd' + i, criado_em: e.data + 'T20:00:00Z' }));
  const sets = r.settlements.map((s, i) => ({ ...s, id: 'a' + i, criado_em: s.data + 'T20:00:00Z' }));
  const o = { count: 5, today: '2026-12-03' };
  const app = buildFeed(exps, sets, o);
  assert.deepEqual(plain(gas.buildFeed_(exps, sets, o)), plain(app));
  assert.deepEqual(app.meses, ['2026-12', '2024-06']);
  const jun = app.months.find((m) => m.month === '2024-06');
  assert.equal(jun.expenses.length, 2);
  assert.equal(jun.settlements.length, 1, 'acerto de dez/2025 aparece em junho/2024');
});

test('importSplitwise_: grava partes exatas, mês de referência, categorias novas e não duplica', () => {
  const sheets = { Despesas: [], Acertos: [], Categorias: [{ id: 'c1', nome: 'Mercado', icone: '🛒', ordem: 1, ativa: 'TRUE' }] };
  gas.readAll_ = (name) => sheets[name].slice();
  gas.appendRows_ = (name, rows) => { sheets[name].push(...plain(rows)); };
  gas.getConfig_ = () => ({ moeda_padrao: 'CAD' });
  const r = parseSplitwise(CSV, 'Casa Junho 2024 (66163500).csv', people);
  const user = { person: 'rafael', email: 'x' };
  const res = plain(gas.importSplitwise_({ expenses: r.expenses, settlements: r.settlements }, user));
  assert.equal(res.created, 2);
  assert.equal(res.settled, 1);
  assert.deepEqual(res.categorias.map((c) => c.nome), ['Mercado', 'Geral']);
  const market = sheets.Despesas.find((e) => e.descricao === 'Market');
  assert.equal(market.pago_por, 'rafael');
  assert.equal(market.parte_rafael, 66.81);
  assert.equal(market.parte_esposa, 66.82);
  assert.equal(market.mes_ref, '2024-06');
  assert.equal(market.criado_por, 'rafael');
  assert.equal(sheets.Acertos[0].mes_ref, '2024-06');
  const bal = plain(gas.computeBalance_(sheets.Despesas, sheets.Acertos));
  assert.deepEqual(bal, [{ moeda: "CAD", rafael: 112.4, esposa: -112.4 }]);
  const again = plain(gas.importSplitwise_({ expenses: r.expenses, settlements: r.settlements }, user));
  assert.equal(again.created + again.settled, 0);
  assert.equal(again.skipped, 3);
});
