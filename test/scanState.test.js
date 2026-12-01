const test = require('node:test');
const assert = require('node:assert');

const { flattenFindings, createState, reduce, finishRedaction } = require('../src/ui/scanState');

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

test('flattenFindings marca redactable alta e media em agente com redact', () => {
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

  results.push(
    resultado({
      sessionId: 'id5',
      findings: [{ rule: 'high-entropy', label: 'E', confidence: 'baixa', masked: 'e', occurrences: 1, firstLine: 1 }],
    })
  );

  const rows = flattenFindings(results);
  assert.strictEqual(rows.length, 5);

  const porId = Object.fromEntries(rows.map((r) => [r.sessionId, r]));
  assert.strictEqual(porId.id1.redactable, true, 'claude + alta = selecionavel');
  assert.strictEqual(porId.id2.redactable, true, 'codex + alta tambem - o redact cobre os dois');
  assert.strictEqual(porId.id4.redactable, false, 'agente sem redact nunca e selecionavel');
  assert.strictEqual(porId.id3.redactable, true, 'media pode ser marcada na tela');
  assert.strictEqual(porId.id5.redactable, false, 'baixa nunca e selecionavel');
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

test('Enter sobre linha nao redactable explica o motivo', () => {
  const state = press(createState(flattenFindings([resultado({ agent: 'outro' })])), { return: true });

  assert.strictEqual(state.confirm, null);
  assert.strictEqual(state.notice, 'agent');
  assert.strictEqual(press(state, { downArrow: true }).notice, null);
});

test('sessao mexida agora nao e marcada e o motivo aparece', () => {
  const state = createState(flattenFindings([resultado({ mtime: Date.now() })]));

  for (const tecla of [{ tab: true }, { return: true }]) {
    const depois = press(state, tecla);
    assert.strictEqual(depois.notice, 'recent');
    assert.strictEqual(depois.marked.size, 0);
    assert.strictEqual(depois.confirm, null);
  }
});

test('modal: Y ou S confirma e pede a redacao das chaves certas', () => {
  const rows = flattenFindings([resultado()]);
  const modal = press(createState(rows), { return: true });

  for (const input of ['y', 'Y', 's', 'S']) {
    assert.deepStrictEqual(press(modal, {}, input).request, { keys: [rows[0].key] });
  }
  for (const input of ['x', 'sim', 'yy']) {
    assert.strictEqual(press(modal, {}, input).request, null, `"${input}" nao confirma`);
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

const pedido = () => {
  const rows = flattenFindings([resultado(), resultado({ sessionId: 'id2' })]);
  return press(press(createState(rows), { return: true }), {}, 'y');
};

test('depois de redigir, o achado sai da lista e a tela continua aberta', () => {
  const state = pedido();
  assert.strictEqual(press(state, { escape: true }), state, 'teclas esperam a redacao terminar');

  const feito = finishRedaction(state, {
    feitas: [{ result: state.rows[0], outcome: { changed: 1 } }],
    puladas: [],
  });
  assert.deepStrictEqual(feito.rows.map((r) => r.sessionId), ['id2']);
  assert.strictEqual(feito.result, null);

  const fechado = press(feito, { return: true });
  assert.strictEqual(fechado.report, null);
  assert.strictEqual(press(fechado, { escape: true }).result.redaction.feitas.length, 1);
});

test('o que falhou ou sobrou continua na lista', () => {
  const state = pedido();
  const alvo = state.rows[0];

  for (const outcome of [{ changed: 0, error: 'x' }, { changed: 0, remaining: [`${alvo.rule}|${alvo.masked}`] }]) {
    const feito = finishRedaction(state, { feitas: [{ result: alvo, outcome }], puladas: [] });
    assert.strictEqual(feito.rows.length, 2);
  }
});

test('a navegacao nao estoura os limites da lista', () => {
  const rows = flattenFindings([resultado(), resultado({ sessionId: 'id2' })]);
  let state = press(createState(rows), { upArrow: true });
  assert.strictEqual(state.index, 0);

  state = press(state, { end: true });
  state = press(state, { downArrow: true });
  assert.strictEqual(state.index, 1);
});
