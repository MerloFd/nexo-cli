// Estado puro da tela "nexo ask". Quem roda o agente e a tela.
const HISTORY_CHARS = 12000;

function createState({ agents = [], messages = [] } = {}) {
  return {
    agents,
    agent: agents[0] || null,
    messages,
    input: '',
    // Linhas contadas a partir do fim: zero mostra o mais recente.
    scroll: 0,
    turn: 0,
    request: null,
    status: null,
    result: null,
  };
}

// Cada pergunta roda o agente do zero, entao a conversa anterior vai no texto.
function buildPrompt(messages, question) {
  const anterior = messages
    .filter((m) => (m.role === 'user' || m.role === 'agent') && m.text)
    .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.text}`)
    .join('\n\n')
    .slice(-HISTORY_CHARS);

  return anterior ? `Conversation so far:\n${anterior}\n\nNew question: ${question}` : question;
}

function send(state) {
  const question = state.input.trim();
  if (state.request || !question || !state.agent) return state;
  const turn = state.turn + 1;

  return {
    ...state,
    turn,
    input: '',
    scroll: 0,
    status: null,
    messages: [...state.messages, { role: 'user', text: question }, { role: 'agent', agent: state.agent, text: '' }],
    request: { id: turn, agent: state.agent, prompt: buildPrompt(state.messages, question) },
  };
}

const patchLast = (messages, patch) => [...messages.slice(0, -1), { ...messages.at(-1), ...patch }];

function agentEvent(state, id, event) {
  // Evento de uma pergunta ja interrompida nao entra na tela.
  if (state.request?.id !== id) return state;
  const atual = state.messages.at(-1).text;
  const fim = { ...state, request: null, status: null };

  if (event.type === 'delta') {
    return { ...state, status: null, messages: patchLast(state.messages, { text: atual + event.text }) };
  }
  if (event.type === 'break') {
    return atual ? { ...state, messages: patchLast(state.messages, { text: `${atual.trimEnd()}\n\n` }) } : state;
  }
  if (event.type === 'tool') return { ...state, status: event.name };
  if (event.type === 'done') {
    return { ...fim, messages: patchLast(state.messages, { text: atual.trim() || event.text || '(no answer)' }) };
  }
  if (event.type === 'error') {
    return { ...fim, messages: [...state.messages, { role: 'error', text: event.text }] };
  }
  return state;
}

function stop(state) {
  const messages = [...state.messages, { role: 'error', text: 'Stopped.' }];
  return { ...state, request: null, status: null, messages };
}

const clamp = (valor, max) => Math.min(Math.max(0, valor), Math.max(0, max));

function reduce(state, { input = '', key = {} }, { page = 10, max = 0 } = {}) {
  if (state.result) return state;
  const rolar = (delta) => ({ ...state, scroll: clamp(Math.min(state.scroll, max) + delta, max) });

  if (key.ctrl && (input === 'c' || input === 'd')) return { ...state, result: { action: 'quit' } };
  if (key.escape) return state.request ? stop(state) : { ...state, result: { action: 'cancel' } };
  if (key.upArrow) return rolar(1);
  if (key.downArrow) return rolar(-1);
  if (key.pageUp) return rolar(page);
  if (key.pageDown) return rolar(-page);
  if (key.return) return send(state);
  if (key.tab) {
    if (state.request || state.agents.length < 2) return state;
    const proximo = (state.agents.indexOf(state.agent) + 1) % state.agents.length;
    return { ...state, agent: state.agents[proximo] };
  }
  if (key.ctrl && input === 'u') return { ...state, input: '' };
  if (key.backspace || key.delete) return { ...state, input: Array.from(state.input).slice(0, -1).join('') };
  if (key.ctrl || key.meta) return state;

  // Texto colado chega de uma vez, com as quebras de linha.
  const texto = input.replace(/[\r\n\t]+/g, ' ').replace(/[\u0000-\u001f\u007f-\u009f]/g, '');
  return texto ? { ...state, input: state.input + texto } : state;
}

module.exports = { createState, reduce, agentEvent, buildPrompt };
