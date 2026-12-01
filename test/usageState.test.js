const test = require('node:test');
const assert = require('node:assert');

const { createState, view, reduce, rowsFor } = require('../src/ui/usageState');
const { emptyTotals, addTotals } = require('../src/usage/collect');

function totals(input) {
  return addTotals(emptyTotals(), { input });
}

function amostra(dia, agent, model, dir, input) {
  return { at: new Date(`${dia}T10:00:00.000Z`).getTime(), agent, model, dir, sessionId: `${dia}-${agent}`, totals: totals(input) };
}

const SAMPLES = [
  amostra('2026-09-20', 'claude', 'sonnet', 'C:\\DEV\\Alpha', 100),
  amostra('2026-09-20', 'codex', 'gpt-5.5', 'C:\\DEV\\Beta', 50),
  amostra('2026-09-21', 'claude', 'sonnet', 'C:\\DEV\\Alpha', 200),
];

const press = (state, key = {}, input = '', context) => reduce(state, { input, key }, context);

test('a primeira linha e o intervalo inteiro, depois do mais recente ao mais antigo', () => {
  const rows = rowsFor(SAMPLES, 'dia');

  assert.deepStrictEqual(rows.map((r) => r.key), [null, '2026-09-21', '2026-09-20']);
  assert.deepStrictEqual(rows.map((r) => r.total), [350, 200, 150]);
});

test('o detalhamento segue o periodo destacado', () => {
  const inicio = view(createState(SAMPLES));
  assert.strictEqual(inicio.scope.length, 3);
  assert.strictEqual(inicio.total, 350);

  const dia = view(press(createState(SAMPLES), { downArrow: true }));
  assert.strictEqual(dia.current.key, '2026-09-21');
  assert.strictEqual(dia.total, 200);
});

test('a navegacao nao passa dos limites', () => {
  let state = press(createState(SAMPLES), { upArrow: true });
  assert.strictEqual(state.index, 0);

  state = press(state, { end: true });
  state = press(state, { downArrow: true });
  assert.strictEqual(state.index, 2);
});

test('tab alterna dia/semana e volta ao topo', () => {
  const state = press(press(createState(SAMPLES), { downArrow: true }), { tab: true });

  assert.strictEqual(state.periodo, 'semana');
  assert.strictEqual(state.index, 0);
  assert.strictEqual(press(state, { tab: true }).periodo, 'dia');
});

test('no detalhamento as setas rolam, ate o limite', () => {
  let state = press(createState(SAMPLES), { return: true });
  assert.strictEqual(state.focus, 'detail');

  for (let i = 0; i < 5; i++) state = press(state, { downArrow: true }, '', { detailMax: 3 });
  assert.strictEqual(state.scroll, 3);
  assert.strictEqual(state.index, 0);
});

test('esc volta do detalhamento antes de sair', () => {
  const dentro = press(createState(SAMPLES), { rightArrow: true });
  const fora = press(dentro, { escape: true });

  assert.strictEqual(fora.focus, 'periods');
  assert.strictEqual(fora.result, null);
  assert.strictEqual(press(fora, { escape: true }).result.action, 'cancel');
  assert.strictEqual(press(dentro, { ctrl: true }, 'c').result.action, 'quit');
});

test('sem amostras nada quebra', () => {
  const state = press(createState([]), { downArrow: true });

  assert.strictEqual(state.index, 0);
  assert.strictEqual(view(state).total, 0);
});
