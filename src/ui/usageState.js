// Estado puro da tela do "nexo usage": periodos a esquerda, detalhamento do
// periodo destacado a direita.
const { agrupar, diaDe, semanaDe } = require('../usage/report');
const { emptyTotals, addTotals, totalOf } = require('../usage/collect');

const sum = (samples) => samples.reduce((acc, s) => addTotals(acc, s.totals), emptyTotals());

const keyOf = (periodo) => (periodo === 'semana' ? semanaDe : diaDe);

// A primeira linha e o intervalo inteiro; depois, do periodo mais recente para
// o mais antigo.
function rowsFor(samples, periodo) {
  const porChave = keyOf(periodo);
  const periodos = agrupar(samples, (s) => porChave(s.at)).sort((a, b) => String(b.key).localeCompare(String(a.key)));
  return [{ key: null, total: totalOf(sum(samples)), turns: samples.length }, ...periodos];
}

function createState(samples, { periodo = 'dia' } = {}) {
  return { samples, periodo, index: 0, scroll: 0, focus: 'periods', result: null };
}

function view(state) {
  const rows = rowsFor(state.samples, state.periodo);
  const current = rows[state.index] || rows[0];
  const porChave = keyOf(state.periodo);
  const scope = current.key === null ? state.samples : state.samples.filter((s) => porChave(s.at) === current.key);
  const totals = sum(scope);

  return { rows, current, scope, totals, total: totalOf(totals) };
}

const clamp = (valor, max) => Math.min(Math.max(0, valor), Math.max(0, max));

// detailMax e page dependem do tamanho da tela, entao vem de quem desenha.
function moveBy(state, delta, detailMax) {
  if (state.focus === 'detail') {
    return { ...state, scroll: clamp(Math.min(state.scroll, detailMax) + delta, detailMax) };
  }
  const total = rowsFor(state.samples, state.periodo).length;
  return { ...state, index: clamp(state.index + delta, total - 1), scroll: 0 };
}

function reduce(state, { input = '', key = {} }, { page = 10, detailMax = 0 } = {}) {
  if (state.result) return state;
  const sair = { ...state, result: { action: 'cancel' } };

  if (key.ctrl && (input === 'c' || input === 'd')) return { ...state, result: { action: 'quit' } };
  if (key.escape) return state.focus === 'detail' ? { ...state, focus: 'periods' } : sair;
  // Dia e semana nao tem linha correspondente um no outro: volta ao topo.
  if (key.tab) {
    return { ...state, periodo: state.periodo === 'semana' ? 'dia' : 'semana', index: 0, scroll: 0 };
  }
  if (key.return || key.rightArrow) return { ...state, focus: 'detail' };
  if (key.leftArrow) return { ...state, focus: 'periods' };
  if (key.upArrow) return moveBy(state, -1, detailMax);
  if (key.downArrow) return moveBy(state, 1, detailMax);
  if (key.pageUp) return moveBy(state, -page, detailMax);
  if (key.pageDown) return moveBy(state, page, detailMax);
  if (key.home) return moveBy(state, -Number.MAX_SAFE_INTEGER, detailMax);
  if (key.end) return moveBy(state, Number.MAX_SAFE_INTEGER, detailMax);

  return state;
}

module.exports = { createState, view, reduce, rowsFor };
