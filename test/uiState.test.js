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

test('na previa, subir volta na conversa e para no comeco', () => {
  let state = press(createState(ITEMS), { rightArrow: true });
  for (let i = 0; i < 5; i++) state = press(state, { upArrow: true }, '', { previewMax: 2 });

  assert.strictEqual(state.scroll, 2);
  assert.strictEqual(state.index, 0);
  assert.strictEqual(press(state, { downArrow: true }, '', { previewMax: 2 }).scroll, 1);
  assert.strictEqual(press(state, { end: true }, '', { previewMax: 2 }).scroll, 0, 'end volta ao mais recente');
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

test('setas circulam nas pontas; pageup e pagedown nao', () => {
  const state = createState(ITEMS);

  assert.strictEqual(press(state, { upArrow: true }).index, 2);
  assert.strictEqual(press(state, { pageUp: true }).index, 0);
  assert.strictEqual(press(state, { pageDown: true }, '', { page: 10 }).index, 2);
  assert.strictEqual(press(state, { end: true }).index, 2);
  assert.strictEqual(press(press(state, { end: true }), { home: true }).index, 0);
});

test('ctrl+n e ctrl+p navegam; letras viram busca', () => {
  const state = createState(ITEMS);

  assert.strictEqual(press(state, { ctrl: true }, 'n').index, 1);
  assert.strictEqual(press(state, { ctrl: true }, 'p').index, 2);
  assert.strictEqual(press(state, {}, 'j').query, 'j');
  assert.strictEqual(press(state, {}, '/').query, '/');
});

test('backspace e ctrl+u editam a busca', () => {
  const state = type(createState(ITEMS), 'abc');

  assert.strictEqual(press(state, { backspace: true }).query, 'ab');
  assert.strictEqual(press(state, { ctrl: true }, 'u').query, '');
});

test('sem resultado, enter, tab e setas nao fazem nada', () => {
  const vazio = type(createState(ITEMS), 'zzzz');

  for (const key of [{ return: true }, { tab: true }, { downArrow: true }]) {
    const state = press(vazio, key);
    assert.strictEqual(state.result, null);
    assert.strictEqual(state.marked.size, 0);
    assert.strictEqual(state.index, 0);
  }
});

test('ctrl+c encerra mesmo com busca ou confirmacao abertas', () => {
  const confirmando = press(createState(ITEMS, { sendPrompt: 'oi' }), { return: true });

  assert.strictEqual(press(type(createState(ITEMS), 'a'), { ctrl: true }, 'c').result.action, 'quit');
  assert.strictEqual(press(confirmando, { ctrl: true }, 'c').result.action, 'quit');
});

test('com --send e lote marcado, a confirmacao carrega o lote', () => {
  let state = press(createState(ITEMS, { sendPrompt: 'oi' }), { tab: true });
  state = press(state, { tab: true });
  state = press(press(state, { return: true }), {}, 'S');

  assert.deepStrictEqual(state.result, { action: 'open-batch', items: [{ id: 'um' }, { id: 'dois' }], send: true });
});
