// Tela principal em Ink. Sem JSX de proposito: assim nao existe etapa de build.
import { createElement as h, useEffect, useRef, useState } from 'react';
import { Box, Text, render, useApp, useInput, useStdout } from 'ink';
import wrapAnsi from 'wrap-ansi';
import state from './state.js';
import projects from '../projects.js';
import preview from '../preview.js';
import selector from '../selector.js';
import i18n from '../i18n.js';

const { createState, view, reduce, highlight } = state;
const { assignProjects } = projects;
const { uniqueAgents } = selector;
const { t } = i18n;

// Cores das proprias marcas, as mesmas do restante do nexo.
const AGENT_COLOR = { claude: '#D97757', codex: '#10A37F' };
const ACCENT = '#7AA2F7';
const MUTED = '#6B7089';
const SELECTED_BG = '#2E3350';

// "»" e nao "❯": o segundo cai em fallback de fonte e pisca (ver selector.js).
const MARKER = '»';

const WIDE = 110;
const MEDIUM = 70;
const SIDEBAR = 28;

const limpar = (texto) =>
  String(texto || '')
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

function age(mtime) {
  const minutos = Math.max(0, Math.floor((Date.now() - mtime) / 60000));
  if (minutos < 1) return { text: t('age.now'), color: 'green' };
  if (minutos < 60) return { text: `${minutos}min`, color: 'green' };
  const horas = Math.floor(minutos / 60);
  if (horas < 24) return { text: `${horas}h`, color: 'cyan' };
  const dias = Math.floor(horas / 24);
  return { text: `${dias}d`, color: dias < 7 ? 'yellow' : MUTED };
}

// Claude reporta o contexto ocupado; Codex, o consumo acumulado. O sufixo
// impede que os dois numeros parecam comparaveis.
function tokens(item) {
  if (!item.tokens) return null;
  const valor = item.tokens >= 1e6 ? `${(item.tokens / 1e6).toFixed(1)}M` : `${Math.round(item.tokens / 1000)}k`;
  if (item.tokensKind === 'context') return `${valor} ctx`;
  if (item.tokensKind === 'cumulative') return t('meta.used', { n: valor });
  return valor;
}

function size(bytes) {
  if (!bytes) return null;
  return bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)}MB` : `${Math.max(1, Math.round(bytes / 1024))}KB`;
}

// Janela rolante que mantem o item selecionado visivel.
function windowed(lista, index, tamanho) {
  const inicio = Math.max(0, Math.min(index - Math.floor(tamanho / 2), lista.length - tamanho));
  return { inicio, itens: lista.slice(inicio, inicio + tamanho) };
}

const line = (props, ...filhos) => h(Text, { wrap: 'truncate-end', ...props }, ...filhos);

const marked = (texto, query) =>
  highlight(texto, query).map((parte, i) =>
    parte.match ? h(Text, { key: i, color: 'yellow', underline: true }, parte.text) : parte.text
  );

function Panel({ title, info, focused, children, ...box }) {
  return h(
    Box,
    {
      flexDirection: 'column',
      borderStyle: 'round',
      borderColor: focused ? ACCENT : MUTED,
      paddingX: 1,
      overflow: 'hidden',
      ...box,
    },
    h(
      Box,
      { justifyContent: 'space-between', flexShrink: 0 },
      line({ bold: true, color: focused ? ACCENT : MUTED }, title),
      info ? h(Text, { color: MUTED }, info) : null
    ),
    children
  );
}

function Tabs({ agents, active }) {
  if (agents.length < 2) return null;
  return h(
    Box,
    { gap: 1 },
    [null, ...agents].map((id) =>
      h(
        Text,
        {
          key: id || 'all',
          bold: id === active,
          inverse: id === active,
          color: id === active ? AGENT_COLOR[id] || ACCENT : MUTED,
        },
        ` ${id || t('ui.tab.all')} `
      )
    )
  );
}

function Search({ query, shown, total }) {
  return h(
    Box,
    { borderStyle: 'round', borderColor: query ? ACCENT : MUTED, paddingX: 1, justifyContent: 'space-between', flexShrink: 0 },
    query
      ? line(null, h(Text, { color: ACCENT }, '⌕ '), query, h(Text, { color: ACCENT }, '█'))
      : line({ color: MUTED }, `⌕ ${t('ui.search.placeholder')}`),
    h(Text, { color: MUTED }, ` ${t('ui.count', { shown, total })}`)
  );
}

const projectRows = (dados) => [
  { key: null, name: t('ui.projects.all'), count: dados.matched.length, agents: [] },
  ...dados.projects,
];

function Projects({ dados, query, focused, height, ...box }) {
  const linhas = projectRows(dados);
  const atual = linhas.findIndex((p) => p.key === dados.project);
  const { itens } = windowed(linhas, atual, height);

  return h(
    Panel,
    { title: t('ui.projects.title'), focused, ...box },
    itens.map((p) => {
      const selecionado = p.key === dados.project;
      return h(
        Box,
        { key: p.key ?? '*', flexShrink: 0, backgroundColor: selecionado ? SELECTED_BG : undefined },
        h(Text, { color: ACCENT }, selecionado ? `${MARKER} ` : '  '),
        h(
          Box,
          { flexGrow: 1, flexBasis: 0 },
          line({ bold: selecionado, color: p.missing ? MUTED : undefined, dimColor: p.missing }, marked(p.name, query))
        ),
        h(
          Box,
          { flexShrink: 0, marginLeft: 1 },
          p.agents.map((id) => h(Text, { key: id, color: AGENT_COLOR[id] }, '●')),
          h(Text, { color: MUTED }, String(p.count).padStart(3))
        )
      );
    })
  );
}

function Sessions({ ui, dados, focused, height, ...box }) {
  const visiveis = Math.max(1, Math.floor(height / 2));
  const { inicio, itens } = windowed(dados.sessions, dados.index, visiveis);
  const projeto = dados.projects.find((p) => p.key === dados.project);

  return h(
    Panel,
    {
      title: projeto ? t('ui.sessions.of', { name: projeto.name }) : t('ui.sessions.title'),
      info: dados.sessions.length ? ` ${dados.index + 1}/${dados.sessions.length}` : null,
      focused,
      ...box,
    },
    dados.sessions.length === 0 ? line({ color: MUTED }, t('ui.empty.search')) : null,
    itens.map((item, i) => {
      const selecionado = inicio + i === dados.index;
      const quando = age(item.mtime);
      const meta = [
        item.turns != null ? t('meta.turns', { n: item.turns }) : null,
        projeto ? item.subdir : [item.projectName, item.subdir].filter(Boolean).join(' / '),
        item.branch && item.branch !== 'HEAD' ? `⎇ ${item.branch}` : null,
        tokens(item),
      ].filter(Boolean);

      return h(
        Box,
        {
          key: `${item.agent}:${item.sessionId}`,
          flexShrink: 0,
          backgroundColor: selecionado ? SELECTED_BG : undefined,
        },
        h(
          Box,
          { flexDirection: 'column', width: 2, flexShrink: 0 },
          h(Text, { color: ACCENT }, selecionado ? MARKER : ' '),
          h(Text, { color: 'green' }, ui.marked.has(item.sessionId) ? '✓' : ' ')
        ),
        h(
          Box,
          { flexDirection: 'column', flexGrow: 1, flexBasis: 0 },
          line({ bold: selecionado, dimColor: item.missing }, marked(item.label, ui.query)),
          line(
            { color: MUTED },
            h(Text, { color: AGENT_COLOR[item.agent] }, item.agent),
            ' · ',
            h(Text, { color: quando.color }, quando.text),
            meta.length ? ` · ${meta.join(' · ')}` : ''
          )
        )
      );
    })
  );
}

const quebrar = (texto, largura) => wrapAnsi(texto, largura, { hard: true }).split('\n');

// A previa vira uma lista de linhas ja quebradas na largura do painel, para a
// rolagem andar linha a linha.
function previewLines(item, mensagens, largura) {
  if (!item) return [];

  const linhas = quebrar(item.label, largura).map((texto) => ({ texto, bold: true }));
  const rodape = [item.sessionId.slice(0, 8), size(item.bytes)].filter(Boolean).join(' · ');
  for (const texto of [...quebrar(item.dir, largura), rodape]) linhas.push({ texto, color: MUTED });
  if (item.missing) linhas.push({ texto: t('ui.preview.missing'), color: 'yellow' });
  linhas.push({ texto: '' });

  const aviso =
    mensagens === undefined
      ? 'preview.loading'
      : mensagens === null
        ? 'preview.unavailable'
        : mensagens.length === 0
          ? 'preview.empty'
          : null;
  if (aviso) return [...linhas, { texto: t(aviso), color: MUTED }];

  for (const mensagem of mensagens) {
    const usuario = mensagem.startsWith('> ');
    linhas.push({
      texto: usuario ? t('ui.preview.you') : item.agent,
      bold: true,
      color: usuario ? ACCENT : AGENT_COLOR[item.agent],
    });
    for (const paragrafo of mensagem.slice(2).split('\n')) {
      for (const texto of quebrar(limpar(paragrafo), largura)) linhas.push({ texto });
    }
    linhas.push({ texto: '' });
  }

  return linhas;
}

function Preview({ lines, scroll, height, focused, ...box }) {
  const restam = Math.max(0, lines.length - scroll - height);
  return h(
    Panel,
    { title: t('ui.preview.title'), info: restam ? ` ${t('ui.scroll.down', { n: restam })}` : null, focused, ...box },
    lines
      .slice(scroll, scroll + height)
      .map((l, i) =>
        h(Box, { key: scroll + i, flexShrink: 0, height: 1 }, line({ bold: l.bold, color: l.color }, l.texto || ' '))
      )
  );
}

function Dialog({ title, rows, height }) {
  return h(
    Box,
    { height, alignItems: 'center', justifyContent: 'center' },
    h(
      Box,
      { flexDirection: 'column', borderStyle: 'round', borderColor: ACCENT, paddingX: 3, paddingY: 1 },
      h(Box, { marginBottom: 1 }, h(Text, { bold: true, color: ACCENT }, title)),
      rows.map((texto, i) => h(Text, { key: i }, texto || ' '))
    )
  );
}

const HELP_KEYS = ['type', 'columns', 'move', 'agent', 'scope', 'preview', 'mark', 'enter', 'esc'];

function useSize() {
  const { stdout } = useStdout();
  const medir = () => ({ columns: stdout.columns || 80, rows: stdout.rows || 24 });
  const [tamanho, setTamanho] = useState(medir);

  useEffect(() => {
    const onResize = () => setTamanho(medir());
    stdout.on('resize', onResize);
    return () => stdout.off('resize', onResize);
  }, [stdout]);

  return tamanho;
}

// Recarrega so quando a sessao destacada muda, e ignora resposta que chegou
// depois de a selecao ja ter andado.
function usePreview(item, ativo) {
  const [carregada, setCarregada] = useState({ ref: null, mensagens: undefined });
  const ref = item ? item.ref : null;

  useEffect(() => {
    if (!ativo || !ref) return undefined;
    let valida = true;
    preview.loadPreview(ref).then((mensagens) => {
      if (valida) setCarregada({ ref, mensagens });
    });
    return () => {
      valida = false;
    };
  }, [ref, ativo]);

  return carregada.ref === ref ? carregada.mensagens : undefined;
}

export function App({ items, options, onResult }) {
  const { exit } = useApp();
  const { columns, rows } = useSize();
  const [ui, setUi] = useState(() => createState(items, options));
  const medidas = useRef({});

  const dados = view(ui);
  const altura = Math.max(10, rows - 1);
  const corpo = altura - 5;
  const miolo = corpo - 3;

  // Tela larga mostra as tres colunas. Abaixo disso a previa toma o lugar das
  // sessoes quando ganha o foco, e na tela estreita so a coluna ativa aparece.
  const wide = columns >= WIDE;
  const narrow = columns < MEDIUM;
  const mostraProjetos = !narrow || ui.focus === 'projects';
  const mostraPrevia = ui.previewOn && (wide || ui.focus === 'preview');
  const mostraSessoes = narrow ? ui.focus === 'sessions' : wide || ui.focus !== 'preview';

  const larguraPrevia = wide ? Math.floor(columns * 0.36) : columns - (narrow ? 0 : SIDEBAR);
  const mensagens = usePreview(dados.current, mostraPrevia);
  const linhas = mostraPrevia ? previewLines(dados.current, mensagens, Math.max(10, larguraPrevia - 4)) : [];
  medidas.current = {
    page: ui.focus === 'sessions' ? Math.max(1, Math.floor(miolo / 2)) : miolo,
    previewMax: Math.max(0, linhas.length - miolo),
  };

  useInput((input, key) => setUi((atual) => reduce(atual, { input, key }, medidas.current)));

  useEffect(() => {
    if (!ui.result) return;
    onResult(ui.result);
    exit();
  }, [ui.result]);

  let conteudo;
  if (ui.help) {
    conteudo = h(Dialog, {
      title: t('ui.help.title'),
      rows: [...HELP_KEYS.map((k) => t(`ui.help.${k}`)), '', t('ui.help.close')],
      height: corpo,
    });
  } else if (ui.confirm) {
    const n = ui.confirm.items.length;
    const alvo = n === 1 ? t('send.target.singular') : t('send.target.plural', { n });
    conteudo = h(Dialog, {
      title: t('send.confirm.question', { alvo }),
      rows: [`"${ui.sendPrompt}"`, '', t('ui.confirm.options')],
      height: corpo,
    });
  } else {
    conteudo = h(
      Box,
      { height: corpo },
      mostraProjetos
        ? h(Projects, {
            dados,
            query: ui.query,
            focused: ui.focus === 'projects',
            height: miolo,
            width: narrow ? columns : SIDEBAR,
            flexShrink: 0,
          })
        : null,
      mostraSessoes
        ? h(Sessions, { ui, dados, focused: ui.focus === 'sessions', height: miolo, flexGrow: 1, flexBasis: 0 })
        : null,
      mostraPrevia
        ? h(Preview, {
            lines: linhas,
            scroll: Math.min(ui.scroll, medidas.current.previewMax),
            height: miolo,
            focused: ui.focus === 'preview',
            width: larguraPrevia,
            flexShrink: 0,
          })
        : null
    );
  }

  const dica = t(ui.query ? 'ui.keys.searching' : 'ui.keys.idle');

  return h(
    Box,
    { flexDirection: 'column', width: columns, height: altura },
    h(
      Box,
      { justifyContent: 'space-between', paddingX: 1, flexShrink: 0 },
      h(Text, { bold: true, color: ACCENT }, '◆ nexo'),
      h(Tabs, { agents: uniqueAgents(items), active: ui.agent })
    ),
    h(Search, { query: ui.query, shown: dados.matched.length, total: items.length }),
    conteudo,
    h(
      Box,
      { paddingX: 1, flexShrink: 0 },
      ui.marked.size ? h(Text, { color: 'green' }, `${t('ui.marked', { n: ui.marked.size })}   `) : null,
      line({ color: MUTED }, dica)
    )
  );
}

export function prepare(rows, cwd) {
  const here = { dir: cwd, here: true };
  const todas = assignProjects([...rows.map((r) => ({ ...r, label: limpar(r.title || r.summary) })), here]);
  const atual = todas.pop();
  const currentProject = todas.some((i) => i.project === atual.project) ? atual.project : null;
  return { items: todas, currentProject };
}

export async function runUi(rows, { cwd, sendPrompt }) {
  const { items, currentProject } = prepare(rows, cwd);
  let result = { action: 'cancel' };

  const app = render(
    h(App, { items, options: { currentProject, sendPrompt }, onResult: (r) => (result = r) }),
    { alternateScreen: true, exitOnCtrlC: false, incrementalRendering: true }
  );
  await app.waitUntilExit();

  return result;
}
