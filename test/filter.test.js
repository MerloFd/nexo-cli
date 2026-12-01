const test = require('node:test');
const assert = require('node:assert');

const { filterItems, normalize, uniqueAgents } = require('../src/filter');

const SAMPLE = [
  { dir: 'C:\\DEV\\SistemasAntigos', sessionId: 'aaa11111', agent: 'claude', age: 'agora', summary: 'bug no grafico do SO4' },
  { dir: 'C:\\DEV\\YebIN-Internacional', sessionId: 'bbb22222', agent: 'claude', age: '2d atras', branch: 'master', summary: 'traducao no linguas.php' },
  { dir: 'C:\\DEV\\SistemasAtuais\\SO5', sessionId: 'ccc33333', agent: 'codex', age: '5d atras', branch: 'frete-refactor', summary: 'rodar o spec-kit aqui' },
  { dir: 'C:\\DEV', sessionId: 'ddd44444', agent: 'codex', age: '9d atras', summary: 'planilha de ação com acentuação' },
];

test('normalize remove acentos e caixa', () => {
  assert.strictEqual(normalize('Ação PREÇO'), 'acao preco');
});

test('filtro casa por diretorio', () => {
  const result = filterItems(SAMPLE, 'yebin');
  assert.strictEqual(result.length, 1);
  assert.strictEqual(result[0].sessionId, 'bbb22222');
});

test('filtro casa por resumo', () => {
  assert.strictEqual(filterItems(SAMPLE, 'spec-kit')[0].sessionId, 'ccc33333');
});

test('filtro casa por id de sessao', () => {
  assert.strictEqual(filterItems(SAMPLE, 'ccc333')[0].sessionId, 'ccc33333');
});

test('filtro casa por agente, que aparece na tela', () => {
  assert.strictEqual(filterItems(SAMPLE, 'codex').length, 2);
  assert.strictEqual(filterItems(SAMPLE, 'claude').length, 2);
});

test('filtro casa por branch, que aparece na tela', () => {
  const result = filterItems(SAMPLE, 'frete');
  assert.strictEqual(result.length, 1);
  assert.strictEqual(result[0].sessionId, 'ccc33333');
});

test('filtro ignora acentos nos dois lados', () => {
  assert.strictEqual(filterItems(SAMPLE, 'acao').length, 1);
  assert.strictEqual(filterItems(SAMPLE, 'AÇÃO').length, 1);
  assert.strictEqual(filterItems(SAMPLE, 'acentuacao').length, 1);
});

test('varios termos funcionam como E', () => {
  assert.strictEqual(filterItems(SAMPLE, 'so4 grafico').length, 1);
  assert.strictEqual(filterItems(SAMPLE, 'so4 traducao').length, 0);
});

test('filtro vazio devolve tudo', () => {
  assert.strictEqual(filterItems(SAMPLE, '').length, 4);
  assert.strictEqual(filterItems(SAMPLE, '   ').length, 4);
});

test('uniqueAgents preserva a ordem de aparicao, sem repetir', () => {
  assert.deepStrictEqual(uniqueAgents([...SAMPLE, SAMPLE[0]]), ['claude', 'codex']);
});
