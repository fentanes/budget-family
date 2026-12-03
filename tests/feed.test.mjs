import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { buildFeed, buildActivity, listGroups, groupStats, computeBalance } from '../docs/js/feed.js';

const gas = vm.createContext({ console });
for (const f of ['Config.js', 'Data.js', 'Expenses.js', 'Recurring.js', 'Feed.js']) {
  vm.runInContext(readFileSync(new URL(`../apps-script/${f}`, import.meta.url), 'utf8'), gas, { filename: f });
}
const plain = (x) => JSON.parse(JSON.stringify(x));

const e = (id, data, descricao, valor, extra = {}) => ({
  id, data, descricao, categoria: 'Mercado', valor, moeda: 'CAD', pago_por: 'esposa',
  parte_rafael: valor / 2, parte_esposa: valor / 2, nota: '', grupo: '',
  criado_por: 'esposa', criado_em: `${data}T10:00:00Z`, atualizado_em: `${data}T10:00:00Z`, ...extra
});
const EXPS = [
  e('d1', '2026-12-01', 'Costco', 100),
  e('d2', '2026-11-20', 'Café São João', 10, { nota: 'aniversário' }),
  e('d3', '2026-09-05', 'Hotel', 400, { grupo: 'Férias Rio', categoria: 'Viagem' }),
  e('d4', '2026-08-01', 'Voo', 800, { grupo: 'Férias Rio', categoria: 'Viagem', pago_por: 'rafael' }),
  e('d5', '2026-06-01', 'Hydro', 60)
];
const SETS = [{ id: 'a1', data: '2026-10-02', de: 'rafael', para: 'esposa', valor: 50, moeda: 'CAD', nota: '',
  criado_por: 'rafael', criado_em: '2026-10-02T00:00:00Z', atualizado_em: '2026-10-02T00:00:00Z' }];
const TODAY = '2026-12-02';

const cases = [
  { offset: 0, count: 3, today: TODAY },
  { offset: 3, count: 3, today: TODAY },
  { q: 'sao joao', today: TODAY },
  { q: 'aniversario', today: TODAY },
  { grupo: 'Férias Rio', today: TODAY }
];

test('feed: app e Apps Script dão o mesmo resultado', () => {
  for (const o of cases) assert.deepEqual(plain(gas.buildFeed_(EXPS, SETS, o)), plain(buildFeed(EXPS, SETS, o)), JSON.stringify(o));
  assert.deepEqual(plain(gas.listGroups_(EXPS)), listGroups(EXPS));
  assert.deepEqual(plain(gas.listGroups_(EXPS, ['Casa', 'Férias Rio', 'Bebê'])), listGroups(EXPS, ['Casa', 'Férias Rio', 'Bebê']));
});

test('feed: lista todos os meses e grupos criados aparecem antes dos usados', () => {
  assert.deepEqual(buildFeed(EXPS, SETS, cases[0]).meses, ['2026-12', '2026-11', '2026-10', '2026-09', '2026-08', '2026-06']);
  assert.deepEqual(listGroups(EXPS, ['Casa', 'Férias Rio', 'Bebê']), ['Bebê', 'Casa', 'Férias Rio']);
  assert.deepEqual(listGroups([], []), []);
});

test('feed: paginação por meses com dados, mais recente primeiro', () => {
  const p1 = buildFeed(EXPS, SETS, cases[0]);
  assert.deepEqual(p1.months.map((m) => m.month), ['2026-12', '2026-11', '2026-10']);
  assert.equal(p1.more, true);
  const p2 = buildFeed(EXPS, SETS, cases[1]);
  assert.deepEqual(p2.months.map((m) => m.month), ['2026-09', '2026-08', '2026-06']);
  assert.equal(p2.more, false);
});

test('feed: busca sem acento e em notas; grupo filtra e resume', () => {
  assert.deepEqual(buildFeed(EXPS, SETS, cases[2]).months.flatMap((m) => m.expenses.map((x) => x.id)), ['d2']);
  assert.deepEqual(buildFeed(EXPS, SETS, cases[3]).months.flatMap((m) => m.expenses.map((x) => x.id)), ['d2']);
  const g = buildFeed(EXPS, SETS, cases[4]);
  assert.deepEqual(g.months.map((m) => m.month), ['2026-09', '2026-08']);
  assert.equal(g.months.some((m) => m.settlements.length), false);
  assert.equal(g.resumo.totals.CAD.total, 1200);
  assert.equal(g.resumo.qtd, 2);
  assert.deepEqual(g.resumo.balance, [{ moeda: 'CAD', rafael: 200, esposa: -200 }]);
});

test('atividade: só o que a outra pessoa mudou depois da última visita', () => {
  const seen = '2026-11-01T00:00:00Z';
  const a = buildActivity(EXPS, SETS, 'rafael', seen);
  assert.deepEqual(a.map((x) => x.id), ['d1', 'd2']);
  assert.equal(a[0].novo, true);
  assert.deepEqual(plain(gas.buildActivity_(EXPS, SETS, 'rafael', seen)), a);
  assert.deepEqual(buildActivity(EXPS, SETS, 'esposa', seen), []);
});

test('feed: totais e saldo por grupo batem com o saldo das despesas do grupo', () => {
  const st = groupStats(EXPS);
  assert.deepEqual(plain(gas.groupStats_(EXPS)), st);
  const rio = EXPS.filter((x) => x.grupo === 'Férias Rio');
  assert.equal(st['Férias Rio'].qtd, 2);
  assert.equal(st['Férias Rio'].total.CAD, 1200);
  assert.equal(st['Férias Rio'].saldo.CAD, computeBalance(rio, [])[0].rafael);
});
