const test = require('node:test');
const assert = require('node:assert');

const { createState, view, reduce, highlight } = require('../src/ui/state');

const item = (id, project, agent = 'claude', mtime = 1) => ({
  sessionId: id,
  project,
  projectName: project,
  agent,
  mtime,
  dir: project,
  title: `titulo ${id}`,
  ref: { id },
});

const ITEMS = [item('um', 'alfa', 'claude', 3), item('dois', 'beta', 'codex', 2), item('tres', 'alfa', 'claude', 1)];

const press = (state, key = {}, input = '', context) => reduce(state, { input, key }, context);
const type = (state, texto) => [...texto].reduce((s, c) => press(s, {}, c), state);

test('escolher um projeto filtra as sessoes', () => {
  let state = press(createState(ITEMS), { leftArrow: true });
  state = press(state, { downArrow: true });

  assert.strictEqual(view(state).project, 'alfa');
  assert.deepStrictEqual(view(state).sessions.map((s) => s.sessionId), ['um', 'tres']);
});

test('busca filtra tambem a coluna de projetos', () => {
  const state = type(createState(ITEMS), 'dois');

  assert.deepStrictEqual(view(state).projects.map((p) => p.key), ['beta']);
});

test('projeto escondido pelo filtro volta para todos', () => {
  let state = { ...createState(ITEMS), project: 'alfa' };
  state = press(state, { ctrl: true, rightArrow: true });
  state = press(state, { ctrl: true, rightArrow: true });

  assert.strictEqual(state.agent, 'codex');
  assert.strictEqual(view(state).project, null);
  assert.strictEqual(view(state).sessions.length, 1);
});

test('enter abre a sessao destacada', () => {
  const state = press(press(createState(ITEMS), { downArrow: true }), { return: true });

  assert.deepStrictEqual(state.result, { action: 'select', items: [{ id: 'dois' }], send: false });
});

test('enter na coluna de projetos so passa para as sessoes', () => {
  let state = press(createState(ITEMS), { leftArrow: true });
  state = press(state, { return: true });

  assert.strictEqual(state.focus, 'sessions');
  assert.strictEqual(state.result, null);
});

test('marcadas abrem em lote mesmo escondidas pela busca', () => {
  let state = press(createState(ITEMS), { tab: true });
  state = press(state, { tab: true });
  state = type(state, 'tres');
  state = press(state, { return: true });

  assert.strictEqual(state.result.action, 'open-batch');
  assert.deepStrictEqual(state.result.items, [{ id: 'um' }, { id: 'dois' }]);
});

test('com --send, so envia depois de confirmar', () => {
  const pendente = press(createState(ITEMS, { sendPrompt: 'oi' }), { return: true });
  assert.strictEqual(pendente.result, null);

  assert.strictEqual(press(pendente, {}, 's').result.send, true);
  assert.strictEqual(press(pendente, { return: true }).result.send, false);
  assert.strictEqual(press(pendente, { escape: true }).confirm, null);
  assert.strictEqual(press(pendente, {}, 'x').confirm, pendente.confirm);
});

test('esc limpa a busca antes de sair', () => {
  const limpo = press(type(createState(ITEMS), 'abc'), { escape: true });
  assert.strictEqual(limpo.query, '');
  assert.strictEqual(limpo.result, null);
  assert.strictEqual(press(limpo, { escape: true }).result.action, 'cancel');
});

test('? abre a ajuda so com a busca vazia', () => {
  assert.strictEqual(press(createState(ITEMS), {}, '?').help, true);
  assert.strictEqual(type(createState(ITEMS), 'a?').query, 'a?');
});

test('rolagem da previa para no fim', () => {
  let state = press(createState(ITEMS), { rightArrow: true });
  for (let i = 0; i < 5; i++) state = press(state, { downArrow: true }, '', { previewMax: 2 });

  assert.strictEqual(state.scroll, 2);
  assert.strictEqual(state.index, 0);
});

test('com a previa desligada o foco nao vai para ela', () => {
  let state = press(createState(ITEMS), { ctrl: true }, 't');
  state = press(state, { rightArrow: true });

  assert.strictEqual(state.focus, 'sessions');
});

test('ctrl+a alterna entre o projeto atual e todos', () => {
  const local = press(createState(ITEMS, { currentProject: 'beta' }), { ctrl: true }, 'a');
  assert.strictEqual(view(local).project, 'beta');
  assert.strictEqual(view(press(local, { ctrl: true }, 'a')).project, null);
});

test('destaque ignora acento e preserva o texto original', () => {
  assert.deepStrictEqual(highlight('Sessão nova', 'sessao'), [
    { text: 'Sessão', match: true },
    { text: ' nova', match: false },
  ]);
});
