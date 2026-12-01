// Ferramentas de LEITURA que o nexo oferece a um agente. Nada aqui escreve, e
// todo texto vindo das sessoes passa pelo scrub antes de sair.
const fs = require('fs');
const readline = require('readline');
const { scanAll } = require('../agents');
const { assignProjects } = require('../projects');
const { normalize } = require('../filter');
const { loadMessages, toMessage } = require('../preview');
const { scrub } = require('../scan');

const DEFAULT_LIMIT = 30;
const MAX_LIMIT = 100;
const READ_CHARS = 12000;
const MAX_READ_CHARS = 40000;
const SNIPPETS_PER_SESSION = 3;
const SNIPPET_RADIUS = 160;

const clamp = (valor, padrao, max) => Math.min(Math.max(1, Math.floor(Number(valor)) || padrao), max);
const label = (s) => scrub(String(s.title || s.summary || '').slice(0, 300));

const describe = (s) => ({
  id: s.sessionId,
  agent: s.agent,
  project: s.projectName,
  folder: s.dir,
  title: label(s),
  branch: s.branch || undefined,
  turns: s.turns ?? undefined,
  lastActivity: new Date(s.mtime).toISOString(),
});

async function sessions(load, { project, agent } = {}) {
  const todas = assignProjects(await load());
  const alvo = project ? normalize(project) : null;

  return todas.filter(
    (s) => (!agent || s.agent === agent) && (!alvo || normalize(`${s.projectName} ${s.dir}`).includes(alvo))
  );
}

function snippet(texto, termo) {
  const em = Math.max(0, normalize(texto).indexOf(termo) - SNIPPET_RADIUS);
  return scrub(texto).slice(em, em + SNIPPET_RADIUS * 2).replace(/\s+/g, ' ').trim();
}

// Todos os termos na mesma mensagem. Guarda os trechos mais recentes.
async function matchesIn(filePath, termos) {
  const achados = [];
  let rl;

  try {
    rl = readline.createInterface({ input: fs.createReadStream(filePath, 'utf8'), crlfDelay: Infinity });
    for await (const line of rl) {
      const mensagem = toMessage(line);
      if (!mensagem) continue;
      const plano = normalize(mensagem.text);
      if (!termos.every((t) => plano.includes(t))) continue;

      achados.push({ role: mensagem.role, text: snippet(mensagem.text, termos[0]) });
      if (achados.length > SNIPPETS_PER_SESSION) achados.shift();
    }
  } catch {
    return achados;
  } finally {
    if (rl) rl.close();
  }

  return achados;
}

const TOOLS = [
  {
    name: 'list_sessions',
    description: 'List coding agent sessions on this machine, newest first.',
    inputSchema: {
      type: 'object',
      properties: {
        project: { type: 'string', description: 'Filter by project name or folder' },
        agent: { type: 'string', enum: ['claude', 'codex'] },
        limit: { type: 'integer', description: `Default ${DEFAULT_LIMIT}` },
      },
    },
    async run(load, args) {
      const lista = await sessions(load, args);
      return { total: lista.length, sessions: lista.slice(0, clamp(args.limit, DEFAULT_LIMIT, MAX_LIMIT)).map(describe) };
    },
  },
  {
    name: 'search_sessions',
    description: 'Search titles and conversation text. All words must appear in the same message.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        project: { type: 'string' },
        limit: { type: 'integer', description: 'Default 10' },
      },
      required: ['query'],
    },
    async run(load, args) {
      const termos = normalize(args.query || '').split(/\s+/).filter(Boolean);
      if (termos.length === 0) throw new Error('query is required');

      const limite = clamp(args.limit, 10, MAX_LIMIT);
      const results = [];
      for (const s of await sessions(load, { project: args.project })) {
        if (results.length >= limite) break;
        const matches = s.filePath ? await matchesIn(s.filePath, termos) : [];
        const noTitulo = normalize(`${s.title || ''} ${s.summary || ''}`);
        if (matches.length || termos.every((t) => noTitulo.includes(t))) results.push({ ...describe(s), matches });
      }
      return { results };
    },
  },
  {
    name: 'read_session',
    description: 'Read the end of one session conversation (where the user left off).',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Session id or an unambiguous prefix' },
        max_chars: { type: 'integer', description: `Default ${READ_CHARS}` },
      },
      required: ['id'],
    },
    async run(load, args) {
      const id = String(args.id || '').trim();
      const lista = await sessions(load);
      const exata = lista.find((s) => s.sessionId === id);
      const parecidas = exata ? [exata] : lista.filter((s) => id && s.sessionId.startsWith(id));
      if (parecidas.length !== 1) throw new Error(parecidas.length ? 'ambiguous id prefix' : 'session not found');

      const [s] = parecidas;
      const maximo = clamp(args.max_chars, READ_CHARS, MAX_READ_CHARS);
      const mensagens = s.filePath ? await loadMessages(s.filePath, maximo) : [];
      // Uma unica mensagem enorme nao pode estourar o limite: fica o fim dela.
      return { ...describe(s), messages: mensagens.map((m) => ({ role: m.role, text: scrub(m.text).slice(-maximo) })) };
    },
  },
];

async function callTool(name, args = {}, { load = scanAll } = {}) {
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) throw new Error(`unknown tool: ${name}`);
  return tool.run(load, args || {});
}

const definitions = () =>
  TOOLS.map(({ name, description, inputSchema }) => ({
    name,
    description,
    inputSchema,
    annotations: { readOnlyHint: true },
  }));

module.exports = { callTool, definitions };
