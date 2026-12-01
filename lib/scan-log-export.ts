export type ScanExportRecord = Record<string, unknown> & {
  id?: string;
  disease_name?: string | null;
  result?: string | null;
  confidence_score?: number | string | null;
  confidence?: number | string | null;
  captured_at?: string | null;
  created_at?: string | null;
  image_url?: string | null;
  location?: string | null;
  temperature?: number | string | null;
  temp?: number | string | null;
  weather_condition?: string | null;
  weather?: string | null;
  scan_session_id?: string | null;
};

const headers = ["Date", "Disease result", "Confidence", "Scan count", "Location", "Latitude", "Longitude", "Temperature", "Weather", "Humidity", "Soil moisture", "Session ID", "Record ID", "Image URL"];
const value = (row: ScanExportRecord, ...keys: string[]) => {
  for (const key of keys) {
    const current = row[key];
    if (current !== null && current !== undefined && String(current).trim() !== "") return String(current);
  }
  return "";
};
const rows = (records: ScanExportRecord[]) => [headers, ...records.map((row) => {
  const confidence = row.confidence_score ?? row.confidence;
  const numeric = confidence === null || confidence === undefined || String(confidence).trim() === "" ? null : Number(confidence);
  return [value(row, "captured_at", "created_at"), value(row, "disease_name", "result"), numeric === null || !Number.isFinite(numeric) ? (confidence == null ? "" : String(confidence)) : `${(numeric <= 1 ? numeric * 100 : numeric).toFixed(1)}%`, value(row, "scan_count", "lettuce_count"), value(row, "location", "farm_location"), value(row, "latitude", "gps_latitude"), value(row, "longitude", "gps_longitude"), value(row, "temperature", "temp"), value(row, "weather_condition", "weather"), value(row, "humidity", "humidity_percent"), value(row, "soil_moisture", "soil_value"), value(row, "scan_session_id"), value(row, "id"), value(row, "image_url")];
})];

function saveBlob(filename: string, type: string, data: BlobPart) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function downloadScanCsv(records: ScanExportRecord[], filename: string) {
  const csv = rows(records).map((row) => row.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(",")).join("\r\n");
  saveBlob(filename.endsWith(".csv") ? filename : `${filename}.csv`, "text/csv;charset=utf-8", `\ufeff${csv}`);
}

const xml = (s: string) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&apos;");
function column(n: number) { let out = ""; while (n > 0) { const r = (n - 1) % 26; out = String.fromCharCode(65 + r) + out; n = Math.floor((n - 1) / 26); } return out; }
function crc32(data: Uint8Array) { let crc = 0xffffffff; for (const byte of data) { crc ^= byte; for (let bit = 0; bit < 8; bit++) crc = (crc & 1) ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1; } return (crc ^ 0xffffffff) >>> 0; }
function u16(v: number) { return [v & 255, (v >>> 8) & 255]; }
function u32(v: number) { return [...u16(v & 65535), ...u16(v >>> 16)]; }
function zip(files: [string, string][]) {
  const encoder = new TextEncoder(); const locals: Uint8Array<ArrayBuffer>[] = []; const centrals: Uint8Array<ArrayBuffer>[] = []; let offset = 0;
  for (const [path, text] of files) {
    const name = encoder.encode(path), data = encoder.encode(text), crc = crc32(data);
    const local = new Uint8Array([...u32(0x04034b50), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0), ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(name.length), ...u16(0), ...name, ...data]);
    locals.push(local);
    centrals.push(new Uint8Array([...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0), ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(name.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(offset), ...name]));
    offset += local.length;
  }
  const centralSize = centrals.reduce((n, c) => n + c.length, 0);
  const end = new Uint8Array([...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(files.length), ...u16(files.length), ...u32(centralSize), ...u32(offset), ...u16(0)]);
  return new Blob([...locals, ...centrals, end], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

export function downloadScanExcel(records: ScanExportRecord[], filename: string) {
  const sheetRows = rows(records).map((row, ri) => `<row r="${ri + 1}">${row.map((cell, ci) => `<c r="${column(ci + 1)}${ri + 1}" t="inlineStr"><is><t xml:space="preserve">${xml(cell)}</t></is></c>`).join("")}</row>`).join("");
  const files: [string, string][] = [
    ["[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`],
    ["_rels/.rels", `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Scan Logs" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ["xl/_rels/workbook.xml.rels", `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`],
    ["xl/worksheets/sheet1.xml", `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${sheetRows}</sheetData></worksheet>`],
  ];
  const url = URL.createObjectURL(zip(files)); const link = document.createElement("a"); link.href = url; link.download = filename.endsWith(".xlsx") ? filename : `${filename}.xlsx`; link.click(); URL.revokeObjectURL(url);
}
