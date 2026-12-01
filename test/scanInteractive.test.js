const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { applyRedaction } = require('../src/scan/interactive');
const { flattenFindings } = require('../src/ui/scanState');
const { mask } = require('../src/scan');

const repetir = (letra, n) => letra.repeat(n);
const FAKE_AWS = `AK${'IA'}${repetir('Q', 16)}`;
const FAKE_AWS_2 = `AK${'IA'}${repetir('W', 16)}`;

function arquivo(conteudo, { antigo = true } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexo-scan-interactive-'));
  const file = path.join(dir, 'sessao.jsonl');
  fs.writeFileSync(file, conteudo, 'utf8');
  if (antigo) {
    const antes = new Date(Date.now() - 3600000);
    fs.utimesSync(file, antes, antes);
  }
  return file;
}

test('applyRedaction redige so o achado selecionado, deixando o resto do arquivo', () => {
  const file = arquivo(
    JSON.stringify({ type: 'user', message: { role: 'user', content: `chave 1: ${FAKE_AWS} e chave 2: ${FAKE_AWS_2}` } })
  );

  const results = [
    {
      sessionId: 'id1',
      agent: 'claude',
      dir: 'C:\\DEV',
      title: 'BUG',
      filePath: file,
      mtime: Date.now() - 3600000,
      findings: [
        { rule: 'aws-access-key', label: 'AWS', confidence: 'alta', masked: mask(FAKE_AWS), occurrences: 1, firstLine: 1 },
        { rule: 'aws-access-key', label: 'AWS', confidence: 'alta', masked: mask(FAKE_AWS_2), occurrences: 1, firstLine: 1 },
      ],
    },
  ];

  const rows = flattenFindings(results);
  const alvo = rows.find((r) => r.masked === mask(FAKE_AWS));

  const { feitas, puladas } = applyRedaction(rows, [alvo.key]);

  assert.strictEqual(puladas.length, 0);
  assert.strictEqual(feitas.length, 1);
  assert.strictEqual(feitas[0].outcome.changed, 1);

  const depois = fs.readFileSync(file, 'utf8');
  assert.ok(!depois.includes(FAKE_AWS), 'o selecionado sumiu');
  assert.ok(depois.includes(FAKE_AWS_2), 'o outro achado da mesma sessao continua intacto');
});

test('applyRedaction pula sessao possivelmente ativa (mexida ha pouco)', () => {
  const file = arquivo(JSON.stringify({ type: 'user', message: { role: 'user', content: `chave: ${FAKE_AWS}` } }));

  const results = [
    {
      sessionId: 'id1',
      agent: 'claude',
      dir: 'C:\\DEV',
      title: 'BUG',
      filePath: file,
      mtime: Date.now(), // "agora" - dentro da janela de possivelmente ativa
      findings: [{ rule: 'aws-access-key', label: 'AWS', confidence: 'alta', masked: mask(FAKE_AWS), occurrences: 1, firstLine: 1 }],
    },
  ];

  const rows = flattenFindings(results);
  const { feitas, puladas } = applyRedaction(rows, [rows[0].key]);

  assert.strictEqual(feitas.length, 0, 'nao mexeu no arquivo');
  assert.strictEqual(puladas.length, 1);
  assert.ok(fs.readFileSync(file, 'utf8').includes(FAKE_AWS), 'valor original continua no arquivo');
});

test('applyRedaction recusa sessao que voltou a ser escrita depois do scan', () => {
  const file = arquivo(JSON.stringify({ content: FAKE_AWS }), { antigo: false });
  const rows = flattenFindings([
    {
      sessionId: 'id1',
      agent: 'claude',
      filePath: file,
      mtime: Date.now() - 3600000,
      findings: [{ rule: 'aws-access-key', label: 'AWS', confidence: 'alta', masked: mask(FAKE_AWS) }],
    },
  ]);

  assert.strictEqual(applyRedaction(rows, [rows[0].key]).puladas.length, 1);
  assert.ok(fs.readFileSync(file, 'utf8').includes(FAKE_AWS));
});

test('applyRedaction agrupa duas selecoes do mesmo arquivo numa unica reescrita', () => {
  const file = arquivo(
    JSON.stringify({ type: 'user', message: { role: 'user', content: `chave 1: ${FAKE_AWS} e chave 2: ${FAKE_AWS_2}` } })
  );

  const results = [
    {
      sessionId: 'id1',
      agent: 'claude',
      dir: 'C:\\DEV',
      title: 'BUG',
      filePath: file,
      mtime: Date.now() - 3600000,
      findings: [
        { rule: 'aws-access-key', label: 'AWS', confidence: 'alta', masked: mask(FAKE_AWS), occurrences: 1, firstLine: 1 },
        { rule: 'aws-access-key', label: 'AWS', confidence: 'alta', masked: mask(FAKE_AWS_2), occurrences: 1, firstLine: 1 },
      ],
    },
  ];

  const rows = flattenFindings(results);
  const { feitas } = applyRedaction(rows, rows.map((r) => r.key));

  assert.strictEqual(feitas.length, 1, 'um arquivo so, uma entrada no relatorio');
  assert.strictEqual(feitas[0].outcome.changed, 2, 'as duas trocas contam');

  const depois = fs.readFileSync(file, 'utf8');
  assert.ok(!depois.includes(FAKE_AWS) && !depois.includes(FAKE_AWS_2));
});

// Regressao: o agrupamento era por filePath, e uma sessao do Codex sem rollout
// tem filePath null. Duas dessas caiam no mesmo grupo (chave null) e a segunda
// era descartada em silencio - o usuario marcava duas e so uma era limpa, sem
// nada no relatorio. A unidade de redact e a SESSAO, nao o arquivo.
test('duas sessoes sem filePath nao colapsam no mesmo grupo', () => {
  const sessao = (id, masked) => ({
    sessionId: id,
    agent: 'codex',
    dir: 'C:\DEV',
    title: `S${id}`,
    filePath: null,
    dbPath: path.join(os.tmpdir(), 'nexo-nao-existe.sqlite'),
    mtime: Date.now() - 3600000,
    findings: [
      { rule: 'aws-access-key', label: 'AWS', confidence: 'alta', masked, occurrences: 1, firstLine: 0 },
    ],
  });

  const rows = flattenFindings([sessao('id1', 'AKI***AA'), sessao('id2', 'AKI***BB')]);
  const { feitas } = applyRedaction(rows, rows.map((r) => r.key));

  assert.strictEqual(feitas.length, 2, 'as duas sessoes sao processadas');
  assert.deepStrictEqual(feitas.map((e) => e.result.sessionId).sort(), ['id1', 'id2']);
});
