const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { assignProjects, listProjects } = require('../src/projects');
const { normalizeDir } = require('../src/paths');

function tree() {
  const base = normalizeDir(fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'nexo-proj-'))));
  const dir = (...partes) => {
    const full = path.join(base, ...partes);
    fs.mkdirSync(full, { recursive: true });
    return full;
  };
  return { base, dir };
}

const sessao = (dir, mtime = 1) => ({ dir, mtime, agent: 'claude' });

test('subpasta de um repositorio entra no projeto da raiz', () => {
  const { base, dir } = tree();
  dir('app', '.git');
  const raiz = dir('app');
  const sub = dir('app', 'src', 'ui');

  const [a, b] = assignProjects([sessao(raiz), sessao(sub)], { home: base });

  assert.strictEqual(a.project, b.project);
  assert.strictEqual(a.subdir, null);
  assert.strictEqual(b.subdir, path.join('src', 'ui'));
  assert.strictEqual(b.projectName, 'app');
});

test('worktree entra no projeto do repositorio principal', () => {
  const { base, dir } = tree();
  const gitDir = dir('app', '.git', 'worktrees', 'feat');
  const worktree = dir('app-feat');
  fs.writeFileSync(path.join(worktree, '.git'), `gitdir: ${gitDir}\n`);

  const [a, b] = assignProjects([sessao(dir('app')), sessao(worktree)], { home: base });

  assert.strictEqual(a.project, b.project);
  assert.strictEqual(b.subdir, 'app-feat');
});

test('submodulo continua sendo um projeto proprio', () => {
  const { base, dir } = tree();
  dir('app', '.git', 'modules', 'lib');
  const sub = dir('app', 'lib');
  fs.writeFileSync(path.join(sub, '.git'), 'gitdir: ../.git/modules/lib\n');

  const [a, b] = assignProjects([sessao(dir('app')), sessao(sub)], { home: base });

  assert.notStrictEqual(a.project, b.project);
});

test('sem git, o projeto e a propria pasta', () => {
  const { base, dir } = tree();

  const [a, b] = assignProjects([sessao(dir('solta')), sessao(dir('solta', 'dentro'))], { home: base });

  assert.notStrictEqual(a.project, b.project);
});

test('repositorio na home nao engole as pastas debaixo dela', () => {
  const { base, dir } = tree();
  dir('.git');

  const [a] = assignProjects([sessao(dir('solta'))], { home: base });

  assert.strictEqual(a.projectName, 'solta');
});

test('nomes repetidos ganham a pasta pai', () => {
  const { base, dir } = tree();

  const [a, b] = assignProjects([sessao(dir('um', 'api')), sessao(dir('dois', 'api'))], { home: base });

  assert.strictEqual(a.projectName, path.join('um', 'api'));
  assert.strictEqual(b.projectName, path.join('dois', 'api'));
});

test('ordena por atividade e deixa pasta apagada no fim', () => {
  const { base, dir } = tree();
  const items = assignProjects(
    [sessao(path.join(base, 'sumiu'), 30), sessao(dir('velho'), 10), sessao(dir('novo'), 20)],
    { home: base }
  );

  const lista = listProjects(items);

  assert.deepStrictEqual(lista.map((p) => p.name), ['novo', 'velho', 'sumiu']);
  assert.strictEqual(lista[2].missing, true);
});

test('raiz de drive mantem a barra', () => {
  assert.strictEqual(normalizeDir('c:'), 'C:\\');
  assert.strictEqual(normalizeDir('C:\\'), 'C:\\');
});
