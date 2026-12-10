// Tela inicial centralizada e a troca entre ela e as outras telas, tudo dentro
// da mesma instancia do Ink para o terminal nao piscar na transicao.
import { createElement as h, useEffect, useState } from 'react';
import { Box, Text } from 'ink';
import { ACCENT, MARKER, MUTED, SELECTED_BG, age, line, runScreen, useKeys, useResult, useSize } from './common.mjs';
import { PET_MIN_WIDTH, Pet, moodFor, petEnabled } from './pet.mjs';
import * as sessionsScreen from './app.mjs';
import * as scanScreen from './scan.mjs';
import * as usageScreen from './usage.mjs';
import * as askScreen from './ask.mjs';
import state from './homeState.js';
import scanState from './scanState.js';
import secrets from '../scan/index.js';
import usageData from '../usage/collect.js';
import agentRunner from '../ask/agents.js';
import i18n from '../i18n.js';

const { createState, reduce } = state;
const { t } = i18n;

const LOGO = ['█▄  █ █▀▀▀ ▀▄ ▄▀ ▄▀▀▀▄', '█ █ █ █▀▀    █   █   █', '█  ▀█ █▄▄▄ ▄▀ ▀▄ ▀▄▄▄▀'];
const MENU_WIDTH = 90;
// Alturas a partir das quais cada parte cabe, sem a formiga e com ela. A
// formiga tem preferencia sobre o logo e a frase de apresentacao.
const LOGO_FROM = { plain: 19, pet: 22 };
const TAGLINE_FROM = { plain: 15, pet: 21 };
const PET_FROM = 21;
// Abaixo disso as descricoes nao cabem.
const NARROW = 56;

const SCREENS = {
  sessions: sessionsScreen.App,
  usage: usageScreen.UsageApp,
  scan: scanScreen.ScanApp,
  ask: askScreen.AskApp,
};

// O que cada tela precisa carregar antes de abrir.
export function createLoaders({ sessions, items, currentProject, sendPrompt, periodo }) {
  const memory = { messages: [] };

  return {
    sessions: async () => ({ items, options: { currentProject, sendPrompt } }),
    usage: async () => ({ samples: usageScreen.prepare(await usageData.collect(sessions)), periodo }),
    scan: async () => ({
      rows: scanState.flattenFindings(await secrets.scanSessions(sessions.filter((s) => s.filePath))),
    }),
    ask: async () => ({ agents: agentRunner.installed(), memory }),
  };
}

function Menu({ summary, selected, alert, error, columns, rows, pet, onResult }) {
  const latest = summary.latest;
  const [menu, setMenu] = useState(() => createState({ selected, canContinue: Boolean(latest) }));
  useKeys((input, key) => setMenu((atual) => reduce(atual, { input, key })));
  useResult(menu.result, onResult, () => setMenu((atual) => ({ ...atual, result: null })));

  const largura = Math.min(MENU_WIDTH, columns - 2);
  const comPet = pet && rows >= PET_FROM && columns >= PET_MIN_WIDTH;
  const modo = comPet ? 'pet' : 'plain';
  const comLogo = rows >= LOGO_FROM[modo];
  // Com o logo e a formiga juntos, a frase so entra se sobrar altura.
  const comFrase = rows >= TAGLINE_FROM[modo] && !(comPet && comLogo && rows < 24);
  const resumo = [
    t('home.count.sessions', { n: summary.sessions }),
    t('home.projects', { n: summary.projects }),
    summary.last ? t('home.last', { age: age(summary.last).text }) : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const descricao = (id) =>
    id === 'continue'
      ? `${age(latest.mtime).text} · ${latest.project} · ${latest.label}`
      : t(`home.${id}`);

  return h(
    Box,
    { flexDirection: 'column', alignItems: 'center', justifyContent: 'center', width: columns, height: rows },
    comLogo
      ? h(
          Box,
          { flexDirection: 'column', marginBottom: 1, flexShrink: 0 },
          LOGO.map((linha) => h(Text, { key: linha, color: ACCENT, bold: true }, linha))
        )
      : h(Text, { color: ACCENT, bold: true }, '◆ nexo'),
    comFrase
      ? h(Box, { marginBottom: 1, flexShrink: 0 }, line({ color: MUTED }, t('home.tagline')))
      : null,
    h(
      Box,
      { flexDirection: 'column', borderStyle: 'round', borderColor: ACCENT, paddingX: 1, width: largura, flexShrink: 0 },
      menu.options.map((id, i) => {
        const atual = i === menu.index;
        const tecla = id === 'continue' ? 'c' : String(i + (latest ? 0 : 1));
        return h(
          Box,
          { key: id, flexShrink: 0, backgroundColor: atual ? SELECTED_BG : undefined },
          h(Text, { color: ACCENT }, atual ? `${MARKER} ` : '  '),
          h(Text, { color: id === 'continue' ? ACCENT : MUTED }, `${tecla}  `),
          h(Box, { width: 16, flexShrink: 0 }, line({ bold: atual }, id === 'continue' ? t('home.continueName') : `nexo ${id}`)),
          columns >= NARROW
            ? h(Box, { flexGrow: 1, flexBasis: 0 }, line({ color: id === 'continue' ? undefined : MUTED }, descricao(id)))
            : null
        );
      })
    ),
    h(Box, { marginTop: 1, flexShrink: 0 }, line({ color: MUTED }, resumo)),
    error ? h(Text, { color: 'red' }, error) : null,
    h(Box, { marginTop: 1, flexShrink: 0 }, line({ color: MUTED }, t(latest ? 'home.footer' : 'home.footerNoContinue'))),
    comPet
      ? h(Box, { marginTop: 1, flexShrink: 0 }, h(Pet, { mood: moodFor({ alert, last: summary.last }), width: largura }))
      : null
  );
}

function Loading({ target, columns, rows, onCancel, onQuit }) {
  const [frame, setFrame] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => setFrame((n) => n + 1), 120);
    return () => clearInterval(timer);
  }, []);

  useKeys((input, key) => {
    if (key.ctrl && (input === 'c' || input === 'd')) onQuit();
    else if (key.escape) onCancel();
  });

  return h(
    Box,
    { alignItems: 'center', justifyContent: 'center', width: columns, height: rows },
    h(Text, { color: ACCENT }, `${'|/-\\'[frame % 4]} `),
    h(Text, null, t(`home.loading.${target}`))
  );
}

export function Nexo({ summary, loaders, sendPrompt = null, pet = true, onResult }) {
  const { columns, rows } = useSize();
  const [route, setRoute] = useState({ selected: undefined, loading: null, screen: null, error: null, alert: false });
  const [final, setFinal] = useState(null);
  useResult(final, onResult, () => setFinal(null));

  const voltar = () => setRoute((r) => ({ ...r, loading: null, screen: null }));

  useEffect(() => {
    const target = route.loading;
    if (!target) return undefined;

    let valida = true;
    // A espera curta deixa o "carregando" aparecer antes da leitura dos arquivos.
    const timer = setTimeout(async () => {
      try {
        const props = await loaders[target]();
        if (!valida) return;
        // A formiga se assusta quando o scan acha uma credencial de verdade.
        const achou = target === 'scan' ? props.rows.some((row) => row.confidence === 'alta') : null;
        setRoute((r) => ({ ...r, loading: null, screen: { name: target, props }, alert: achou ?? r.alert }));
      } catch (err) {
        if (valida) setRoute((r) => ({ ...r, loading: null, error: err.message }));
      }
    }, 30);

    return () => {
      valida = false;
      clearTimeout(timer);
    };
  }, [route.loading]);

  const quit = () => setFinal({ action: 'quit' });
  const altura = Math.max(10, rows - 1);

  if (route.screen) {
    const { name, props } = route.screen;
    return h(SCREENS[name], {
      ...props,
      key: name,
      back: true,
      // Cancelar volta para o inicio; as demais acoes sobem para quem montou.
      onResult: (result) => {
        if (result.action === 'cancel') voltar();
        else if (result.action === 'quit') quit();
        else setFinal({ ...result, screen: name });
      },
    });
  }

  if (route.loading) {
    return h(Loading, { target: route.loading, columns, rows: altura, onCancel: voltar, onQuit: quit });
  }

  const abrir = ({ action, target }) => {
    if (action === 'quit') return quit();
    const retomar = { action: 'select', items: [summary.latest?.ref] };
    if (target === 'continue' && !sendPrompt) return setFinal({ ...retomar, send: false, screen: 'sessions' });

    // Com --send, retomar passa pela confirmacao da tela de sessoes.
    if (target === 'continue') {
      return setRoute((r) => ({
        ...r,
        selected: target,
        error: null,
        screen: { name: 'sessions', props: { items: summary.items, options: { sendPrompt, confirm: retomar } } },
      }));
    }
    return setRoute((r) => ({ ...r, selected: target, loading: target, error: null }));
  };

  return h(Menu, {
    summary,
    selected: route.selected,
    alert: route.alert,
    error: route.error,
    columns,
    rows: altura,
    pet,
    onResult: abrir,
  });
}

export function summarize(items) {
  // A mais recente cuja pasta ainda existe.
  const latest = [...items].filter((i) => !i.missing).sort((a, b) => b.mtime - a.mtime)[0];

  return {
    items,
    sessions: items.length,
    projects: new Set(items.map((i) => i.project)).size,
    last: Math.max(0, ...items.map((i) => i.mtime)),
    latest: latest
      ? { ref: latest.ref, label: latest.label, project: latest.projectName, mtime: latest.mtime }
      : null,
  };
}

export function runHome(rows, { sessions, cwd, sendPrompt, periodo, onOpen }) {
  const { items, currentProject } = sessionsScreen.prepare(rows, cwd);
  const loaders = createLoaders({ sessions, items, currentProject, sendPrompt, periodo });

  return runScreen(Nexo, { summary: summarize(items), loaders, sendPrompt, pet: petEnabled() }, { onOpen });
}
