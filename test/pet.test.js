const test = require('node:test');
const assert = require('node:assert');

const { FRAMES, SCENES, PALETTE, SPRITE_WIDTH, HEIGHT, positionAt, place, toCells, trail } = require('../src/ui/petSprite');

const load = () => import('../src/ui/pet.mjs');
const todos = Object.entries(FRAMES).flatMap(([humor, quadros]) => quadros.map((q) => [humor, q]));

test('todos os quadros tem o mesmo tamanho e so cores conhecidas', () => {
  for (const [humor, quadro] of todos) {
    assert.strictEqual(quadro.length, HEIGHT, humor);
    for (const linha of quadro) {
      assert.strictEqual(linha.length, SPRITE_WIDTH, `${humor}: "${linha}"`);
      assert.ok([...linha].every((p) => p === '.' || PALETTE[p]), `${humor}: "${linha}"`);
    }
  }
});

test('cada humor se mexe', () => {
  for (const [humor, [primeiro, segundo]] of Object.entries(FRAMES)) {
    assert.notDeepStrictEqual(primeiro, segundo, humor);
  }
});

test('andando, vai da esquerda para a direita, sai e volta', () => {
  assert.strictEqual(positionAt('walking', 0, 60), 0);
  assert.strictEqual(positionAt('walking', 10, 60), 10);
  assert.strictEqual(positionAt('walking', 60, 60), -SPRITE_WIDTH);
  assert.strictEqual(positionAt('sleeping', 99, 60), Math.floor((60 - SPRITE_WIDTH) / 2));
});

test('fora das bordas o desenho e cortado sem mudar a largura', () => {
  for (const x of [-10, 0, 25, 40]) {
    for (const trechos of toCells(place(FRAMES.walking[0], x, 40))) {
      assert.strictEqual(trechos.map((c) => c.text).join('').length, 40, `x=${x}`);
    }
  }
});

test('a trilha separa o trecho percorrido e mantem a largura', () => {
  for (const x of [-SPRITE_WIDTH, 0, 20, 80]) {
    const { walked, ahead } = trail(x, 40);
    assert.strictEqual(walked.length + ahead.length, 40);
  }
  assert.ok(trail(20, 40).walked.length > trail(0, 40).walked.length);
});

test('dois pixels viram uma celula, com cor de texto e de fundo', () => {
  const [linha] = toCells(['bb.bg.', 'bb..lg']);

  assert.deepStrictEqual(linha, [
    { text: '██', color: PALETTE.b },
    { text: ' ' },
    { text: '▀', color: PALETTE.b },
    { text: '▀', color: PALETTE.g, background: PALETTE.l },
    { text: '▄', color: PALETTE.g },
  ]);
});

test('o humor segue os dados: susto, sono ou trabalho', async () => {
  const { moodFor } = await load();
  const agora = 10 * 86400000;

  assert.strictEqual(moodFor({ alert: false, last: agora - 3600000 }, agora), 'walking');
  assert.strictEqual(moodFor({ alert: false, last: agora - 2 * 86400000 }, agora), 'sleeping');
  assert.strictEqual(moodFor({ alert: true, last: 0 }, agora), 'alert');
});

test('as cenas tem o mesmo tamanho, altura par e so cores conhecidas', () => {
  const [largura, altura] = [SCENES.eating[0][0].length, SCENES.eating[0].length];

  assert.strictEqual(altura % 2, 0);
  for (const [nome, quadros] of Object.entries(SCENES)) {
    assert.ok(new Set(quadros.map((q) => q.join())).size > 1, `${nome} precisa se mexer`);
    for (const quadro of quadros) {
      assert.strictEqual(quadro.length, altura, nome);
      assert.ok(quadro.every((l) => l.length >= largura && l.length === quadro[0].length), nome);
      assert.ok(quadro.join('').split('').every((p) => p === '.' || PALETTE[p]), nome);
    }
  }
});

test('a folha diminui a cada mordida', () => {
  const folha = (quadro) => quadro.join('').split('').filter((p) => p === 'l').length;
  const [inteira, , mordida, , quase] = SCENES.eating.map(folha);

  assert.ok(inteira > mordida && mordida > quase);
});

test('cada cena tem o seu objeto: lupa e interrogacao', () => {
  const tem = (quadro, pixel) => quadro.join('').includes(pixel);

  assert.ok(SCENES.searching.every((q) => tem(q, 'm') && tem(q, 'n')));
  assert.ok(SCENES.wondering.every((q) => tem(q, 'q')));
});

test('a formiga so entra se sobrar altura para a lista', async () => {
  const { sidePetFits, SIDE_ROWS } = await load();

  assert.strictEqual(sidePetFits(SIDE_ROWS + 8), true);
  assert.strictEqual(sidePetFits(SIDE_ROWS + 7), false);
});

test('NEXO_NO_PET e NO_COLOR escondem a formiga', async () => {
  const { petEnabled } = await load();

  assert.strictEqual(petEnabled({}), true);
  assert.strictEqual(petEnabled({ NEXO_NO_PET: '1' }), false);
  assert.strictEqual(petEnabled({ NO_COLOR: '1' }), false);
});
