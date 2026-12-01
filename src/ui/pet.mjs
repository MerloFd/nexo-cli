// A formiga do nexo andando pela trilha. O desenho fica em petSprite.js.
import { createElement as h, useEffect, useState } from 'react';
import { Box, Text } from 'ink';
import { ACCENT, MUTED, line } from './common.mjs';
import sprite from './petSprite.js';
import i18n from '../i18n.js';

const { FRAMES, EATING, SPRITE_WIDTH, positionAt, place, toCells, trail } = sprite;
const { t } = i18n;

const TICK = { walking: 160, sleeping: 900, alert: 450 };
const AHEAD = '#3B4261';
const CHEW = 450;
const MEAL = EATING.map(toCells);

export const PET_MIN_WIDTH = SPRITE_WIDTH + 2;
export const SITTING_ROWS = MEAL[0].length;

// Sem cor o desenho vira um borrao.
export const petEnabled = (env = process.env) => !env.NEXO_NO_PET && !env.NO_COLOR;

const DIA = 86400000;

// Susto vale mais que sono: um achado recente do scan precisa aparecer.
export function moodFor({ alert, last }, now = Date.now()) {
  if (alert) return 'alert';
  return now - last > DIA ? 'sleeping' : 'walking';
}

function useTick(ms) {
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => setTick((n) => n + 1), ms);
    return () => clearInterval(timer);
  }, [ms]);

  return tick;
}

const pixels = (linhas, width) =>
  linhas.map((trechos, i) =>
    h(
      Box,
      { key: i, width, flexShrink: 0 },
      h(
        Text,
        null,
        trechos.map(({ text, color, background }, j) => h(Text, { key: j, color, backgroundColor: background }, text))
      )
    )
  );

// Sentada, de frente, comendo a folha.
export function SittingPet() {
  const tick = useTick(CHEW);
  const largura = EATING[0][0].length;

  return h(Box, { flexDirection: 'column', alignItems: 'center', flexShrink: 0 }, pixels(MEAL[tick % MEAL.length], largura));
}

export function Pet({ mood, width }) {
  const tick = useTick(TICK[mood]);

  const x = positionAt(mood, tick, width);
  const linhas = toCells(place(FRAMES[mood][tick % FRAMES[mood].length], x, width));
  const { walked, ahead } = trail(x, width);

  return h(
    Box,
    { flexDirection: 'column', alignItems: 'center', flexShrink: 0 },
    pixels(linhas, width),
    h(
      Box,
      { width, flexShrink: 0 },
      h(Text, null, h(Text, { color: ACCENT }, walked), h(Text, { color: AHEAD }, ahead))
    ),
    // Andando nao precisa de legenda; a linha fica reservada para nada pular.
    h(
      Box,
      { flexShrink: 0 },
      line({ color: mood === 'alert' ? 'red' : MUTED }, mood === 'walking' ? ' ' : t(`pet.${mood}`))
    )
  );
}
