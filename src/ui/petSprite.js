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
  m: '#A9B1D6', // aro da lupa
  n: '#2F3A5F', // vidro
  w: '#FFFFFF',
  q: '#7AA2F7', // interrogacao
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

// As cenas menores, uma por tela. A formiga esta sentada, de frente.
function paint(base, parts) {
  const grid = base.map((linha) => [...linha]);
  for (const [x, y, linhas] of parts) {
    linhas.forEach((linha, dy) => {
      [...linha].forEach((pixel, dx) => {
        if (pixel !== '.') grid[y + dy][x + dx] = pixel;
      });
    });
  }
  return grid.map((linha) => linha.join(''));
}

// Comendo: a folha fica entre as patas e as mordidas descem do topo.
const SITTING = [
  '..d........d..',
  '...d......d...',
  '....bbbbbb....',
  '...bhebbebb...',
  '...bbebbebb...',
  '....bbddbb....',
  '.bb..bbbb..bb.',
  'bhbbd....dbbbb',
  'bbbbbbbbbbbbbb',
  '.dd.dd..dd.dd.',
];

const LEAVES = [
  ['.llll.', 'llllgl', 'llggll', '.gll..'],
  ['.l..l.', 'll..gl', 'llggll', '.gll..'],
  ['......', 'l....l', 'llggll', '.gll..'],
];

function eating({ bite = 0, chew = false, blink = false }) {
  const parts = [[4, 5, LEAVES[bite]]];
  // Mastigando a boca fecha; piscando sobra a linha de baixo do olho.
  if (chew && bite) parts.push([6, 5, ['bb']]);
  if (blink) parts.push([5, 3, ['b..b', 'd..d']]);
  return paint(SITTING, parts);
}

// Procurando: a lupa cobre um olho, que aparece ampliado dentro dela.
const SEARCHING = [
  '..d........d......',
  '...d......d.......',
  '....bbbbbb........',
  '...bhebbbbb.......',
  '...bbebbbbb.......',
  '....bbddbb........',
  '.bb..bbbb..bb.....',
  'bhbbbbbbbbbbbb....',
  'bbbbbbbbbbbbbb....',
  '.dd.dd..dd.dd.....',
];

const LENS = [
  '.mmmm.',
  'mnnnnm',
  'mnnnnm',
  'mnnnnm',
  '.mmmm.',
];

function searching({ shift = 0, eye = 0 }) {
  const x = 7 + shift;
  return paint(SEARCHING, [
    [x, 1, LENS],
    [x + 1 + eye, 2, ['we', 'ee']],
    // O cabo desce ate a pata.
    [x + 4, 5, ['m..', '.m.', '..m']],
  ]);
}

// Em duvida: olha para cima, para a lista, com uma interrogacao.
const WONDERING = [
  '..d......d........',
  '...d....d.........',
  '....bbbbbb........',
  '...bhbbbbbb.......',
  '...bbbbbbbb.......',
  '....bbddbb........',
  '.bb..bbbb..bb.....',
  'bhbbbbbbbbbbbb....',
  'bbbbbbbbbbbbbb....',
  '.dd.dd..dd.dd.....',
];

const QUESTION = ['.qq.', 'q..q', '...q', '..q.', '....', '..q.'];

function wondering({ lift = 0, look = 0 }) {
  return paint(WONDERING, [
    [5 + look, 2, ['e..e', 'e..e']],
    [13, lift, QUESTION],
  ]);
}

const SCENES = {
  eating: [
    eating({}),
    eating({ chew: true }),
    eating({ bite: 1 }),
    eating({ bite: 1, chew: true }),
    eating({ bite: 2 }),
    eating({ bite: 2, chew: true }),
    eating({ bite: 2, blink: true }),
  ],
  searching: [
    searching({}),
    searching({ eye: 1 }),
    searching({ eye: 2 }),
    searching({ shift: 1, eye: 1 }),
    searching({ shift: 1 }),
  ],
  wondering: [
    wondering({}),
    wondering({ lift: 1 }),
    wondering({ look: 1 }),
    wondering({ lift: 1, look: 1 }),
  ],
};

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

module.exports = { FRAMES, SCENES, PALETTE, SPRITE_WIDTH, HEIGHT, positionAt, place, toCells, trail };
