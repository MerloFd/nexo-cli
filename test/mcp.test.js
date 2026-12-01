const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { PassThrough } = require('stream');

const { callTool, definitions } = require('../src/mcp/tools');
const { handle, serve } = require('../src/mcp/server');

// Montada em tempo de execucao para nenhum scanner casar com o codigo-fonte.
const FAKE_AWS = `AK${'IA'}${'Q'.repeat(16)}`;

function fixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexo-mcp-'));
  const sessao = (id, title, mtime, mensagens) => {
    const filePath = path.join(dir, `${id}.jsonl`);
    const linhas = mensagens.map(([role, content]) => JSON.stringify({ type: role, message: { role, content } }));
    fs.writeFileSync(filePath, linhas.join('\n'), 'utf8');
    return { agent: 'claude', sessionId: id, dir, title, summary: title, mtime, filePath };
  };

  const lista = [
    sessao('aaaa1111', 'Checkout da loja', 2000, [
      ['user', 'precisamos configurar o Supabase'],
      ['assistant', `use a chave ${FAKE_AWS} no ambiente`],
    ]),
    sessao('bbbb2222', `Deploy com ${FAKE_AWS}`, 1000, [['user', 'subir para producao']]),
  ];
  return { load: async () => lista };
}

const semSegredo = (valor) => assert.ok(!JSON.stringify(valor).includes(FAKE_AWS), 'credencial vazou');

test('todas as ferramentas sao declaradas como somente leitura', () => {
  const lista = definitions();

  assert.deepStrictEqual(lista.map((d) => d.name), ['list_sessions', 'search_sessions', 'read_session']);
  assert.ok(lista.every((d) => d.annotations.readOnlyHint));
});

test('list_sessions mascara credencial no titulo e respeita o limite', async () => {
  const resultado = await callTool('list_sessions', { limit: 5 }, fixture());

  assert.strictEqual(resultado.total, 2);
  assert.strictEqual(resultado.sessions[1].title, 'Deploy com [REDACTED]');
  semSegredo(resultado);
  assert.strictEqual((await callTool('list_sessions', { limit: 1 }, fixture())).sessions.length, 1);
});

test('search_sessions procura no texto da conversa, sem acento nem caixa', async () => {
  const { results } = await callTool('search_sessions', { query: 'SUPABASE configurar' }, fixture());

  assert.deepStrictEqual(results.map((r) => r.id), ['aaaa1111']);
  assert.ok(results[0].matches[0].text.includes('Supabase'));
});

test('o trecho encontrado tambem sai mascarado', async () => {
  const resultado = await callTool('search_sessions', { query: 'chave ambiente' }, fixture());

  assert.ok(resultado.results[0].matches[0].text.includes('[REDACTED]'));
  semSegredo(resultado);
});

test('read_session aceita prefixo e mascara a conversa', async () => {
  const resultado = await callTool('read_session', { id: 'aaaa' }, fixture());

  assert.deepStrictEqual(resultado.messages.map((m) => m.role), ['user', 'agent']);
  semSegredo(resultado);
});

test('read_session recusa id desconhecido, vazio ou ambiguo', async () => {
  await assert.rejects(callTool('read_session', { id: 'zzzz' }, fixture()), /not found/);
  await assert.rejects(callTool('read_session', { id: '' }, fixture()), /not found/);
});

test('nao existe ferramenta alem das tres', async () => {
  await assert.rejects(callTool('delete_session', {}, fixture()), /unknown tool/);
});

test('protocolo: initialize, lista, chamada e erro', async () => {
  const pedir = (method, params, id = 1) => handle({ jsonrpc: '2.0', id, method, params }, fixture());

  const inicio = await pedir('initialize', { protocolVersion: '2025-03-26' });
  assert.strictEqual(inicio.result.protocolVersion, '2025-03-26');
  assert.strictEqual(inicio.result.serverInfo.name, 'nexo');
  assert.strictEqual((await pedir('tools/list')).result.tools.length, 3);

  const chamada = await pedir('tools/call', { name: 'list_sessions', arguments: {} });
  assert.strictEqual(JSON.parse(chamada.result.content[0].text).total, 2);

  const falha = await pedir('tools/call', { name: 'read_session', arguments: { id: 'zzzz' } });
  assert.strictEqual(falha.result.isError, true);
  assert.strictEqual((await pedir('resources/list')).error.code, -32601);
  assert.strictEqual(await handle({ jsonrpc: '2.0', method: 'notifications/initialized' }), null);
});

test('serve responde uma linha de JSON por pedido', async () => {
  const input = new PassThrough();
  const output = new PassThrough();
  let saida = '';
  output.on('data', (chunk) => (saida += chunk));

  input.end('{"jsonrpc":"2.0","id":7,"method":"ping"}\nisto nao e json\n');
  await serve({ input, output });

  const respostas = saida.trim().split('\n').map((l) => JSON.parse(l));
  assert.deepStrictEqual(respostas[0], { jsonrpc: '2.0', id: 7, result: {} });
  assert.strictEqual(respostas[1].error.code, -32700);
});
