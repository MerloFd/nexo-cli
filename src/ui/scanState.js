// Estado puro da tela do "nexo scan": nada aqui toca arquivo ou terminal. A
// redacao de verdade fica em src/scan/interactive.js.
const { isPossiblyActive } = require('../scan/redact');

// Na tela entram a alta e a media confianca, sempre com confirmacao; o
// "--redact" automatico continua so com a alta. A baixa e quase sempre hash ou
// id, e nao ha o que apagar com seguranca.
const AGENTES_COM_REDACT = new Set(['claude', 'codex']);
const CONFIANCAS_COM_REDACT = new Set(['alta', 'media']);

// Por que este achado nao pode ser apagado agora (null = pode).
function blockedReason(row, now = Date.now()) {
  if (!AGENTES_COM_REDACT.has(row.agent)) return 'agent';
  if (!CONFIANCAS_COM_REDACT.has(row.confidence)) return 'low';
  return isPossiblyActive(row.mtime, now) ? 'recent' : null;
}

function flattenFindings(results) {
  const rows = [];

  for (const r of results) {
    for (const f of r.findings) {
      rows.push({
        key: `${r.sessionId}|${f.rule}|${f.masked}`,
        sessionId: r.sessionId,
        title: r.title || r.sessionId.slice(0, 8),
        agent: r.agent,
        dir: r.dir,
        mtime: r.mtime,
        filePath: r.filePath,
        dbPath: r.dbPath || null,
        rule: f.rule,
        label: f.label,
        confidence: f.confidence,
        masked: f.masked,
        occurrences: f.occurrences,
        firstLine: f.firstLine,
        redactable: AGENTES_COM_REDACT.has(r.agent) && CONFIANCAS_COM_REDACT.has(f.confidence),
      });
    }
  }

  const peso = { alta: 0, media: 1, baixa: 2 };
  return rows.sort((a, b) => peso[a.confidence] - peso[b.confidence] || b.mtime - a.mtime);
}

function createState(rows) {
  return {
    rows,
    index: 0,
    marked: new Set(),
    confirm: null,
    notice: null,
    request: null,
    report: null,
    done: null,
    result: null,
  };
}

function move(state, delta) {
  const index = Math.min(Math.max(0, state.index + delta), Math.max(0, state.rows.length - 1));
  return { ...state, index };
}

// Tab marca (se der) e avanca sempre - deixa passar direto por linha que nao
// e selecionavel em vez de travar a navegacao nela.
function markAndAdvance(state) {
  const atual = state.rows[state.index];
  if (!atual) return state;
  const motivo = blockedReason(atual);
  if (motivo) return { ...move(state, 1), notice: motivo };

  const marked = new Set(state.marked);
  if (!marked.delete(atual.key)) marked.add(atual.key);
  return move({ ...state, marked }, 1);
}

function askConfirmation(state) {
  if (state.marked.size > 0) return { ...state, confirm: { keys: [...state.marked] } };
  const atual = state.rows[state.index];
  if (!atual) return state;
  const motivo = blockedReason(atual);
  return motivo ? { ...state, notice: motivo } : { ...state, confirm: { keys: [atual.key] } };
}

// A redacao reescreve arquivos: so um "y" (ou "s") explicito confirma, e Enter
// fecha a pergunta sem fazer nada.
function reduceConfirm(state, input, key) {
  if (/^[ys]$/i.test(input)) return { ...state, confirm: null, request: { keys: state.confirm.keys } };
  if (key.escape || key.return || input === 'n' || input === 'N') return { ...state, confirm: null };
  return state;
}

// Tira da lista o que saiu do arquivo; o que falhou continua nela.
function finishRedaction(state, report) {
  const limpas = new Map(
    report.feitas
      .filter(({ outcome }) => !outcome.error && !outcome.dbError)
      .map(({ result, outcome }) => [result.sessionId, new Set(outcome.remaining || [])])
  );
  const pedidas = new Set(state.request.keys);
  const saiu = (row) => {
    const sobras = limpas.get(row.sessionId);
    return pedidas.has(row.key) && Boolean(sobras) && !sobras.has(`${row.rule}|${row.masked}`);
  };
  const rows = state.rows.filter((row) => !saiu(row));
  const done = state.done || { feitas: [], puladas: [] };

  return {
    ...state,
    rows,
    index: Math.min(state.index, Math.max(0, rows.length - 1)),
    marked: new Set(),
    request: null,
    report,
    done: { feitas: [...done.feitas, ...report.feitas], puladas: [...done.puladas, ...report.puladas] },
  };
}

const leave = (state, action) => ({ ...state, result: { action, redaction: state.done } });

function reduce(state, { input = '', key = {} }, { page = 10 } = {}) {
  if (state.result || state.request) return state;
  if (key.ctrl && (input === 'c' || input === 'd')) return leave(state, 'quit');
  // O relatorio fecha com qualquer tecla.
  if (state.report) return { ...state, report: null };
  if (state.confirm) return reduceConfirm(state, input, key);

  const atual = state.notice ? { ...state, notice: null } : state;

  if (key.escape) return leave(atual, 'cancel');
  if (key.upArrow) return move(atual, -1);
  if (key.downArrow) return move(atual, 1);
  if (key.pageUp) return move(atual, -page);
  if (key.pageDown) return move(atual, page);
  if (key.home) return move(atual, -atual.rows.length);
  if (key.end) return move(atual, atual.rows.length);
  if (key.tab) return markAndAdvance(atual);
  if (key.return) return askConfirmation(atual);

  return atual;
}

module.exports = { flattenFindings, createState, reduce, finishRedaction, blockedReason };
