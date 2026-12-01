const fs = require('fs');
const { matchRules, mask, unescapeJson } = require('./index');

// A regra de chave privada so marca a linha "-----BEGIN...-----" como sinal
// de que ha uma chave ali - o corpo em base64 que vem depois (o segredo de
// verdade) fica fora do casamento. Redigir so o cabecalho deixaria a chave
// inteira exposta logo abaixo; por isso, so para chave privada, o alvo do
// redact e o bloco inteiro (ate o END, ou ate o fim do texto se ele faltar).
const BLOCO_PEM_RE = /-----BEGIN [^-\n]*PRIVATE KEY[^-\n]*-----[\s\S]*?(?:-----END [^-\n]*-----|$)/g;

const chaveDe = (hit) => `${hit.rule}|${mask(hit.value)}`;

// Sem selecao entra so a alta confianca (o --redact automatico): os formatos
// que so existem em credencial de verdade. "only" traz o que o usuario marcou e
// confirmou na tela (chave "regra|mascara", o mesmo par que agrupa achados em
// scan/index.js), inclusive os de media confianca.
const escolhidos = (texto, only) =>
  matchRules(texto).filter((hit) => (only ? only.has(chaveDe(hit)) : hit.confidence === 'alta'));

function findSecretsInValue(value, only) {
  const secrets = [];

  for (const hit of escolhidos(value, only)) {
    if (hit.rule === 'private-key') {
      for (const bloco of value.matchAll(BLOCO_PEM_RE)) secrets.push(bloco[0]);
    } else {
      secrets.push(hit.value);
    }
  }

  return secrets;
}

function redactValue(value, secrets, countRef) {
  let out = value;
  for (const secret of secrets) {
    if (out.includes(secret)) {
      out = out.split(secret).join('[REDACTED]');
      countRef.count++;
    }
  }
  return out;
}

// Percorre toda string dentro do objeto (mensagem, saida de ferramenta, campo
// aninhado) e troca cada ocorrencia literal do segredo por [REDACTED].
function redactObject(node, secrets, countRef) {
  if (typeof node === 'string') return redactValue(node, secrets, countRef);
  if (Array.isArray(node)) return node.map((item) => redactObject(item, secrets, countRef));
  if (node && typeof node === 'object') {
    const out = {};
    for (const [key, value] of Object.entries(node)) out[key] = redactObject(value, secrets, countRef);
    return out;
  }
  return node;
}

const IDLE_MS = 5 * 60 * 1000;

// Uma sessao mexida ha pouco pode estar aberta num agente ativo agora, que
// anexa linha por linha - reescrever o arquivo por baixo dele corromperia o
// proximo append. Sem um jeito de perguntar "esta em uso?", a defesa possivel
// e nao mexer no que mudou ha pouco tempo.
function isPossiblyActive(mtimeMs, now = Date.now()) {
  return now - mtimeMs < IDLE_MS;
}

function parse(linha) {
  if (!linha.trim()) return null;
  try {
    return JSON.parse(linha);
  } catch {
    return null;
  }
}

// O scan le a linha inteira, e algumas regras dependem do nome do campo
// ({"aws_secret_access_key": "..."}). Olhar so cada string separada deixava
// passar o que o scan mostrava, entao os dois jeitos de ler sao somados.
function coletar(linha, entry, only, secrets) {
  for (const hit of escolhidos(unescapeJson(linha), only)) {
    if (hit.rule !== 'private-key') secrets.add(hit.value);
  }
  (function andar(node) {
    if (typeof node === 'string') findSecretsInValue(node, only).forEach((s) => secrets.add(s));
    else if (node && typeof node === 'object') Object.values(node).forEach(andar);
  })(entry);
}

// Le a sessao inteira, junta os valores escolhidos e so depois troca: o mesmo
// segredo costuma reaparecer em linhas sem o contexto que o denunciou. Cada
// linha e um JSON independente, e so as que mudaram sao reescritas. Linha que
// nao e JSON valido fica como esta - forcar o parse quebraria o arquivo.
//
// "remaining" lista os achados que continuam no arquivo, para ninguem ler
// "0 removidos" como se estivesse limpo.
function redactFile(filePath, { only = null } = {}) {
  let raw;
  let stat;
  try {
    stat = fs.statSync(filePath);
    raw = fs.readFileSync(filePath, 'utf8');
  } catch (err) {
    return { changed: 0, error: err.message };
  }

  const linhas = raw.split('\n');
  const entradas = linhas.map(parse);
  const secrets = new Set();
  linhas.forEach((linha, i) => {
    if (entradas[i] !== null) coletar(linha, entradas[i], only, secrets);
  });

  // O maior primeiro, para um valor contido em outro nao deixar sobra.
  const alvos = [...secrets].sort((a, b) => b.length - a.length);
  const countRef = { count: 0 };
  const saida = linhas.map((linha, i) => {
    if (entradas[i] === null) return linha;
    const antes = countRef.count;
    const limpo = redactObject(entradas[i], alvos, countRef);
    return countRef.count === antes ? linha : JSON.stringify(limpo);
  });

  const sobras = new Set(saida.flatMap((linha) => escolhidos(unescapeJson(linha), only).map(chaveDe)));
  const resultado = { changed: countRef.count };
  if (sobras.size) resultado.remaining = [...sobras];
  if (countRef.count === 0) return resultado;

  try {
    fs.writeFileSync(filePath, saida.join('\n'), 'utf8');
    // Mantem a data da sessao: com a data de agora ela passaria por "em uso" e
    // um segundo redact seria recusado. O segundo a mais invalida o cache.
    fs.utimesSync(filePath, stat.atime, new Date(stat.mtimeMs + 1000));
  } catch (err) {
    return { changed: 0, error: err.message };
  }
  return resultado;
}

module.exports = {
  redactFile,
  isPossiblyActive,
  findSecretsInValue,
  redactValue,
  redactObject,
  IDLE_MS,
};
