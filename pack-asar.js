/*
 * Сборка app.asar из распакованной папки исходников (формат Chromium Pickle + JSON-заголовок asar).
 * Использование: node pack-asar.js <папка-с-исходниками> <выходной-файл.asar>
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const INTEGRITY_BLOCK_SIZE = 4 * 1024 * 1024;

// Контрольные суммы asar: SHA-256 всего файла и хэши каждого блока по 4 МБ
// (так же, как их считает @electron/asar — формат проверен на исходном app.asar).
function fileIntegrity(buffer) {
  const hash = crypto.createHash('sha256').update(buffer).digest('hex');
  const blocks = [];
  for (let pos = 0; pos < buffer.length; pos += INTEGRITY_BLOCK_SIZE) {
    blocks.push(crypto.createHash('sha256').update(buffer.subarray(pos, pos + INTEGRITY_BLOCK_SIZE)).digest('hex'));
  }
  return { algorithm: 'SHA256', hash, blockSize: INTEGRITY_BLOCK_SIZE, blocks };
}

const [, , srcDirArg, outFileArg] = process.argv;
if (!srcDirArg || !outFileArg) {
  console.error('Использование: node pack-asar.js <папка> <файл.asar>');
  process.exit(2);
}
const srcDir = path.resolve(srcDirArg);
const outFile = path.resolve(outFileArg);

// Обход папки: заголовок и список файлов для записи идут в одном и том же порядке.
function collect(dir, rel, entries) {
  const names = fs.readdirSync(dir).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const files = {};
  for (const name of names) {
    const full = path.join(dir, name);
    const stat = fs.lstatSync(full);
    const childRel = rel ? `${rel}/${name}` : name;
    if (stat.isSymbolicLink()) throw new Error(`Символические ссылки не поддерживаются: ${full}`);
    if (stat.isDirectory()) {
      files[name] = { files: collect(full, childRel, entries) };
    } else if (stat.isFile()) {
      const data = fs.readFileSync(full);
      files[name] = { size: stat.size, offset: '0', integrity: fileIntegrity(data) };
      entries.push({ node: files[name], full, data });
    } else {
      throw new Error(`Неподдерживаемый тип файла: ${full}`);
    }
  }
  return files;
}

// Pickle-строка: [длина payload][длина строки][UTF-8 байты][выравнивание до 4 байт].
function pickleString(text) {
  const str = Buffer.from(text, 'utf8');
  const pad = (4 - (str.length % 4)) % 4;
  const payloadSize = 4 + str.length + pad;
  const buf = Buffer.alloc(4 + payloadSize);
  buf.writeUInt32LE(payloadSize, 0);
  buf.writeUInt32LE(str.length, 4);
  str.copy(buf, 8);
  return buf;
}

const entries = [];
const header = { files: collect(srcDir, '', entries) };

let offset = 0;
for (const entry of entries) {
  entry.node.offset = String(offset);
  offset += entry.node.size;
}

const headerPickle = pickleString(JSON.stringify(header));
const sizePickle = Buffer.alloc(8);
sizePickle.writeUInt32LE(4, 0);
sizePickle.writeUInt32LE(headerPickle.length, 4);

const tmpFile = `${outFile}.${process.pid}.tmp`;
const fd = fs.openSync(tmpFile, 'w');
try {
  fs.writeSync(fd, sizePickle);
  fs.writeSync(fd, headerPickle);
  for (const entry of entries) {
    if (entry.data.length !== entry.node.size) throw new Error(`Файл изменился во время сборки: ${entry.full}`);
    fs.writeSync(fd, entry.data);
  }
} finally {
  fs.closeSync(fd);
}
fs.renameSync(tmpFile, outFile);

console.log(`Собрано: ${outFile}`);
console.log(`Файлов: ${entries.length}, данные: ${offset} байт, заголовок: ${headerPickle.length + 8} байт, всего: ${fs.statSync(outFile).size} байт`);
