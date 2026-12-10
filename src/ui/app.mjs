// Tela principal: projetos, sessoes e previa.
import { createElement as h, useEffect, useMemo, useRef, useState } from 'react';
import { stripVTControlCharacters } from 'node:util';
import { Box, Text } from 'ink';
import wrapAnsi from 'wrap-ansi';
import {
  ACCENT, AGENT_COLOR, MARKER, MUTED, SELECTED_BG,
  Dialog, Header, Panel, age, clean, line, runScreen, useKeys, useResult, useSize, windowed,
} from './common.mjs';
import { formatMarkdown } from './markdown.mjs';
import { SIDE_ROWS, SidePet, sidePetFits } from './pet.mjs';
import state from './state.js';
import projects from '../projects.js';
import preview from '../preview.js';
import filter from '../filter.js';
import i18n from '../i18n.js';

const { createState, view, reduce, highlight } = state;
const { assignProjects } = projects;
const { uniqueAgents } = filter;
const { t } = i18n;

const WIDE = 110;
const MEDIUM = 70;
const SIDEBAR = 28;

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

const marked = (texto, query) =>
  highlight(texto, query).map((parte, i) =>
    parte.match ? h(Text, { key: i, color: 'yellow', underline: true }, parte.text) : parte.text
  );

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

// Cabecalho fixo da previa: o que identifica a sessao nao rola junto.
function previewHead(item, largura) {
  if (!item) return [];

  const rodape = [item.sessionId.slice(0, 8), size(item.bytes)].filter(Boolean).join(' · ');
  return [
    ...quebrar(item.label, largura).slice(0, 2).map((texto) => ({ texto, bold: true })),
    ...quebrar(clean(item.dir), largura).slice(0, 2).map((texto) => ({ texto, color: MUTED })),
    { texto: rodape, color: MUTED },
    ...(item.missing ? [{ texto: t('ui.preview.missing'), color: 'yellow' }] : []),
    { texto: '─'.repeat(largura), color: MUTED },
  ];
}

// A conversa vira uma lista de linhas ja quebradas na largura do painel, para
// a rolagem andar linha a linha.
function previewBody(agent, mensagens, largura) {
  const aviso =
    mensagens === undefined
      ? 'preview.loading'
      : mensagens === null
        ? 'preview.unavailable'
        : mensagens.length === 0
          ? 'preview.empty'
          : null;
  if (aviso) return [{ texto: t(aviso), color: MUTED }];

  const linhas = mensagens.flatMap(({ role, text }) => {
    const usuario = role === 'user';
    const autor = {
      texto: usuario ? t('ui.preview.you') : agent,
      bold: true,
      color: usuario ? ACCENT : AGENT_COLOR[agent],
    };
    const corpo = formatMarkdown(text, largura).map((texto) => ({
      texto: process.env.NO_COLOR ? stripVTControlCharacters(texto) : texto,
    }));
    return [autor, ...corpo, { texto: '' }];
  });

  return linhas.slice(0, -1);
}

function Preview({ head, body, scroll, height, focused, ...box }) {
  const acima = Math.max(0, body.length - height - scroll);
  const linha = (l, key) =>
    h(Box, { key, flexShrink: 0, height: 1 }, line({ bold: l.bold, color: l.color }, l.texto || ' '));

  return h(
    Panel,
    { title: t('ui.preview.title'), info: acima ? ` ${t('ui.scroll.up', { n: acima })}` : null, focused, ...box },
    head.map((l, i) => linha(l, `h${i}`)),
    body.slice(acima, acima + height).map((l, i) => linha(l, acima + i))
  );
}

const HELP_KEYS = ['type', 'columns', 'move', 'agent', 'scope', 'preview', 'mark', 'enter', 'esc'];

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

export function App({ items, options, back = false, onResult }) {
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
  const larguraTexto = Math.max(10, larguraPrevia - 4);
  const head = mostraPrevia ? previewHead(dados.current, larguraTexto) : [];
  const agent = dados.current?.agent;
  const body = useMemo(
    () => (mostraPrevia && agent ? previewBody(agent, mensagens, larguraTexto) : []),
    [mostraPrevia, agent, mensagens, larguraTexto]
  );
  const alturaCorpo = Math.max(1, miolo - head.length);
  // A formiga come no canto inferior esquerdo, se sobrar altura para a lista.
  const comPet = !narrow && sidePetFits(miolo);
  medidas.current = {
    page: ui.focus === 'sessions' ? Math.max(1, Math.floor(miolo / 2)) : ui.focus === 'preview' ? alturaCorpo : miolo,
    previewMax: Math.max(0, body.length - alturaCorpo),
  };

  useKeys((input, key) => setUi((atual) => reduce(atual, { input, key }, medidas.current)));

  // O lote ja aberto perde as marcas, senao o proximo Enter abriria tudo de novo.
  useResult(ui.result, onResult, () =>
    setUi((atual) => ({
      ...atual,
      result: null,
      marked: ui.result.action === 'open-batch' ? new Set() : atual.marked,
    }))
  );

  const esc = t(back ? 'ui.exit.back' : 'ui.exit.quit');

  let conteudo;
  if (ui.help) {
    conteudo = h(Dialog, {
      title: t('ui.help.title'),
      rows: [...HELP_KEYS.map((k) => t(`ui.help.${k}`, { esc })), '', t('ui.help.close')],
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
        ? h(
            Box,
            { flexDirection: 'column', width: narrow ? columns : SIDEBAR, flexShrink: 0 },
            h(Projects, {
              dados,
              query: ui.query,
              focused: ui.focus === 'projects',
              height: comPet ? miolo - SIDE_ROWS : miolo,
              flexGrow: 1,
            }),
            comPet ? h(SidePet, { scene: 'eating' }) : null
          )
        : null,
      mostraSessoes
        ? h(Sessions, { ui, dados, focused: ui.focus === 'sessions', height: miolo, flexGrow: 1, flexBasis: 0 })
        : null,
      mostraPrevia
        ? h(Preview, {
            head,
            body,
            scroll: Math.min(ui.scroll, medidas.current.previewMax),
            height: alturaCorpo,
            focused: ui.focus === 'preview',
            width: larguraPrevia,
            flexShrink: 0,
          })
        : null
    );
  }

  const dica = t(ui.query ? 'ui.keys.searching' : 'ui.keys.idle', { esc });

  return h(
    Box,
    { flexDirection: 'column', width: columns, height: altura },
    h(Header, { title: 'nexo' }, h(Tabs, { agents: uniqueAgents(items), active: ui.agent })),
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
  const todas = assignProjects([...rows.map((r) => ({ ...r, label: clean(r.title || r.summary) })), here]);
  const atual = todas.pop();
  const currentProject = todas.some((i) => i.project === atual.project) ? atual.project : null;
  return { items: todas, currentProject };
}

export function runUi(rows, { cwd, sendPrompt, onOpen }) {
  const { items, currentProject } = prepare(rows, cwd);
  return runScreen(App, { items, options: { currentProject, sendPrompt } }, { onOpen });
}
