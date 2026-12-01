// Estado puro da tela principal: sem Ink e sem disco, para testar tecla a tecla.
const { filterItems, uniqueAgents, normalize } = require('../filter');
const { listProjects } = require('../projects');

const COLUMNS = ['projects', 'sessions', 'preview'];

function createState(items, { currentProject = null, sendPrompt = null, confirm = null } = {}) {
  return {
    allItems: items,
    currentProject,
    sendPrompt,
    query: '',
    agent: null,
    project: null,
    focus: 'sessions',
    index: 0,
    scroll: 0,
    marked: new Set(),
    previewOn: true,
    help: false,
    confirm,
    result: null,
  };
}

// A busca e a aba de agente filtram as duas colunas; o projeto escolhido filtra
// so as sessoes. Se o projeto sumiu com o filtro, a tela volta para "todos".
function view(state) {
  const porAgente = state.agent ? state.allItems.filter((i) => i.agent === state.agent) : state.allItems;
  const matched = filterItems(porAgente, state.query);
  const projects = listProjects(matched);
  const project = projects.some((p) => p.key === state.project) ? state.project : null;
  const sessions = project ? matched.filter((i) => i.project === project) : matched;
  const index = Math.min(state.index, Math.max(0, sessions.length - 1));

  return { matched, projects, project, sessions, index, current: sessions[index] || null };
}

const reset = (state, mudanca) => ({ ...state, ...mudanca, index: 0, scroll: 0 });
const clamp = (valor, max) => Math.min(Math.max(0, valor), Math.max(0, max));
const wrap = (valor, total) => ((valor % total) + total) % total;

// page e previewMax dependem do tamanho da tela, entao vem de quem desenha.
// Na previa, scroll conta linhas a partir do FIM: zero mostra o mais recente.
function moveBy(state, delta, { circular = false, previewMax = 0 } = {}) {
  if (state.focus === 'preview') {
    return { ...state, scroll: clamp(Math.min(state.scroll, previewMax) - delta, previewMax) };
  }

  const { projects, project, sessions, index } = view(state);

  if (state.focus === 'projects') {
    const opcoes = [null, ...projects.map((p) => p.key)];
    const alvo = opcoes.indexOf(project) + delta;
    const proximo = circular ? wrap(alvo, opcoes.length) : clamp(alvo, opcoes.length - 1);
    return reset(state, { project: opcoes[proximo] });
  }

  if (sessions.length === 0) return state;
  const proximo = circular ? wrap(index + delta, sessions.length) : clamp(index + delta, sessions.length - 1);
  return { ...state, index: proximo, scroll: 0 };
}

function moveFocus(state, delta) {
  const colunas = state.previewOn ? COLUMNS : COLUMNS.slice(0, 2);
  const proximo = clamp(colunas.indexOf(state.focus) + delta, colunas.length - 1);
  return { ...state, focus: colunas[proximo] };
}

function cycleAgent(state, delta) {
  const opcoes = [null, ...uniqueAgents(state.allItems)];
  return reset(state, { agent: opcoes[wrap(opcoes.indexOf(state.agent) + delta, opcoes.length)] });
}

function mark(state) {
  const { current, sessions, index } = view(state);
  if (!current || state.focus === 'projects') return state;

  const marked = new Set(state.marked);
  if (!marked.delete(current.sessionId)) marked.add(current.sessionId);
  return { ...state, marked, index: wrap(index + 1, sessions.length), scroll: 0 };
}

// As marcadas vem de allItems: um filtro que escondeu a sessao nao a tira do lote.
function enter(state) {
  let result;

  if (state.marked.size > 0) {
    const items = state.allItems.filter((i) => state.marked.has(i.sessionId)).map((i) => i.ref);
    result = { action: 'open-batch', items };
  } else if (state.focus === 'projects') {
    return { ...state, focus: 'sessions' };
  } else {
    const { current } = view(state);
    if (!current) return state;
    result = { action: 'select', items: [current.ref] };
  }

  if (state.sendPrompt) return { ...state, confirm: result };
  return { ...state, result: { ...result, send: false } };
}

function reduceConfirm(state, input, key) {
  if (key.escape) return { ...state, confirm: null };
  const sim = input === 's' || input === 'S' || input === 'y' || input === 'Y';
  if (!sim && !key.return && input !== 'n' && input !== 'N') return state;
  return { ...state, confirm: null, result: { ...state.confirm, send: sim } };
}

// A busca esta sempre ativa: todo caractere imprimivel vai para o termo. A
// unica excecao e "?" com a busca vazia, que abre a ajuda.
function reduce(state, { input = '', key = {} }, { page = 10, previewMax = 0 } = {}) {
  if (state.result) return state;
  if (key.ctrl && (input === 'c' || input === 'd')) return { ...state, result: { action: 'quit' } };
  if (state.confirm) return reduceConfirm(state, input, key);
  if (state.help) return { ...state, help: false };

  const mover = (delta, circular = false) => moveBy(state, delta, { circular, previewMax });

  if (key.ctrl && key.leftArrow) return cycleAgent(state, -1);
  if (key.ctrl && key.rightArrow) return cycleAgent(state, 1);
  if (key.leftArrow) return moveFocus(state, -1);
  if (key.rightArrow) return moveFocus(state, 1);
  if (key.upArrow || (key.ctrl && input === 'p')) return mover(-1, true);
  if (key.downArrow || (key.ctrl && input === 'n')) return mover(1, true);
  if (key.pageUp) return mover(-page);
  if (key.pageDown) return mover(page);
  if (key.home) return mover(-Number.MAX_SAFE_INTEGER);
  if (key.end) return mover(Number.MAX_SAFE_INTEGER);

  if (key.ctrl && input === 'a') {
    const { project } = view(state);
    return reset(state, { project: project ? null : state.currentProject });
  }
  if (key.ctrl && input === 't') {
    const focus = state.focus === 'preview' ? 'sessions' : state.focus;
    return { ...state, previewOn: !state.previewOn, focus };
  }
  if (key.ctrl && input === 'u') return reset(state, { query: '' });

  if (key.return) return enter(state);
  if (key.tab) return mark(state);
  if (key.escape) {
    if (state.query) return reset(state, { query: '' });
    return { ...state, result: { action: 'cancel' } };
  }
  if (key.backspace || key.delete) {
    return state.query ? reset(state, { query: state.query.slice(0, -1) }) : state;
  }

  if (key.ctrl || key.meta) return state;
  const texto = input.replace(/[\u0000-\u001f\u007f-\u009f]/g, '');
  if (!texto) return state;
  if (texto === '?' && !state.query) return { ...state, help: true };
  return reset(state, { query: state.query + texto });
}

// Parte o texto em trechos marcando onde a busca bate. Normaliza caractere a
// caractere para os indices continuarem valendo no texto original com acentos.
function highlight(text, query) {
  const termos = normalize(query).split(/\s+/).filter(Boolean);
  if (termos.length === 0) return [{ text, match: false }];

  const chars = Array.from(text);
  let plano = '';
  const origem = [];
  chars.forEach((c, i) => {
    for (const n of normalize(c)) {
      plano += n;
      for (let u = 0; u < n.length; u++) origem.push(i);
    }
  });

  const marcado = new Array(chars.length).fill(false);
  for (const termo of termos) {
    for (let de = plano.indexOf(termo); de !== -1; de = plano.indexOf(termo, de + 1)) {
      for (let p = de; p < de + termo.length; p++) marcado[origem[p]] = true;
    }
  }

  const partes = [];
  chars.forEach((c, i) => {
    const ultima = partes[partes.length - 1];
    if (ultima && ultima.match === marcado[i]) ultima.text += c;
    else partes.push({ text: c, match: marcado[i] });
  });
  return partes;
}

module.exports = { createState, view, reduce, highlight };
