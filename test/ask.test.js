const test = require('node:test');
const assert = require('node:assert');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');
const path = require('path');
const { stripVTControlCharacters: strip } = require('util');

const agents = require('../src/ask/agents');
const { createState, reduce, agentEvent } = require('../src/ui/askState');

const press = (state, key = {}, input = '') => reduce(state, { input, key });
const type = (state, texto) => [...texto].reduce((s, c) => press(s, {}, c), state);
const asked = (texto = 'onde parei?') => press(type(createState({ agents: ['claude', 'codex'] }), texto), { return: true });
const valorDe = (args, flag) => args[args.indexOf(flag) + 1];

// ---------- como o agente e chamado ----------

test('claude roda sem ferramentas embutidas, sem configuracao do usuario e sem salvar sessao', () => {
  const args = agents.claudeArgs({});

  assert.strictEqual(valorDe(args, '--tools'), '');
  assert.strictEqual(valorDe(args, '--allowedTools'), 'mcp__nexo');
  assert.strictEqual(valorDe(args, '--setting-sources'), '');
  assert.strictEqual(valorDe(args, '--permission-mode'), 'dontAsk');
  for (const flag of ['--no-session-persistence', '--strict-mcp-config', '--disable-slash-commands']) {
    assert.ok(args.includes(flag), flag);
  }
  assert.ok(!args.some((a) => /bypass|dangerously/i.test(a)));

  const mcp = JSON.parse(valorDe(args, '--mcp-config')).mcpServers.nexo;
  assert.deepStrictEqual(mcp.args.slice(-1), ['mcp']);
});

test('o modelo pode ser trocado por variavel de ambiente', () => {
  assert.strictEqual(valorDe(agents.claudeArgs({}), '--model'), 'sonnet');
  assert.strictEqual(valorDe(agents.claudeArgs({ NEXO_ASK_MODEL: 'haiku' }), '--model'), 'haiku');
});

test('codex roda em sandbox somente leitura e sem persistir', () => {
  const args = agents.codexArgs({});

  assert.strictEqual(valorDe(args, '--sandbox'), 'read-only');
  assert.ok(args.includes('--ephemeral'));
});

test('eventos do claude viram eventos da tela', () => {
  const delta = { type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'oi' } } };
  const tool = { type: 'assistant', message: { content: [{ type: 'tool_use', name: 'mcp__nexo__read_session' }] } };

  assert.deepStrictEqual(agents.parseClaude(delta), [{ type: 'delta', text: 'oi' }]);
  assert.deepStrictEqual(agents.parseClaude(tool), [{ type: 'tool', name: 'read_session' }]);
  assert.deepStrictEqual(agents.parseClaude({ type: 'result', result: 'fim' }), [{ type: 'done', text: 'fim' }]);
  assert.strictEqual(agents.parseClaude({ type: 'result', is_error: true, result: 'sem login' })[0].type, 'error');
  assert.deepStrictEqual(agents.parseClaude({ type: 'system' }), []);
});

test('eventos do codex viram eventos da tela', () => {
  const mensagem = { type: 'item.completed', item: { type: 'agent_message', text: 'resposta' } };

  assert.deepStrictEqual(agents.parseCodex(mensagem).at(-1), { type: 'delta', text: 'resposta' });
  assert.strictEqual(agents.parseCodex({ type: 'turn.completed' })[0].type, 'done');
  assert.strictEqual(agents.parseCodex({ type: 'turn.failed', error: { message: 'x' } })[0].text, 'x');
});

test('no Windows, o shim .cmd do npm e trocado pelo alvo dele', () => {
  const shim = path.join('npm', 'codex.cmd');
  const found = agents.resolveCommand('codex', { platform: 'win32', find: () => [shim], exists: () => true });

  assert.strictEqual(found.command, process.execPath);
  assert.ok(found.prefix[0].endsWith('codex.js'));
  assert.strictEqual(agents.resolveCommand('codex', { platform: 'win32', find: () => [shim], exists: () => false }), null);
  assert.strictEqual(agents.resolveCommand('claude', { find: () => [] }), null);
});

function fakeProcess() {
  const child = Object.assign(new EventEmitter(), {
    stdin: new PassThrough(),
    stdout: new PassThrough(),
    stderr: new PassThrough(),
    killed: false,
    kill() {
      this.killed = true;
    },
  });
  return child;
}

const esperar = () => new Promise((resolve) => setTimeout(resolve, 20));
const iniciar = (events) => {
  const child = fakeProcess();
  const cancel = agents.run('claude', 'pergunta', (e) => events.push(e), {
    spawnProcess: () => child,
    resolve: () => ({ command: 'claude', prefix: [] }),
  });
  return { child, cancel };
};

test('run manda a pergunta no stdin e encerra uma unica vez', async () => {
  const events = [];
  const { child } = iniciar(events);
  let enviado = '';
  child.stdin.on('data', (c) => (enviado += c));

  child.stdout.write(`lixo\n${JSON.stringify({ type: 'result', result: 'ok' })}\n`);
  await esperar();
  child.emit('close', 0);

  assert.strictEqual(enviado, 'pergunta');
  assert.deepStrictEqual(events, [{ type: 'done', text: 'ok' }]);
});

test('saida com erro mostra o stderr', async () => {
  const events = [];
  const { child } = iniciar(events);

  child.stderr.write('nao autenticado');
  await esperar();
  child.emit('close', 1);

  assert.deepStrictEqual(events, [{ type: 'error', text: 'nao autenticado' }]);
});

test('interromper mata o processo e silencia o resto', () => {
  const events = [];
  const { child, cancel } = iniciar(events);

  cancel();
  child.emit('close', 1);

  assert.strictEqual(child.killed, true);
  assert.deepStrictEqual(events, []);
});

// ---------- estado da conversa ----------

test('enter envia a pergunta e abre a resposta vazia', () => {
  const state = asked();

  assert.strictEqual(state.request.agent, 'claude');
  assert.strictEqual(state.request.prompt, 'onde parei?');
  assert.deepStrictEqual(state.messages.map((m) => m.role), ['user', 'agent']);
  assert.strictEqual(state.input, '');
});

test('pergunta vazia, sem agente ou com outra em andamento nao envia', () => {
  assert.strictEqual(press(createState({ agents: ['claude'] }), { return: true }).request, null);
  assert.strictEqual(press(type(createState({ agents: [] }), 'oi'), { return: true }).request, null);
  assert.strictEqual(press(type(asked(), 'outra'), { return: true }).turn, 1);
});

test('a resposta chega em pedacos e a proxima pergunta leva o historico', () => {
  let state = asked();
  state = agentEvent(state, 1, { type: 'tool', name: 'read_session' });
  assert.strictEqual(state.status, 'read_session');

  state = agentEvent(state, 1, { type: 'delta', text: 'Voce ' });
  state = agentEvent(state, 1, { type: 'delta', text: 'parou aqui.' });
  state = agentEvent(state, 1, { type: 'done', text: '' });
  assert.strictEqual(state.request, null);
  assert.strictEqual(state.messages.at(-1).text, 'Voce parou aqui.');

  state = press(type(state, 'e antes?'), { return: true });
  assert.ok(state.request.prompt.includes('Assistant: Voce parou aqui.'));
  assert.ok(state.request.prompt.endsWith('New question: e antes?'));
});

test('esc interrompe a pergunta antes de sair, e evento atrasado e ignorado', () => {
  const parada = press(asked(), { escape: true });

  assert.strictEqual(parada.request, null);
  assert.strictEqual(parada.result, null);
  assert.strictEqual(agentEvent(parada, 1, { type: 'delta', text: 'tarde' }), parada);
  assert.strictEqual(press(parada, { escape: true }).result.action, 'cancel');
  assert.strictEqual(press(asked(), { ctrl: true }, 'c').result.action, 'quit');
});

test('tab troca de agente so quando parado; texto colado vira uma linha', () => {
  const state = createState({ agents: ['claude', 'codex'] });

  assert.strictEqual(press(state, { tab: true }).agent, 'codex');
  assert.strictEqual(press(asked(), { tab: true }).agent, 'claude');
  assert.strictEqual(press(state, {}, 'linha um\nlinha dois').input, 'linha um linha dois');
});

// ---------- tela ----------

test('a tela mostra a resposta formatada e encerra o agente ao sair', async () => {
  const { render } = await import('ink');
  const { createElement } = await import('react');
  const { AskApp } = await import('../src/ui/ask.mjs');

  const stdout = Object.assign(new EventEmitter(), { columns: 100, rows: 24, isTTY: true, last: '' });
  stdout.write = (texto) => {
    if (strip(texto).trim()) stdout.last = texto;
    return true;
  };
  const stdin = Object.assign(new PassThrough(), { isTTY: true, setRawMode() {}, ref() {}, unref() {} });
  const screen = () => strip(stdout.last).replace(/\n+$/, '');
  const wait = () => new Promise((resolve) => setTimeout(resolve, 200));

  const chamadas = [];
  let cancelados = 0;
  const run = (agent, prompt, onEvent) => {
    chamadas.push({ agent, prompt, onEvent });
    return () => cancelados++;
  };
  const app = render(createElement(AskApp, { agents: ['claude'], run, onResult() {} }), {
    stdout,
    stdin,
    debug: true,
    patchConsole: false,
    exitOnCtrlC: false,
  });

  try {
    await wait();
    assert.ok(screen().includes('Ask about your sessions'));

    stdin.write('onde parei?');
    await wait();
    stdin.write('\r');
    await wait();
    assert.strictEqual(chamadas.length, 1);
    assert.ok(screen().includes('Thinking'));

    chamadas[0].onEvent({ type: 'delta', text: 'No **checkout**.' });
    await wait();
    assert.ok(screen().includes('No checkout.'));
    assert.ok(screen().split('\n').length < 24);

    stdin.write('\x1b');
    await wait();
    assert.strictEqual(cancelados, 1);
    assert.ok(screen().includes('Stopped.'));
  } finally {
    app.unmount();
  }
});
