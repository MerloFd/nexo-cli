const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { loadPreview, loadMessages, MAX_CHARS, FIRST_WINDOW } = require('../src/preview');

function arquivo(linhas) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexo-preview-'));
  const file = path.join(dir, 'sessao.jsonl');
  fs.writeFileSync(file, linhas.join('\n'), 'utf8');
  return file;
}

function userLine(texto) {
  return JSON.stringify({ type: 'user', message: { role: 'user', content: texto } });
}

function assistantLine(texto) {
  return JSON.stringify({ type: 'assistant', message: { role: 'assistant', content: texto } });
}

test('extrai mensagens de usuario e agente na ordem, com o autor', async () => {
  const file = arquivo([
    JSON.stringify({ cwd: 'C:\\DEV', sessionId: 'x' }),
    userLine('primeira pergunta'),
    assistantLine('primeira resposta'),
  ]);

  assert.deepStrictEqual(await loadMessages(file), [
    { role: 'user', text: 'primeira pergunta' },
    { role: 'agent', text: 'primeira resposta' },
  ]);
});

test('pula ruido automatico (ide_opened_file, caveat) igual ao resto do projeto', async () => {
  const file = arquivo([
    JSON.stringify({ cwd: 'C:\\DEV', sessionId: 'x' }),
    userLine('<ide_opened_file>abriu arquivo</ide_opened_file>'),
    userLine('Caveat: mensagem de sistema'),
    userLine('essa e a mensagem de verdade'),
  ]);

  const linhas = await loadMessages(file);
  assert.strictEqual(linhas.length, 1);
  assert.ok(linhas[0].text.includes('essa e a mensagem de verdade'));
});

test('mostra o FIM da conversa, em ordem, ate o limite de caracteres', async () => {
  const mensagens = Array.from({ length: 200 }, (_, i) => userLine(`mensagem numero ${i} `.repeat(20)));
  const file = arquivo([JSON.stringify({ cwd: 'C:\\DEV', sessionId: 'x' }), ...mensagens]);

  const linhas = await loadMessages(file);
  const total = linhas.map((m) => m.text).join('').length;

  assert.ok(linhas.at(-1).text.startsWith('mensagem numero 199'), 'termina na ultima mensagem');
  assert.ok(linhas.length < mensagens.length, 'nao trouxe a conversa inteira');
  assert.ok(total <= MAX_CHARS + 500, `deveria parar perto do limite, ficou em ${total}`);
  assert.ok(!linhas.some((m) => m.text.startsWith('mensagem numero 0 ')));
});

test('alarga a janela quando o fim do arquivo e so saida de ferramenta', async () => {
  const ferramenta = JSON.stringify({
    type: 'user',
    message: { role: 'user', content: [{ type: 'tool_result', content: 'x'.repeat(FIRST_WINDOW * 2) }] },
  });
  const file = arquivo([userLine('antes da saida grande'), ferramenta]);

  const linhas = await loadMessages(file);
  assert.deepStrictEqual(linhas, [{ role: 'user', text: 'antes da saida grande' }]);
});

test('mantem quebras de linha e indentacao', async () => {
  const file = arquivo([assistantLine('lista:\n\n\n\n- um\n  - dois')]);

  const [mensagem] = await loadMessages(file);
  assert.strictEqual(mensagem.text, 'lista:\n\n- um\n  - dois');
});

test('ignora conversa de subagente e entradas meta', async () => {
  const entrada = (extra, texto) => JSON.stringify({ type: 'user', message: { role: 'user', content: texto }, ...extra });
  const file = arquivo([userLine('real'), entrada({ isSidechain: true }, 'subagente'), entrada({ isMeta: true }, 'meta')]);

  assert.deepStrictEqual((await loadMessages(file)).map((m) => m.text), ['real']);
});

test('conteudo em blocos (array) e suportado, igual ao resumo da lista', async () => {
  const file = arquivo([
    JSON.stringify({ cwd: 'C:\\DEV', sessionId: 'x' }),
    userLine([{ type: 'image' }, { type: 'text', text: 'texto dentro de bloco' }]),
  ]);

  const linhas = await loadMessages(file);
  assert.ok(linhas[0].text.includes('texto dentro de bloco'));
});

test('sessao sem mensagem nenhuma devolve lista vazia, nao null', async () => {
  const file = arquivo([JSON.stringify({ cwd: 'C:\\DEV', sessionId: 'x' })]);
  assert.deepStrictEqual(await loadMessages(file), []);
});

test('arquivo inexistente devolve lista vazia em vez de lancar excecao', async () => {
  assert.deepStrictEqual(await loadMessages('C:\\nao\\existe\\arquivo.jsonl'), []);
});

test('loadPreview atende Claude e Codex; agente desconhecido devolve null', async () => {
  const file = arquivo([JSON.stringify({ cwd: 'C:\\DEV', sessionId: 'x' }), userLine('oi')]);

  for (const agent of ['claude', 'codex']) {
    assert.strictEqual((await loadPreview({ agent, filePath: file })).length, 1);
  }
  assert.strictEqual(await loadPreview({ agent: 'desconhecido', filePath: file }), null);
});

test('le mensagens do rollout do Codex e ignora o contexto injetado', async () => {
  const item = (role, type, text) =>
    JSON.stringify({ type: 'response_item', payload: { type: 'message', role, content: [{ type, text }] } });
  const file = arquivo([
    JSON.stringify({ type: 'session_meta', payload: { id: 'x' } }),
    item('developer', 'input_text', 'instrucoes do sistema'),
    item('user', 'input_text', '<environment_context>cwd</environment_context>'),
    item('user', 'input_text', 'pergunta no codex'),
    item('assistant', 'output_text', 'resposta no codex'),
  ]);

  assert.deepStrictEqual(await loadMessages(file), [
    { role: 'user', text: 'pergunta no codex' },
    { role: 'agent', text: 'resposta no codex' },
  ]);
});

test('claude sem filePath tambem devolve null, nao quebra', async () => {
  assert.strictEqual(await loadPreview({ agent: 'claude', filePath: null }), null);
});
