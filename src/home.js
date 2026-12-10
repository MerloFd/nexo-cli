const { toRows, toChoice, openFromScreen } = require('./pick');
const { loadScreen } = require('./ui/load');

// Abre a tela inicial. As sessoes abrem com ela no ar; so sobra uma escolha
// para depois quando nenhum terminal pode ser aberto.
async function openHome(sessions, { sendPrompt = null, periodo = 'dia' } = {}) {
  const { runHome } = await loadScreen('home');
  const result = await runHome(toRows(sessions), {
    sessions,
    cwd: process.cwd(),
    sendPrompt,
    periodo,
    onOpen: (r) => openFromScreen(r, sendPrompt),
  });

  if (result.screen === 'sessions') return { choice: toChoice(result, sendPrompt) };
  return {};
}

async function openAsk() {
  const { runAsk } = await loadScreen('ask');
  await runAsk();
}

module.exports = { openHome, openAsk };
