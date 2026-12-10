// Tela do "nexo scan": achados a esquerda, detalhe a direita. Nunca mostra o
// valor encontrado, so a versao mascarada.
import { createElement as h, useEffect, useRef, useState } from 'react';
import { Box, Text } from 'ink';
import wrapAnsi from 'wrap-ansi';
import {
  ACCENT, AGENT_COLOR, MARKER, MUTED, SELECTED_BG,
  Dialog, Header, Panel, age, clean, line, runScreen, useKeys, useResult, useSize, windowed,
} from './common.mjs';
import { SIDE_ROWS, SidePet, sidePetFits } from './pet.mjs';
import state from './scanState.js';
import interactive from '../scan/interactive.js';
import command from '../commands/scan.js';
import i18n from '../i18n.js';

const { createState, reduce, finishRedaction, blockedReason } = state;
const { t } = i18n;

const WIDE = 100;
const MASKED_IN_DIALOG = 6;

const CONFIDENCE = {
  alta: { color: 'red', tag: 'scan.tag.alta' },
  media: { color: 'yellow', tag: 'scan.tag.media' },
  baixa: { color: MUTED, tag: 'scan.tag.baixa' },
};

// firstLine 0 = veio do titulo/resumo da sessao, nao de uma linha do arquivo
// (ver scanMetadata em scan/index.js).
const where = (row) =>
  row.firstLine > 0 ? t('scan.lineLabel', { n: row.firstLine }) : t('scan.metadataLabel');

const times = (row) => (row.occurrences > 1 ? ` (${row.occurrences}x)` : '');

function Counts({ rows }) {
  return h(
    Box,
    { gap: 2 },
    Object.entries(CONFIDENCE).map(([id, { color, tag }]) =>
      h(Text, { key: id, color }, `${t(tag)} ${rows.filter((r) => r.confidence === id).length}`)
    )
  );
}

function Findings({ ui, height, ...box }) {
  const { inicio, itens } = windowed(ui.rows, ui.index, Math.max(1, Math.floor(height / 2)));

  return h(
    Panel,
    {
      title: t('ui.scan.findings'),
      info: ui.rows.length ? ` ${ui.index + 1}/${ui.rows.length}` : null,
      focused: true,
      ...box,
    },
    ui.rows.length === 0 ? line({ color: MUTED }, t('scan.clean')) : null,
    itens.map((row, i) => {
      const selecionado = inicio + i === ui.index;
      const { color, tag } = CONFIDENCE[row.confidence];

      return h(
        Box,
        { key: row.key, flexShrink: 0, backgroundColor: selecionado ? SELECTED_BG : undefined },
        h(
          Box,
          { flexDirection: 'column', width: 2, flexShrink: 0 },
          h(Text, { color: ACCENT }, selecionado ? MARKER : ' '),
          h(Text, { color: 'green' }, ui.marked.has(row.key) ? '✓' : ' ')
        ),
        h(
          Box,
          { flexDirection: 'column', flexGrow: 1, flexBasis: 0 },
          line(
            { bold: selecionado },
            h(Text, { color, bold: true }, t(tag).padEnd(5)),
            `${row.label}  ${row.masked}${times(row)}`
          ),
          line(
            { color: MUTED },
            h(Text, { color: AGENT_COLOR[row.agent] }, row.agent),
            ` · ${clean(row.title)}`
          )
        )
      );
    })
  );
}

function Detail({ row, width, ...box }) {
  if (!row) return null;
  const { color, tag } = CONFIDENCE[row.confidence];
  const largura = Math.max(10, width - 4);
  const texto = (conteudo, props = {}) =>
    wrapAnsi(clean(conteudo), largura, { hard: true })
      .split('\n')
      .map((l, i) => h(Box, { key: `${conteudo}:${i}`, flexShrink: 0 }, line(props, l)));
  const campo = (nome, valor) => [
    h(Box, { key: nome, marginTop: 1, flexShrink: 0 }, line({ color: ACCENT, bold: true }, nome)),
    ...texto(valor),
  ];

  const motivo = blockedReason(row);
  const nota = motivo
    ? [`ui.scan.blocked.${motivo}`]
    : [
        row.confidence === 'alta' ? 'ui.scan.redactable' : 'ui.scan.review',
        'scan.redact.note1',
        'scan.redact.note2',
      ];

  return h(
    Panel,
    { title: t('ui.scan.detail'), width, ...box },
    ...texto(row.label, { bold: true }),
    h(Box, { flexShrink: 0 }, line(null, h(Text, { color, bold: true }, t(tag)), `  ${row.masked}${times(row)}`)),
    campo(t('ui.scan.session'), `${clean(row.title)} · ${row.agent} · ${age(row.mtime).text}`),
    campo(t('ui.scan.folder'), row.dir),
    campo(t('ui.scan.where'), where(row)),
    row.filePath ? campo(t('ui.scan.file'), row.filePath) : null,
    h(Box, { marginTop: 1, flexDirection: 'column', flexShrink: 0 },
      nota.flatMap((chave) => texto(t(chave), { color: motivo ? MUTED : 'yellow' }))
    )
  );
}

// O que aconteceu com cada sessao, nas mesmas frases do --redact.
function reportRows({ feitas, puladas }, largura) {
  const nome = (r) => clean(r.title || r.sessionId.slice(0, 8)).slice(0, 40);
  const linhas = [
    ...feitas.map(({ result, outcome }) => `${nome(result)}: ${command.linhaDoResultado(outcome)}`),
    ...puladas.map((r) => `${nome(r)}: ${t('ui.scan.blocked.recent')}`),
  ];

  return [
    ...linhas.slice(0, MASKED_IN_DIALOG),
    ...(linhas.length > MASKED_IN_DIALOG ? [t('usage.more', { n: linhas.length - MASKED_IN_DIALOG }).trim()] : []),
    '',
    t('scan.redact.note1'),
    t('scan.redact.note2'),
    '',
    t('ui.scan.close'),
  ].flatMap((texto) => (texto ? wrapAnsi(texto, largura, { hard: true }).split('\n') : ['']));
}

export function ScanApp({ rows: achados, back = false, redact = interactive.applyRedaction, onResult }) {
  const { columns, rows } = useSize();
  const [ui, setUi] = useState(() => createState(achados));
  const medidas = useRef({});

  const altura = Math.max(10, rows - 1);
  const corpo = altura - 2;
  const miolo = corpo - 3;
  // A formiga procura com a lupa no canto inferior esquerdo, se couber.
  const comPet = sidePetFits(miolo);
  const alturaLista = comPet ? miolo - SIDE_ROWS : miolo;
  medidas.current = { page: Math.max(1, Math.floor(alturaLista / 2)) };

  useKeys((input, key) => setUi((atual) => reduce(atual, { input, key }, medidas.current)));
  useResult(ui.result, onResult, () => setUi((atual) => ({ ...atual, result: null })));

  useEffect(() => {
    if (!ui.request) return undefined;
    // A espera curta deixa o "apagando" aparecer antes da reescrita.
    const timer = setTimeout(() => {
      let report;
      try {
        report = redact(ui.rows, ui.request.keys);
      } catch (err) {
        const alvo = ui.rows.find((r) => ui.request.keys.includes(r.key));
        report = { feitas: [{ result: alvo, outcome: { changed: 0, error: err.message } }], puladas: [] };
      }
      setUi((atual) => finishRedaction(atual, report));
    }, 30);
    return () => clearTimeout(timer);
  }, [ui.request]);

  let conteudo;
  if (ui.request) {
    conteudo = h(Dialog, { title: t('ui.scan.redacting'), rows: [], height: corpo });
  } else if (ui.report) {
    conteudo = h(Dialog, {
      title: t('ui.scan.reportTitle'),
      rows: reportRows(ui.report, Math.max(20, columns - 12)),
      height: corpo,
    });
  } else if (ui.confirm) {
    const alvos = ui.rows.filter((r) => ui.confirm.keys.includes(r.key));
    const resto = alvos.length - MASKED_IN_DIALOG;
    conteudo = h(Dialog, {
      title: t('scan.interactive.confirmQuestion', { n: alvos.length }),
      rows: [
        ...alvos.slice(0, MASKED_IN_DIALOG).map((r) => `${r.masked}  ${r.label}`),
        ...(resto > 0 ? [t('usage.more', { n: resto }).trim()] : []),
        '',
        ...(alvos.some((r) => r.confidence !== 'alta') ? [t('ui.scan.confirmReview')] : []),
        t('ui.confirm.options'),
      ],
      height: corpo,
    });
  } else {
    const wide = columns >= WIDE;
    conteudo = h(
      Box,
      { height: corpo },
      h(
        Box,
        { flexDirection: 'column', flexGrow: 1, flexBasis: 0 },
        h(Findings, { ui, height: alturaLista, flexGrow: 1 }),
        comPet ? h(SidePet, { scene: 'searching' }) : null
      ),
      wide ? h(Detail, { row: ui.rows[ui.index], width: Math.floor(columns * 0.42), flexShrink: 0 }) : null
    );
  }

  return h(
    Box,
    { flexDirection: 'column', width: columns, height: altura },
    h(Header, { title: 'nexo scan' }, h(Counts, { rows: ui.rows })),
    conteudo,
    h(
      Box,
      { paddingX: 1, flexShrink: 0 },
      ui.marked.size ? h(Text, { color: 'green' }, `${t('ui.marked', { n: ui.marked.size })}   `) : null,
      ui.notice
        ? line({ color: 'yellow' }, t(`ui.scan.blocked.${ui.notice}`))
        : line({ color: MUTED }, t('scan.interactive.footer', { esc: t(back ? 'ui.exit.back' : 'ui.exit.quit') }))
    )
  );
}

export function runScan(rows) {
  return runScreen(ScanApp, { rows });
}
