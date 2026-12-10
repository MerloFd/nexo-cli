// Tela "nexo ask": conversa com o agente do usuario sobre as sessoes.
import { createElement as h, useEffect, useMemo, useRef, useState } from 'react';
import { stripVTControlCharacters } from 'node:util';
import { Box, Text } from 'ink';
import wrapAnsi from 'wrap-ansi';
import { ACCENT, AGENT_COLOR, MUTED, Header, Panel, line, runScreen, useKeys, useResult, useSize } from './common.mjs';
import { formatMarkdown } from './markdown.mjs';
import state from './askState.js';
import agentRunner from '../ask/agents.js';
import i18n from '../i18n.js';

const { createState, reduce, agentEvent } = state;
const { t } = i18n;

const EXAMPLES = ['ui.ask.example1', 'ui.ask.example2', 'ui.ask.example3'];

function conversation(messages, largura) {
  if (messages.length === 0) {
    return [
      { texto: t('ui.ask.intro') },
      { texto: '' },
      ...EXAMPLES.map((chave) => ({ texto: `• ${t(chave)}`, color: MUTED })),
      { texto: '' },
      ...wrapAnsi(t('ui.ask.notice'), largura).split('\n').map((texto) => ({ texto, color: MUTED })),
    ];
  }

  return messages.flatMap(({ role, agent, text }) => {
    if (role === 'error') {
      return [...wrapAnsi(text.replace(/\s+/g, ' '), largura, { hard: true }).split('\n').map((texto) => ({ texto, color: 'red' })), { texto: '' }];
    }
    const autor =
      role === 'user'
        ? { texto: t('ui.preview.you'), bold: true, color: ACCENT }
        : { texto: agent, bold: true, color: AGENT_COLOR[agent] };
    const corpo = text
      ? formatMarkdown(text, largura).map((texto) => ({
          texto: process.env.NO_COLOR ? stripVTControlCharacters(texto) : texto,
        }))
      : [];
    return [autor, ...corpo, { texto: '' }];
  });
}

function Spinner({ label }) {
  const [frame, setFrame] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => setFrame((n) => n + 1), 150);
    return () => clearInterval(timer);
  }, []);

  return line({ color: 'yellow' }, `${'|/-\\'[frame % 4]} ${label}`);
}

function Agents({ agents, active }) {
  return h(
    Box,
    { gap: 1 },
    agents.map((id) =>
      h(Text, { key: id, bold: id === active, inverse: id === active, color: id === active ? AGENT_COLOR[id] : MUTED }, ` ${id} `)
    )
  );
}

export function AskApp({ agents, memory = {}, run = agentRunner.run, back = false, onResult }) {
  const { columns, rows } = useSize();
  const [ui, setUi] = useState(() => createState({ agents, messages: memory.messages }));
  const medidas = useRef({});

  const altura = Math.max(12, rows - 1);
  // Cabecalho, caixa de texto (3), rodape e a moldura da conversa (3).
  const miolo = Math.max(1, altura - 8);
  const largura = Math.max(10, columns - 4);
  const linhas = useMemo(() => conversation(ui.messages, largura), [ui.messages, largura]);
  const alturaTexto = Math.max(1, miolo - (ui.request ? 1 : 0));
  medidas.current = { page: alturaTexto, max: Math.max(0, linhas.length - alturaTexto) };
  const scroll = Math.min(ui.scroll, medidas.current.max);
  // Sem conversa, a apresentacao comeca do topo.
  const inicio = ui.messages.length ? Math.max(0, linhas.length - alturaTexto - scroll) : 0;

  useKeys((input, key) => setUi((atual) => reduce(atual, { input, key }, medidas.current)));
  useResult(ui.result, onResult, () => setUi((atual) => ({ ...atual, result: null })));

  // O processo do agente vive enquanto a pergunta estiver em aberto: sair ou
  // interromper roda a limpeza, que encerra o processo.
  useEffect(() => {
    if (!ui.request) return undefined;
    const { id, agent, prompt } = ui.request;
    return run(agent, prompt, (event) => setUi((atual) => agentEvent(atual, id, event)));
  }, [ui.request?.id]);

  // Voltar ao menu nao apaga a conversa; uma pergunta pela metade fica de fora.
  useEffect(() => {
    memory.messages = ui.request ? ui.messages.slice(0, -2) : ui.messages;
  }, [ui.messages, ui.request]);

  const status = ui.status ? t('ui.ask.tool', { name: ui.status }) : t('ui.ask.thinking');
  const esc = ui.request ? t('ui.ask.stop') : t(back ? 'ui.exit.back' : 'ui.exit.quit');

  return h(
    Box,
    { flexDirection: 'column', width: columns, height: altura },
    h(Header, { title: 'nexo ask' }, h(Agents, { agents, active: ui.agent })),
    h(
      Panel,
      {
        title: t('ui.ask.title'),
        info: inicio ? ` ${t('ui.scroll.up', { n: inicio })}` : null,
        height: miolo + 3,
        flexShrink: 0,
      },
      linhas
        .slice(inicio, inicio + alturaTexto)
        .map((l, i) =>
          h(Box, { key: inicio + i, flexShrink: 0, height: 1 }, line({ bold: l.bold, color: l.color }, l.texto || ' '))
        ),
      ui.request ? h(Box, { flexShrink: 0 }, h(Spinner, { label: status })) : null
    ),
    h(
      Box,
      { borderStyle: 'round', borderColor: ui.request ? MUTED : ACCENT, paddingX: 1, flexShrink: 0 },
      agents.length === 0
        ? line({ color: 'red' }, t('ui.ask.noAgent'))
        : ui.input
          ? h(Text, { wrap: 'truncate-start' }, h(Text, { color: ACCENT }, '> '), ui.input, h(Text, { color: ACCENT }, '█'))
          : line({ color: MUTED }, `> ${t('ui.ask.placeholder')}`)
    ),
    h(Box, { paddingX: 1, flexShrink: 0 }, line({ color: MUTED }, t('ui.ask.footer', { esc })))
  );
}

export function runAsk() {
  return runScreen(AskApp, { agents: agentRunner.installed() });
}
