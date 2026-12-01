const fs = require('fs');

const MAX_CHARS = 8000;
const FIRST_WINDOW = 256 * 1024;
const MAX_WINDOW = 16 * 1024 * 1024;

function extractText(content) {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    const block = content.find((b) => b && b.type === 'text' && typeof b.text === 'string');
    if (block) return block.text;
  }
  return '';
}

function isNoise(text) {
  const trimmed = text.trim();
  if (!trimmed) return true;
  return (
    trimmed.startsWith('<') ||
    trimmed.startsWith('Caveat:') ||
    trimmed.startsWith('This session is being continued') ||
    trimmed.startsWith('Base directory for this skill:') ||
    trimmed.startsWith('# AGENTS.md')
  );
}

// Claude: uma entrada por mensagem, com o papel em message.role.
function fromClaude(entry) {
  const role = entry.message && entry.message.role;
  // Sidechain e meta sao conversa de subagente e injecao do proprio Claude Code.
  if (entry.type !== role || entry.isSidechain || entry.isMeta) return null;
  return { role, texto: extractText(entry.message.content) };
}

// Codex: response_item do tipo message, com blocos input_text e output_text.
function fromCodex(entry) {
  const payload = entry.type === 'response_item' ? entry.payload : null;
  if (!payload || payload.type !== 'message' || !Array.isArray(payload.content)) return null;
  const texto = payload.content
    .filter((b) => b && (b.type === 'input_text' || b.type === 'output_text') && typeof b.text === 'string')
    .map((b) => b.text)
    .join('\n');
  return { role: payload.role, texto };
}

function toMessage(line) {
  if (!line.includes('"role":"user"') && !line.includes('"role":"assistant"')) return null;

  let entry;
  try {
    entry = JSON.parse(line);
  } catch {
    return null;
  }
  if (!entry) return null;

  const found = fromClaude(entry) || fromCodex(entry);
  if (!found || (found.role !== 'user' && found.role !== 'assistant')) return null;

  const { role, texto } = found;
  if (!texto || (role === 'user' && isNoise(texto))) return null;

  // Quebras e indentacao ficam: o Markdown da tela depende delas.
  const limpo = texto
    .replace(/\r/g, '')
    .replace(/^\s*\n|\s+$/g, '')
    .replace(/\n(?:[^\S\n]*\n)+/g, '\n\n');

  return limpo ? { role: role === 'user' ? 'user' : 'agent', text: limpo } : null;
}

// Do fim para o comeco, ate juntar caracteres suficientes.
function lastMessages(linhas, maxChars) {
  const messages = [];
  let total = 0;

  for (let i = linhas.length - 1; i >= 0 && total < maxChars; i--) {
    const message = toMessage(linhas[i]);
    if (!message) continue;
    messages.push(message);
    total += message.text.length;
  }

  return { messages: messages.reverse(), full: total >= maxChars };
}

// Quem retoma uma sessao quer saber onde parou, entao a leitura e do FIM do
// arquivo. A janela cresce so quando o rabo e quase todo saida de ferramenta,
// para uma sessao de 100MB nao custar 100MB de leitura.
async function loadMessages(filePath, maxChars = MAX_CHARS) {
  let handle;

  try {
    handle = await fs.promises.open(filePath, 'r');
    const { size } = await handle.stat();

    for (let janela = FIRST_WINDOW; ; janela *= 4) {
      const length = Math.min(janela, size);
      const buffer = Buffer.alloc(length);
      const { bytesRead } = await handle.read(buffer, 0, length, size - length);
      const linhas = buffer.toString('utf8', 0, bytesRead).split('\n');
      // A primeira linha de uma janela parcial quase sempre vem cortada.
      if (length < size) linhas.shift();

      const { messages, full } = lastMessages(linhas, maxChars);
      if (full || length === size || janela >= MAX_WINDOW) return messages;
    }
  } catch {
    return [];
  } finally {
    if (handle) await handle.close();
  }
}

const COM_PREVIA = new Set(['claude', 'codex']);

// null = agente sem previa disponivel (mostra aviso, nao erro).
async function loadPreview(session) {
  if (COM_PREVIA.has(session.agent) && session.filePath) return loadMessages(session.filePath);
  return null;
}

module.exports = { loadPreview, loadMessages, toMessage, MAX_CHARS, FIRST_WINDOW };
