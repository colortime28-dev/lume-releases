/* Lume · разбор и проверка подписи расширений Chrome Web Store (CRX3).
   Chrome Web Store отдаёт .crx (Cr24): заголовок с подписью и обычный ZIP.
   Lume проверяет, что:
   — формат CRX3, есть signed_header_data с crx_id;
   — crx_id совпадает с запрошенным ID дополнения;
   — SHA-256 открытого ключа из подписи (первые 16 байт) даёт этот crx_id;
   — подпись RSA-SHA256 или ECDSA-SHA256 над «CRX3 SignedData\0» + длиной
     signed_header_data + signed_header_data + ZIP сходится.
   Так подмена файла при перехвате TLS не пройдёт: без приватного ключа
   издателя (или ключа Chrome Web Store) подпись не подделать. */
'use strict';

const crypto = require('node:crypto');

const CRX_MAGIC = 'Cr24';
const SIGNATURE_PREFIX = Buffer.from('CRX3 SignedData\x00', 'latin1');

function readVarint(buf, pos) {
  let result = 0;
  let shift = 0;
  let p = pos;
  while (p < buf.length && shift <= 49) {
    const byte = buf[p];
    p += 1;
    result += (byte & 0x7f) * (2 ** shift);
    if (!(byte & 0x80)) return { value: result, next: p };
    shift += 7;
  }
  return null;
}

/* Разбирает protobuf-сообщение в плоский список полей (только length-delimited и varint). */
function collectFields(buf) {
  const out = [];
  let pos = 0;
  while (pos < buf.length) {
    const tag = readVarint(buf, pos);
    if (!tag) return null;
    const field = Math.floor(tag.value / 8);
    const wire = tag.value & 7;
    pos = tag.next;
    if (wire === 0) {
      const value = readVarint(buf, pos);
      if (!value) return null;
      out.push({ field, wire, value: value.value });
      pos = value.next;
    } else if (wire === 2) {
      const len = readVarint(buf, pos);
      if (!len) return null;
      const start = len.next;
      const end = start + len.value;
      if (end > buf.length) return null;
      out.push({ field, wire, value: buf.subarray(start, end) });
      pos = end;
    } else if (wire === 1) {
      if (pos + 8 > buf.length) return null;
      pos += 8;
    } else if (wire === 5) {
      if (pos + 4 > buf.length) return null;
      pos += 4;
    } else {
      return null;
    }
  }
  return out;
}

function extensionIdFromCrxId(crxId) {
  let id = '';
  for (const byte of crxId) {
    id += String.fromCharCode(97 + ((byte >> 4) & 0x0f));
    id += String.fromCharCode(97 + (byte & 0x0f));
  }
  return id;
}

function decodeExtensionId(id) {
  const text = String(id || '').trim().toLowerCase();
  if (!/^[a-p]{32}$/.test(text)) return null;
  const out = Buffer.alloc(16);
  for (let i = 0; i < 16; i += 1) {
    out[i] = ((text.charCodeAt(i * 2) - 97) << 4) | (text.charCodeAt(i * 2 + 1) - 97);
  }
  return out;
}

/* Заголовок CRX3 → { zip, signedData, crxId, rsaProofs, ecdsaProofs }. */
function parseCrx3(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12 || buf.toString('latin1', 0, 4) !== CRX_MAGIC) {
    throw new Error('магазин вернул файл не в формате CRX — возможно, дополнение не найдено или недоступно в вашем регионе.');
  }
  const version = buf.readUInt32LE(4);
  if (version !== 3) throw new Error(`неподдерживаемый формат CRX (версия ${version}); нужен подписанный CRX3.`);
  const headerSize = buf.readUInt32LE(8);
  if (headerSize <= 0 || 12 + headerSize >= buf.length) throw new Error('файл CRX повреждён (заголовок).');
  const header = buf.subarray(12, 12 + headerSize);
  const zip = buf.subarray(12 + headerSize);
  const fields = collectFields(header);
  if (!fields) throw new Error('файл CRX повреждён (заголовок).');
  const signedField = fields.find((field) => field.field === 10000 && field.wire === 2);
  if (!signedField) throw new Error('в CRX нет подписанного заголовка (CRX3).');
  const signedData = signedField.value;
  const signedFields = collectFields(signedData);
  if (!signedFields) throw new Error('файл CRX повреждён (подписанный заголовок).');
  const idField = signedFields.find((field) => field.field === 1 && field.wire === 2);
  if (!idField || idField.value.length !== 16) throw new Error('файл CRX повреждён (crx_id).');
  const readProofs = (fieldNo) => fields
    .filter((field) => field.field === fieldNo && field.wire === 2)
    .map((field) => {
      const proofFields = collectFields(field.value);
      if (!proofFields) return null;
      const publicKey = proofFields.find((f) => f.field === 1 && f.wire === 2);
      const signature = proofFields.find((f) => f.field === 2 && f.wire === 2);
      if (!publicKey || !signature) return null;
      return { publicKey: publicKey.value, signature: signature.value };
    })
    .filter(Boolean);
  return {
    zip,
    signedData,
    crxId: idField.value,
    rsaProofs: readProofs(2),
    ecdsaProofs: readProofs(3),
  };
}

function crxZipBuffer(buf) {
  return parseCrx3(buf).zip;
}

function crx3DeclaredId(buf) {
  try { return extensionIdFromCrxId(parseCrx3(buf).crxId); } catch { return ''; }
}

/* Проверяет подпись CRX3 и соответствие ID. Возвращает { ok, crxId } или { ok: false, error }. */
function verifyCrx3(buf, expectedId = '') {
  let parsed;
  try { parsed = parseCrx3(buf); } catch (error) { return { ok: false, error: (error && error.message) || 'файл CRX повреждён.' }; }
  const expected = expectedId ? decodeExtensionId(expectedId) : null;
  if (expectedId && !expected) return { ok: false, error: 'некорректный ID дополнения.' };
  const declaredId = extensionIdFromCrxId(parsed.crxId);
  if (expected && !parsed.crxId.equals(expected)) {
    return { ok: false, error: 'ID дополнения в подписанном заголовке CRX не совпадает с указанным.' };
  }
  const len = Buffer.alloc(4);
  len.writeUInt32LE(parsed.signedData.length, 0);
  const signedPayload = Buffer.concat([SIGNATURE_PREFIX, len, parsed.signedData, parsed.zip]);
  const proofs = [
    ...parsed.rsaProofs.map((proof) => ({ ...proof, alg: 'rsa' })),
    ...parsed.ecdsaProofs.map((proof) => ({ ...proof, alg: 'ecdsa' })),
  ];
  if (!proofs.length) return { ok: false, error: 'в CRX нет подписи издателя — установка отменена.' };
  for (const proof of proofs) {
    let key;
    try { key = crypto.createPublicKey({ key: proof.publicKey, format: 'der', type: 'spki' }); } catch { continue; }
    // Ключ должен соответствовать crx_id: crx_id — первые 16 байт SHA-256 открытого ключа.
    const derived = crypto.createHash('sha256').update(proof.publicKey).digest().subarray(0, 16);
    if (!derived.equals(parsed.crxId)) continue;
    let valid = false;
    try {
      if (proof.alg === 'rsa') {
        valid = crypto.verify('sha256', signedPayload, { key, padding: crypto.constants.RSA_PKCS1_PADDING }, proof.signature);
      } else {
        valid = crypto.verify('sha256', signedPayload, { key, dsaEncoding: 'der' }, proof.signature);
      }
    } catch { valid = false; }
    if (valid) return { ok: true, crxId: declaredId };
  }
  return { ok: false, error: 'подпись дополнения Chrome Web Store недействительна — установка отменена.' };
}

module.exports = {
  CRX_MAGIC,
  SIGNATURE_PREFIX,
  collectFields,
  readVarint,
  extensionIdFromCrxId,
  decodeExtensionId,
  parseCrx3,
  crxZipBuffer,
  crx3DeclaredId,
  verifyCrx3,
};
