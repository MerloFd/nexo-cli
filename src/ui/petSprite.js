// Pixel art da formiga, de perfil e andando para a direita. Cada letra e um
// pixel de PALETTE e "." e transparente. Os tons seguem o azul da interface.
const PALETTE = {
  b: '#565F89', // corpo
  h: '#737AA2', // brilho
  d: '#444B6A', // patas e antenas
  e: '#C0CAF5', // olho
  g: '#3F7F72', // folha
  l: '#5AA996', // folha clara
  z: '#7AA2F7',
  x: '#F7768E',
};

const SPRITE_WIDTH = 18;
const HEIGHT = 10;

// Abdomen, cintura fina, torax, pescoco e cabeca: sem os estreitamentos o
// desenho vira uma lagarta. A folha sai da boca.
const BODY = [
  '..............lll.',
  '.............llgll',
  '........d....lgll.',
  '.........d...gll..',
  '..bbb.....bbbg....',
  '.bhhbb....bbebg...',
  'bhbbbb.bb.bbbbd...',
  'bbbbbbdbbdbbb.....',
  '.bbbb.............',
  '..................',
];

// As duas ultimas linhas, por passo.
const LEGS = [
  ['......d.d.d.......', '....dd..d..dd.....'],
  ['.......ddd........', '......d.d.d.......'],
];

const MARKS = {
  sleeping: [
    ['zzzz', '..z.', '.z..', 'zzzz'],
    ['....', '.zzz', '..z.', '.zzz'],
  ],
  alert: [['..xx', '..xx', '....', '..xx'], []],
};

function sprite(passo, marks = []) {
  const grid = BODY.map((linha) => [...linha]);
  const desenhar = (linhas, topo) =>
    linhas.forEach((linha, y) => {
      [...linha].forEach((pixel, x) => {
        if (pixel !== '.') grid[topo + y][x] = pixel;
      });
    });
  desenhar(LEGS[passo], BODY.length - 2);
  desenhar(marks, 0);
  return grid.map((linha) => linha.join(''));
}

const FRAMES = {
  walking: [sprite(0), sprite(1)],
  sleeping: MARKS.sleeping.map((marca) => sprite(0, marca)),
  alert: MARKS.alert.map((marca) => sprite(0, marca)),
};

// Sentada e de frente, com o abdomen atras e a folha entre as patas. As
// mordidas descem do topo da folha, logo abaixo da boca.
const SITTING = [
  '...d............d...',
  '....d..........d....',
  '.....d........d.....',
  '......bbbbbbbb......',
  '.....bhhbbbbbbb.....',
  '.....bhbebbebbb.....',
  '.....bbbebbebbb.....',
  '......bbbddbbb......',
  '....bb..bbbb..bb....',
  '..bbbbd......dbbbb..',
  '.bhhbbd......dbbbbb.',
  '.bhbbbbd....dbbbbbb.',
  '..bbbbbbbbbbbbbbbb..',
  '.ddd.dd......dd.ddd.',
];

const LEAF = [
  '..llllll..',
  '.lllllgll.',
  'llllgglll.',
  '.llggllll.',
  '..ggllll..',
  '.g..ll....',
];

// Pixels da folha que somem a cada mordida.
const BITES = [
  [],
  [[3, 0], [4, 0], [5, 0], [4, 1]],
  [[2, 0], [3, 0], [4, 0], [5, 0], [6, 0], [3, 1], [4, 1], [5, 1], [4, 2]],
];

function sitting({ bite = 0, chew = false, blink = false }) {
  const grid = SITTING.map((linha) => [...linha]);
  // Piscando, so a linha de baixo do olho continua, mais escura.
  if (blink) {
    grid[5] = grid[5].map((p) => (p === 'e' ? 'b' : p));
    grid[6] = grid[6].map((p) => (p === 'e' ? 'd' : p));
  }
  // Mastigando, a boca fecha.
  if (chew) grid[7] = [...'......bbbbbbbb......'];

  LEAF.forEach((linha, y) => {
    [...linha].forEach((pixel, x) => {
      const mordido = BITES[bite].some(([bx, by]) => bx === x && by === y);
      if (pixel !== '.' && !mordido) grid[y + 8][x + 5] = pixel;
    });
  });
  // As patas da frente seguram a folha pelas bordas.
  for (const x of [5, 6, 13, 14]) grid[11][x] = 'd';

  return grid.map((linha) => linha.join(''));
}

const EATING = [
  sitting({}),
  sitting({ chew: true }),
  sitting({ bite: 1 }),
  sitting({ bite: 1, chew: true }),
  sitting({ bite: 2 }),
  sitting({ bite: 2, chew: true }),
  sitting({ bite: 2, blink: true }),
];

// Andando, ela cruza a trilha, sai pela direita e volta pela esquerda. Parada,
// fica no meio.
function positionAt(mood, tick, width) {
  if (mood !== 'walking') return Math.floor((width - SPRITE_WIDTH) / 2);
  return ((tick + SPRITE_WIDTH) % (width + SPRITE_WIDTH)) - SPRITE_WIDTH;
}

// Coloca o desenho numa faixa da largura dada, cortando o que passa das bordas.
function place(frame, x, width) {
  return frame.map((linha) =>
    Array.from({ length: width }, (_, coluna) => linha[coluna - x] || '.').join('')
  );
}

// Dois pixels por celula: "▀" pinta o de cima com a cor do texto e o de baixo
// com a cor de fundo. Celulas vizinhas iguais viram um trecho so.
function toCells(grid) {
  const linhas = [];

  for (let y = 0; y < grid.length; y += 2) {
    const trechos = [];
    for (let x = 0; x < grid[y].length; x++) {
      const cima = PALETTE[grid[y][x]];
      const baixo = PALETTE[grid[y + 1][x]];

      let cell;
      if (!cima && !baixo) cell = { text: ' ' };
      else if (cima === baixo) cell = { text: '█', color: cima };
      else if (!baixo) cell = { text: '▀', color: cima };
      else if (!cima) cell = { text: '▄', color: baixo };
      else cell = { text: '▀', color: cima, background: baixo };

      const anterior = trechos[trechos.length - 1];
      if (anterior && anterior.color === cell.color && anterior.background === cell.background) {
        anterior.text += cell.text;
      } else trechos.push(cell);
    }
    linhas.push(trechos);
  }

  return linhas;
}

// A trilha pontilhada: o trecho ja percorrido e o que ainda falta.
function trail(x, width) {
  const dots = Array.from({ length: width }, (_, i) => (i % 2 ? ' ' : '·')).join('');
  const corte = Math.min(Math.max(0, x + 2), width);
  return { walked: dots.slice(0, corte), ahead: dots.slice(corte) };
}

module.exports = { FRAMES, EATING, PALETTE, SPRITE_WIDTH, HEIGHT, positionAt, place, toCells, trail };
