const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { scanFile, scanSessions, groupFindings, mask, matchRules, scrub } = require('../src/scan');
const { isPlaceholder } = require('../src/scan/patterns');
const { shannon, entropyFindings } = require('../src/scan/entropy');

// Os valores de teste sao montados em tempo de execucao, nunca escritos
// inteiros aqui: um scanner de segredo casa pelo FORMATO, e uma credencial
// falsa com formato valido dispara alerta e polui o historico do repositorio
// do mesmo jeito que uma real. Concatenar mantem o teste honesto sem deixar
// nenhuma string escaneavel no codigo-fonte.
const repetir = (letra, n) => letra.repeat(n);
const b64 = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');

const SENHA_FALSA = ['Zx9', 'Kq2', 'Lm8', 'Pw4'].join('');

const FAKE = {
  aws: `AK${'IA'}${repetir('Q', 16)}`,
  github: `gh${'p_'}${repetir('Z', 36)}`,
  anthropic: `sk-${'ant-'}${repetir('Q', 24)}`,
  google: `AI${'za'}${repetir('W', 35)}`,
  jwt: [b64({ alg: 'HS256' }), b64({ sub: '1234567890' }), repetir('Q', 20)].join('.'),
  conexao: `my${'sql'}://raiz:${SENHA_FALSA}@db.interno:3306/loja`,
  pemBody: `MII${repetir('Q', 60)}`,
};

function escrever(linhas) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexo-scan-'));
  const file = path.join(dir, 'sessao.jsonl');
  fs.writeFileSync(file, linhas.join('\n'), 'utf8');
  return file;
}

function regras(texto) {
  return matchRules(texto).map((f) => f.rule);
}

test('reconhece credenciais de formato conhecido', () => {
  assert.ok(regras(`chave: ${FAKE.aws}`).includes('aws-access-key'));
  assert.ok(regras(`token ${FAKE.github}`).includes('github-token'));
  assert.ok(regras(`key ${FAKE.anthropic}`).includes('anthropic-key'));
  assert.ok(regras(`g ${FAKE.google}`).includes('google-api-key'));
  assert.ok(regras(`t ${FAKE.jwt}`).includes('jwt'));
  assert.ok(regras(`db ${FAKE.conexao}`).includes('connection-string'));
  assert.ok(regras(`-----BEGIN RSA PRIVATE KEY-----\n${FAKE.pemBody}`).includes('private-key'));
});

test('pega credencial literal de banco no codigo', () => {
  const codigo = `new mysqli("localhost", "raiz_admin", "${SENHA_FALSA}", "loja")`;
  assert.ok(regras(codigo).includes('mysqli-literal'));
});

test('regras de formato conhecido sao de alta confianca', () => {
  const achados = matchRules(`chave: ${FAKE.aws}`);
  assert.strictEqual(achados[0].confidence, 'alta');
});

test('placeholder de documentacao nao vira achado', () => {
  ['xxxxxxxx', 'your-token-here', 'changeme', 'SUA_CHAVE', '<seu-token>', '${API_KEY}', '%TOKEN%']
    .forEach((v) => assert.ok(isPlaceholder(v), `deveria ignorar: ${v}`));
});

test('codigo citado nao vira achado', () => {
  assert.ok(isPlaceholder('md5($_POST[senha])'), 'chamada de funcao');
  assert.ok(isPlaceholder('{{API_KEY}}'), 'template');
  assert.strictEqual(regras('password = md5($senha)').length, 0);
});

test('atribuicao de valor obvio nao vira achado', () => {
  assert.strictEqual(regras('PASSWORD=password').length, 0);
  assert.strictEqual(regras('SECRET=secret').length, 0);
});

test('atribuicao com valor aleatorio vira achado de media confianca', () => {
  const achados = matchRules(`DB_PASSWORD=${SENHA_FALSA}Rt6`);
  assert.strictEqual(achados.length, 1);
  assert.strictEqual(achados[0].confidence, 'media');
});

test('entropia de Shannon separa aleatorio de palavra', () => {
  assert.ok(shannon(`${SENHA_FALSA}Rt6Vb3Nh7`) > 3.5);
  assert.ok(shannon('passwordpassword') < 3);
});

test('entropia so acusa perto de palavra sensivel', () => {
  const solto = `commit ${SENHA_FALSA}Rt6Vb3Nh7Jd5Fg1Ss`;
  const proximo = `token: ${SENHA_FALSA}Rt6Vb3Nh7Jd5Fg1Ss`;

  assert.strictEqual(entropyFindings(solto).length, 0, 'sem contexto, nao acusa');
  assert.strictEqual(entropyFindings(proximo).length, 1, 'com contexto, acusa');
});

test('ruido conhecido nao vira achado de entropia', () => {
  const casos = [
    'token req_011Cf5ezuh5PNGyDuJLqHchp',
    'token 550e8400-e29b-41d4-a716-446655440000',
    'api /home/usuario/public_html/modulos/pages/plataforma',
    'token origin/fix-webservice-token-opcional-e-doc',
  ];

  casos.forEach((c) => assert.strictEqual(entropyFindings(c).length, 0, `deveria ignorar: ${c}`));
});

test('mascara nunca devolve o valor inteiro', () => {
  const m = mask(FAKE.aws);
  assert.ok(!m.includes(FAKE.aws));
  assert.ok(m.startsWith('AKI'));
  assert.ok(m.includes('*'));
  assert.strictEqual(mask('curto'), '*****', 'valor curto some por completo');
});

test('varre arquivo e aponta a linha', async () => {
  const file = escrever([
    JSON.stringify({ type: 'user', message: { role: 'user', content: 'oi' } }),
    JSON.stringify({ type: 'user', message: { role: 'user', content: `minha chave ${FAKE.aws}` } }),
  ]);

  const achados = await scanFile(file);
  assert.strictEqual(achados.length, 1);
  assert.strictEqual(achados[0].line, 2);
  assert.strictEqual(achados[0].rule, 'aws-access-key');
});

test('texto escapado em JSON nao corrompe o valor detectado', async () => {
  const file = escrever([
    JSON.stringify({ message: { content: `config: "senha" e ${FAKE.aws}\\n proxima linha` } }),
  ]);

  const achados = await scanFile(file);
  const aws = achados.find((f) => f.rule === 'aws-access-key');
  assert.ok(aws);
  assert.strictEqual(aws.length, FAKE.aws.length, 'nao arrastou barra de escape');
});

test('arquivo inexistente devolve lista vazia em vez de quebrar', async () => {
  assert.deepStrictEqual(await scanFile('C:\\nao\\existe\\x.jsonl'), []);
});

test('mesmo segredo repetido vira um achado com contagem', () => {
  const agrupado = groupFindings([
    { line: 10, rule: 'aws-access-key', label: 'AWS', confidence: 'alta', masked: 'AKI***AA', length: 20 },
    { line: 4, rule: 'aws-access-key', label: 'AWS', confidence: 'alta', masked: 'AKI***AA', length: 20 },
    { line: 7, rule: 'jwt', label: 'JWT', confidence: 'alta', masked: 'eyJ***ZZ', length: 60 },
  ]);

  assert.strictEqual(agrupado.length, 2);
  const aws = agrupado.find((f) => f.rule === 'aws-access-key');
  assert.strictEqual(aws.occurrences, 2);
  assert.strictEqual(aws.firstLine, 4, 'guarda a primeira ocorrencia');
});

test('alta confianca aparece antes do que precisa conferencia', () => {
  const agrupado = groupFindings([
    { line: 1, rule: 'high-entropy', label: 'E', confidence: 'baixa', masked: 'a***b', length: 30 },
    { line: 2, rule: 'assignment', label: 'A', confidence: 'media', masked: 'c***d', length: 20 },
    { line: 3, rule: 'aws-access-key', label: 'W', confidence: 'alta', masked: 'e***f', length: 20 },
  ]);

  assert.deepStrictEqual(agrupado.map((f) => f.confidence), ['alta', 'media', 'baixa']);
});

function sessaoDe(filePath) {
  const stat = fs.statSync(filePath);
  return { agent: 'claude', sessionId: 'id1', dir: 'C:\\DEV', filePath, mtime: stat.mtimeMs, title: null };
}

test('scanSessions nao rele um arquivo que nao mudou desde o ultimo scan', async (t) => {
  const file = escrever([JSON.stringify({ message: { content: `chave: ${FAKE.aws}` } })]);
  const cacheFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'nexo-scan-cache-')), 'cache.json');

  const leituras = t.mock.method(fs, 'createReadStream');

  const primeira = await scanSessions([sessaoDe(file)], { cacheFile });
  assert.strictEqual(primeira[0].findings.length, 1, 'acha o segredo na primeira leitura');
  assert.strictEqual(leituras.mock.calls.length, 1);

  const segunda = await scanSessions([sessaoDe(file)], { cacheFile });
  assert.deepStrictEqual(segunda[0].findings, primeira[0].findings, 'mesmo resultado, vindo do cache');
  assert.strictEqual(leituras.mock.calls.length, 1, 'nao releu o arquivo - o cache resolveu sozinho');

  fs.rmSync(cacheFile, { force: true });
});

test('NEXO_NO_CACHE=1 ignora o cache do scan e rele sempre', async (t) => {
  const file = escrever([JSON.stringify({ message: { content: `chave: ${FAKE.aws}` } })]);
  const cacheFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'nexo-scan-cache-')), 'cache.json');
  const leituras = t.mock.method(fs, 'createReadStream');

  const antes = process.env.NEXO_NO_CACHE;
  process.env.NEXO_NO_CACHE = '1';

  await scanSessions([sessaoDe(file)], { cacheFile });
  await scanSessions([sessaoDe(file)], { cacheFile });
  assert.strictEqual(leituras.mock.calls.length, 2, 'com NEXO_NO_CACHE, sempre rele');

  if (antes === undefined) delete process.env.NEXO_NO_CACHE;
  else process.env.NEXO_NO_CACHE = antes;
  fs.rmSync(cacheFile, { force: true });
});

test('scanSessions tambem cacheia o "nada encontrado" - nao so os achados', async (t) => {
  const file = escrever(['linha comum, sem segredo nenhum']);
  const cacheFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'nexo-scan-cache-')), 'cache.json');
  const leituras = t.mock.method(fs, 'createReadStream');

  const primeira = await scanSessions([sessaoDe(file)], { cacheFile });
  const segunda = await scanSessions([sessaoDe(file)], { cacheFile });

  assert.strictEqual(primeira.length, 0);
  assert.strictEqual(segunda.length, 0);
  assert.strictEqual(leituras.mock.calls.length, 1, 'sessao limpa tambem entra no cache, nao so a com achado');

  fs.rmSync(cacheFile, { force: true });
});

test('reconhece os provedores acrescentados', () => {
  const casos = {
    'gitlab-token': `gl${'pat-'}${repetir('Q', 20)}`,
    'npm-token': `np${'m_'}${repetir('Q', 36)}`,
    'huggingface-token': `h${'f_'}${repetir('Q', 34)}`,
    'groq-key': `gs${'k_'}${repetir('Q', 52)}`,
    'supabase-key': `sb${'_secret_'}${repetir('Q', 31)}`,
    'stripe-webhook': `wh${'sec_'}${repetir('Q', 32)}`,
    'google-oauth-secret': `GOC${'SPX-'}${repetir('Q', 28)}`,
    'sendgrid-key': `S${'G.'}${repetir('Q', 22)}.${repetir('W', 43)}`,
    'mercadopago-token': `APP_${'USR-'}${repetir('7', 16)}-010203-${repetir('a', 32)}-${repetir('7', 9)}`,
    'digitalocean-token': `dop${'_v1_'}${repetir('a', 64)}`,
    'shopify-token': `shp${'at_'}${repetir('a', 32)}`,
    'telegram-token': `${repetir('7', 10)}:A${'A'}${repetir('Q', 33)}`,
    'discord-webhook': `https://discord.com/api/web${'hooks'}/123456/${repetir('Q', 68)}`,
    'slack-webhook': `https://hooks.slack.com/serv${'ices'}/T0000QQQ/B0000QQQ/${repetir('Q', 24)}`,
    'aws-secret-key': `aws_secret_access_key = ${repetir('Qw', 20)}`,
    'laravel-app-key': `APP_${'KEY'}=base64:${repetir('Q', 43)}=`,
  };

  for (const [regra, texto] of Object.entries(casos)) {
    const achado = matchRules(texto).find((f) => f.rule === regra);
    assert.ok(achado, `nao reconheceu ${regra}`);
    assert.strictEqual(achado.confidence, 'alta', regra);
  }
});

test('atribuicao pega prefixo, JSON e array do PHP', () => {
  for (const texto of [
    `MAIL_PASSWORD=${SENHA_FALSA}`,
    `"password": "${SENHA_FALSA}"`,
    `'client_secret' => '${SENHA_FALSA}'`,
    `AUTH_TOKEN: ${SENHA_FALSA}`,
  ]) {
    assert.deepStrictEqual(regras(texto), ['assignment'], texto);
  }
});

test('codigo e saida de ferramenta nao viram atribuicao', () => {
  for (const texto of [
    'password: process.env.DB_PASSWORD',
    "'password' => 'required|min:8|confirmed'",
    'token = config.services.stripe_key',
    'SECRET: STRIPE_SECRET_KEY',
    'senha: 30:DB_PASSWORD=Zx9Kq2Lm',
    'API_KEY=__SUA_CHAVE__',
  ]) {
    assert.deepStrictEqual(regras(texto), [], texto);
  }
});

test('regiao e outras variaveis perto de palavra sensivel nao sao entropia', () => {
  assert.strictEqual(entropyFindings('secret AWS_DEFAULT_REGION=sa-east-1-zona-b').length, 0);
});

test('cabecalho de chave sem o corpo e so media confianca', () => {
  const [achado] = matchRules('o scan procura -----BEGIN RSA PRIVATE KEY----- no texto');

  assert.strictEqual(achado.rule, 'private-key-header');
  assert.strictEqual(achado.confidence, 'media');
});

test('chave privada com numeracao de linha continua sendo alta', () => {
  const texto = `     1\t-----BEGIN PRIVATE KEY-----\n     2\t${FAKE.pemBody}`;

  assert.deepStrictEqual(regras(texto), ['private-key']);
});

test('JWT anon ou vencido perde a alta confianca', () => {
  const jwt = (payload) => [b64({ alg: 'HS256' }), b64(payload), repetir('Q', 20)].join('.');

  assert.strictEqual(matchRules(jwt({ role: 'anon', iss: 'supabase' }))[0].confidence, 'baixa');
  assert.strictEqual(matchRules(jwt({ sub: '1234567890', exp: 1000 }))[0].confidence, 'media');
  assert.strictEqual(matchRules(jwt({ role: 'service_role', iss: 'supabase' }))[0].confidence, 'alta');
});

test('o mesmo valor nao conta duas vezes', () => {
  assert.deepStrictEqual(regras(`API_KEY=${FAKE.anthropic}`), ['anthropic-key']);
});

test('acha credencial depois de 20 mil caracteres na mesma linha', async () => {
  const file = escrever([JSON.stringify({ message: { content: `${'palavra '.repeat(4000)}${FAKE.aws}` } })]);

  assert.deepStrictEqual((await scanFile(file)).map((f) => f.rule), ['aws-access-key']);
});

test('scrub mascara credenciais e preserva o resto', () => {
  const pem = `-----BEGIN PRIVATE KEY-----\n${FAKE.pemBody}\n-----END PRIVATE KEY-----`;
  const texto = scrub(`chave ${FAKE.aws}, DB_PASSWORD=${SENHA_FALSA}\n${pem}\nfim do texto`);

  for (const segredo of [FAKE.aws, SENHA_FALSA, FAKE.pemBody]) assert.ok(!texto.includes(segredo));
  assert.ok(texto.includes('DB_PASSWORD=[REDACTED]'));
  assert.ok(texto.endsWith('fim do texto'));
});
