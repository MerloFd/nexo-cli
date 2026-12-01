const test = require('node:test');
const assert = require('node:assert');

const { toRows } = require('../src/pick');
const backends = require('../src/backends');

test('toRows converte sessoes em linhas renderizaveis', () => {
  const rows = toRows([{ dir: 'C:\\DEV', sessionId: 'abc', mtime: Date.now(), summary: 'oi' }]);
  assert.strictEqual(rows[0].dir, 'C:\\DEV');
  assert.strictEqual(rows[0].age, 'agora');
  assert.ok(rows[0].ref, 'mantem referencia pra sessao original');
});

test('no lote, so a ultima sessao abre em primeiro plano', (t) => {
  const chamadas = [];
  t.mock.method(backends, 'openSession', (session, _backends, opts) => {
    chamadas.push({ id: session.sessionId, background: Boolean(opts && opts.background) });
    return { backend: 'fake', failures: [] };
  });

  // pick.js desestrutura openSession no momento do require - o mock so tem
  // efeito se o modulo for recarregado depois que ele foi aplicado.
  delete require.cache[require.resolve('../src/pick')];
  const { openBatch } = require('../src/pick');

  const items = [{ sessionId: 'a' }, { sessionId: 'b' }, { sessionId: 'c' }];
  openBatch(items);

  assert.deepStrictEqual(chamadas, [
    { id: 'a', background: true },
    { id: 'b', background: true },
    { id: 'c', background: false },
  ]);
});

test('com --send, cada sessao do lote recebe o mesmo texto pra mandar', (t) => {
  const chamadas = [];
  t.mock.method(backends, 'openSession', (session, _backends, opts) => {
    chamadas.push({ id: session.sessionId, sendText: opts && opts.sendText });
    return { backend: 'fake', failures: [] };
  });

  delete require.cache[require.resolve('../src/pick')];
  const { openBatch } = require('../src/pick');

  openBatch([{ sessionId: 'a' }, { sessionId: 'b' }], 'onde paramos?');

  assert.deepStrictEqual(chamadas, [
    { id: 'a', sendText: 'onde paramos?' },
    { id: 'b', sendText: 'onde paramos?' },
  ]);
});

test('sem --send, sendText vai null - nenhum backend tenta mandar nada', (t) => {
  const chamadas = [];
  t.mock.method(backends, 'openSession', (session, _backends, opts) => {
    chamadas.push(opts && opts.sendText);
    return { backend: 'fake', failures: [] };
  });

  delete require.cache[require.resolve('../src/pick')];
  const { openBatch } = require('../src/pick');

  openBatch([{ sessionId: 'a' }]);

  assert.deepStrictEqual(chamadas, [null]);
});
