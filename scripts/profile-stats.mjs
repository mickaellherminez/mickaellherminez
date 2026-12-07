import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

const owner = 'mickaellherminez';
const npmMaintainer = 'mlherminez';
const registry = 'https://registry.npmjs.org';
const day = 86_400_000;
const dateOnly = (time) => new Date(time).toISOString().slice(0, 10);
const format = new Intl.NumberFormat('en-US');

async function getJson(url, headers = {}) {
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`${url} returned HTTP ${response.status}`);
  return response.json();
}

async function publicRepositories() {
  const headers = { Accept: 'application/vnd.github+json' };
  if (process.env.GH_TOKEN) headers.Authorization = `Bearer ${process.env.GH_TOKEN}`;
  const repositories = [];
  for (let page = 1; ; page++) {
    const batch = await getJson(
      `https://api.github.com/users/${owner}/repos?type=owner&per_page=100&page=${page}`,
      headers,
    );
    repositories.push(...batch.filter((repo) => repo.visibility === 'public' && !repo.fork));
    if (batch.length < 100) return repositories;
  }
}

async function npmPackages() {
  const packages = new Set(['vscode-theme-audit']);
  const search = encodeURIComponent(`maintainer:${npmMaintainer}`);
  const size = 100;
  for (let from = 0; ; from += size) {
    const result = await getJson(`${registry}/-/v1/search?text=${search}&size=${size}&from=${from}`);
    for (const { package: pkg } of result.objects) {
      const repository = (pkg.links?.repository ?? '').toLowerCase().replace(/^git[+]/, '');
      if (repository.startsWith(`https://github.com/${owner}/`)) {
        packages.add(pkg.name);
      }
    }
    if (from + size >= result.total || result.objects.length === 0) return [...packages].sort();
  }
}

async function downloadsSincePublication(name) {
  const path = encodeURIComponent(name);
  const api = 'https://api.npmjs.org/downloads/point';
  const [metadata, recent] = await Promise.all([
    getJson(`${registry}/${path}`),
    getJson(`${api}/last-month/${path}`),
  ]);
  const published = Date.parse(dateOnly(Date.parse(metadata.time.created)));
  const lastDay = Date.parse(recent.end);
  if (!Number.isFinite(lastDay)) throw new Error(`Invalid npm reporting end for ${name}`);

  let total = 0;
  for (let from = published; from <= lastDay; from += 365 * day) {
    const first = dateOnly(from);
    const last = dateOnly(Math.min(from + 364 * day, lastDay));
    const result = await getJson(`${api}/${first}:${last}/${path}`);
    if (result.package !== name || result.start !== first || result.end !== last ||
        !Number.isSafeInteger(result.downloads) || result.downloads < 0) {
      throw new Error(`Invalid npm count for ${name} between ${first} and ${last}`);
    }
    total += result.downloads;
  }
  return total;
}

async function sourceStats(repositories) {
  const workspace = mkdtempSync(join(tmpdir(), 'profile-stats-'));
  const languages = new Map();
  try {
    const queue = repositories.filter((repo) => repo.size > 0);
    async function countRepositories() {
      for (let repo = queue.shift(); repo; repo = queue.shift()) {
        const directory = join(workspace, String(repo.id));
        await run('git', [
          'clone', '--quiet', '--depth=1', '--single-branch', '--no-tags',
          `https://github.com/${owner}/${repo.name}.git`, directory,
        ], { timeout: 120_000 });
        const { stdout } = await run('cloc', [
          '--quiet', '--json', '--vcs=git', '--no-autogen',
          '--exclude-dir=node_modules,vendor,dist,build,coverage,.cache,.next',
          '--exclude-lang=Markdown,JSON,YAML,TOML,XML,SVG,Text,CSV,TSV,INI',
          '.',
        ], { cwd: directory, encoding: 'utf8', timeout: 120_000 });
        const counts = stdout.trim() ? JSON.parse(stdout) : {};
        for (const [language, row] of Object.entries(counts)) {
          if (language === 'header' || language === 'SUM' || row.code <= 0) continue;
          languages.set(language, (languages.get(language) ?? 0) + row.code);
        }
        rmSync(directory, { recursive: true, force: true });
      }
    }
    const workers = await Promise.allSettled(Array.from({ length: 4 }, countRepositories));
    for (const worker of workers) {
      if (worker.status === 'rejected') throw worker.reason;
    }
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
  return [...languages].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

const readmePath = 'README.md';
const readme = readFileSync(readmePath, 'utf8');
const start = '<!-- profile-stats:start -->';
const end = '<!-- profile-stats:end -->';
const startIndex = readme.indexOf(start);
const endIndex = readme.indexOf(end);
if (readme.split(start).length !== 2 || readme.split(end).length !== 2 || endIndex < startIndex) {
  throw new Error('Expected one statistics block in README.md');
}

const [repositories, packages] = await Promise.all([publicRepositories(), npmPackages()]);
if (repositories.length === 0) throw new Error('No public repositories returned');
const counts = await Promise.all(packages.map(downloadsSincePublication));
const languages = await sourceStats(repositories);
const downloads = counts.reduce((total, count) => total + count, 0);
const stars = repositories.reduce((total, repo) => total + repo.stargazers_count, 0);
const lines = languages.reduce((total, [, count]) => total + count, 0);
const packageLinks = packages.map((name) => `[${name}](https://www.npmjs.com/package/${name})`).join(', ');
const topLanguages = languages.slice(0, 5).map(([name]) => name).join(', ');
const block = [
  '',
  '',
  '| npm downloads | Public repositories | GitHub stars | Languages |',
  '| ---: | ---: | ---: | ---: |',
  `| **${format.format(downloads)}** | **${format.format(repositories.length)}** | **${format.format(stars)}** | **${format.format(languages.length)}** |`,
  '',
  `**${format.format(lines)} lines of code.** Most used by line count: ${topLanguages}.`,
  '',
  `npm downloads since first publication across ${packageLinks}. GitHub figures cover my public repositories, excluding forks. Code counts use tracked files on the default branches, excluding comments, blank lines, common build folders and common data formats.`,
  '',
  '',
].join('\n');
const updated = readme.slice(0, startIndex + start.length) + block + readme.slice(endIndex);
if (updated !== readme) writeFileSync(readmePath, updated);
