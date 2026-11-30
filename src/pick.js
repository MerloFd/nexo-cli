const readline = require('readline');
const { daysAgo } = require('./scanSessions');
const { openSession } = require('./backends');

function toRows(sessions) {
  return sessions.map((s) => ({
    dir: s.dir,
    sessionId: s.sessionId,
    agent: s.agent,
    age: daysAgo(s.mtime),
    mtime: s.mtime,
    branch: s.branch || null,
    turns: typeof s.turns === 'number' ? s.turns : null,
    bytes: s.bytes || null,
    tokens: s.tokens || null,
    tokensKind: s.tokensKind || null,
    title: s.title || null,
    summary: s.summary,
    filePath: s.filePath || null,
    ref: s,
  }));
}

// linha em branco + cabecalho + linha em branco + caixa de busca (3) + abas
// de agente + indicadores de rolagem (2) + linha em branco + rodape = 12
// linhas fixas fora da lista (a linha de abas sempre ocupa espaco, mesmo
// vazia com um agente so - ver comentario em selector.js/filterBar). Cada
// sessao ocupa DUAS linhas de tela (titulo + metadados), por isso o /2.
function viewportFor(rows) {
  return Math.max(1, Math.floor(((rows || 24) - 12) / 2));
}

// Abre uma sessao marcada como parte do lote final, disparado pelo Enter.
function openInBatch(session, opts) {
  try {
    const { backend, failures, sendSupported } = openSession(session, undefined, opts);
    return { session, backend, failures, sendRequested: Boolean(opts && opts.sendText), sendSupported };
  } catch (err) {
    return { session, backend: null, failures: [err.message], sendRequested: false, sendSupported: false };
  }
}

// So a ultima sessao do lote fica em primeiro plano - as demais sobem em
// segundo plano, senao cada uma rouba o foco da anterior conforme abre e o
// usuario perde de vista a que devia ficar visivel no final. sendText (com
// --send) manda a mesma mensagem pra todas assim que cada uma ficar pronta.
function openBatch(items, sendText) {
  const last = items.length - 1;
  return items.map((session, i) => openInBatch(session, { background: i !== last, sendText: sendText || null }));
}

// O Ink e ESM e so a tela interativa precisa dele: carregar aqui mantem
// --list, --json, scan e usage funcionando sem dependencia instalada.
async function pickInteractive(sessions, { sendPrompt = null } = {}) {
  if (process.env.NO_COLOR) process.env.FORCE_COLOR = '0';
  const { runUi } = await import('./ui/app.mjs');
  const { action, items, send } = await runUi(toRows(sessions), { cwd: process.cwd(), sendPrompt });
  const sendText = send ? sendPrompt : null;

  if (action === 'select') return { chosen: items[0], batch: [], sendText };
  const batch = action === 'open-batch' ? openBatch(items, sendText) : [];
  return { chosen: null, batch, sendText: null };
}

function printPlainList(sessions) {
  const width = Math.max(40, (process.stdout.columns || 100) - 6);
  sessions.forEach((s, i) => {
    const idx = String(i + 1).padStart(2, ' ');
    const label = s.title || s.summary;
    const summary = label.length > width ? `${label.slice(0, width - 1)}…` : label;
    console.log(`${idx}) ${s.dir}   ${s.sessionId.slice(0, 8)}   ${daysAgo(s.mtime)}`);
    console.log(`      ${summary}`);
  });
}

function pickNonInteractive(sessions) {
  printPlainList(sessions);
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

  return new Promise((resolve, reject) => {
    rl.question('\nEscolha o numero (Enter cancela): ', (answer) => {
      rl.close();
      const trimmed = answer.trim();
      if (!trimmed) return resolve({ chosen: null, batch: [] });

      const idx = Number(trimmed) - 1;
      if (!Number.isInteger(idx) || idx < 0 || idx >= sessions.length) {
        return reject(new Error(`Opcao invalida: ${trimmed}`));
      }
      resolve({ chosen: sessions[idx], batch: [] });
    });
  });
}

function pickSession(sessions, opts) {
  if (process.stdin.isTTY && process.stdout.isTTY) return pickInteractive(sessions, opts);
  return pickNonInteractive(sessions);
}

module.exports = { pickSession, printPlainList, toRows, viewportFor, openInBatch, openBatch };
