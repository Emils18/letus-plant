import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";

import { scanClass, scanConfidencePercent, scanGuidance } from "./scan-guidance";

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

export type ScanPdfOptions = {
  /** Main heading printed on the report, e.g. "Overall Lettuce Health Report". */
  title: string;
  /** Short line under the heading that says whose records these are. */
  subtitle?: string;
  filename: string;
};

type Rgb = [number, number, number];
const GREEN: Rgb = [22, 101, 52];
const GREEN_DARK: Rgb = [20, 61, 36];
const GREEN_SOFT: Rgb = [236, 248, 239];
const AMBER: Rgb = [180, 83, 9];
const AMBER_SOFT: Rgb = [254, 243, 226];
const INK: Rgb = [30, 41, 59];
const MUTED: Rgb = [100, 116, 139];
const LINE: Rgb = [214, 224, 218];

const KNOWN_DISEASES = ["downy mildew", "powdery mildew", "septoria blight"];
const MARGIN = 14;

const value = (row: ScanExportRecord, ...keys: string[]) => {
  for (const key of keys) {
    const current = row[key];
    if (current !== null && current !== undefined && String(current).trim() !== "") return String(current).trim();
  }
  return "";
};

const titleCase = (text: string) => text.replace(/\b\w/g, (letter) => letter.toUpperCase());
const resultName = (row: ScanExportRecord) => {
  const raw = value(row, "disease_name", "result").replaceAll("_", " ").trim();
  if (!raw) return "Unknown result";
  const cls = scanClass(raw);
  return cls === "healthy" ? "Healthy" : titleCase(cls);
};
const isHealthy = (row: ScanExportRecord) => scanClass(value(row, "disease_name", "result")) === "healthy";
const isDisease = (row: ScanExportRecord) => KNOWN_DISEASES.includes(scanClass(value(row, "disease_name", "result")));
const confidence = (row: ScanExportRecord) => scanConfidencePercent((row.confidence_score ?? row.confidence) as string | number | null | undefined);
const timestamp = (row: ScanExportRecord) => {
  const parsed = Date.parse(value(row, "captured_at", "created_at"));
  return Number.isNaN(parsed) ? null : parsed;
};

const manilaDate = (time: number, withTime = true) => new Date(time).toLocaleString("en-PH", {
  timeZone: "Asia/Manila",
  year: "numeric",
  month: "short",
  day: "numeric",
  ...(withTime ? { hour: "numeric", minute: "2-digit" } : {}),
});

const withUnit = (text: string, unit: string) => (text && Number.isFinite(Number(text)) ? `${Number(text).toFixed(1).replace(/\.0$/, "")}${unit}` : text);
const percentOf = (part: number, total: number) => (total ? `${((part / total) * 100).toFixed(1)}%` : "0.0%");

function summarize(records: ScanExportRecord[]) {
  const total = records.length;
  const healthy = records.filter(isHealthy).length;
  const diseased = records.filter(isDisease).length;
  const uncertain = total - healthy - diseased;
  const confidences = records.map(confidence).filter((item): item is number => item !== null);
  const average = confidences.length ? confidences.reduce((sum, item) => sum + item, 0) / confidences.length : null;
  const times = records.map(timestamp).filter((item): item is number => item !== null).sort((a, b) => a - b);

  const groups = new Map<string, { count: number; key: string; confidences: number[] }>();
  for (const row of records) {
    const name = resultName(row);
    const group = groups.get(name) ?? { count: 0, key: scanClass(value(row, "disease_name", "result")), confidences: [] };
    group.count += 1;
    const score = confidence(row);
    if (score !== null) group.confidences.push(score);
    groups.set(name, group);
  }
  const breakdown = [...groups.entries()].sort((a, b) => b[1].count - a[1].count);

  return { total, healthy, diseased, uncertain, average, first: times[0] ?? null, last: times.at(-1) ?? null, breakdown };
}

function interpretation(summary: ReturnType<typeof summarize>) {
  const { total, healthy, diseased, uncertain, breakdown } = summary;
  if (!total) return "No saved lettuce scans match this report.";
  const parts = [`Out of ${total} scanned lettuce, ${healthy} (${percentOf(healthy, total)}) were classified as healthy and ${diseased} (${percentOf(diseased, total)}) showed signs of disease.`];
  const top = breakdown.find(([, group]) => KNOWN_DISEASES.includes(group.key));
  if (top) parts.push(`The most common disease detected was ${top[0]} with ${top[1].count} scan${top[1].count === 1 ? "" : "s"}.`);
  if (uncertain) parts.push(`${uncertain} scan${uncertain === 1 ? " was" : "s were"} not clearly identified and should be checked by hand.`);
  parts.push(diseased ? "Affected lettuce should be separated from healthy produce and inspected before selling." : "All identified scans were healthy. Continue regular inspection before selling.");
  return parts.join(" ");
}

export function downloadScanPdf(records: ScanExportRecord[], options: ScanPdfOptions) {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const contentWidth = pageWidth - MARGIN * 2;
  const summary = summarize(records);
  const generated = manilaDate(Date.now());

  // ---------- Header ----------
  doc.setFillColor(...GREEN_DARK);
  doc.rect(0, 0, pageWidth, 30, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.text("GREENGUARD AI  |  LETTUCE DISEASE MONITORING", MARGIN, 10);
  doc.setFontSize(20);
  doc.text(options.title, MARGIN, 20);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text(options.subtitle || "Summary of saved AI lettuce scans", MARGIN, 26);
  doc.text(`Generated: ${generated}`, pageWidth - MARGIN, 20, { align: "right" });
  doc.text(`Records included: ${summary.total}`, pageWidth - MARGIN, 26, { align: "right" });

  let y = 38;
  doc.setTextColor(...MUTED);
  doc.setFontSize(9);
  const period = summary.first !== null && summary.last !== null
    ? `${manilaDate(summary.first, false)} to ${manilaDate(summary.last, false)}`
    : "No dated records";
  doc.text(`Period covered: ${period}   |   Times shown in Philippine time (UTC+8)`, MARGIN, y);

  const section = (label: string) => {
    if (y > pageHeight - 60) { doc.addPage(); y = 12; }
    y += 9;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.setTextColor(...GREEN);
    doc.text(label.toUpperCase(), MARGIN, y);
    doc.setDrawColor(...GREEN);
    doc.setLineWidth(0.5);
    doc.line(MARGIN, y + 2, pageWidth - MARGIN, y + 2);
    y += 7;
  };

  // ---------- 1. Summary cards ----------
  section("1. Summary");
  const cards: { label: string; main: string; note: string; tone: "green" | "amber" }[] = [
    { label: "Total scanned", main: String(summary.total), note: "Saved scan records", tone: "green" },
    { label: "Healthy lettuce", main: String(summary.healthy), note: `${percentOf(summary.healthy, summary.total)} of scans`, tone: "green" },
    { label: "Diseased / needs checking", main: String(summary.diseased + summary.uncertain), note: `${summary.diseased} diseased, ${summary.uncertain} unclear`, tone: "amber" },
    { label: "Average AI confidence", main: summary.average === null ? "N/A" : `${summary.average.toFixed(1)}%`, note: "Across valid scores", tone: "green" },
  ];
  const gap = 5;
  const cardWidth = (contentWidth - gap * (cards.length - 1)) / cards.length;
  cards.forEach((card, index) => {
    const x = MARGIN + index * (cardWidth + gap);
    doc.setFillColor(...(card.tone === "amber" ? AMBER_SOFT : GREEN_SOFT));
    doc.setDrawColor(...LINE);
    doc.setLineWidth(0.2);
    doc.roundedRect(x, y, cardWidth, 22, 2, 2, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(...MUTED);
    doc.text(card.label.toUpperCase(), x + 4, y + 6);
    doc.setFontSize(16);
    doc.setTextColor(...(card.tone === "amber" ? AMBER : GREEN_DARK));
    doc.text(card.main, x + 4, y + 14);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(...MUTED);
    doc.text(card.note, x + 4, y + 19);
  });
  y += 30;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(...INK);
  const summaryLines = doc.splitTextToSize(interpretation(summary), contentWidth);
  doc.text(summaryLines, MARGIN, y);
  y += summaryLines.length * 5 - 2;

  const tableBase = {
    margin: { left: MARGIN, right: MARGIN, top: 18, bottom: 16 },
    theme: "grid" as const,
    styles: { font: "helvetica", fontSize: 9, cellPadding: 2.2, textColor: INK, lineColor: LINE, lineWidth: 0.2, valign: "middle" as const },
    headStyles: { fillColor: GREEN, textColor: [255, 255, 255] as Rgb, fontStyle: "bold" as const },
    alternateRowStyles: { fillColor: [248, 251, 249] as Rgb },
  };
  const tableEnd = () => (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y;

  // ---------- 2. Disease breakdown ----------
  section("2. Disease breakdown");
  autoTable(doc, {
    ...tableBase,
    startY: y,
    head: [["Result", "Scans", "% of total", "Avg. confidence", "Pathogen", "Market advice"]],
    body: summary.breakdown.length
      ? summary.breakdown.map(([name, group]) => {
        const guide = scanGuidance(group.key);
        const avg = group.confidences.length ? `${(group.confidences.reduce((s, c) => s + c, 0) / group.confidences.length).toFixed(1)}%` : "N/A";
        return [name, String(group.count), percentOf(group.count, summary.total), avg, guide?.pathogen_name || "-", guide?.selling_recommendation || "Inspect by hand"];
      })
      : [["No records", "0", "0.0%", "N/A", "-", "-"]],
    columnStyles: { 0: { fontStyle: "bold", cellWidth: 45 }, 1: { halign: "center", cellWidth: 20 }, 2: { halign: "center", cellWidth: 25 }, 3: { halign: "center", cellWidth: 32 }, 4: { fontStyle: "italic" } },
  });
  y = tableEnd();

  // ---------- 3. Recommended actions ----------
  const detected = summary.breakdown.filter(([, group]) => KNOWN_DISEASES.includes(group.key));
  if (detected.length) {
    section("3. Recommended actions");
    autoTable(doc, {
      ...tableBase,
      startY: y,
      head: [["Disease", "What to look for", "Recommended actions"]],
      body: detected.map(([name, group]) => {
        const guide = scanGuidance(group.key);
        return [name, guide?.disease_description || "-", (guide?.treatment_recommendations || []).map((item) => `- ${item}`).join("\n")];
      }),
      rowPageBreak: "avoid",
      columnStyles: { 0: { fontStyle: "bold", cellWidth: 40 }, 1: { cellWidth: 80 } },
    });
    y = tableEnd();
  }

  // ---------- 4. Scan records ----------
  section(`${detected.length ? "4" : "3"}. Scan records`);
  const sorted = [...records].sort((a, b) => (timestamp(b) ?? 0) - (timestamp(a) ?? 0));
  autoTable(doc, {
    ...tableBase,
    startY: y,
    styles: { ...tableBase.styles, fontSize: 8, cellPadding: 1.8 },
    head: [["#", "Date & time", "Result", "Confidence", "Location", "Temp.", "Weather", "Humidity", "Soil moisture"]],
    body: sorted.length
      ? sorted.map((row, index) => {
        const time = timestamp(row);
        const score = confidence(row);
        return [
          String(index + 1),
          time === null ? "Not recorded" : manilaDate(time),
          resultName(row),
          score === null ? "N/A" : `${score.toFixed(1)}%`,
          value(row, "location", "farm_location") || "-",
          withUnit(value(row, "temperature", "temp"), "°C") || "-",
          value(row, "weather_condition", "weather") || "-",
          withUnit(value(row, "humidity", "humidity_percent"), "%") || "-",
          value(row, "soil_moisture", "soil_value") || "-",
        ];
      })
      : [["-", "No saved scans", "", "", "", "", "", "", ""]],
    columnStyles: { 0: { halign: "center", cellWidth: 10 }, 1: { cellWidth: 38 }, 2: { fontStyle: "bold", cellWidth: 34 }, 3: { halign: "center", cellWidth: 22 }, 5: { halign: "center", cellWidth: 18 }, 7: { halign: "center", cellWidth: 20 }, 8: { halign: "center", cellWidth: 24 } },
    didParseCell: (data) => {
      if (data.section !== "body" || data.column.index !== 2) return;
      const text = String(data.cell.raw ?? "");
      if (text === "Healthy") data.cell.styles.textColor = GREEN;
      else if (KNOWN_DISEASES.includes(text.toLowerCase())) data.cell.styles.textColor = AMBER;
    },
  });

  // ---------- Footer on every page ----------
  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page);
    doc.setDrawColor(...LINE);
    doc.setLineWidth(0.2);
    doc.line(MARGIN, pageHeight - 11, pageWidth - MARGIN, pageHeight - 11);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(...MUTED);
    doc.text(`GreenGuard AI  |  ${options.title}  |  One accepted AI scan is counted as one lettuce.`, MARGIN, pageHeight - 6);
    doc.text(`Page ${page} of ${pages}`, pageWidth - MARGIN, pageHeight - 6, { align: "right" });
  }

  doc.save(options.filename.endsWith(".pdf") ? options.filename : `${options.filename}.pdf`);
}
