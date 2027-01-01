/*
 * Публикация исходников Lume в GitHub через Git Data API (без git и gh).
 *
 * Использование:
 *   set GITHUB_TOKEN=...            (или $env:GITHUB_TOKEN = '...' в PowerShell)
 *   node publish-github.js [--repo owner/name] [--branch main] [--message "..."]
 *
 * Что загружается: app/**, vendor/vpn/**, pack-asar.js, verify-asar.js, extract-asar.ps1,
 * update-config.json, SOURCE.md, publish-github.js.
 * Неизменённые файлы (совпадает git-хеш с деревом ветки) пропускаются.
 * Токен читается только из переменной окружения и никуда не записывается.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const API = 'https://api.github.com';

function arg(name, def) {
  const i = process.argv.indexOf('--' + name);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : def;
}

const repo = arg('repo', 'colortime28-dev/lume-releases');
const branchArg = arg('branch', '');
const message = arg('message', 'Lume 1.8.7: новый ключ подписей обновлений, make-feed.js, update-keygen.js');
const baseDir = path.resolve(__dirname);
const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '';
if (!token) {
  console.error('Нет токена: задайте переменную окружения GITHUB_TOKEN.');
  process.exit(2);
}

// Движки vendor/vpn/*.exe (105 МБ) в репозиторий не входят — их скачивает fetch-vpn-engines.ps1.
const INCLUDE = [
  'app',
  'vendor/vpn/LICENSE',
  'vendor/vpn/LICENSE.xray',
  'fetch-vpn-engines.ps1',
  'pack-asar.js',
  'verify-asar.js',
  'extract-asar.ps1',
  'make-feed.js',
  'update-keygen.js',
  'update-config.json',
  'SOURCE.md',
  'publish-github.js',
];
// update-keys/ (закрытый ключ подписи обновлений) в репозиторий не входит никогда.
const SKIP_NAMES = new Set(['.git', 'node_modules', 'app.asar', 'Thumbs.db', '.DS_Store']);

function collect(rel, out) {
  const full = path.join(baseDir, rel);
  if (!fs.existsSync(full)) {
    console.warn('пропуск (нет файла): ' + rel);
    return;
  }
  const st = fs.statSync(full);
  if (st.isDirectory()) {
    for (const name of fs.readdirSync(full)) {
      if (SKIP_NAMES.has(name)) continue;
      collect(rel ? rel + '/' + name : name, out);
    }
  } else if (st.isFile()) {
    out.push(rel);
  }
}

function gitBlobSha(buf) {
  return crypto.createHash('sha1').update('blob ' + buf.length + '\0').update(buf).digest('hex');
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function gh(method, urlPath, body) {
  const url = urlPath.startsWith('http') ? urlPath : API + urlPath;
  let lastErr;
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const res = await fetch(url, {
        method,
        headers: {
          Authorization: 'Bearer ' + token,
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
          'User-Agent': 'lume-publisher',
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      const text = await res.text();
      let data = null;
      try { data = text ? JSON.parse(text) : null; } catch (_) { data = text; }
      if (res.ok) return data;
      const msg = data && data.message ? data.message : String(text).slice(0, 300);
      if (res.status >= 500 || res.status === 429) {
        lastErr = new Error(`GitHub ${res.status}: ${msg}`);
      } else {
        throw new Error(`GitHub ${method} ${urlPath} → ${res.status}: ${msg}`);
      }
    } catch (e) {
      if (e && e.message && e.message.startsWith('GitHub ')) {
        if (!e.message.includes('→')) { lastErr = e; } else { throw e; }
      } else {
        lastErr = e;
      }
    }
    if (attempt < 4) {
      const wait = attempt * attempt * 2000;
      console.warn(`  повтор через ${wait / 1000} с: ${lastErr ? lastErr.message : ''}`);
      await sleep(wait);
    }
  }
  throw lastErr;
}

function fmtSize(n) {
  if (n > 1024 * 1024) return (n / 1024 / 1024).toFixed(1) + ' МБ';
  if (n > 1024) return (n / 1024).toFixed(0) + ' КБ';
  return n + ' Б';
}

(async () => {
  const info = await gh('GET', '/repos/' + repo);
  const branch = branchArg || info.default_branch || 'main';
  console.log(`Репозиторий: ${repo}, ветка: ${branch}`);

  const ref = await gh('GET', `/repos/${repo}/git/ref/heads/${encodeURIComponent(branch)}`);
  const headSha = ref.object.sha;
  const headCommit = await gh('GET', `/repos/${repo}/git/commits/${headSha}`);
  const baseTreeSha = headCommit.tree.sha;
  console.log(`Текущий коммит: ${headSha.slice(0, 10)}`);

  const remoteTree = {};
  const treeReply = await gh('GET', `/repos/${repo}/git/trees/${baseTreeSha}?recursive=1`);
  for (const e of treeReply.tree || []) {
    if (e.type === 'blob') remoteTree[e.path] = e.sha;
  }
  console.log(`Файлов в ветке сейчас: ${Object.keys(remoteTree).length}${treeReply.truncated ? ' (дерево усечено, сверка неполная)' : ''}`);

  const files = [];
  for (const rel of INCLUDE) collect(rel, files);
  files.sort();
  console.log(`Файлов к публикации: ${files.length}`);

  const treeEntries = [];
  let uploaded = 0;
  let skipped = 0;
  let uploadedBytes = 0;
  for (let i = 0; i < files.length; i++) {
    const rel = files[i];
    const buf = fs.readFileSync(path.join(baseDir, rel));
    const localSha = gitBlobSha(buf);
    const prefix = `[${i + 1}/${files.length}] ${rel} (${fmtSize(buf.length)})`;
    if (remoteTree[rel] === localSha) {
      skipped++;
      console.log(prefix + ' — без изменений');
      continue;
    }
    const t0 = Date.now();
    const blob = await gh('POST', `/repos/${repo}/git/blobs`, {
      content: buf.toString('base64'),
      encoding: 'base64',
    });
    treeEntries.push({ path: rel, mode: '100644', type: 'blob', sha: blob.sha });
    uploaded++;
    uploadedBytes += buf.length;
    console.log(prefix + ` — загружен за ${((Date.now() - t0) / 1000).toFixed(1)} с`);
  }

  if (!treeEntries.length) {
    console.log('Всё уже актуально — новый коммит не нужен.');
    return;
  }

  console.log('Создаю дерево, коммит и обновляю ветку…');
  const newTree = await gh('POST', `/repos/${repo}/git/trees`, {
    base_tree: baseTreeSha,
    tree: treeEntries,
  });
  const newCommit = await gh('POST', `/repos/${repo}/git/commits`, {
    message,
    tree: newTree.sha,
    parents: [headSha],
  });
  await gh('PATCH', `/repos/${repo}/git/refs/heads/${encodeURIComponent(branch)}`, {
    sha: newCommit.sha,
    force: false,
  });

  console.log(`Готово: загружено ${uploaded} файлов (${fmtSize(uploadedBytes)}), пропущено без изменений ${skipped}.`);
  console.log(`Коммит: https://github.com/${repo}/commit/${newCommit.sha}`);
})().catch((e) => {
  console.error('Ошибка: ' + (e && e.message ? e.message : e));
  process.exit(1);
});
