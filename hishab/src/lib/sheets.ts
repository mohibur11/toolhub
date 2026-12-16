import { gfetch } from './google';
import { TABLES, TABLE_NAMES, columnsOf, SCHEMA_VERSION, SPREADSHEET_TITLE, type TableName, type ColType } from './schema';

const SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets';
const DRIVE = 'https://www.googleapis.com/drive/v3/files';
const APP_KEY = 'hishabDb';

const q = (title: string) => `'${title.replace(/'/g, "''")}'`;

export type Headers = Record<TableName, string[]>;
export interface RemoteRow { row: number; rec: Record<string, unknown> }

/** Find the spreadsheet this app created earlier (drive.file scope only sees our own files). */
export async function findSpreadsheet(): Promise<string | null> {
  const query = `appProperties has { key='${APP_KEY}' and value='1' } and trashed=false`;
  const r = await gfetch<{ files: { id: string }[] }>(
    `${DRIVE}?q=${encodeURIComponent(query)}&fields=files(id,name)&orderBy=createdTime&pageSize=5`,
  );
  return r.files?.[0]?.id ?? null;
}

/** True when a sheet we used before was deleted or moved to Drive's trash. */
export async function isSpreadsheetGone(id: string): Promise<boolean> {
  try {
    return !!(await gfetch<{ trashed?: boolean }>(`${DRIVE}/${id}?fields=trashed`)).trashed;
  } catch (e) {
    if ((e as { status?: number }).status === 404) return true;
    throw e;
  }
}

export async function createSpreadsheet(): Promise<string> {
  const allTabs = ['Meta', ...TABLE_NAMES.map((t) => TABLES[t].sheet)];
  const created = await gfetch<{ spreadsheetId: string; sheets: { properties: { sheetId: number; title: string } }[] }>(SHEETS, {
    method: 'POST',
    body: JSON.stringify({
      properties: { title: SPREADSHEET_TITLE, locale: 'en_US' },
      sheets: allTabs.map((title) => ({ properties: { title, gridProperties: { frozenRowCount: 1 } } })),
    }),
  });
  const id = created.spreadsheetId;

  // header rows + meta
  const data = [
    { range: `${q('Meta')}!A1`, values: [['key', 'value'], ['schemaVersion', SCHEMA_VERSION], ['app', 'Hishab'], ['createdAt', new Date().toISOString()], ['baseCurrency', 'BDT'], ['fiscalYearStartMonth', 7]] },
    ...TABLE_NAMES.map((t) => ({ range: `${q(TABLES[t].sheet)}!A1`, values: [columnsOf(t).map((c) => c[0])] })),
  ];
  await gfetch(`${SHEETS}/${id}/values:batchUpdate`, {
    method: 'POST',
    body: JSON.stringify({ valueInputOption: 'RAW', data }),
  });

  // bold, tinted header rows
  await gfetch(`${SHEETS}/${id}:batchUpdate`, {
    method: 'POST',
    body: JSON.stringify({
      requests: created.sheets.map((s) => ({
        repeatCell: {
          range: { sheetId: s.properties.sheetId, startRowIndex: 0, endRowIndex: 1 },
          cell: { userEnteredFormat: { textFormat: { bold: true }, backgroundColor: { red: 0.88, green: 0.96, blue: 0.92 } } },
          fields: 'userEnteredFormat(textFormat,backgroundColor)',
        },
      })),
    }),
  });

  // tag the file so we can find it again from any device
  await gfetch(`${DRIVE}/${id}`, { method: 'PATCH', body: JSON.stringify({ appProperties: { [APP_KEY]: '1' } }) });
  return id;
}

/** Make sure every tab and column exists; returns the actual header order of each tab. */
export async function ensureSchema(id: string): Promise<Headers> {
  const meta = await gfetch<{ sheets: { properties: { title: string } }[] }>(`${SHEETS}/${id}?fields=sheets.properties.title`);
  const existing = new Set(meta.sheets.map((s) => s.properties.title));
  const missing = TABLE_NAMES.filter((t) => !existing.has(TABLES[t].sheet));
  if (missing.length) {
    await gfetch(`${SHEETS}/${id}:batchUpdate`, {
      method: 'POST',
      body: JSON.stringify({
        requests: missing.map((t) => ({ addSheet: { properties: { title: TABLES[t].sheet, gridProperties: { frozenRowCount: 1 } } } })),
      }),
    });
  }

  const ranges = TABLE_NAMES.map((t) => `${q(TABLES[t].sheet)}!1:1`);
  const got = await gfetch<{ valueRanges: { values?: string[][] }[] }>(
    `${SHEETS}/${id}/values:batchGet?${ranges.map((r) => `ranges=${encodeURIComponent(r)}`).join('&')}`,
  );

  const headers = {} as Headers;
  const fixes: { range: string; values: string[][] }[] = [];
  TABLE_NAMES.forEach((t, i) => {
    const have = (got.valueRanges[i]?.values?.[0] ?? []).map(String);
    const want = columnsOf(t).map((c) => c[0]);
    const add = want.filter((c) => !have.includes(c));
    const full = [...have, ...add];
    if (add.length) fixes.push({ range: `${q(TABLES[t].sheet)}!A1`, values: [full] });
    headers[t] = full;
  });
  if (fixes.length) {
    await gfetch(`${SHEETS}/${id}/values:batchUpdate`, { method: 'POST', body: JSON.stringify({ valueInputOption: 'RAW', data: fixes }) });
  }
  return headers;
}

function typeMap(t: TableName): Record<string, ColType> {
  return Object.fromEntries(columnsOf(t));
}

function decode(v: unknown, type: ColType | undefined): unknown {
  switch (type) {
    case 'number': return Number(v) || 0;
    case 'boolean': return v === true || v === 'TRUE' || v === 'true' || v === 1;
    case 'json':
      if (v === '' || v == null) return null;
      try { return JSON.parse(String(v)); } catch { return v; }
    default: return v == null ? '' : String(v);
  }
}

function encode(v: unknown, type: ColType | undefined): string | number | boolean {
  if (v === undefined || v === null) return '';
  switch (type) {
    case 'number': return typeof v === 'number' && Number.isFinite(v) ? v : Number(v) || 0;
    case 'boolean': return Boolean(v);
    case 'json': return JSON.stringify(v);
    default: return String(v);
  }
}

/** A date typed into the sheet by hand comes back as a day count since 1899-12-30; turn it into YYYY-MM-DD. */
const isDateCol = (col: string) => /date$/i.test(col) || col === 'deadline';
const serialToIso = (n: number) => new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * 864e5).toISOString().slice(0, 10);

export async function readAll(id: string, headers: Headers): Promise<Record<TableName, RemoteRow[]>> {
  const ranges = TABLE_NAMES.map((t) => `${q(TABLES[t].sheet)}!A2:ZZ`);
  const got = await gfetch<{ valueRanges: { values?: unknown[][] }[] }>(
    `${SHEETS}/${id}/values:batchGet?valueRenderOption=UNFORMATTED_VALUE&${ranges.map((r) => `ranges=${encodeURIComponent(r)}`).join('&')}`,
  );
  const out = {} as Record<TableName, RemoteRow[]>;
  TABLE_NAMES.forEach((t, i) => {
    const h = headers[t];
    const types = typeMap(t);
    const rows: RemoteRow[] = [];
    (got.valueRanges[i]?.values ?? []).forEach((arr, idx) => {
      const rec: Record<string, unknown> = {};
      h.forEach((col, c) => {
        const v = arr[c];
        rec[col] = typeof v === 'number' && Math.abs(v) < 1e6 && isDateCol(col) ? serialToIso(v) : decode(v, types[col]);
      });
      if (rec.id) rows.push({ row: idx + 2, rec });
    });
    out[t] = rows;
  });
  return out;
}

export function toRowArray(t: TableName, headers: Headers, rec: Record<string, unknown>) {
  const types = typeMap(t);
  return headers[t].map((col) => encode(rec[col], types[col]));
}

export async function writeRows(
  id: string,
  updates: { t: TableName; row: number; values: unknown[] }[],
  appends: { t: TableName; values: unknown[] }[],
) {
  if (updates.length) {
    await gfetch(`${SHEETS}/${id}/values:batchUpdate`, {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'RAW',
        data: updates.map((u) => ({ range: `${q(TABLES[u.t].sheet)}!A${u.row}`, values: [u.values] })),
      }),
    });
  }
  const byTable = new Map<TableName, unknown[][]>();
  for (const a of appends) byTable.set(a.t, [...(byTable.get(a.t) ?? []), a.values]);
  for (const [t, values] of byTable) {
    await gfetch(
      `${SHEETS}/${id}/values/${encodeURIComponent(`${q(TABLES[t].sheet)}!A1`)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
      { method: 'POST', body: JSON.stringify({ values }) },
    );
  }
}

export const sheetUrl = (id: string) => `https://docs.google.com/spreadsheets/d/${id}/edit`;
