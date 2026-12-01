// Formatador do Markdown que os agentes escrevem: titulos, listas, codigo,
// tabelas, citacoes, negrito, italico e links. Devolve linhas ja quebradas na
// largura, com codigos ANSI.
import wrapAnsi from 'wrap-ansi';
import stringWidth from 'string-width';

const sgr = (abre, fecha) => (texto) => `\x1b[${abre}m${texto}\x1b[${fecha}m`;
const bold = sgr('1', '22');
const dim = sgr('2', '22');
const italic = sgr('3', '23');
const underline = sgr('4', '24');
const accent = sgr('38;2;122;162;247', '39');
const code = sgr('38;2;224;175;104', '39');

// O texto vem de um arquivo de sessao: um ESC que sobrasse seria interpretado
// pelo terminal. So a quebra de linha sobrevive.
const sanitize = (texto) =>
  String(texto)
    .replace(/\t/g, '  ')
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/g, '');

function inline(texto) {
  // Os trechos de codigo saem antes, para "**" dentro deles nao virar negrito.
  const trechos = [];
  const semCodigo = texto.replace(/(`+)(.+?)\1/g, (_, __, conteudo) => `\u0000${trechos.push(conteudo) - 1}\u0000`);

  return semCodigo
    .replace(/\[([^\]\n]+)\]\(([^)\s]+)\)/g, (_, rotulo) => underline(rotulo))
    .replace(/\*\*(?!\s)(.+?)(?<!\s)\*\*/g, (_, conteudo) => bold(conteudo))
    .replace(/(?<![\w*])\*(?![\s*])([^*]+?)(?<!\s)\*(?![\w*])/g, (_, conteudo) => italic(conteudo))
    .replace(/\u0000(\d+)\u0000/g, (_, i) => code(trechos[Number(i)]));
}

const wrap = (texto, largura, options) => wrapAnsi(texto, largura, { hard: true, ...options }).split('\n');

// Prefixo na primeira linha e recuo igual nas seguintes.
function hanging(prefixo, texto, largura) {
  const recuo = stringWidth(prefixo);
  return wrap(texto, Math.max(1, largura - recuo)).map((l, i) => `${i ? ' '.repeat(recuo) : prefixo}${l}`);
}

const cells = (linha) =>
  linha
    .trim()
    .replace(/^\||\|$/g, '')
    .split(/(?<!\\)\|/)
    .map((c) => c.trim().replace(/\\\|/g, '|'));

function table(linhas, largura) {
  const separador = (row) => row.every((c) => /^:?-+:?$/.test(c));
  const rows = linhas.map(cells);
  const temCabecalho = rows.length > 1 && separador(rows[1]);
  const corpo = rows.filter((row) => !separador(row)).map((row) => row.map(inline));
  const colunas = Math.max(0, ...corpo.map((row) => row.length));
  const larguras = Array.from({ length: colunas }, (_, i) => Math.max(...corpo.map((r) => stringWidth(r[i] || ''))));
  const cabe = larguras.reduce((a, b) => a + b, 0) + 3 * (colunas - 1) <= largura;

  return corpo.flatMap((row, n) => {
    const partes = cabe ? larguras.map((w, i) => `${row[i] || ''}${' '.repeat(w - stringWidth(row[i] || ''))}`) : row;
    const texto = partes.join(dim(' │ '));
    return wrap(n === 0 && temCabecalho ? bold(texto) : texto, largura);
  });
}

export function formatMarkdown(texto, largura) {
  const linhas = sanitize(texto).split('\n');
  const out = [];
  let cerca = null;

  for (let i = 0; i < linhas.length; i++) {
    const linha = linhas[i];
    const fence = linha.match(/^\s*(```|~~~)/);

    if (cerca) {
      if (fence && fence[1] === cerca) cerca = null;
      else out.push(...wrap(linha, Math.max(1, largura - 2), { trim: false }).map((l) => `${dim('▏')} ${code(l)}`));
      continue;
    }
    if (fence) {
      cerca = fence[1];
      continue;
    }

    if (/^\s*\|.*\|\s*$/.test(linha)) {
      let fim = i;
      while (fim + 1 < linhas.length && /^\s*\|.*\|\s*$/.test(linhas[fim + 1])) fim++;
      out.push(...table(linhas.slice(i, fim + 1), largura));
      i = fim;
      continue;
    }

    const titulo = linha.match(/^#{1,6}\s+(.*)/);
    const lista = linha.match(/^(\s*)([-*+]|\d+[.)])\s+(.*)/);
    const citacao = linha.match(/^\s*>\s?(.*)/);

    if (!linha.trim()) out.push('');
    else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(linha)) out.push(dim('─'.repeat(largura)));
    else if (titulo) out.push(...wrap(bold(accent(inline(titulo[1]))), largura));
    else if (lista) {
      const [, recuo, marca, conteudo] = lista;
      const prefixo = `${recuo.slice(0, 8)}${/\d/.test(marca) ? marca : '•'} `;
      out.push(...hanging(prefixo, inline(conteudo), largura));
    } else if (citacao) {
      out.push(...wrap(inline(citacao[1]), Math.max(1, largura - 2)).map((l) => `${dim('▏')} ${dim(l)}`));
    } else out.push(...wrap(inline(linha.trim()), largura));
  }

  return out;
}
