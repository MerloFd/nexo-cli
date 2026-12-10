// Tela do "nexo usage": resumo no topo, periodos a esquerda e graficos do
// periodo destacado a direita.
import { createElement as h, useMemo, useRef, useState } from 'react';
import { Box, Text } from 'ink';
import {
  ACCENT, AGENT_COLOR, MARKER, MUTED, SELECTED_BG,
  Header, Panel, clean, line, runScreen, useKeys, useResult, useSize, windowed,
} from './common.mjs';
import { SIDE_ROWS, SidePet, sidePetFits } from './pet.mjs';
import state from './usageState.js';
import report from '../usage/report.js';
import projects from '../projects.js';
import i18n from '../i18n.js';

const { createState, view, reduce } = state;
const { agrupar, bar, human } = report;
const { assignProjects } = projects;
const { t } = i18n;

const MEDIUM = 90;
// Abaixo disso os quatro totais do resumo nao cabem em uma linha.
const SUMMARY_WRAP = 80;
const SIDEBAR = 40;
const MINI_BAR = 14;

const percent = (valor, total) => (total > 0 ? `${Math.round((valor / total) * 100)}%` : '0%').padStart(4);

function Tabs({ periodo }) {
  return h(
    Box,
    { gap: 1 },
    ['dia', 'semana'].map((id) =>
      h(
        Text,
        { key: id, bold: id === periodo, inverse: id === periodo, color: id === periodo ? ACCENT : MUTED },
        ` ${t(id === 'semana' ? 'ui.usage.week' : 'ui.usage.day')} `
      )
    )
  );
}

function Summary({ dados, columns }) {
  const partes = [
    ['usage.input', dados.totals.input],
    ['usage.output', dados.totals.output],
    ['usage.cacheRead', dados.totals.cacheRead],
    ['usage.cacheWrite', dados.totals.cacheWrite],
  ];

  return h(
    Box,
    { borderStyle: 'round', borderColor: MUTED, paddingX: 1, flexShrink: 0, flexDirection: 'column' },
    line(
      { bold: true },
      t('usage.total', { tokens: human(dados.total), turns: dados.scope.length }),
      h(Text, { color: MUTED }, ` · ${dados.current.key ?? t('ui.usage.all')}`)
    ),
    h(
      Box,
      { columnGap: 3, flexWrap: 'wrap', height: columns < SUMMARY_WRAP ? 2 : 1 },
      partes.map(([nome, valor]) =>
        h(
          Box,
          { key: nome, flexShrink: 0 },
          h(Text, { color: MUTED }, `${t(nome)} `),
          h(Text, null, `${human(valor)} `),
          h(Text, { color: ACCENT }, percent(valor, dados.total).trim())
        )
      )
    )
  );
}

function Periods({ ui, dados, focused, height, ...box }) {
  // "Todos" fica fora da escala das barras, senao achataria os periodos.
  const max = Math.max(1, ...dados.rows.slice(1).map((r) => r.total));
  const { inicio, itens } = windowed(dados.rows, ui.index, height);

  return h(
    Panel,
    { title: t(ui.periodo === 'semana' ? 'ui.usage.weeks' : 'ui.usage.days'), focused, ...box },
    itens.map((row, i) => {
      const selecionado = inicio + i === ui.index;
      return h(
        Box,
        { key: row.key ?? '*', flexShrink: 0, backgroundColor: selecionado ? SELECTED_BG : undefined },
        h(Text, { color: ACCENT }, selecionado ? `${MARKER} ` : '  '),
        h(Box, { width: 11, flexShrink: 0 }, line({ bold: selecionado }, row.key ?? t('ui.usage.all'))),
        h(Box, { width: 7, flexShrink: 0, justifyContent: 'flex-end' }, h(Text, null, human(row.total))),
        h(Box, { marginLeft: 1, flexGrow: 1, flexBasis: 0 },
          line({ color: ACCENT }, row.key === null ? '' : bar(row.total, max, MINI_BAR))
        )
      );
    })
  );
}

// Uma linha por item: rotulo, valor, barra relativa ao maior e fatia do total.
function chart(titulo, grupos, { total, largura, cor }) {
  const ordenados = [...grupos].sort((a, b) => b.total - a.total);
  const max = Math.max(1, ...ordenados.map((g) => g.total));
  const rotulo = Math.min(28, Math.max(8, ...ordenados.map((g) => String(g.key).length)), Math.floor(largura * 0.45));
  const barra = Math.max(4, largura - rotulo - 15);

  return [
    { titulo },
    ...ordenados.map((g) => ({
      rotulo: clean(g.key) || '-',
      larguraRotulo: rotulo,
      valor: human(g.total).padStart(7),
      barra: bar(g.total, max, barra).padEnd(barra + 1),
      cor: cor(g.key),
      pct: percent(g.total, total),
    })),
    {},
  ];
}

function Detail({ linhas, scroll, height, focused, ...box }) {
  const restam = Math.max(0, linhas.length - scroll - height);

  return h(
    Panel,
    { title: t('ui.usage.detail'), info: restam ? ` ${t('ui.scroll.down', { n: restam })}` : null, focused, ...box },
    linhas.slice(scroll, scroll + height).map((l, i) =>
      h(
        Box,
        { key: scroll + i, flexShrink: 0, height: 1 },
        l.rotulo === undefined
          ? line({ bold: Boolean(l.titulo), color: l.titulo ? ACCENT : MUTED }, l.titulo || l.nota || ' ')
          : [
              h(Box, { key: 'r', width: l.larguraRotulo, flexShrink: 0 }, h(Text, { wrap: 'truncate-start' }, l.rotulo)),
              h(Box, { key: 'v', flexShrink: 0 }, h(Text, null, `${l.valor} `)),
              h(Box, { key: 'b', flexShrink: 0 }, h(Text, { color: l.cor }, l.barra)),
              h(Box, { key: 'p', flexShrink: 0 }, h(Text, { color: MUTED }, l.pct)),
            ]
      )
    )
  );
}

export function UsageApp({ samples, periodo, back = false, onResult }) {
  const { columns, rows } = useSize();
  const [ui, setUi] = useState(() => createState(samples, { periodo }));
  const medidas = useRef({});

  const dados = useMemo(() => view(ui), [ui.samples, ui.periodo, ui.index]);
  const altura = Math.max(14, rows - 1);
  const alturaResumo = columns < SUMMARY_WRAP ? 5 : 4;
  const corpo = altura - alturaResumo - 2;
  const miolo = corpo - 3;

  const narrow = columns < MEDIUM;
  const largura = (narrow ? columns : columns - SIDEBAR) - 4;

  const linhas = useMemo(() => {
    const opcoes = { total: dados.total, largura };
    const aproximadas = dados.scope.filter((s) => s.approximate).length;
    return [
      ...chart(t('usage.byProject'), agrupar(dados.scope, (s) => s.projectName), { ...opcoes, cor: () => ACCENT }),
      ...chart(t('usage.byModel'), agrupar(dados.scope, (s) => s.model), { ...opcoes, cor: () => ACCENT }),
      ...chart(t('usage.byAgent'), agrupar(dados.scope, (s) => s.agent), {
        ...opcoes,
        cor: (agent) => AGENT_COLOR[agent] || ACCENT,
      }),
      ...(aproximadas
        ? [{ nota: t('usage.approximate.1', { n: aproximadas }) }, { nota: t('usage.approximate.2') }]
        : []),
      { nota: t('usage.noMoney.1') },
      { nota: t('usage.noMoney.2') },
    ];
  }, [dados, largura]);

  // A formiga olha para a lista de periodos, logo abaixo dela.
  const comPet = !narrow && sidePetFits(miolo);
  const alturaLista = comPet ? miolo - SIDE_ROWS : miolo;
  medidas.current = { page: miolo, detailMax: Math.max(0, linhas.length - miolo) };

  useKeys((input, key) => setUi((atual) => reduce(atual, { input, key }, medidas.current)));
  useResult(ui.result, onResult, () => setUi((atual) => ({ ...atual, result: null })));

  const vazio = samples.length === 0;

  return h(
    Box,
    { flexDirection: 'column', width: columns, height: altura },
    h(Header, { title: 'nexo usage' }, h(Tabs, { periodo: ui.periodo })),
    vazio ? null : h(Summary, { dados, columns }),
    vazio
      ? h(Box, { paddingX: 1, height: corpo + alturaResumo }, line({ color: MUTED }, t('usage.empty')))
      : h(
          Box,
          { height: corpo },
          !narrow || ui.focus === 'periods'
            ? h(
                Box,
                { flexDirection: 'column', width: narrow ? columns : SIDEBAR, flexShrink: 0 },
                h(Periods, { ui, dados, focused: ui.focus === 'periods', height: alturaLista, flexGrow: 1 }),
                comPet ? h(SidePet, { scene: 'wondering' }) : null
              )
            : null,
          !narrow || ui.focus === 'detail'
            ? h(Detail, {
                linhas,
                scroll: Math.min(ui.scroll, medidas.current.detailMax),
                height: miolo,
                focused: ui.focus === 'detail',
                flexGrow: 1,
                flexBasis: 0,
              })
            : null
        ),
    h(Box, { paddingX: 1, flexShrink: 0 }, line({ color: MUTED }, t('ui.usage.footer', { esc: t(back ? 'ui.exit.back' : 'ui.exit.backOrQuit') })))
  );
}

// "Por projeto" usa a mesma definicao de projeto da tela principal.
export function prepare(samples) {
  return assignProjects(samples);
}

export function runUsage(samples, { periodo = 'dia' } = {}) {
  return runScreen(UsageApp, { samples: prepare(samples), periodo });
}
