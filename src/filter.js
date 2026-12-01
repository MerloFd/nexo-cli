function normalize(text) {
  return String(text)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}

// Tudo que aparece na tela precisa ser buscavel, inclusive agente e branch.
function matches(item, terms) {
  const haystack = normalize(
    [item.agent, item.dir, item.sessionId, item.branch, item.title, item.summary]
      .filter(Boolean)
      .join(' ')
  );
  return terms.every((term) => haystack.includes(term));
}

function filterItems(items, query) {
  const terms = normalize(query).split(/\s+/).filter(Boolean);
  if (terms.length === 0) return items;
  return items.filter((item) => matches(item, terms));
}

// Ordem de aparicao na lista geral (ja ordenada por recencia), nao alfabetica
// - assim o agente usado mais recentemente tende a vir primeiro nas abas.
function uniqueAgents(items) {
  return [...new Set(items.map((item) => item.agent))];
}

module.exports = { normalize, filterItems, uniqueAgents };
