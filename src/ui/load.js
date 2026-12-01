// O Ink e ESM e so as telas interativas precisam dele: carregar sob demanda
// mantem --list, --json e as saidas em texto funcionando sem tocar nele.
async function loadScreen(name) {
  const anterior = process.env.FORCE_COLOR;
  if (process.env.NO_COLOR) process.env.FORCE_COLOR = '0';

  try {
    return await import(`./${name}.mjs`);
  } finally {
    // A cor e decidida na importacao. Restaurar evita que o terminal aberto
    // para a sessao herde a variavel.
    if (anterior === undefined) delete process.env.FORCE_COLOR;
    else process.env.FORCE_COLOR = anterior;
  }
}

module.exports = { loadScreen };
