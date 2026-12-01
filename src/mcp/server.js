// Servidor MCP minimo em stdio (JSON-RPC, uma mensagem por linha). O stdout e
// exclusivo do protocolo: nada mais pode ser escrito nele.
const readline = require('readline');
const { callTool, definitions } = require('./tools');
const { version } = require('../../package.json');

const PROTOCOL = '2025-06-18';

async function handle(message, options) {
  const { id, method, params = {} } = message;
  // Notificacao nao tem id e nao recebe resposta.
  if (id === undefined || id === null) return null;

  const reply = (result) => ({ jsonrpc: '2.0', id, result });

  if (method === 'initialize') {
    return reply({
      protocolVersion: params.protocolVersion || PROTOCOL,
      capabilities: { tools: {} },
      serverInfo: { name: 'nexo', version },
    });
  }
  if (method === 'ping') return reply({});
  if (method === 'tools/list') return reply({ tools: definitions() });
  if (method === 'tools/call') {
    try {
      const result = await callTool(params.name, params.arguments, options);
      return reply({ content: [{ type: 'text', text: JSON.stringify(result) }] });
    } catch (err) {
      return reply({ content: [{ type: 'text', text: err.message }], isError: true });
    }
  }

  return { jsonrpc: '2.0', id, error: { code: -32601, message: `method not found: ${method}` } };
}

async function serve({ input = process.stdin, output = process.stdout, ...options } = {}) {
  const lines = readline.createInterface({ input, crlfDelay: Infinity });

  for await (const line of lines) {
    if (!line.trim()) continue;

    let response;
    try {
      response = await handle(JSON.parse(line), options);
    } catch {
      response = { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'parse error' } };
    }
    if (response) output.write(`${JSON.stringify(response)}\n`);
  }
}

module.exports = { handle, serve };
