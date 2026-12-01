// Estado puro da tela do "nexo scan": nada aqui toca arquivo ou terminal. A
// redacao de verdade fica em src/scan/interactive.js.

// So achado de alta confianca num agente que o redact cobre entra na lista
// selecionavel - mesma fronteira de seguranca que "--redact" ja respeita
// (ver src/commands/scan.js: redactCandidates). O resto (media/baixa
// confianca, ou agente sem redact) aparece so pra revisar, nunca selecionavel.
const AGENTES_COM_REDACT = new Set(['claude', 'codex']);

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
        redactable: AGENTES_COM_REDACT.has(r.agent) && f.confidence === 'alta',
      });
    }
  }

  const peso = { alta: 0, media: 1, baixa: 2 };
  return rows.sort((a, b) => peso[a.confidence] - peso[b.confidence] || b.mtime - a.mtime);
}

function createState(rows) {
  return { rows, index: 0, marked: new Set(), confirm: null, result: null };
}

function move(state, delta) {
  const index = Math.min(Math.max(0, state.index + delta), Math.max(0, state.rows.length - 1));
  return { ...state, index };
}

// Tab marca (se der) e avanca sempre - deixa passar direto por linha que nao
// e selecionavel em vez de travar a navegacao nela.
function markAndAdvance(state) {
  const atual = state.rows[state.index];
  if (!atual || !atual.redactable) return move(state, 1);

  const marked = new Set(state.marked);
  if (!marked.delete(atual.key)) marked.add(atual.key);
  return move({ ...state, marked }, 1);
}

function targetKeys(state) {
  if (state.marked.size > 0) return [...state.marked];
  const atual = state.rows[state.index];
  return atual && atual.redactable ? [atual.key] : [];
}

// A redacao reescreve arquivos: so um "s" explicito confirma, e Enter fecha a
// pergunta sem fazer nada.
function reduceConfirm(state, input, key) {
  if (input === 's' || input === 'S') {
    return { ...state, confirm: null, result: { action: 'redact', keys: state.confirm.keys } };
  }
  if (key.escape || key.return || input === 'n' || input === 'N') return { ...state, confirm: null };
  return state;
}

function reduce(state, { input = '', key = {} }, { page = 10 } = {}) {
  if (state.result) return state;
  if (key.ctrl && (input === 'c' || input === 'd')) return { ...state, result: { action: 'quit' } };
  if (state.confirm) return reduceConfirm(state, input, key);

  if (key.escape) return { ...state, result: { action: 'cancel' } };
  if (key.upArrow) return move(state, -1);
  if (key.downArrow) return move(state, 1);
  if (key.pageUp) return move(state, -page);
  if (key.pageDown) return move(state, page);
  if (key.home) return move(state, -state.rows.length);
  if (key.end) return move(state, state.rows.length);
  if (key.tab) return markAndAdvance(state);

  if (key.return) {
    const keys = targetKeys(state);
    return keys.length ? { ...state, confirm: { keys } } : state;
  }

  return state;
}

module.exports = { flattenFindings, createState, reduce };
