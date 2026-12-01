const { toRows, toChoice } = require('./pick');
const { loadScreen } = require('./ui/load');

// Abre a tela inicial e devolve o que sobrou para fazer depois que ela fechou:
// abrir sessoes, redigir credenciais ou nada.
async function openHome(sessions, { sendPrompt = null, periodo = 'dia' } = {}) {
  const { runHome } = await loadScreen('home');
  const result = await runHome(toRows(sessions), { sessions, cwd: process.cwd(), sendPrompt, periodo });

  if (result.screen === 'sessions') return { choice: toChoice(result, sendPrompt) };
  if (result.screen === 'scan' && result.action === 'redact') {
    return { redaction: { rows: result.rows, keys: result.keys } };
  }
  return {};
}

async function openAsk() {
  const { runAsk } = await loadScreen('ask');
  await runAsk();
}

module.exports = { openHome, openAsk };
