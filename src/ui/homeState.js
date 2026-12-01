// Estado puro da tela inicial.
const SCREENS = ['sessions', 'usage', 'scan', 'ask'];

// "continue" so existe quando ha uma sessao para retomar.
const optionsFor = (canContinue) => (canContinue ? ['continue', ...SCREENS] : SCREENS);

function createState({ selected, canContinue = false } = {}) {
  const options = optionsFor(canContinue);
  return { options, index: Math.max(0, options.indexOf(selected)), result: null };
}

function reduce(state, { input = '', key = {} }) {
  if (state.result) return state;
  const { options } = state;
  const open = (target) => ({ ...state, index: options.indexOf(target), result: { action: 'open', target } });
  const move = (delta) => ({ ...state, index: (state.index + delta + options.length) % options.length });

  if (key.escape || input === 'q' || (key.ctrl && (input === 'c' || input === 'd'))) {
    return { ...state, result: { action: 'quit' } };
  }
  if (key.upArrow || (key.ctrl && input === 'p')) return move(-1);
  if (key.downArrow || key.tab || (key.ctrl && input === 'n')) return move(1);
  if (key.return) return open(options[state.index]);
  if (input === 'c' && options.includes('continue')) return open('continue');

  // Os numeros valem para as telas, com ou sem "continue" na lista.
  const atalho = SCREENS[Number(input) - 1];
  return input.length === 1 && atalho ? open(atalho) : state;
}

module.exports = { SCREENS, createState, reduce };
