import ExcelJS from "exceljs";
import type { PayrollClassRecord, TeacherPayroll } from "@/services/payroll.service";

// Colors mirror the ones already used across the platform for Virtual (blue) and
// In-Person (emerald) classes, plus the primary blue used for buttons/headers.
const COLOR = {
  primary: "FF2563EB",     // blue-600 — matches bg-primary rendered color
  primaryDark: "FF1D4ED8", // blue-700
  slate700: "FF334155",
  slate50: "FFF8FAFC",
  white: "FFFFFFFF",
  blue50: "FFEFF6FF",
  blue700: "FF1D4ED8",
  emerald50: "FFECFDF5",
  emerald700: "FF047857",
  amber50: "FFFFFBEB",
  amber700: "FFB45309",
  rose50: "FFFFF1F2",
  rose700: "FFBE123C",
} as const;

const WEEK_KEYS = ["week1", "week2", "week3", "week4", "week5"] as const;

function getWeek(record: TeacherPayroll, key: (typeof WEEK_KEYS)[number]) {
  return record[key] ?? { virtual: 0, inPerson: 0 };
}

function fill(color: string): ExcelJS.Fill {
  return { type: "pattern", pattern: "solid", fgColor: { argb: color } };
}

const STATUS_COLORS: Record<string, { bg: string; text: string }> = {
  confirmed: { bg: COLOR.blue50, text: COLOR.blue700 },
  completed: { bg: COLOR.emerald50, text: COLOR.emerald700 },
  cancelled: { bg: COLOR.rose50, text: COLOR.rose700 },
  rescheduled: { bg: COLOR.amber50, text: COLOR.amber700 },
  pending_teacher: { bg: COLOR.slate50, text: COLOR.slate700 },
};

function titleRow(sheet: ExcelJS.Worksheet, title: string, span: number) {
  sheet.mergeCells(1, 1, 1, span);
  const cell = sheet.getCell(1, 1);
  cell.value = title;
  cell.font = { bold: true, size: 14, color: { argb: COLOR.white } };
  cell.fill = fill(COLOR.primary);
  cell.alignment = { vertical: "middle", horizontal: "left" };
  sheet.getRow(1).height = 28;
}

const SUMMARY_HEADERS = [
  "Teacher", "Email", "Phone", "Languages",
  "W1 Virtual", "W1 In-Person",
  "W2 Virtual", "W2 In-Person",
  "W3 Virtual", "W3 In-Person",
  "W4 Virtual", "W4 In-Person",
  "W5 Virtual", "W5 In-Person",
  "Total Virtual", "Total In-Person", "Payable",
  "All Records", "Confirmed", "Completed", "Cancelled", "Rescheduled", "Pending Teacher",
];

function buildSummarySheet(workbook: ExcelJS.Workbook, monthLabel: string, records: TeacherPayroll[]) {
  const sheet = workbook.addWorksheet("Payroll Summary", { views: [{ state: "frozen", ySplit: 3, xSplit: 1 }] });
  titleRow(sheet, `Payroll Summary — ${monthLabel}`, SUMMARY_HEADERS.length);

  // Group header row — labels the Week 1..5 / Totals / Status column clusters
  const groups: [string, number][] = [
    ["Teacher Info", 4],
    ["Week 1", 2], ["Week 2", 2], ["Week 3", 2], ["Week 4", 2], ["Week 5", 2],
    ["Totals", 3],
    ["Status Breakdown", 6],
  ];
  let col = 1;
  groups.forEach(([label, span]) => {
    sheet.mergeCells(2, col, 2, col + span - 1);
    const cell = sheet.getCell(2, col);
    cell.value = label;
    cell.font = { bold: true, size: 10, color: { argb: COLOR.white } };
    cell.fill = fill(COLOR.slate700);
    cell.alignment = { vertical: "middle", horizontal: "center" };
    col += span;
  });
  sheet.getRow(2).height = 20;

  const headerRow = sheet.getRow(3);
  SUMMARY_HEADERS.forEach((label, i) => {
    const cell = headerRow.getCell(i + 1);
    cell.value = label;
    cell.font = { bold: true, size: 10 };
    cell.fill = fill(COLOR.slate50);
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
    cell.border = { bottom: { style: "thin", color: { argb: "FFCBD5E1" } } };
  });
  headerRow.height = 26;

  records.forEach((record, i) => {
    const weeks = WEEK_KEYS.map((k) => getWeek(record, k));
    const row = sheet.addRow([
      record.teacherName ?? record.teacherId,
      record.teacherEmail ?? "",
      record.teacherPhone ?? "",
      (record.languages ?? []).join(", "),
      ...weeks.flatMap((w) => [w.virtual, w.inPerson]),
      record.totals?.virtual ?? 0,
      record.totals?.inPerson ?? 0,
      record.totals?.payable ?? 0,
      record.totals?.allRecords ?? 0,
      record.totals?.confirmed ?? 0,
      record.totals?.completed ?? 0,
      record.totals?.cancelled ?? 0,
      record.totals?.rescheduled ?? 0,
      record.totals?.pendingTeacher ?? 0,
    ]);

    if (i % 2 === 1) row.eachCell((cell) => { cell.fill = fill(COLOR.slate50); });

    // Virtual columns (5,7,9,11,13,15) tinted blue; In-Person (6,8,10,12,14,16) tinted emerald
    [5, 7, 9, 11, 13, 15].forEach((c) => {
      row.getCell(c).font = { color: { argb: COLOR.blue700 }, bold: c === 15 };
    });
    [6, 8, 10, 12, 14, 16].forEach((c) => {
      row.getCell(c).font = { color: { argb: COLOR.emerald700 }, bold: c === 16 };
    });
    row.getCell(17).font = { bold: true };

    weeks.forEach((w, wi) => {
      if (!w.overridden) return;
      const c1 = 5 + wi * 2;
      row.getCell(c1).note = "Manually edited by an admin";
      row.getCell(c1 + 1).note = "Manually edited by an admin";
      row.getCell(c1).fill = fill(COLOR.amber50);
      row.getCell(c1 + 1).fill = fill(COLOR.amber50);
    });

    row.eachCell((cell) => { cell.alignment = { vertical: "middle", horizontal: "center" }; });
    row.getCell(1).alignment = { vertical: "middle", horizontal: "left" };
    row.getCell(2).alignment = { vertical: "middle", horizontal: "left" };
    row.getCell(4).alignment = { vertical: "middle", horizontal: "left" };
  });

  sheet.columns.forEach((c, i) => {
    c.width = i === 0 ? 22 : i === 1 ? 24 : i === 3 ? 20 : 11;
  });

  return sheet;
}

const CLASS_HEADERS = [
  "Date", "Time", "Teacher", "Student", "Student Email", "Type", "Mode", "Status", "Recurring", "Booking ID",
];

function buildClassRecordsSheet(workbook: ExcelJS.Workbook, monthLabel: string, classRows: PayrollClassRecord[]) {
  const sheet = workbook.addWorksheet("Class Records", { views: [{ state: "frozen", ySplit: 2 }] });
  titleRow(sheet, `Class Records — ${monthLabel}`, CLASS_HEADERS.length);

  const headerRow = sheet.getRow(2);
  CLASS_HEADERS.forEach((label, i) => {
    const cell = headerRow.getCell(i + 1);
    cell.value = label;
    cell.font = { bold: true, size: 10 };
    cell.fill = fill(COLOR.slate50);
    cell.alignment = { vertical: "middle", horizontal: "center" };
    cell.border = { bottom: { style: "thin", color: { argb: "FFCBD5E1" } } };
  });
  headerRow.height = 22;

  classRows.forEach((record, i) => {
    const row = sheet.addRow([
      record.classDate,
      record.time,
      record.teacherName,
      record.studentName,
      record.studentEmail,
      record.type === "virtual" ? "Virtual" : "In-Person",
      record.mode,
      record.status.replace(/_/g, " "),
      record.isRecurring ? "Yes" : "No",
      record.bookingId,
    ]);

    if (i % 2 === 1) row.eachCell((cell) => { cell.fill = fill(COLOR.slate50); });

    const typeColors = record.type === "virtual" ? { bg: COLOR.blue50, text: COLOR.blue700 } : { bg: COLOR.emerald50, text: COLOR.emerald700 };
    const typeCell = row.getCell(6);
    typeCell.fill = fill(typeColors.bg);
    typeCell.font = { color: { argb: typeColors.text }, bold: true };

    const statusColors = STATUS_COLORS[record.status] ?? { bg: COLOR.slate50, text: COLOR.slate700 };
    const statusCell = row.getCell(8);
    statusCell.fill = fill(statusColors.bg);
    statusCell.font = { color: { argb: statusColors.text }, bold: true };

    row.eachCell((cell) => { cell.alignment = { vertical: "middle", horizontal: "left" }; });
  });

  sheet.columns.forEach((c, i) => {
    c.width = i === 2 || i === 3 ? 22 : i === 4 ? 26 : i === 9 ? 24 : 13;
  });

  return sheet;
}

export async function buildPayrollWorkbookBlob(params: {
  monthLabel: string;
  records: TeacherPayroll[];
  classRows: PayrollClassRecord[];
}): Promise<Blob> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "LanguageNow!";
  workbook.created = new Date();

  buildSummarySheet(workbook, params.monthLabel, params.records);
  buildClassRecordsSheet(workbook, params.monthLabel, params.classRows);

  const buffer = await workbook.xlsx.writeBuffer();
  return new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}
