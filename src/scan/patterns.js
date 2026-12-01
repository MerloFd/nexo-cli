// Regras com formato proprio: quando casam, a chance de falso positivo e
// baixa. Base conceitual nas regras do gitleaks (MIT), reescritas em JS.
// confidence 'alta' = o formato so existe em credencial de verdade.
// 'media' = depende de contexto e pede conferencia humana.
const RULES = [
  { id: 'aws-access-key', label: 'AWS access key', confidence: 'alta', re: /\b((?:AKIA|ASIA|ABIA|ACCA)[0-9A-Z]{16})\b/g },
  { id: 'github-token', confidence: 'alta', label: 'Token do GitHub', re: /\b((?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36,})\b/g },
  { id: 'github-pat', confidence: 'alta', label: 'PAT do GitHub', re: /\b(github_pat_[A-Za-z0-9_]{20,})\b/g },
  { id: 'anthropic-key', confidence: 'alta', label: 'Chave da Anthropic', re: /\b(sk-ant-[A-Za-z0-9_-]{20,})\b/g },
  { id: 'openai-key', confidence: 'alta', label: 'Chave da OpenAI', re: /\b(sk-(?:proj-)?[A-Za-z0-9_-]{32,})\b/g },
  { id: 'slack-token', confidence: 'alta', label: 'Token do Slack', re: /\b(xox[baprs]-[A-Za-z0-9-]{10,})\b/g },
  { id: 'google-api-key', confidence: 'alta', label: 'Chave do Google', re: /\b(AIza[0-9A-Za-z_-]{35})\b/g },
  { id: 'stripe-key', confidence: 'alta', label: 'Chave do Stripe', re: /\b((?:sk|rk)_live_[0-9A-Za-z]{20,})\b/g },
  { id: 'gitlab-token', confidence: 'alta', label: 'Token do GitLab', re: /\b(glpat-[A-Za-z0-9_-]{20,})/g },
  { id: 'npm-token', confidence: 'alta', label: 'Token do npm', re: /\b(npm_[A-Za-z0-9]{36})\b/g },
  { id: 'huggingface-token', confidence: 'alta', label: 'Token do Hugging Face', re: /\b(hf_[A-Za-z0-9]{34,})\b/g },
  { id: 'groq-key', confidence: 'alta', label: 'Chave da Groq', re: /\b(gsk_[A-Za-z0-9]{48,})\b/g },
  { id: 'replicate-token', confidence: 'alta', label: 'Token do Replicate', re: /\b(r8_[A-Za-z0-9]{37})\b/g },
  { id: 'supabase-key', confidence: 'alta', label: 'Chave do Supabase', re: /\b(sb_secret_[A-Za-z0-9_-]{20,}|sbp_[a-f0-9]{40})/g },
  { id: 'stripe-webhook', confidence: 'alta', label: 'Segredo de webhook do Stripe', re: /\b(whsec_[A-Za-z0-9]{32,})\b/g },
  { id: 'google-oauth-secret', confidence: 'alta', label: 'Client secret do Google', re: /\b(GOCSPX-[A-Za-z0-9_-]{28})/g },
  { id: 'sendgrid-key', confidence: 'alta', label: 'Chave do SendGrid', re: /\b(SG\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43})/g },
  { id: 'mercadopago-token', confidence: 'alta', label: 'Token do Mercado Pago', re: /\b(APP_USR-\d{10,}-\d{6}-[a-f0-9]{32}-\d+)\b/g },
  { id: 'digitalocean-token', confidence: 'alta', label: 'Token da DigitalOcean', re: /\b(dop_v1_[a-f0-9]{64})\b/g },
  { id: 'shopify-token', confidence: 'alta', label: 'Token do Shopify', re: /\b(shp(?:at|ss|ca|pa)_[a-fA-F0-9]{32})\b/g },
  { id: 'telegram-token', confidence: 'alta', label: 'Token de bot do Telegram', re: /\b(\d{8,10}:AA[A-Za-z0-9_-]{33})/g },
  { id: 'discord-webhook', confidence: 'alta', label: 'Webhook do Discord', re: /(https:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[A-Za-z0-9_-]{60,})/g },
  { id: 'slack-webhook', confidence: 'alta', label: 'Webhook do Slack', re: /(https:\/\/hooks\.slack\.com\/services\/T[A-Z0-9]+\/B[A-Z0-9]+\/[A-Za-z0-9]{20,})/g },
  {
    id: 'aws-secret-key',
    confidence: 'alta',
    label: 'AWS secret access key',
    re: /aws_?secret_?access_?key["']?\s*(?:=>|[:=])\s*["']?([A-Za-z0-9/+]{40})(?![A-Za-z0-9/+=])/gi,
  },
  { id: 'laravel-app-key', confidence: 'alta', label: 'APP_KEY do Laravel', re: /APP_KEY\s*=\s*["']?(base64:[A-Za-z0-9+/]{43}=)/g },
  // So vira alta confianca com o corpo da chave junto. As alternativas do meio
  // cobrem a numeracao de linha que a leitura de arquivo acrescenta.
  {
    id: 'private-key',
    confidence: 'alta',
    label: 'Chave privada',
    re: /(-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP |ENCRYPTED )?PRIVATE KEY(?: BLOCK)?-----)(?=(?:\s|\\[rn]|\d+[\t:|\u2192]|[A-Za-z-]+: [^\n]*){0,40}[A-Za-z0-9+/]{30,})/g,
  },
  // So o cabecalho costuma ser codigo ou documentacao falando de chaves.
  {
    id: 'private-key-header',
    confidence: 'media',
    label: 'Cabecalho de chave privada sem o corpo',
    re: /(-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP |ENCRYPTED )?PRIVATE KEY(?: BLOCK)?-----)(?!(?:\s|\\[rn]|\d+[\t:|\u2192]|[A-Za-z-]+: [^\n]*){0,40}[A-Za-z0-9+/]{30,})/g,
  },
  { id: 'jwt', confidence: 'alta', label: 'JWT', re: /\b(eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})\b/g },
  { id: 'bearer-token', confidence: 'media', label: 'Token em cabecalho Authorization', re: /Authorization["']?\s*[:=]\s*["']?(?:Bearer|token)\s+([A-Za-z0-9._~+/-]{20,}=*)/gi },
  { id: 'url-password', confidence: 'media', label: 'URL com usuario e senha', re: /\bhttps?:\/\/[^\s:@/"']+:([^\s:@/"']{6,})@[^\s"']+/g },
  {
    id: 'connection-string',
    confidence: 'alta',
    label: 'String de conexao com senha',
    re: /\b((?:mysql|mariadb|postgres(?:ql)?|mongodb(?:\+srv)?|rediss?|amqps?|smtps?|s?ftp):\/\/[^\s:@/"']*:([^\s:@/"']{4,})@[^\s"']+)/g,
  },
  {
    id: 'mysqli-literal',
    confidence: 'alta',
    label: 'Credencial de banco no codigo',
    re: /new\s+mysqli\s*\(\s*["'][^"']*["']\s*,\s*["']([^"']{2,})["']\s*,\s*["']([^"']{4,})["']/g,
  },
  // Aceita prefixo (MAIL_PASSWORD), chave entre aspas (JSON) e "=>" (PHP).
  {
    id: 'assignment',
    confidence: 'media',
    label: 'Segredo atribuido em variavel',
    re: /\b((?:[A-Za-z0-9]+_)*(?:PASSWORD|PASSWD|PWD|SENHA|SECRET|SECRET_?KEY|API_?KEY|ACCESS_?KEY|ACCESS_?TOKEN|AUTH_?TOKEN|REFRESH_?TOKEN|TOKEN|PRIVATE_?KEY|CLIENT_?SECRET))["']?\s*(?:=>|[:=])\s*["']?([^\s"',;)\\]{6,})["']?/gi,
  },
];

// Valores que aparecem em documentacao e exemplo. Sinalizar isso como
// vazamento treina o usuario a ignorar o relatorio inteiro.
const PLACEHOLDERS = [
  /^x+$/i,
  /^\.{3,}$/,
  /^\*+$/,
  /^</,
  // Referencia a variavel nao e o segredo: e o nome de onde ele vem.
  /^[$%{]/,
  /^%[A-Z_]+%$/,
  /^(your|my|the)[-_]?/i,
  /^(change|replace|insert)[-_]?(me|this|here)/i,
  // Os logs sao em portugues: o placeholder tambem vem em portugues.
  /^(sua?|seus?|minha?|meus?)[-_]/i,
  /^(coloque|insira|troque|preencha)/i,
  /[-_]?aqui$/i,
  /^(test|fake|dummy|sample|example|placeholder|redacted|senha|password|secret|token|none|null|undefined|true|false)$/i,
  /^(abc|123|foo|bar|baz)/i,
  // Exemplo de documentacao com o miolo escondido.
  /x{6,}|\*{3,}|\.{3}|EXAMPLE/,
  /^__.*__$/,
];

// Valores que a regra generica captura e que sao codigo, nao segredo.
const CODE_VALUES = [
  // process.env.X, config.database.password, $request->password
  /^\$?[A-Za-z_]\w*(?:(?:\.|->|::)\$?[A-Za-z_]\w*)+$/,
  // Nome de outra variavel.
  /^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+$/,
  // Saida de grep: "30:DB_PASSWORD=..."
  /^(?:\d+:)?[A-Za-z_]\w*=/,
  // Palavras ligadas por hifen sao nome de coisa: "token: access-token".
  /^[a-z]+(?:-[a-z]+)+(?:-\d+)?$/,
  // Regra de validacao: "required|min:8"
  /^(?:required|nullable|sometimes|string|confirmed|hashed)\b.*[|:]/,
];

const isCodeValue = (value) => CODE_VALUES.some((re) => re.test(String(value).trim()));

function isPlaceholder(value) {
  const v = String(value).trim();
  if (v.length < 6) return true;

  // Chamada de funcao ou template: e codigo citado, nao o segredo em si.
  if (/[()[\]{}]/.test(v)) return true;

  return PLACEHOLDERS.some((re) => re.test(v));
}

module.exports = { RULES, isPlaceholder, isCodeValue };
