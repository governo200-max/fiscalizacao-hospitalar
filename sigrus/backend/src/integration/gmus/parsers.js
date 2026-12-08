import crypto from 'node:crypto';
import ExcelJS from 'exceljs';
import { mapHeaders } from './normalize.js';

/** CSV (RFC 4180) com detecção de separador ; ou , */
export function parseCsv(text) {
  const clean = text.replace(/^﻿/, '');
  const first = clean.split(/\r?\n/, 1)[0] || '';
  const sep = (first.match(/;/g) || []).length >= (first.match(/,/g) || []).length ? ';' : ',';
  const rows = []; let row = []; let cell = ''; let q = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (q) {
      if (ch === '"') { if (clean[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === sep) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && clean[i + 1] === '\n') i++;
      row.push(cell); cell = ''; if (row.some((c) => c.trim() !== '')) rows.push(row); row = [];
    } else cell += ch;
  }
  row.push(cell); if (row.some((c) => c.trim() !== '')) rows.push(row);
  return rows;
}

/** Lê o diretório central do ZIP (sem descompactar) e recusa “bombas de compressão”. */
export function assertSafeZip(buf) {
  const LIMIT_TOTAL = 150 * 1024 * 1024, LIMIT_ENTRIES = 500;
  let e = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65_557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error('Arquivo XLSX inválido.');
  const count = buf.readUInt16LE(e + 10); let off = buf.readUInt32LE(e + 16);
  if (count > LIMIT_ENTRIES || count === 0xffff || off === 0xffffffff) throw new Error('Arquivo XLSX recusado (estrutura suspeita).');
  let total = 0;
  for (let k = 0; k < count; k++) {
    if (off + 46 > buf.length || buf.readUInt32LE(off) !== 0x02014b50) throw new Error('Arquivo XLSX inválido.');
    const comp = buf.readUInt32LE(off + 20), size = buf.readUInt32LE(off + 24);
    if (size === 0xffffffff || comp === 0xffffffff) throw new Error('Arquivo XLSX recusado (zip64).');
    total += size;
    if (total > LIMIT_TOTAL || (size > 5 * 1024 * 1024 && size / Math.max(1, comp) > 100)) throw new Error('Arquivo XLSX recusado: descompactaria para um tamanho excessivo.');
    off += 46 + buf.readUInt16LE(off + 28) + buf.readUInt16LE(off + 30) + buf.readUInt16LE(off + 32);
  }
}

export async function parseXlsx(buffer) {
  assertSafeZip(buffer);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  const ws = wb.worksheets[0];
  if (!ws) return [];
  const rows = [];
  ws.eachRow({ includeEmpty: false }, (r) => {
    const vals = r.values.slice(1).map((v) => (v && typeof v === 'object' && 'text' in v ? v.text : v instanceof Date ? v.toISOString() : v ?? ''));
    rows.push(vals.map(String));
  });
  return rows;
}

/** Lê o arquivo, separa colunas pessoais e devolve registros normalizados. */
export async function readTable({ filename, contentBase64 }) {
  const buf = Buffer.from(contentBase64, 'base64');
  if (buf.length === 0) throw new Error('Arquivo vazio.');
  if (buf.length > 8 * 1024 * 1024) throw new Error('Arquivo acima de 8 MB.');
  const ext = String(filename || '').toLowerCase().split('.').pop();
  let rows;
  if (ext === 'csv' || ext === 'txt') rows = parseCsv(buf.toString('utf8'));
  else if (ext === 'xlsx') rows = await parseXlsx(buf);
  else throw new Error('Formato não suportado. Use CSV ou XLSX.');
  if (rows.length < 2) throw new Error('O arquivo precisa ter cabeçalho e ao menos uma linha.');
  if (rows.length > 50_001) throw new Error('Arquivo com mais de 50.000 linhas: divida em partes.');
  if (rows[0].length > 60) throw new Error('Colunas demais.');
  const { fieldOf, ignoredPersonal, unknown } = mapHeaders(rows[0]);
  const records = rows.slice(1).map((cells, i) => {
    const rec = { _line: i + 2 };
    Object.entries(fieldOf).forEach(([idx, f]) => { rec[f] = String(cells[idx] ?? '').trim(); });
    return rec;
  });
  return {
    records, ignoredPersonal, unknown, mapped: Object.values(fieldOf),
    hash: crypto.createHash('sha256').update(buf).digest('hex'),
  };
}
