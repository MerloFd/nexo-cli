const test = require('node:test');
const assert = require('node:assert');
const { stripVTControlCharacters: strip } = require('util');

const format = async (texto, largura = 40) => (await import('../src/ui/markdown.mjs')).formatMarkdown(texto, largura);
const plain = async (texto, largura) => (await format(texto, largura)).map(strip);

test('marcas de negrito, italico, codigo e link somem do texto', async () => {
  const linhas = await plain('um **forte**, um *leve*, um `npm test` e um [link](http://x.dev)');

  assert.strictEqual(linhas.join(' '), 'um forte, um leve, um npm test e um link');
});

test('o estilo e aplicado, nao so removido', async () => {
  const [linha] = await format('**forte** e `codigo`');

  assert.ok(linha.includes('\x1b[1mforte\x1b[22m'));
  assert.ok(linha.includes('\x1b[38;2;224;175;104mcodigo'));
});

test('asteriscos dentro de codigo e identificadores ficam como estao', async () => {
  const linhas = await plain('`a ** b` com nome_do_arquivo e 2 * 3 * 4');

  assert.strictEqual(linhas.join(' '), 'a ** b com nome_do_arquivo e 2 * 3 * 4');
});

test('titulos, listas e citacoes', async () => {
  const linhas = await plain('## Titulo\n- um\n  * dois\n1. tres\n> citado');

  assert.deepStrictEqual(linhas, ['Titulo', '• um', '  • dois', '1. tres', '▏ citado']);
});

test('item de lista longo alinha a continuacao pelo texto', async () => {
  const linhas = await plain('- palavra palavra palavra palavra', 18);

  assert.ok(linhas.length > 1);
  assert.ok(linhas.slice(1).every((l) => l.startsWith('  ') && !l.includes('•')));
});

test('bloco de codigo preserva indentacao e nao formata o conteudo', async () => {
  const linhas = await plain('```js\nif (a) {\n    b **= 2;\n}\n```\nfim');

  assert.deepStrictEqual(linhas, ['▏ if (a) {', '▏     b **= 2;', '▏ }', 'fim']);
});

test('tabela que cabe sai alinhada e sem a linha separadora', async () => {
  const linhas = await plain('| nome | n |\n|---|---|\n| abacaxi | 1 |');

  assert.deepStrictEqual(linhas, ['nome    │ n', 'abacaxi │ 1']);
});

test('nenhuma linha passa da largura', async () => {
  const texto = `# ${'titulo '.repeat(10)}\n| a | b |\n|-|-|\n| ${'x'.repeat(60)} | y |\n\`\`\`\n${'z'.repeat(80)}\n\`\`\``;
  const linhas = await plain(texto, 24);

  assert.ok(linhas.every((l) => l.length <= 24), linhas.join('\n'));
});

test('sequencias de controle vindas da sessao nao chegam ao terminal', async () => {
  const linhas = await format('antes \x1b[2J\x1b]0;titulo\x07 depois');

  assert.ok(!linhas.join('').includes('\x1b'));
  assert.ok(!linhas.join('').includes('\x07'));
});
