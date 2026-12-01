const test = require('node:test');
const assert = require('node:assert');

const { flattenFindings, createState, reduce } = require('../src/ui/scanState');

const press = (state, key = {}, input = '') => reduce(state, { input, key });

function resultado(overrides) {
  return {
    sessionId: 'id1',
    agent: 'claude',
    dir: 'C:\\DEV',
    title: 'BUG',
    filePath: 'C:\\DEV\\id1.jsonl',
    mtime: Date.now() - 3600000,
    findings: [{ rule: 'aws-access-key', label: 'AWS access key', confidence: 'alta', masked: 'AKI***AA', occurrences: 1, firstLine: 3 }],
    ...overrides,
  };
}

test('flattenFindings marca redactable so alta confianca em agente com redact', () => {
  const results = [
    resultado(),
    resultado({
      sessionId: 'id2',
      agent: 'codex',
      findings: [{ rule: 'aws-access-key', label: 'AWS', confidence: 'alta', masked: 'AKI***BB', occurrences: 1, firstLine: 1 }],
    }),
    resultado({
      sessionId: 'id4',
      // Agente sintetico: nao esta na lista dos que o redact cobre.
      agent: 'outro',
      findings: [{ rule: 'aws-access-key', label: 'AWS', confidence: 'alta', masked: 'AKI***CC', occurrences: 1, firstLine: 1 }],
    }),
    resultado({
      sessionId: 'id3',
      findings: [{ rule: 'assignment', label: 'Segredo', confidence: 'media', masked: 'abc***xyz', occurrences: 1, firstLine: 5 }],
    }),
  ];

  const rows = flattenFindings(results);
  assert.strictEqual(rows.length, 4);

  const porId = Object.fromEntries(rows.map((r) => [r.sessionId, r]));
  assert.strictEqual(porId.id1.redactable, true, 'claude + alta = selecionavel');
  assert.strictEqual(porId.id2.redactable, true, 'codex + alta tambem - o redact cobre os dois');
  assert.strictEqual(porId.id4.redactable, false, 'agente sem redact nunca e selecionavel');
  assert.strictEqual(porId.id3.redactable, false, 'media confianca nunca e selecionavel');
});

test('flattenFindings ordena alta antes de media/baixa', () => {
  const results = [
    resultado({
      sessionId: 'id-media',
      findings: [{ rule: 'assignment', label: 'A', confidence: 'media', masked: 'x', occurrences: 1, firstLine: 1 }],
    }),
    resultado({ sessionId: 'id-alta' }),
  ];

  const rows = flattenFindings(results);
  assert.deepStrictEqual(rows.map((r) => r.confidence), ['alta', 'media']);
});

const OUTRO = {
  sessionId: 'id2',
  agent: 'outro',
  findings: [{ rule: 'aws-access-key', label: 'AWS', confidence: 'alta', masked: 'AKI***BB', occurrences: 1, firstLine: 1 }],
};

test('Tab marca e desmarca so linha redactable', () => {
  const rows = flattenFindings([resultado()]);
  const marcado = press(createState(rows), { tab: true });
  assert.ok(marcado.marked.has(rows[0].key));
  assert.strictEqual(press(marcado, { tab: true }).marked.size, 0);
});

test('Tab marca e avanca, pulando quem nao e selecionavel sem travar', () => {
  const rows = flattenFindings([resultado(), resultado(OUTRO), resultado({ sessionId: 'id3' })]);
  let state = createState(rows);

  state = press(state, { tab: true }); // marca id1 (alta), vai pro id2 (agente sem redact)
  assert.strictEqual(state.index, 1);
  assert.strictEqual(state.marked.size, 1);

  state = press(state, { tab: true }); // tenta marcar id2 (nao entra), avanca pro id3
  assert.strictEqual(state.index, 2);
  assert.strictEqual(state.marked.size, 1, 'agente sem redact nao marcou');
});

test('Enter sem nada marcado pede confirmacao para a linha destacada', () => {
  const rows = flattenFindings([resultado()]);
  const state = press(createState(rows), { return: true });

  assert.strictEqual(state.result, null, 'nao redige na hora');
  assert.deepStrictEqual(state.confirm.keys, [rows[0].key]);
});

test('Enter sobre linha nao redactable, sem nada marcado, nao faz nada', () => {
  const state = press(createState(flattenFindings([resultado({ agent: 'outro' })])), { return: true });

  assert.strictEqual(state.confirm, null);
  assert.strictEqual(state.result, null);
});

test('modal: so S confirma e devolve as chaves certas', () => {
  const rows = flattenFindings([resultado()]);
  const modal = press(createState(rows), { return: true });

  for (const input of ['s', 'S']) {
    assert.deepStrictEqual(press(modal, {}, input).result, { action: 'redact', keys: [rows[0].key] });
  }
  for (const input of ['y', 'x', 'sim', 'ss']) {
    assert.strictEqual(press(modal, {}, input).result, null, `"${input}" nao confirma`);
  }
  assert.strictEqual(press(modal, { tab: true }).confirm, modal.confirm, 'teclas nao vazam pra lista');
});

test('modal: Enter (padrao), N e Esc fecham sem redigir', () => {
  const modal = press(createState(flattenFindings([resultado()])), { return: true });

  for (const state of [press(modal, { return: true }), press(modal, {}, 'n'), press(modal, { escape: true })]) {
    assert.strictEqual(state.confirm, null);
    assert.strictEqual(state.result, null);
  }
});

test('Esc cancela e Ctrl+C encerra, sem redigir', () => {
  const state = createState(flattenFindings([resultado()]));
  assert.strictEqual(press(state, { escape: true }).result.action, 'cancel');

  const modal = press(state, { return: true });
  assert.strictEqual(press(modal, { ctrl: true }, 'c').result.action, 'quit');
});

test('a navegacao nao estoura os limites da lista', () => {
  const rows = flattenFindings([resultado(), resultado({ sessionId: 'id2' })]);
  let state = press(createState(rows), { upArrow: true });
  assert.strictEqual(state.index, 0);

  state = press(state, { end: true });
  state = press(state, { downArrow: true });
  assert.strictEqual(state.index, 1);
});
