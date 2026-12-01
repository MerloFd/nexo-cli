const test = require('node:test');
const assert = require('node:assert');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');
const { stripVTControlCharacters: strip } = require('util');

const { createState, reduce } = require('../src/ui/homeState');

const press = (state, key = {}, input = '') => reduce(state, { input, key });

test('as setas circulam entre as opcoes', () => {
  const state = createState();

  assert.strictEqual(press(state, { upArrow: true }).index, 3);
  assert.strictEqual(press(state, { downArrow: true }).index, 1);
});

test('enter abre a opcao destacada e os numeros abrem direto', () => {
  assert.deepStrictEqual(press(createState({ selected: 'usage' }), { return: true }).result, { action: 'open', target: 'usage' });
  assert.deepStrictEqual(press(createState(), {}, '3').result, { action: 'open', target: 'scan' });
  assert.strictEqual(press(createState(), {}, '4').result.target, 'ask');
  assert.strictEqual(press(createState(), {}, '5').result, null);
  assert.strictEqual(press(createState(), {}, '0').result, null);
  assert.strictEqual(press(createState(), {}, 'x').result, null);
});

test('com sessao para retomar, continue vem primeiro e os numeros nao mudam', () => {
  const state = createState({ canContinue: true });

  assert.strictEqual(press(state, { return: true }).result.target, 'continue');
  assert.strictEqual(press(state, {}, 'c').result.target, 'continue');
  assert.strictEqual(press(state, {}, '1').result.target, 'sessions');
  assert.strictEqual(press(createState(), {}, 'c').result, null);
});

test('q, esc e ctrl+c saem', () => {
  for (const [key, input] of [[{}, 'q'], [{ escape: true }, ''], [{ ctrl: true }, 'c']]) {
    assert.strictEqual(press(createState(), key, input).result.action, 'quit');
  }
});

// ---------- navegacao entre telas, num terminal falso ----------

const wait = (ms = 150) => new Promise((resolve) => setTimeout(resolve, ms));
const ESC = '\x1b';
const DOWN = '\x1b[B';

const ITEM = {
  sessionId: 'aaaaaaaa',
  agent: 'claude',
  dir: 'C:\\DEV',
  project: 'C:\\DEV',
  projectName: 'DEV',
  label: 'sessao de teste',
  mtime: Date.now(),
  ref: { id: 'ref', agent: 'outro' },
};

const LOADERS = {
  sessions: async () => ({ items: [ITEM], options: {} }),
  usage: async () => ({ samples: [], periodo: 'dia' }),
  scan: async () => ({ rows: [] }),
  ask: async () => ({ agents: ['claude'], run: () => () => {} }),
};

const SUMMARY = { items: [ITEM], sessions: 1, projects: 1, last: Date.now(), latest: null };
const LATEST = { ref: ITEM.ref, label: 'sessao de teste', project: 'DEV', mtime: Date.now() };

async function open({ columns = 120, rows = 30, loaders = LOADERS, summary = SUMMARY, ...props } = {}) {
  const { render } = await import('ink');
  const { createElement } = await import('react');
  const { Nexo } = await import('../src/ui/home.mjs');

  const stdout = Object.assign(new EventEmitter(), { columns, rows, isTTY: true, last: '' });
  stdout.write = (texto) => {
    if (strip(texto).trim()) stdout.last = texto;
    return true;
  };
  const stdin = Object.assign(new PassThrough(), { isTTY: true, setRawMode() {}, ref() {}, unref() {} });
  const results = [];
  const app = render(
    createElement(Nexo, {
      ...props,
      summary,
      loaders,
      onResult: (r) => results.push(r),
    }),
    { stdout, stdin, debug: true, patchConsole: false, exitOnCtrlC: false }
  );
  await wait(300);

  return {
    results,
    screen: () => strip(stdout.last).replace(/\n+$/, ''),
    async press(...teclas) {
      for (const tecla of teclas) {
        stdin.write(tecla);
        await wait(250);
      }
    },
    close: () => app.unmount(),
  };
}

for (const [columns, rows] of [[120, 36], [120, 30], [100, 24], [60, 18], [44, 14]]) {
  test(`o menu cabe centralizado em ${columns}x${rows}`, async () => {
    const app = await open({ columns, rows, summary: { ...SUMMARY, latest: LATEST } });
    try {
      const linhas = app.screen().split('\n');
      for (const opcao of ['continue', 'nexo sessions', 'nexo usage', 'nexo scan', 'nexo ask']) assert.ok(app.screen().includes(opcao), opcao);
      assert.ok(linhas.length < rows, `${linhas.length} linhas`);
      assert.ok(linhas.every((l) => [...l].length <= columns));

      const topo = linhas.find((l) => l.includes('╭'));
      const trilha = linhas.findIndex((l) => /(· ){5}/.test(l));
      assert.strictEqual(trilha !== -1, rows >= 22, 'a formiga so entra se couber');
      if (trilha !== -1) {
        assert.ok(trilha > linhas.findIndex((l) => l.includes('q quit')), 'a trilha fica abaixo do menu');
      }
      const esquerda = topo.indexOf('╭');
      const direita = columns - topo.trimEnd().length;
      assert.ok(Math.abs(esquerda - direita) <= 1, `margens ${esquerda} e ${direita}`);
    } finally {
      app.close();
    }
  });
}

test('abre cada tela e o esc volta ao menu na mesma opcao', async () => {
  const app = await open();
  try {
    for (const [tecla, marca] of [['1', 'PROJECTS'], ['2', 'nexo usage'], ['3', 'FINDINGS'], ['4', 'CONVERSATION']]) {
      await app.press(tecla);
      assert.ok(app.screen().includes(marca), marca);
      assert.ok(app.screen().includes('esc back'), 'o rodape avisa que esc volta');

      await app.press(ESC);
      assert.ok(app.screen().includes('1-4 screens'), 'voltou ao menu');
    }
    assert.ok(app.screen().split('\n').find((l) => l.includes('nexo ask')).includes('»'));
    assert.deepStrictEqual(app.results, []);

    await app.press('q');
    assert.deepStrictEqual(app.results, [{ action: 'quit' }]);
  } finally {
    app.close();
  }
});

test('escolher uma sessao encerra com o resultado', async () => {
  const app = await open();
  try {
    await app.press('\r', '\r');
    assert.deepStrictEqual(app.results, [
      { action: 'select', items: [ITEM.ref], send: false, screen: 'sessions', rows: undefined },
    ]);
  } finally {
    app.close();
  }
});

test('continue abre a ultima sessao com um enter', async () => {
  const app = await open({ summary: { ...SUMMARY, latest: LATEST } });
  try {
    await app.press('\r');
    assert.deepStrictEqual(app.results, [{ action: 'select', items: [ITEM.ref], send: false, screen: 'sessions' }]);
  } finally {
    app.close();
  }
});

test('continue com --send pede confirmacao antes de abrir', async () => {
  const app = await open({ summary: { ...SUMMARY, latest: LATEST }, sendPrompt: 'onde paramos?' });
  try {
    await app.press('c');
    assert.ok(app.screen().includes('onde paramos?'));
    assert.deepStrictEqual(app.results, []);

    await app.press('s');
    assert.strictEqual(app.results[0].send, true);
    assert.deepStrictEqual(app.results[0].items, [ITEM.ref]);
  } finally {
    app.close();
  }
});

test('a formiga se assusta depois de um scan com credencial', async () => {
  const achado = { key: 'k', confidence: 'alta', masked: 'AKI***AA', label: 'AWS', title: 't', agent: 'claude', mtime: 1, dir: 'd', occurrences: 1, firstLine: 1, redactable: true };
  const app = await open({ rows: 34, loaders: { ...LOADERS, scan: async () => ({ rows: [achado] }) } });
  try {
    await app.press('3', ESC);
    assert.ok(app.screen().includes('leaked secret'));
  } finally {
    app.close();
  }
});

test('ctrl+c dentro de uma tela encerra em vez de voltar', async () => {
  const app = await open();
  try {
    await app.press(DOWN, '\r', '\x03');
    assert.deepStrictEqual(app.results, [{ action: 'quit' }]);
  } finally {
    app.close();
  }
});

test('falha ao carregar volta ao menu com a mensagem', async () => {
  const quebrado = { ...LOADERS, scan: async () => { throw new Error('sem acesso ao disco'); } };
  const app = await open({ loaders: quebrado });
  try {
    await app.press('3');
    assert.ok(app.screen().includes('sem acesso ao disco'));
    assert.ok(app.screen().includes('1-4 screens'));
  } finally {
    app.close();
  }
});
