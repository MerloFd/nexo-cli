// Pecas compartilhadas pelas telas em Ink. Sem JSX de proposito: assim nao
// existe etapa de build.
import { createContext, createElement as h, useContext, useEffect, useRef, useState } from 'react';
import { Box, Text, render, useApp, useInput, useStdout } from 'ink';
import wrapAnsi from 'wrap-ansi';
import i18n from '../i18n.js';

// Cores das proprias marcas, as mesmas do restante do nexo.
export const AGENT_COLOR = { claude: '#D97757', codex: '#10A37F' };
export const ACCENT = '#7AA2F7';
export const MUTED = '#6B7089';
export const SELECTED_BG = '#2E3350';

// "»" (Latin-1) e nao "❯": o segundo cai em fallback de fonte em parte dos
// terminais e fazia a linha piscar a cada tecla no Windows Terminal.
export const MARKER = '»';

const { t } = i18n;

export const clean = (texto) =>
  String(texto || '')
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export function age(mtime) {
  const minutos = Math.max(0, Math.floor((Date.now() - mtime) / 60000));
  if (minutos < 1) return { text: t('age.now'), color: 'green' };
  if (minutos < 60) return { text: `${minutos}min`, color: 'green' };
  const horas = Math.floor(minutos / 60);
  if (horas < 24) return { text: `${horas}h`, color: 'cyan' };
  const dias = Math.floor(horas / 24);
  return { text: `${dias}d`, color: dias < 7 ? 'yellow' : MUTED };
}

// Janela rolante que mantem o item selecionado visivel.
export function windowed(lista, index, tamanho) {
  const inicio = Math.max(0, Math.min(index - Math.floor(tamanho / 2), lista.length - tamanho));
  return { inicio, itens: lista.slice(inicio, inicio + tamanho) };
}

export const line = (props, ...filhos) => h(Text, { wrap: 'truncate-end', ...props }, ...filhos);

export function Panel({ title, info, focused, children, ...box }) {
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
      info ? h(Box, { flexShrink: 0 }, h(Text, { color: MUTED }, info)) : null
    ),
    children
  );
}

export function Header({ title, children }) {
  return h(
    Box,
    { justifyContent: 'space-between', paddingX: 1, flexShrink: 0 },
    h(Text, { bold: true, color: ACCENT }, `◆ ${title}`),
    children
  );
}

export function Dialog({ title, rows, height }) {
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

export function useSize() {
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

// Entrega o resultado quando o estado o produz. Quem decide se isso fecha o
// nexo e quem montou a tela; como ela pode continuar aberta, clear tira o
// resultado do estado para as teclas voltarem a valer.
export function useResult(result, onResult, clear) {
  useEffect(() => {
    if (!result) return;
    clear();
    onResult(result);
  }, [result]);
}

const Active = createContext(true);

// useInput que se cala enquanto um modal esta na frente.
export function useKeys(handler) {
  useInput(handler, { isActive: useContext(Active) });
}

// Um Enter repetido nao pode abrir a mesma sessao em dois terminais.
const REOPEN_MS = 1000;
// Nome de sessao comprido quebra de linha em vez de esticar o modal.
const MODAL_TEXT = 44;

// Segura o nexo aberto: abrir sessao so mostra um modal, e sair passa pela
// pergunta. onOpen devolve null quando nenhum terminal abriu; ai o resultado
// segue para o CLI, que imprime o comando na tela normal.
export function Root({ Screen, props, onOpen, onDone }) {
  const { exit } = useApp();
  const { columns, rows } = useSize();
  const [leaving, setLeaving] = useState(null);
  const [opened, setOpened] = useState(null);
  const openedAt = useRef(0);

  const finish = (result) => {
    onDone(result);
    exit();
  };

  const onResult = (result) => {
    if (result.action === 'quit' || result.action === 'cancel') return setLeaving(result);
    if (Date.now() - openedAt.current < REOPEN_MS) return undefined;

    const aviso = onOpen ? onOpen(result) : null;
    if (!aviso) return finish(result);
    openedAt.current = Date.now();
    return setOpened(aviso);
  };

  useInput((input, key) => {
    if (opened) setOpened(null);
    if (!leaving) return;
    if (key.return || /^[ys]$/i.test(input)) finish(leaving);
    else if (key.escape || /^n$/i.test(input)) setLeaving(null);
  });

  const quebrar = (texto) => wrapAnsi(texto, Math.min(MODAL_TEXT, columns - 10), { hard: true });
  const modal = leaving
    ? { title: t('ui.leave.question'), rows: [t('ui.leave.options')] }
    : opened && { title: quebrar(opened.title), rows: [...opened.notes.map(quebrar), t('ui.opened.close')] };

  return h(
    Active.Provider,
    { value: !modal },
    // Escondida e nao desmontada: fechar o modal devolve a tela como estava.
    h(Box, { display: modal ? 'none' : 'flex' }, h(Screen, { ...props, onResult })),
    modal ? h(Dialog, { ...modal, height: Math.max(10, rows - 1) }) : null
  );
}

export async function runScreen(Screen, props, { onOpen } = {}) {
  let result = { action: 'quit' };
  const onDone = (r) => (result = r);
  const app = render(h(Root, { Screen, props, onOpen, onDone }), {
    alternateScreen: true,
    exitOnCtrlC: false,
    incrementalRendering: true,
  });
  await app.waitUntilExit();

  return result;
}
