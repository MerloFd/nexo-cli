// Renderiza as telas num terminal falso.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');
const { stripVTControlCharacters: strip } = require('util');

const { flattenFindings } = require('../src/ui/scanState');
const { emptyTotals, addTotals } = require('../src/usage/collect');

const wait = (ms = 120) => new Promise((resolve) => setTimeout(resolve, ms));
const RIGHT = '\x1b[C';
const UP = '\x1b[A';

async function open(modulo, nome, props, { columns = 130, rows = 28 } = {}) {
  const { render } = await import('ink');
  const { createElement } = await import('react');
  const tela = await import(`../src/ui/${modulo}.mjs`);

  const stdout = Object.assign(new EventEmitter(), { columns, rows, isTTY: true, last: '' });
  stdout.write = (texto) => {
    if (strip(texto).trim()) stdout.last = texto;
    return true;
  };
  const stdin = Object.assign(new PassThrough(), { isTTY: true, setRawMode() {}, ref() {}, unref() {} });
  const results = [];
  const app = render(createElement(tela[nome], { ...props, onResult: (r) => results.push(r) }), {
    stdout,
    stdin,
    debug: true,
    patchConsole: false,
    exitOnCtrlC: false,
  });
  await wait(300);

  return {
    tela,
    results,
    screen: () => strip(stdout.last).replace(/\n+$/, ''),
    async press(...teclas) {
      for (const tecla of teclas) {
        stdin.write(tecla);
        await wait();
      }
    },
    close: () => app.unmount(),
  };
}

const fits = (screen, columns, rows) => {
  const linhas = screen.split('\n');
  assert.ok(linhas.length < rows, `${linhas.length} linhas num terminal de ${rows}`);
  assert.ok(linhas.every((l) => [...l].length <= columns), `linha maior que ${columns} colunas`);
};

function sessions() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexo-render-'));
  const filePath = path.join(dir, 's.jsonl');
  const conversa = Array.from({ length: 40 }, (_, i) =>
    JSON.stringify({ type: 'user', message: { role: 'user', content: `recado **${i}** fim` } })
  );
  fs.writeFileSync(filePath, conversa.join('\n'), 'utf8');

  const item = (id, title) => ({
    sessionId: id,
    agent: 'claude',
    dir,
    project: dir,
    projectName: 'proj',
    title,
    label: title,
    mtime: Date.now(),
    ref: { agent: 'claude', filePath },
  });
  return [item('aaaaaaaa', 'primeira sessao'), item('bbbbbbbb', 'segunda sessao')];
}

for (const [columns, rows] of [[130, 28], [90, 20], [60, 18]]) {
  test(`tela principal cabe em ${columns}x${rows}`, async () => {
    const app = await open('app', 'App', { items: sessions(), options: {} }, { columns, rows });
    try {
      assert.ok(app.screen().includes('primeira sessao'));
      fits(app.screen(), columns, rows);
    } finally {
      app.close();
    }
  });
}

const temFormiga = (linhas, largura) => linhas.some((l) => /[▀▄█]/.test(l.slice(0, largura)));

for (const [modulo, nome, props] of [
  ['scan', 'ScanApp', () => ({ rows: ACHADOS })],
  ['usage', 'UsageApp', () => ({ samples: samples(), periodo: 'dia' })],
]) {
  test(`a formiga aparece no canto inferior esquerdo do ${modulo}, com margem`, async () => {
    const app = await open(modulo, nome, props(), { columns: 130, rows: 32 });
    try {
      const linhas = app.screen().split('\n');
      const fim = linhas.findIndex((l) => l.startsWith('╰') && l.indexOf('╯') > 30);
      const abaixo = linhas.slice(linhas.findLastIndex((l, i) => i <= fim && l.startsWith('╰')) + 1);

      assert.ok(temFormiga(abaixo, 30));
      assert.ok(abaixo.every((l) => l.slice(0, 3).trim() === '' || !/[▀▄█]/.test(l.slice(0, 3))), 'sem margem');
      fits(app.screen(), 130, 32);
    } finally {
      app.close();
    }
  });
}

test('a formiga senta abaixo dos projetos so quando cabe', async () => {
  for (const [rows, esperado] of [[30, true], [20, false]]) {
    const app = await open('app', 'App', { items: sessions(), options: {} }, { columns: 130, rows });
    try {
      const linhas = app.screen().split('\n');
      const fim = linhas.findIndex((l) => l.startsWith('╰') && l.indexOf('╯') === 27);
      const desenho = temFormiga(linhas.slice(fim + 1), 28);
      assert.strictEqual(desenho, esperado, `${rows} linhas`);
      fits(app.screen(), 130, rows);
    } finally {
      app.close();
    }
  }
});

test('a previa abre no fim da conversa, formatada, e sobe com a seta', async () => {
  const app = await open('app', 'App', { items: sessions(), options: {} });
  try {
    for (const titulo of ['PROJECTS', 'SESSIONS', 'PREVIEW']) assert.ok(app.screen().includes(titulo));
    assert.ok(app.screen().includes('recado 39 fim'), 'mostra a ultima mensagem sem rolar');
    assert.ok(!app.screen().includes('**'));
    assert.ok(app.screen().includes('above'));

    await app.press(RIGHT, UP, UP, UP);
    assert.ok(!app.screen().includes('recado 39 fim'));
    assert.ok(app.screen().includes('aaaaaaaa'), 'o cabecalho da previa nao rola junto');
  } finally {
    app.close();
  }
});

const ACHADOS = flattenFindings([
  {
    sessionId: 'id1',
    agent: 'claude',
    dir: 'C:\\DEV',
    title: 'sessao com segredo',
    filePath: 'C:\\DEV\\id1.jsonl',
    mtime: Date.now() - 3600000,
    findings: [{ rule: 'aws-access-key', label: 'AWS access key', confidence: 'alta', masked: 'AKI***AA', occurrences: 2, firstLine: 3 }],
  },
]);

test('tela do scan mostra o achado mascarado, confirma e mostra o resultado', async () => {
  const pedidos = [];
  const redact = (rows, keys) => {
    pedidos.push(keys);
    return { feitas: [{ result: rows[0], outcome: { changed: 2 } }], puladas: [] };
  };
  const app = await open('scan', 'ScanApp', { rows: ACHADOS, redact });
  try {
    for (const trecho of ['HIGH 1', 'AKI***AA', 'DETAILS', 'line 3', 'enter redact']) {
      assert.ok(app.screen().includes(trecho), trecho);
    }
    fits(app.screen(), 130, 28);

    await app.press('\r');
    assert.ok(app.screen().includes('Redact 1 credential'));
    assert.deepStrictEqual(app.results, []);

    await app.press('y');
    assert.deepStrictEqual(pedidos, [[ACHADOS[0].key]]);
    assert.ok(app.screen().includes('2 occurrence(s) removed'));
    assert.deepStrictEqual(app.results, [], 'a tela continua aberta');
    fits(app.screen(), 130, 28);
  } finally {
    app.close();
  }
});

function samples() {
  return Array.from({ length: 12 }, (_, i) => ({
    at: Date.UTC(2026, 8, i + 1, 10),
    agent: i % 2 ? 'codex' : 'claude',
    model: `modelo-${i % 3}`,
    dir: 'C:\\nao-existe\\Alpha',
    projectName: 'Alpha',
    totals: addTotals(emptyTotals(), { input: 1000 * (i + 1) }),
  }));
}

for (const [columns, rows] of [[130, 28], [70, 22]]) {
  test(`tela do usage cabe em ${columns}x${rows}`, async () => {
    const app = await open('usage', 'UsageApp', { samples: samples(), periodo: 'dia' }, { columns, rows });
    try {
      for (const trecho of ['Total: 78k', 'All time', '2026-09-12']) {
        assert.ok(app.screen().includes(trecho), trecho);
      }
      fits(app.screen(), columns, rows);
    } finally {
      app.close();
    }
  });
}

test('tela do usage detalha por projeto, modelo e agente', async () => {
  const app = await open('usage', 'UsageApp', { samples: samples(), periodo: 'dia' }, { columns: 130, rows: 34 });
  try {
    for (const trecho of ['By project', 'Alpha', 'By model', 'modelo-2', 'By agent', 'codex', '100%']) {
      assert.ok(app.screen().includes(trecho), trecho);
    }
  } finally {
    app.close();
  }
});
