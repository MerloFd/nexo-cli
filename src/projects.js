const fs = require('fs');
const os = require('os');
const path = require('path');
const { normalizeDir } = require('./paths');

const chave = (dir) => (/^[a-zA-Z]:/.test(dir) ? dir.toLowerCase() : dir);

// Um worktree tem um arquivo ".git" apontando para <repo>/.git/worktrees/<nome>:
// o projeto e o repositorio principal. Submodulo tambem usa arquivo, mas aponta
// para .git/modules e continua sendo um projeto proprio.
function rootFromGitFile(dir, gitFile) {
  try {
    const match = fs.readFileSync(gitFile, 'utf8').match(/^gitdir:\s*(.+?)\s*$/m);
    if (!match) return dir;
    const gitDir = path.resolve(dir, match[1]);
    const principal = gitDir.match(/^(.*)[\\/]\.git[\\/]worktrees[\\/][^\\/]+$/);
    return principal ? normalizeDir(principal[1]) : dir;
  } catch {
    return dir;
  }
}

// Um repositorio na propria home (dotfiles) engoliria todo projeto sem git
// debaixo dela, por isso a subida para antes dele.
function findRoot(dir, home = os.homedir()) {
  const limite = chave(normalizeDir(home));
  let atual = dir;

  while (chave(normalizeDir(atual)) !== limite) {
    const git = path.join(atual, '.git');
    try {
      const stat = fs.statSync(git);
      return stat.isDirectory() ? normalizeDir(atual) : rootFromGitFile(atual, git);
    } catch {
      const pai = path.dirname(atual);
      if (pai === atual) break;
      atual = pai;
    }
  }

  return dir;
}

function resolveDir(dir, home) {
  if (!dir || !fs.existsSync(dir)) return { root: dir || '', missing: true, sub: null };

  const root = findRoot(dir, home);
  if (chave(root) === chave(dir)) return { root, missing: false, sub: null };

  const dentro = chave(dir).startsWith(chave(root) + path.sep);
  return { root, missing: false, sub: dentro ? dir.slice(root.length + 1) : path.basename(dir) };
}

const baseName = (root) => path.basename(root) || root;

// Duas pastas com o mesmo nome em lugares diferentes ganham a pasta pai.
function labelsFor(roots) {
  const repetidos = new Map();
  for (const root of roots) {
    const nome = baseName(root).toLowerCase();
    repetidos.set(nome, (repetidos.get(nome) || 0) + 1);
  }

  return new Map(
    roots.map((root) => {
      const nome = baseName(root);
      if (repetidos.get(nome.toLowerCase()) < 2) return [root, nome];
      return [root, `${path.basename(path.dirname(root))}${path.sep}${nome}`];
    })
  );
}

// Acrescenta a cada sessao o projeto a que ela pertence. O disco e consultado
// uma vez por pasta, nao por sessao.
function assignProjects(items, { home } = {}) {
  const porDir = new Map();
  for (const item of items) {
    if (!porDir.has(item.dir)) porDir.set(item.dir, resolveDir(item.dir, home));
  }

  const roots = new Map();
  for (const { root } of porDir.values()) roots.set(chave(root), root);
  const labels = labelsFor([...roots.values()]);

  return items.map((item) => {
    const { root, missing, sub } = porDir.get(item.dir);
    const canonico = roots.get(chave(root));
    return { ...item, project: chave(root), projectName: labels.get(canonico), missing, subdir: sub };
  });
}

// Ordem por atividade mais recente; pastas que nao existem mais vao pro fim.
function listProjects(items) {
  const projetos = new Map();

  for (const item of items) {
    let projeto = projetos.get(item.project);
    if (!projeto) {
      projeto = { key: item.project, name: item.projectName, missing: item.missing, count: 0, mtime: 0, agents: [] };
      projetos.set(item.project, projeto);
    }
    projeto.count++;
    projeto.mtime = Math.max(projeto.mtime, item.mtime || 0);
    projeto.missing = projeto.missing && item.missing;
    if (item.agent && !projeto.agents.includes(item.agent)) projeto.agents.push(item.agent);
  }

  return [...projetos.values()].sort((a, b) => a.missing - b.missing || b.mtime - a.mtime);
}

module.exports = { findRoot, resolveDir, assignProjects, listProjects };
