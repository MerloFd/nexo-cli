// Pecas compartilhadas pelas telas em Ink. Sem JSX de proposito: assim nao
// existe etapa de build.
import { createElement as h, useEffect, useState } from 'react';
import { Box, Text, render, useApp, useStdout } from 'ink';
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
// nexo e quem montou a tela.
export function useResult(result, onResult) {
  useEffect(() => {
    if (result) onResult(result);
  }, [result]);
}

// Roda uma tela sozinha: o primeiro resultado encerra a instancia.
function Root({ Screen, props, onDone }) {
  const { exit } = useApp();
  const onResult = (result) => {
    onDone(result);
    exit();
  };
  return h(Screen, { ...props, onResult });
}

export async function runScreen(Screen, props) {
  let result = { action: 'quit' };
  const onDone = (r) => (result = r);
  const app = render(h(Root, { Screen, props, onDone }), {
    alternateScreen: true,
    exitOnCtrlC: false,
    incrementalRendering: true,
  });
  await app.waitUntilExit();

  return result;
}
