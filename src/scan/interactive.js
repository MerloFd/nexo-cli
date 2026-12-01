const fs = require('fs');
const { flattenFindings } = require('../ui/scanState');
const { isPossiblyActive } = require('./redact');
const { redactSession } = require('./redactSession');
const { loadScreen } = require('../ui/load');

// A sessao pode ter voltado a ser usada depois do scan: vale a data do arquivo
// agora, se ela for mais nova.
function ultimaEscrita(row) {
  try {
    return Math.max(row.mtime, fs.statSync(row.filePath).mtimeMs);
  } catch {
    return row.mtime;
  }
}

// Agrupa as chaves selecionadas por sessao - uma sessao pode ter varios
// achados marcados, e cada sessao so deve ser limpa uma vez. Sessao
// possivelmente ativa (mexida ha pouco) fica de fora, mesma protecao que
// "--redact" ja aplica.
function porSessao(rows, keys) {
  const grupos = new Map();
  const puladas = [];

  for (const key of keys) {
    const row = rows.find((r) => r.key === key);
    if (!row) continue;

    // Agrupa por sessionId, nao por filePath: a unidade de redact e a SESSAO
    // (que no Codex sao dois destinos - rollout e banco), e uma sessao do
    // Codex sem rollout tem filePath null. Chavear por null fundia sessoes
    // diferentes no mesmo grupo e a segunda era descartada em silencio.
    if (!grupos.has(row.sessionId)) grupos.set(row.sessionId, { row, only: new Set() });
    grupos.get(row.sessionId).only.add(`${row.rule}|${row.masked}`);
  }

  const alvo = [];
  for (const grupo of grupos.values()) {
    if (isPossiblyActive(ultimaEscrita(grupo.row))) puladas.push(grupo.row);
    else alvo.push(grupo);
  }

  return { alvo, puladas };
}

// Campo "result" (nao "row") de proposito: mesmo formato que
// applyRedactions() ja produz em commands/scan.js, pra reusar
// printRedactReport sem duplicar a logica de impressao. A limpeza em si vem
// de redactSession, o mesmo do --redact direto - inclusive o banco do Codex.
function applyRedaction(rows, keys) {
  const { alvo, puladas } = porSessao(rows, keys);
  const resultados = alvo.map(({ row, only }) => ({ result: row, outcome: redactSession(row, only) }));

  // Banco ocupado nao e falha: e "tente de novo com o Codex fechado". Vai
  // para a mesma lista de puladas que a checagem de mtime alimenta.
  const ocupadas = resultados.filter((e) => e.outcome.dbBusy).map((e) => e.result);
  const feitas = resultados.filter((e) => !e.outcome.dbBusy);

  return { feitas, puladas: [...puladas, ...ocupadas] };
}

// A redacao acontece dentro da tela; o que volta daqui e o resumo dela, para o
// comando imprimir e decidir o exit code.
async function runInteractiveScan(results) {
  const rows = flattenFindings(results);
  const { runScan } = await loadScreen('scan');
  const { redaction } = await runScan(rows);

  return redaction || null;
}

module.exports = { runInteractiveScan, applyRedaction };
