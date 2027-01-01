/*
 * Проверка целостности asar-архива: заголовок, границы файлов, контрольные суммы.
 * Использование: node verify-asar.js <файл.asar>
 */
'use strict';

const fs = require('fs');
const crypto = require('crypto');

const file = process.argv[2];
if (!file) { console.error('Использование: node verify-asar.js <файл.asar>'); process.exit(2); }
const buf = fs.readFileSync(file);

const errors = [];
const first = buf.readUInt32LE(0);
const headerPickleSize = buf.readUInt32LE(4);
const payloadSize = buf.readUInt32LE(8);
const strLen = buf.readUInt32LE(12);
if (first !== 4) errors.push(`первые 4 байта: ${first}, ожидалось 4`);
if (headerPickleSize !== payloadSize + 4) errors.push(`headerPickleSize (${headerPickleSize}) != payloadSize + 4 (${payloadSize + 4})`);
const pad = payloadSize - 4 - strLen;
if (pad < 0 || pad > 3) errors.push(`некорректный размер выравнивания: ${pad}`);
const baseOffset = 8 + headerPickleSize;
const header = JSON.parse(buf.subarray(16, 16 + strLen).toString('utf8'));

let fileCount = 0;
let totalBytes = 0;
const walk = (node, rel) => {
  if (Object.prototype.hasOwnProperty.call(node, 'files')) {
    for (const [name, child] of Object.entries(node.files)) walk(child, rel ? `${rel}/${name}` : name);
    return;
  }
  fileCount += 1;
  totalBytes += node.size;
  const start = baseOffset + Number(node.offset);
  const end = start + node.size;
  if (!Number.isInteger(Number(node.offset)) || start < baseOffset || end > buf.length) {
    errors.push(`${rel}: выход за границы архива (offset=${node.offset}, size=${node.size})`);
    return;
  }
  const data = buf.subarray(start, end);
  if (String(node.offset) !== String(totalBytes - node.size)) errors.push(`${rel}: offset ${node.offset} не совпадает с последовательной укладкой ${totalBytes - node.size}`);
  if (!node.integrity) { errors.push(`${rel}: нет поля integrity`); return; }
  const full = crypto.createHash('sha256').update(data).digest('hex');
  const blocks = [];
  for (let pos = 0; pos < data.length; pos += 4 * 1024 * 1024) {
    blocks.push(crypto.createHash('sha256').update(data.subarray(pos, pos + 4 * 1024 * 1024)).digest('hex'));
  }
  const it = node.integrity;
  if (it.algorithm !== 'SHA256') errors.push(`${rel}: алгоритм ${it.algorithm}`);
  if (it.blockSize !== 4 * 1024 * 1024) errors.push(`${rel}: blockSize ${it.blockSize}`);
  if (it.hash !== full) errors.push(`${rel}: общий хэш не совпадает`);
  if (JSON.stringify(it.blocks) !== JSON.stringify(blocks)) errors.push(`${rel}: хэши блоков не совпадают`);
};
walk(header, '');

if (baseOffset + totalBytes !== buf.length) errors.push(`размер архива ${buf.length} != заголовок (${baseOffset}) + данные (${totalBytes})`);

console.log(`Файлов: ${fileCount}, данных: ${totalBytes} байт, заголовок: ${headerPickleSize + 8} байт, архив: ${buf.length} байт`);
if (errors.length) {
  console.log('ОШИБКИ (' + errors.length + '):');
  for (const e of errors.slice(0, 30)) console.log(' - ' + e);
  process.exit(1);
}
console.log('Архив корректен: заголовок, смещения, размеры и SHA-256 всех файлов совпадают.');
