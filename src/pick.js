const readline = require('readline');
const { daysAgo } = require('./scanSessions');
const { openSession, BACKENDS } = require('./backends');
const { loadScreen } = require('./ui/load');
const { t } = require('./i18n');

// O fallback so imprime o comando, e isso nao aparece com a tela aberta.
const TERMINALS = BACKENDS.filter((b) => b.name !== 'fallback');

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

// Abre uma sessao marcada como parte do lote final, disparado pelo Enter.
function openInBatch(session, opts, backends) {
  try {
    const { backend, failures, sendSupported } = openSession(session, backends, opts);
    return { session, backend, failures, sendRequested: Boolean(opts && opts.sendText), sendSupported };
  } catch (err) {
    return { session, backend: null, failures: [err.message], sendRequested: false, sendSupported: false };
  }
}

// So a ultima sessao do lote fica em primeiro plano - as demais sobem em
// segundo plano, senao cada uma rouba o foco da anterior conforme abre e o
// usuario perde de vista a que devia ficar visivel no final. sendText (com
// --send) manda a mesma mensagem pra todas assim que cada uma ficar pronta.
function openBatch(items, sendText, backends) {
  const last = items.length - 1;
  return items.map((session, i) => openInBatch(session, { background: i !== last, sendText: sendText || null }, backends));
}

// Abre sem fechar a tela e devolve o texto do modal, ou null quando nenhum
// terminal abriu.
function openFromScreen({ items, send }, sendPrompt, backends = TERMINALS) {
  const entries = openBatch(items, send ? sendPrompt : null, backends);
  const opened = entries.filter((e) => e.backend);
  if (opened.length === 0) return null;

  const [{ session, backend }] = opened;
  const falhas = entries.length - opened.length;
  return {
    title: opened.length === 1 ? t('ui.opened.one', { name: session.title || session.summary }) : t('ui.opened.many'),
    notes: [
      falhas ? t('ui.opened.failed', { n: falhas }) : null,
      opened.some((e) => e.sendRequested && !e.sendSupported) ? t('cli.sendUnsupported', { backend }) : null,
    ].filter(Boolean),
  };
}

// Traduz o resultado da tela de sessoes no que o CLI faz depois dela. O lote
// abre aqui; a escolha unica fica para quem chamou.
function toChoice({ action, items, send }, sendPrompt) {
  const sendText = send ? sendPrompt : null;

  if (action === 'select') return { chosen: items[0], batch: [], sendText };
  const batch = action === 'open-batch' ? openBatch(items, sendText) : [];
  return { chosen: null, batch, sendText: null };
}

async function pickInteractive(sessions, { sendPrompt = null } = {}) {
  const { runUi } = await loadScreen('app');
  const onOpen = (r) => openFromScreen(r, sendPrompt);
  const result = await runUi(toRows(sessions), { cwd: process.cwd(), sendPrompt, onOpen });
  return result.items ? toChoice(result, sendPrompt) : null;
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

module.exports = { pickSession, printPlainList, toRows, toChoice, openInBatch, openBatch, openFromScreen };
