/*
 * Генерация пары ключей Ed25519 для подписи обновлений Lume «по воздуху».
 *
 * Использование:
 *   node update-keygen.js [--force] [--config update-config.json] [--out update-keys]
 *
 * Создаёт update-keys\lume-update-private.pem (секрет) и lume-update-public.pem,
 * а также прописывает новый публичный ключ в update-config.json.
 * Без --force существующие ключи не перезаписывает. Закрытый ключ не печатает.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

function arg(name, def) {
  const i = process.argv.indexOf('--' + name);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : def;
}

const force = process.argv.includes('--force');
const outDir = path.resolve(arg('out', path.join(__dirname, 'update-keys')));
const configPath = path.resolve(arg('config', path.join(__dirname, 'update-config.json')));
const privPath = path.join(outDir, 'lume-update-private.pem');
const pubPath = path.join(outDir, 'lume-update-public.pem');

if (fs.existsSync(privPath) && !force) {
  console.error('Ключ уже существует: ' + privPath);
  console.error('Чтобы пересоздать (старые подписи перестанут подходить), добавьте --force.');
  process.exit(1);
}

fs.mkdirSync(outDir, { recursive: true });
const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
const privPem = privateKey.export({ type: 'pkcs8', format: 'pem' });
const pubPem = publicKey.export({ type: 'spki', format: 'pem' });

fs.writeFileSync(privPath, privPem, { encoding: 'utf8', mode: 0o600 });
fs.writeFileSync(pubPath, pubPem, 'utf8');

let updated = '';
if (configPath && fs.existsSync(configPath)) {
  let cfg;
  try { cfg = JSON.parse(fs.readFileSync(configPath, 'utf8').replace(/^\uFEFF/, '')); }
  catch (e) { console.error('Не удалось прочитать ' + configPath + ': ' + e.message); process.exit(1); }
  cfg.publicKey = pubPem;
  fs.writeFileSync(configPath, JSON.stringify(cfg, null, 2) + '\n', 'utf8');
  updated = configPath;
}

console.log('Закрытый ключ: ' + privPath);
console.log('  ^ СЕКРЕТ: не публиковать, не коммитить, сделать резервную копию (флешка / менеджер паролей).');
console.log('Открытый ключ: ' + pubPath);
if (updated) console.log('Публичный ключ прописан в ' + updated);
console.log(pubPem.trim());
