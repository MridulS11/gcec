"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { showSnackbar } from "@/lib/snackbar";
import { sanitizeDecimalInput } from "@/lib/numeric-input";
import { ConfirmDeleteModal } from "./ActionModal";

export interface MapperCourseSummary {
  id: number;
  courseId: string;
  courseCode: string;
  title: string;
  durationYears: number;
  termType: "SEMESTER" | "TRIMESTER";
  startYear?: number;
}

interface RawSubjectDTO {
  id: number;
  courseId: number;
  yearNumber: number;
  termNumber: number;
  subjectCode: string | null;
  subjectName: string;
  credits: number;
  weeklyTheoryCount: number;
  weeklyLabCount: number;
  topics: string[];
}

interface MapperRow {
  clientKey: string;
  dbId: number | null;
  yearNumber: number;
  termNumber: number;
  subjectCode: string;
  subjectName: string;
  credits: string;
  weeklyTheoryCount: string;
  weeklyLabCount: string;
  topicsText: string;
}

interface SnapshotEntry {
  yearNumber: number;
  termNumber: number;
  subjectCode: string;
  subjectName: string;
  credits: number;
  weeklyTheoryCount: number;
  weeklyLabCount: number;
  topicsKey: string;
}

type ColKey =
  | "subjectCode"
  | "subjectName"
  | "credits"
  | "weeklyTheoryCount"
  | "weeklyLabCount"
  | "topicsText";

const COLS: ColKey[] = [
  "subjectCode",
  "subjectName",
  "credits",
  "weeklyTheoryCount",
  "weeklyLabCount",
  "topicsText",
];

let rowSeq = 0;
function nextKey(): string {
  rowSeq += 1;
  return `cm-row-${rowSeq}-${Date.now()}`;
}

function makeBlankRow(yearNumber: number, termNumber: number): MapperRow {
  return {
    clientKey: nextKey(),
    dbId: null,
    yearNumber,
    termNumber,
    subjectCode: "",
    subjectName: "",
    credits: "4",
    weeklyTheoryCount: "3",
    weeklyLabCount: "0",
    topicsText: "",
  };
}

function formatOrdinalYear(n: number): string {
  if (n === 1) return "1st Year";
  if (n === 2) return "2nd Year";
  if (n === 3) return "3rd Year";
  return `${n}th Year`;
}

function isStagingBlankRow(r: MapperRow): boolean {
  return (
    r.dbId === null &&
    r.subjectCode.trim() === "" &&
    r.subjectName.trim() === "" &&
    r.topicsText.trim() === ""
  );
}

function parseTopicsList(text: string): string[] {
  return text
    .split(/[,\n]+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0);
}

function parseIntBounded(raw: string, min: number, max: number): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  if (!/^-?\d+$/.test(trimmed)) return null;
  const num = Number.parseInt(trimmed, 10);
  if (!Number.isFinite(num) || num < min || num > max) return null;
  return num;
}

function validateRow(r: MapperRow): string | null {
  if (isStagingBlankRow(r)) return null;
  if (r.subjectName.trim().length < 2) {
    return "Enter a subject name of at least 2 characters.";
  }
  if (r.subjectCode.trim().length > 24) {
    return "Subject Code max 24 chars.";
  }
  if (parseIntBounded(r.credits, 0, 30) === null) {
    return "Credits must be 0–30.";
  }
  if (parseIntBounded(r.weeklyTheoryCount, 0, 40) === null) {
    return "Theory / wk must be 0–40.";
  }
  if (parseIntBounded(r.weeklyLabCount, 0, 40) === null) {
    return "Labs / wk must be 0–40.";
  }
  return null;
}

function ensureMinRowsForTab(
  list: MapperRow[],
  yearNumber: number,
  termNumber: number,
  minCount = 4,
): MapperRow[] {
  const count = list.filter(
    (r) => r.yearNumber === yearNumber && r.termNumber === termNumber,
  ).length;
  if (count >= minCount) return list;
  const extra: MapperRow[] = [];
  for (let i = count; i < minCount; i += 1) {
    extra.push(makeBlankRow(yearNumber, termNumber));
  }
  return [...list, ...extra];
}

function parseCSV(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  const clean = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\r") {
      if (clean[i + 1] === "\n") i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else if (ch === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

function escapeCSVCell(val: string | number): string {
  const str = String(val ?? "");
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function downloadCSV(filename: string, content: string) {
  const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function rowModifiedAgainstSnapshot(
  r: MapperRow,
  snap: SnapshotEntry | undefined,
): boolean {
  if (!snap) return false;
  return (
    r.yearNumber !== snap.yearNumber ||
    r.termNumber !== snap.termNumber ||
    r.subjectCode.trim().toUpperCase() !== snap.subjectCode ||
    r.subjectName.trim() !== snap.subjectName ||
    Number(r.credits || 0) !== snap.credits ||
    Number(r.weeklyTheoryCount || 0) !== snap.weeklyTheoryCount ||
    Number(r.weeklyLabCount || 0) !== snap.weeklyLabCount ||
    parseTopicsList(r.topicsText).join("|") !== snap.topicsKey
  );
}

export function CourseMapperModal({
  open,
  course,
  canManage,
  onClose,
  onIngested,
}: {
  open: boolean;
  course: MapperCourseSummary | null;
  canManage: boolean;
  onClose: () => void;
  onIngested: () => Promise<void>;
}) {
  const [loading, setLoading] = useState(false);
  const [ingesting, setIngesting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeYear, setActiveYear] = useState(1);
  const [activeTerm, setActiveTerm] = useState(1);
  const [rows, setRows] = useState<MapperRow[]>([]);
  const [snapshotMap, setSnapshotMap] = useState<Map<number, SnapshotEntry>>(
    () => new Map(),
  );
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);
  const [importPromptOpen, setImportPromptOpen] = useState(false);
  const [confirmDeleteRow, setConfirmDeleteRow] = useState<{
    clientKey: string;
    label: string;
  } | null>(null);

  const cellRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const csvInputRef = useRef<HTMLInputElement | null>(null);

  const durationYears = course?.durationYears || 4;
  const maxTerms = course?.termType === "TRIMESTER" ? 3 : 2;
  const termLabel = course?.termType === "TRIMESTER" ? "Trimester" : "Semester";

  const hydrateFromSubjects = useCallback(
    (subjects: RawSubjectDTO[], targetYear: number, targetTerm: number) => {
      const nextSnap = new Map<number, SnapshotEntry>();
      const mapped: MapperRow[] = subjects.map((s) => {
        const topicsList = Array.isArray(s.topics) ? s.topics : [];
        const codeUpper = (s.subjectCode ?? "").trim().toUpperCase();
        nextSnap.set(s.id, {
          yearNumber: s.yearNumber,
          termNumber: s.termNumber,
          subjectCode: codeUpper,
          subjectName: s.subjectName.trim(),
          credits: s.credits,
          weeklyTheoryCount: s.weeklyTheoryCount,
          weeklyLabCount: s.weeklyLabCount,
          topicsKey: topicsList.join("|"),
        });
        return {
          clientKey: nextKey(),
          dbId: s.id,
          yearNumber: s.yearNumber,
          termNumber: s.termNumber,
          subjectCode: codeUpper,
          subjectName: s.subjectName,
          credits: String(s.credits),
          weeklyTheoryCount: String(s.weeklyTheoryCount),
          weeklyLabCount: String(s.weeklyLabCount),
          topicsText: topicsList.join(", "),
        };
      });

      setSnapshotMap(nextSnap);
      setRows(ensureMinRowsForTab(mapped, targetYear, targetTerm, 4));
    },
    [],
  );

  useEffect(() => {
    if (!open || !course) return;
    let active = true;
    const timer = setTimeout(() => {
      setError(null);
      setActiveYear(1);
      setActiveTerm(1);
      setLoading(true);
      fetch(`/api/institute/course-subjects?courseId=${course.id}`, {
        cache: "no-store",
      })
        .then((r) => r.json())
        .then((data) => {
          if (!active) return;
          if (!Array.isArray(data.subjects)) {
            setError(data?.error || "Failed to load course curriculum.");
            setRows(ensureMinRowsForTab([], 1, 1, 4));
            return;
          }
          hydrateFromSubjects(data.subjects as RawSubjectDTO[], 1, 1);
        })
        .catch(() => {
          if (active) setError("Network error loading course subjects.");
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 0);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [open, course, hydrateFromSubjects]);

  const activeRows = useMemo(
    () =>
      rows.filter(
        (r) => r.yearNumber === activeYear && r.termNumber === activeTerm,
      ),
    [rows, activeYear, activeTerm],
  );

  // Per-year & per-term stats
  const tabMetrics = useMemo(() => {
    const byYear = new Map<
      number,
      { count: number; credits: number; hasError: boolean }
    >();
    const byTerm = new Map<
      string,
      { count: number; credits: number; hasError: boolean }
    >();
    let totalSubjects = 0;
    let totalCredits = 0;

    for (const r of rows) {
      if (isStagingBlankRow(r)) continue;
      const err = validateRow(r);
      const cred = Math.max(0, Number.parseInt(r.credits, 10) || 0);
      totalSubjects += 1;
      totalCredits += cred;

      const yEntry = byYear.get(r.yearNumber) ?? {
        count: 0,
        credits: 0,
        hasError: false,
      };
      yEntry.count += 1;
      yEntry.credits += cred;
      if (err) yEntry.hasError = true;
      byYear.set(r.yearNumber, yEntry);

      const tKey = `${r.yearNumber}:${r.termNumber}`;
      const tEntry = byTerm.get(tKey) ?? {
        count: 0,
        credits: 0,
        hasError: false,
      };
      tEntry.count += 1;
      tEntry.credits += cred;
      if (err) tEntry.hasError = true;
      byTerm.set(tKey, tEntry);
    }

    return { byYear, byTerm, totalSubjects, totalCredits };
  }, [rows]);

  // Diff vs loaded DB snapshot
  const diffStats = useMemo(() => {
    let added = 0;
    let edited = 0;
    const keptDbIds = new Set<number>();

    for (const r of rows) {
      if (isStagingBlankRow(r)) continue;
      if (r.dbId === null) {
        added += 1;
      } else {
        keptDbIds.add(r.dbId);
        if (rowModifiedAgainstSnapshot(r, snapshotMap.get(r.dbId))) {
          edited += 1;
        }
      }
    }

    let removed = 0;
    for (const id of snapshotMap.keys()) {
      if (!keptDbIds.has(id)) removed += 1;
    }

    return {
      added,
      edited,
      removed,
      hasChanges: added > 0 || edited > 0 || removed > 0,
    };
  }, [rows, snapshotMap]);

  const activeTabTotals = useMemo(() => {
    let count = 0;
    let credits = 0;
    let theory = 0;
    let lab = 0;
    for (const r of activeRows) {
      if (isStagingBlankRow(r)) continue;
      count += 1;
      credits += Math.max(0, Number.parseInt(r.credits, 10) || 0);
      theory += Math.max(0, Number.parseInt(r.weeklyTheoryCount, 10) || 0);
      lab += Math.max(0, Number.parseInt(r.weeklyLabCount, 10) || 0);
    }
    return { count, credits, theory, lab };
  }, [activeRows]);

  function switchYear(yr: number) {
    setActiveYear(yr);
    setRows((prev) => ensureMinRowsForTab(prev, yr, activeTerm, 4));
  }

  function switchTerm(tm: number) {
    setActiveTerm(tm);
    setRows((prev) => ensureMinRowsForTab(prev, activeYear, tm, 4));
  }

  function focusCell(rowIdx: number, colIdx: number) {
    const col = COLS[colIdx];
    if (!col) return;
    const key = `${rowIdx}:${col}`;
    setTimeout(() => {
      const el = cellRefs.current[key];
      if (el) {
        el.focus();
        el.select();
      }
    }, 0);
  }

  function handleCellChange(clientKey: string, field: ColKey, value: string) {
    const cleanVal = field === "subjectCode" ? value.toUpperCase() : value;
    setRows((prev) => {
      const next = prev.map((r) =>
        r.clientKey === clientKey ? { ...r, [field]: cleanVal } : r,
      );
      // Auto-append one blank row when typing into the last visible row of active tab
      const tabRows = next.filter(
        (r) => r.yearNumber === activeYear && r.termNumber === activeTerm,
      );
      const last = tabRows[tabRows.length - 1];
      if (last && last.clientKey === clientKey && !isStagingBlankRow(last)) {
        return [...next, makeBlankRow(activeYear, activeTerm)];
      }
      return next;
    });
  }

  function handleAddRows(count: number) {
    const created = Array.from({ length: count }, () =>
      makeBlankRow(activeYear, activeTerm),
    );
    setRows((prev) => [...prev, ...created]);
    const nextRowIndex = activeRows.length;
    focusCell(nextRowIndex, 0);
  }

  function handleClearEmptyRows() {
    setRows((prev) => {
      const kept = prev.filter(
        (r) =>
          r.yearNumber !== activeYear ||
          r.termNumber !== activeTerm ||
          !isStagingBlankRow(r),
      );
      return ensureMinRowsForTab(kept, activeYear, activeTerm, 4);
    });
  }

  function handleDuplicateRow(row: MapperRow) {
    const copy: MapperRow = {
      ...row,
      clientKey: nextKey(),
      dbId: null,
    };
    setRows((prev) => {
      const idx = prev.findIndex((r) => r.clientKey === row.clientKey);
      if (idx === -1) return [...prev, copy];
      const next = [...prev];
      next.splice(idx + 1, 0, copy);
      return next;
    });
  }

  function handleDeleteRow(clientKey: string) {
    setRows((prev) => {
      const remaining = prev.filter((r) => r.clientKey !== clientKey);
      return ensureMinRowsForTab(remaining, activeYear, activeTerm, 4);
    });
  }

  function handleCellKeyDown(
    e: React.KeyboardEvent<HTMLInputElement>,
    rowIdx: number,
    colIdx: number,
  ) {
    if (!canManage) return;
    const isNumInput =
      COLS[colIdx] === "credits" ||
      COLS[colIdx] === "weeklyTheoryCount" ||
      COLS[colIdx] === "weeklyLabCount";

    if (e.key === "Enter") {
      e.preventDefault();
      if (rowIdx + 1 >= activeRows.length) {
        setRows((prev) => [...prev, makeBlankRow(activeYear, activeTerm)]);
      }
      focusCell(rowIdx + 1, colIdx);
      return;
    }

    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (rowIdx + 1 >= activeRows.length) {
        setRows((prev) => [...prev, makeBlankRow(activeYear, activeTerm)]);
      }
      focusCell(rowIdx + 1, colIdx);
      return;
    }

    if (e.key === "ArrowUp") {
      if (isNumInput) e.preventDefault();
      else e.preventDefault();
      if (rowIdx > 0) {
        focusCell(rowIdx - 1, colIdx);
      }
    }
  }

  function handleCellPaste(
    e: React.ClipboardEvent<HTMLInputElement>,
    startRowIdx: number,
    startColIdx: number,
  ) {
    if (!canManage) return;
    const text = e.clipboardData.getData("text/plain");
    if (!text || (!text.includes("\t") && !text.includes("\n"))) {
      return; // Regular single-cell paste
    }

    e.preventDefault();
    const rawLines = text
      .replace(/\r\n/g, "\n")
      .replace(/\r/g, "\n")
      .split("\n");
    while (rawLines.length > 0 && rawLines[rawLines.length - 1].trim() === "") {
      rawLines.pop();
    }
    if (rawLines.length === 0) return;

    let parsedGrid = rawLines.map((line) => line.split("\t"));

    // Skip pasted header row if user copied column headers from Excel
    const firstJoined = parsedGrid[0].join(" ").toLowerCase();
    if (
      firstJoined.includes("subject name") ||
      firstJoined.includes("subject code")
    ) {
      parsedGrid = parsedGrid.slice(1);
    }
    if (parsedGrid.length === 0) return;

    setRows((prev) => {
      const currentTabRows = prev.filter(
        (r) => r.yearNumber === activeYear && r.termNumber === activeTerm,
      );
      const otherRows = prev.filter(
        (r) => r.yearNumber !== activeYear || r.termNumber !== activeTerm,
      );

      const updatedTabRows = [...currentTabRows];
      while (updatedTabRows.length < startRowIdx + parsedGrid.length) {
        updatedTabRows.push(makeBlankRow(activeYear, activeTerm));
      }

      for (let rOffset = 0; rOffset < parsedGrid.length; rOffset += 1) {
        const targetRowIdx = startRowIdx + rOffset;
        const cells = parsedGrid[rOffset];
        const rowCopy = { ...updatedTabRows[targetRowIdx] };

        for (let cOffset = 0; cOffset < cells.length; cOffset += 1) {
          const targetColIdx = startColIdx + cOffset;
          if (targetColIdx >= COLS.length) break;
          const colKey = COLS[targetColIdx];
          const val = cells[cOffset].trim();
          if (colKey === "subjectCode") {
            rowCopy.subjectCode = val.toUpperCase().slice(0, 24);
          } else if (colKey === "subjectName") {
            rowCopy.subjectName = val.slice(0, 160);
          } else if (
            colKey === "credits" ||
            colKey === "weeklyTheoryCount" ||
            colKey === "weeklyLabCount"
          ) {
            const digits = val.replace(/[^\d]/g, "");
            if (digits !== "") rowCopy[colKey] = digits;
          } else if (colKey === "topicsText") {
            rowCopy.topicsText = val;
          }
        }
        updatedTabRows[targetRowIdx] = rowCopy;
      }

      return ensureMinRowsForTab(
        [...otherRows, ...updatedTabRows],
        activeYear,
        activeTerm,
        4,
      );
    });

    showSnackbar(
      `Pasted ${parsedGrid.length} row(s) into ${formatOrdinalYear(activeYear)} · ${termLabel} ${activeTerm}.`,
    );
  }

  function handleDownloadTemplate() {
    const header = [
      "Year",
      `Term (${termLabel})`,
      "Subject Code",
      "Subject Name",
      "Credits",
      "Weekly Theory",
      "Weekly Labs",
      "Topics",
    ].join(",");
    const sample1 = [
      1,
      1,
      "CS101",
      "Programming Fundamentals",
      4,
      3,
      2,
      escapeCSVCell("Variables, Control Flow, Functions, Arrays"),
    ].join(",");
    const sample2 = [
      1,
      Math.min(2, maxTerms),
      "CS102",
      "Data Structures",
      4,
      3,
      2,
      escapeCSVCell("Linked Lists, Stacks, Queues, Trees"),
    ].join(",");
    downloadCSV(
      `${course?.courseCode || "COURSE"}_curriculum_template.csv`,
      `${header}\n${sample1}\n${sample2}\n`,
    );
  }

  function handleExportCSV() {
    const filled = rows
      .filter((r) => !isStagingBlankRow(r))
      .sort(
        (a, b) =>
          a.yearNumber - b.yearNumber || a.termNumber - b.termNumber,
      );
    const header = [
      "Year",
      "Term",
      "Subject Code",
      "Subject Name",
      "Credits",
      "Weekly Theory",
      "Weekly Labs",
      "Topics",
    ].join(",");
    const lines = filled.map((r) =>
      [
        r.yearNumber,
        r.termNumber,
        escapeCSVCell(r.subjectCode),
        escapeCSVCell(r.subjectName),
        Number.parseInt(r.credits, 10) || 0,
        Number.parseInt(r.weeklyTheoryCount, 10) || 0,
        Number.parseInt(r.weeklyLabCount, 10) || 0,
        escapeCSVCell(r.topicsText),
      ].join(","),
    );
    downloadCSV(
      `${course?.courseId || "curriculum"}_curriculum.csv`,
      `${header}\n${lines.join("\n")}\n`,
    );
    showSnackbar(`Exported ${filled.length} subject(s) to CSV.`);
  }

  async function handleImportCSV(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError(null);

    const text = await file.text();
    const grid = parseCSV(text).filter((r) =>
      r.some((c) => c.trim().length > 0),
    );
    if (grid.length === 0) {
      const msg = "CSV file is empty.";
      setError(msg);
      showSnackbar(msg, "error");
      return;
    }

    const headerLower = grid[0].map((c) => c.trim().toLowerCase());
    const hasYearTerm =
      headerLower.some((h) => h.includes("year")) &&
      headerLower.some(
        (h) =>
          h.includes("term") || h.includes("sem") || h.includes("tri"),
      );
    const hasHeader =
      hasYearTerm ||
      headerLower.some(
        (h) => h.includes("subject") || h.includes("name") || h.includes("code"),
      );

    const dataRows = hasHeader ? grid.slice(1) : grid;
    if (dataRows.length === 0) {
      const msg = "No data rows found in CSV.";
      setError(msg);
      showSnackbar(msg, "error");
      return;
    }

    const mismatches: string[] = [];
    if (hasHeader) {
      const hasTrimesterHeader = headerLower.some((h) =>
        h.includes("trimester"),
      );
      const hasSemesterHeader = headerLower.some((h) =>
        h.includes("semester"),
      );
      if (
        course?.termType === "SEMESTER" &&
        hasTrimesterHeader &&
        !hasSemesterHeader
      ) {
        mismatches.push(
          `Term system mismatch: CSV uses Trimester, but this course is configured for Semester (${maxTerms} per year).`,
        );
      } else if (
        course?.termType === "TRIMESTER" &&
        hasSemesterHeader &&
        !hasTrimesterHeader
      ) {
        mismatches.push(
          `Term system mismatch: CSV uses Semester, but this course is configured for Trimester (${maxTerms} per year).`,
        );
      }
    }

    const yearMismatchRows: string[] = [];
    const termMismatchRows: string[] = [];
    const numericMismatchRows: string[] = [];
    const imported: MapperRow[] = [];

    for (let i = 0; i < dataRows.length; i++) {
      const cols = dataRows[i];
      const csvLine = i + (hasHeader ? 2 : 1);
      let yr = activeYear;
      let tm = activeTerm;
      let offset = 0;

      if (hasYearTerm) {
        const rawYear = (cols[0] ?? "").trim();
        const rawTerm = (cols[1] ?? "").trim();
        const yMatch = /\d+/.exec(rawYear);
        const tMatch = /\d+/.exec(rawTerm);
        const parsedY = yMatch ? Number.parseInt(yMatch[0], 10) : Number.NaN;
        const parsedT = tMatch ? Number.parseInt(tMatch[0], 10) : Number.NaN;

        if (
          !yMatch ||
          Number.isNaN(parsedY) ||
          parsedY < 1 ||
          parsedY > durationYears
        ) {
          yearMismatchRows.push(`Row ${csvLine} ("${rawYear || "blank"}")`);
        } else {
          yr = parsedY;
        }

        if (
          !tMatch ||
          Number.isNaN(parsedT) ||
          parsedT < 1 ||
          parsedT > maxTerms
        ) {
          termMismatchRows.push(`Row ${csvLine} ("${rawTerm || "blank"}")`);
        } else {
          tm = parsedT;
        }
        offset = 2;
      }

      const code = (cols[offset] ?? "").trim().toUpperCase().slice(0, 24);
      const name = (cols[offset + 1] ?? "").trim().slice(0, 160);
      const rawCred = (cols[offset + 2] ?? "").trim();
      const rawTheory = (cols[offset + 3] ?? "").trim();
      const rawLab = (cols[offset + 4] ?? "").trim();
      const topics = (cols[offset + 5] ?? "").trim();

      if (!code && !name && !topics) continue;

      if (rawCred && !/^\d+$/.test(rawCred)) {
        numericMismatchRows.push(`Row ${csvLine} Credits ("${rawCred}")`);
      }
      if (rawTheory && !/^\d+$/.test(rawTheory)) {
        numericMismatchRows.push(
          `Row ${csvLine} Weekly Theory ("${rawTheory}")`,
        );
      }
      if (rawLab && !/^\d+$/.test(rawLab)) {
        numericMismatchRows.push(`Row ${csvLine} Weekly Labs ("${rawLab}")`);
      }

      imported.push({
        clientKey: nextKey(),
        dbId: null,
        yearNumber: yr,
        termNumber: tm,
        subjectCode: code,
        subjectName: name,
        credits: rawCred || "4",
        weeklyTheoryCount: rawTheory || "3",
        weeklyLabCount: rawLab || "0",
        topicsText: topics,
      });
    }

    if (yearMismatchRows.length > 0) {
      const sample = yearMismatchRows.slice(0, 4).join(", ");
      const more =
        yearMismatchRows.length > 4
          ? ` (+${yearMismatchRows.length - 4} more)`
          : "";
      mismatches.push(
        `Year count mismatch (expected 1–${durationYears}): ${sample}${more}.`,
      );
    }
    if (termMismatchRows.length > 0) {
      const sample = termMismatchRows.slice(0, 4).join(", ");
      const more =
        termMismatchRows.length > 4
          ? ` (+${termMismatchRows.length - 4} more)`
          : "";
      mismatches.push(
        `${termLabel} count mismatch (expected 1–${maxTerms} per year): ${sample}${more}.`,
      );
    }
    if (numericMismatchRows.length > 0) {
      const sample = numericMismatchRows.slice(0, 4).join(", ");
      const more =
        numericMismatchRows.length > 4
          ? ` (+${numericMismatchRows.length - 4} more)`
          : "";
      mismatches.push(
        `Invalid numeric values (expected non-negative integers): ${sample}${more}.`,
      );
    }

    if (mismatches.length > 0) {
      const msg = `CSV mismatch with course configuration (${durationYears} Year${durationYears === 1 ? "" : "s"}, ${maxTerms} ${termLabel}s/year): ${mismatches.join(" ")}`;
      setError(msg);
      showSnackbar(msg, "error");
      return;
    }

    if (imported.length === 0) {
      const msg = "No valid subject rows found in CSV.";
      setError(msg);
      showSnackbar(msg, "error");
      return;
    }

    setRows((prev) => {
      const cleaned = prev.filter((r) => !isStagingBlankRow(r));
      return ensureMinRowsForTab(
        [...cleaned, ...imported],
        activeYear,
        activeTerm,
        4,
      );
    });
    showSnackbar(`Imported ${imported.length} row(s) into Course Mapper.`);
  }

  async function handleIngestCurriculum() {
    if (!course || !canManage) return;
    setError(null);

    const payloadRows = rows.filter((r) => !isStagingBlankRow(r));
    for (const r of payloadRows) {
      const err = validateRow(r);
      if (err) {
        setActiveYear(r.yearNumber);
        setActiveTerm(r.termNumber);
        const msg = `${formatOrdinalYear(r.yearNumber)} · ${termLabel} ${r.termNumber}: ${err}`;
        setError(msg);
        showSnackbar(msg, "error");
        return;
      }
    }

    setIngesting(true);
    try {
      const subjectsPayload = payloadRows.map((r) => ({
        id: r.dbId,
        yearNumber: r.yearNumber,
        termNumber: r.termNumber,
        subjectCode: r.subjectCode.trim().toUpperCase() || null,
        subjectName: r.subjectName.trim(),
        credits: parseIntBounded(r.credits, 0, 30) ?? 0,
        weeklyTheoryCount: parseIntBounded(r.weeklyTheoryCount, 0, 40) ?? 0,
        weeklyLabCount: parseIntBounded(r.weeklyLabCount, 0, 40) ?? 0,
        topics: parseTopicsList(r.topicsText),
      }));

      const res = await fetch("/api/institute/course-subjects", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          courseId: course.id,
          subjects: subjectsPayload,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Failed to ingest curriculum.";
        setError(msg);
        showSnackbar(msg, "error");
        return;
      }

      if (Array.isArray(data.subjects)) {
        hydrateFromSubjects(
          data.subjects as RawSubjectDTO[],
          activeYear,
          activeTerm,
        );
      }

      const st = data.stats as
        | { added: number; updated: number; removed: number; total: number }
        | undefined;
      showSnackbar(
        st
          ? `Curriculum ingested (${st.added} added, ${st.updated} updated, ${st.removed} removed · ${st.total} total).`
          : "Curriculum ingested successfully.",
      );
      await onIngested();
    } finally {
      setIngesting(false);
    }
  }

  function requestClose() {
    if (canManage) {
      setConfirmDiscardOpen(true);
      return;
    }
    onClose();
  }

  if (!open || !course) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Course Mapper — ${course.title}`}
      className="fixed inset-0 z-50 flex flex-col bg-slate-100 text-slate-900 dark:bg-canvas dark:text-slate-100"
    >
      {/* Top Workbook Header */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-3.5 shadow-2xs dark:border-slate-800 dark:bg-shell">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-brand px-2 py-0.5 text-xs font-bold text-amber-300 dark:bg-blue-600 dark:text-white">
              Course Mapper
            </span>
            <h2 className="truncate text-base font-bold text-brand dark:text-slate-100">
              {course.title}
            </h2>
            <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              {course.courseId}
            </span>
          </div>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>
              {durationYears} Year{durationYears === 1 ? "" : "s"} · {termLabel}
              {" "}system ({durationYears * maxTerms} divisions)
            </span>
            <span>·</span>
            <span className="font-semibold text-slate-700 dark:text-slate-300">
              {tabMetrics.totalSubjects} subjects · {tabMetrics.totalCredits}{" "}
              credits
            </span>
            {diffStats.hasChanges && (
              <>
                <span>·</span>
                <span className="rounded-sm bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900 dark:bg-amber-950/60 dark:text-amber-300">
                  Unsaved: +{diffStats.added} new · ~{diffStats.edited} edited ·
                  -{diffStats.removed} removed
                </span>
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadTemplate}
            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            Template CSV
          </button>
          <button
            type="button"
            onClick={handleExportCSV}
            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            Export CSV
          </button>
          {canManage && (
            <>
              <input
                ref={csvInputRef}
                type="file"
                accept=".csv,text/csv"
                onChange={handleImportCSV}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => setImportPromptOpen(true)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                Import CSV
              </button>
              <button
                type="button"
                disabled={ingesting || loading}
                onClick={handleIngestCurriculum}
                className="rounded-xl bg-brand px-4 py-1.5 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
              >
                {ingesting ? "Saving..." : "Save Data"}
              </button>
            </>
          )}
          <button
            type="button"
            onClick={requestClose}
            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
          >
            Close
          </button>
        </div>
      </header>

      {/* Two-Level Workbook Sheet Tabs (Year -> Semester / Trimester) */}
      <div className="border-b border-slate-200 bg-white px-5 py-2.5 dark:border-slate-800 dark:bg-shell/80">
        {/* Level 1: Years */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs font-bold text-slate-400">
            Year:
          </span>
          {Array.from({ length: durationYears }, (_, i) => i + 1).map((yr) => {
            const m = tabMetrics.byYear.get(yr);
            const active = activeYear === yr;
            return (
              <button
                key={yr}
                type="button"
                onClick={() => switchYear(yr)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? "bg-brand text-white dark:bg-blue-600"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                }`}
              >
                <span>{formatOrdinalYear(yr)}</span>
                <span
                  className={`rounded-full px-1.5 py-0.2 text-xs font-bold ${
                    active
                      ? "bg-white/20 text-white"
                      : "bg-white text-slate-600 dark:bg-slate-900 dark:text-slate-300"
                  }`}
                >
                  {m?.count ?? 0}
                </span>
                {m?.hasError && (
                  <span
                    title="Validation issue in this year"
                    className="h-2 w-2 rounded-full bg-red-500"
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Level 2: Semesters / Trimesters + Quick Row Actions */}
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs font-bold text-slate-400">
              {termLabel}:
            </span>
            {Array.from({ length: maxTerms }, (_, i) => i + 1).map((tm) => {
              const m = tabMetrics.byTerm.get(`${activeYear}:${tm}`);
              const active = activeTerm === tm;
              return (
                <button
                  key={tm}
                  type="button"
                  onClick={() => switchTerm(tm)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${
                    active
                      ? "bg-amber-400 text-slate-950"
                      : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  }`}
                >
                  <span>
                    {termLabel} {tm}
                  </span>
                  <span
                    className={`rounded-full px-1.5 text-xs font-bold ${
                      active
                        ? "bg-slate-950/15 text-slate-950"
                        : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                    }`}
                  >
                    {m?.count ?? 0}
                  </span>
                  {m?.hasError && (
                    <span
                      title="Validation issue in this division"
                      className="h-2 w-2 rounded-full bg-red-500"
                    />
                  )}
                </button>
              );
            })}
          </div>

          {canManage && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleAddRows(1)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                + Add Row
              </button>
              <button
                type="button"
                onClick={() => handleAddRows(5)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                + 5 Rows
              </button>
              <button
                type="button"
                onClick={handleClearEmptyRows}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400"
              >
                Clear Empty Rows
              </button>
            </div>
          )}
        </div>
      </div>

      {error && (
        <div role="alert" className="border-b border-red-200 bg-red-50 px-5 py-2 text-xs font-semibold text-red-700 dark:border-red-900/50 dark:bg-red-950/60 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Main Excel Grid Area */}
      <div className="flex-1 overflow-auto p-4 sm:p-5">
        {loading ? (
          <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-shell dark:text-slate-400">
            Loading curriculum sheet...
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-300 bg-white shadow-2xs dark:border-slate-700 dark:bg-shell">
            <table className="w-full min-w-[960px] border-collapse text-left text-xs">
              <thead className="sticky top-0 z-10 bg-white text-xs font-bold text-slate-900 shadow-[inset_0_-2px_0_var(--color-brand)] dark:bg-shell">
                <tr>
                  <th className="w-14 border-b border-r border-slate-300 px-2 py-2.5 text-center dark:border-slate-700">
                    #
                  </th>
                  <th className="w-36 border-b border-r border-slate-300 px-3 py-2.5 dark:border-slate-700">
                    Subject Code
                  </th>
                  <th className="min-w-[230px] border-b border-r border-slate-300 px-3 py-2.5 dark:border-slate-700">
                    Subject Name *
                  </th>
                  <th className="w-24 border-b border-r border-slate-300 px-3 py-2.5 text-center dark:border-slate-700">
                    Credits
                  </th>
                  <th className="w-28 border-b border-r border-slate-300 px-3 py-2.5 text-center dark:border-slate-700">
                    Theory / wk
                  </th>
                  <th className="w-24 border-b border-r border-slate-300 px-3 py-2.5 text-center dark:border-slate-700">
                    Labs / wk
                  </th>
                  <th className="min-w-[260px] border-b border-r border-slate-300 px-3 py-2.5 dark:border-slate-700">
                    Topics (comma-separated)
                  </th>
                  <th className="w-24 border-b border-slate-300 px-2 py-2.5 text-center dark:border-slate-700">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {activeRows.map((row, rowIdx) => {
                  const blank = isStagingBlankRow(row);
                  const rowErr = validateRow(row);
                  const isNew = !blank && row.dbId === null;
                  const isEdited =
                    !blank &&
                    row.dbId !== null &&
                    rowModifiedAgainstSnapshot(row, snapshotMap.get(row.dbId));

                  return (
                    <tr
                      key={row.clientKey}
                      title={rowErr || undefined}
                      className={
                        rowErr
                          ? "bg-red-50/50 dark:bg-red-950/20"
                          : "hover:bg-blue-50/20 dark:hover:bg-slate-900/40"
                      }
                    >
                      {/* Row # + Change Indicator */}
                      <td className="border-b border-r border-slate-200 bg-slate-50/80 px-2 py-1.5 text-center font-mono text-xs text-slate-500 dark:border-slate-700/80 dark:bg-slate-900/60 dark:text-slate-400">
                        <div className="inline-flex items-center gap-1.5">
                          <span
                            title={
                              rowErr
                                ? rowErr
                                : isNew
                                  ? "New row (unsaved)"
                                  : isEdited
                                    ? "Modified (unsaved)"
                                    : blank
                                      ? "Empty row"
                                      : "Saved in DB"
                            }
                            className={`h-2 w-2 rounded-full ${
                              rowErr
                                ? "bg-red-500"
                                : isNew
                                  ? "bg-emerald-500"
                                  : isEdited
                                    ? "bg-amber-500"
                                    : "bg-slate-300 dark:bg-slate-700"
                            }`}
                          />
                          <span>{rowIdx + 1}</span>
                        </div>
                      </td>

                      {/* Subject Code */}
                      <td className="border-b border-r border-slate-200 p-0 dark:border-slate-700/80">
                        <input aria-label="Subject code"
                          ref={(el) => {
                            cellRefs.current[`${rowIdx}:subjectCode`] = el;
                          }}
                          type="text"
                          disabled={!canManage}
                          value={row.subjectCode}
                          onChange={(e) =>
                            handleCellChange(
                              row.clientKey,
                              "subjectCode",
                              e.target.value,
                            )
                          }
                          onKeyDown={(e) => handleCellKeyDown(e, rowIdx, 0)}
                          onPaste={(e) => handleCellPaste(e, rowIdx, 0)}
                          placeholder="e.g. AI101"
                          className="w-full bg-transparent px-3 py-2 font-mono text-xs uppercase text-slate-800 placeholder:text-slate-300 focus:bg-blue-50/50 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-blue-500 dark:text-slate-100 dark:placeholder:text-slate-600 dark:focus:bg-blue-950/40"
                        />
                      </td>

                      {/* Subject Name */}
                      <td className="border-b border-r border-slate-200 p-0 dark:border-slate-700/80">
                        <input aria-label="Subject name"
                          ref={(el) => {
                            cellRefs.current[`${rowIdx}:subjectName`] = el;
                          }}
                          type="text"
                          disabled={!canManage}
                          value={row.subjectName}
                          onChange={(e) =>
                            handleCellChange(
                              row.clientKey,
                              "subjectName",
                              e.target.value,
                            )
                          }
                          onKeyDown={(e) => handleCellKeyDown(e, rowIdx, 1)}
                          onPaste={(e) => handleCellPaste(e, rowIdx, 1)}
                          placeholder="e.g. Foundations of Artificial Intelligence"
                          className="w-full bg-transparent px-3 py-2 text-xs text-slate-900 placeholder:text-slate-300 focus:bg-blue-50/50 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-blue-500 dark:text-slate-100 dark:placeholder:text-slate-600 dark:focus:bg-blue-950/40"
                        />
                      </td>

                      {/* Credits */}
                      <td className="border-b border-r border-slate-200 p-0 dark:border-slate-700/80">
                        <input aria-label={`Credits, row ${rowIdx + 1}`}
                          ref={(el) => {
                            cellRefs.current[`${rowIdx}:credits`] = el;
                          }}
                          type="text"
                          inputMode="decimal"
                          disabled={!canManage}
                          value={row.credits}
                          onChange={(e) =>
                            handleCellChange(
                              row.clientKey,
                              "credits",
                              sanitizeDecimalInput(e.target.value),
                            )
                          }
                          onKeyDown={(e) => handleCellKeyDown(e, rowIdx, 2)}
                          onPaste={(e) => handleCellPaste(e, rowIdx, 2)}
                          className="w-full bg-transparent px-2 py-2 text-center text-xs text-slate-800 focus:bg-blue-50/50 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-blue-500 dark:text-slate-100 dark:focus:bg-blue-950/40"
                        />
                      </td>

                      {/* Weekly Theory */}
                      <td className="border-b border-r border-slate-200 p-0 dark:border-slate-700/80">
                        <input aria-label={`Theory classes per week, row ${rowIdx + 1}`}
                          ref={(el) => {
                            cellRefs.current[`${rowIdx}:weeklyTheoryCount`] =
                              el;
                          }}
                          type="text"
                          inputMode="decimal"
                          disabled={!canManage}
                          value={row.weeklyTheoryCount}
                          onChange={(e) =>
                            handleCellChange(
                              row.clientKey,
                              "weeklyTheoryCount",
                              sanitizeDecimalInput(e.target.value),
                            )
                          }
                          onKeyDown={(e) => handleCellKeyDown(e, rowIdx, 3)}
                          onPaste={(e) => handleCellPaste(e, rowIdx, 3)}
                          className="w-full bg-transparent px-2 py-2 text-center text-xs text-slate-800 focus:bg-blue-50/50 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-blue-500 dark:text-slate-100 dark:focus:bg-blue-950/40"
                        />
                      </td>

                      {/* Weekly Labs */}
                      <td className="border-b border-r border-slate-200 p-0 dark:border-slate-700/80">
                        <input aria-label={`Lab classes per week, row ${rowIdx + 1}`}
                          ref={(el) => {
                            cellRefs.current[`${rowIdx}:weeklyLabCount`] = el;
                          }}
                          type="text"
                          inputMode="decimal"
                          disabled={!canManage}
                          value={row.weeklyLabCount}
                          onChange={(e) =>
                            handleCellChange(
                              row.clientKey,
                              "weeklyLabCount",
                              sanitizeDecimalInput(e.target.value),
                            )
                          }
                          onKeyDown={(e) => handleCellKeyDown(e, rowIdx, 4)}
                          onPaste={(e) => handleCellPaste(e, rowIdx, 4)}
                          className="w-full bg-transparent px-2 py-2 text-center text-xs text-slate-800 focus:bg-blue-50/50 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-blue-500 dark:text-slate-100 dark:focus:bg-blue-950/40"
                        />
                      </td>

                      {/* Topics */}
                      <td className="border-b border-r border-slate-200 p-0 dark:border-slate-700/80">
                        <input aria-label="Topics, separated by commas"
                          ref={(el) => {
                            cellRefs.current[`${rowIdx}:topicsText`] = el;
                          }}
                          type="text"
                          disabled={!canManage}
                          value={row.topicsText}
                          onChange={(e) =>
                            handleCellChange(
                              row.clientKey,
                              "topicsText",
                              e.target.value,
                            )
                          }
                          onKeyDown={(e) => handleCellKeyDown(e, rowIdx, 5)}
                          onPaste={(e) => handleCellPaste(e, rowIdx, 5)}
                          placeholder="Topic 1, Topic 2, Topic 3"
                          className="w-full bg-transparent px-3 py-2 text-xs text-slate-800 placeholder:text-slate-300 focus:bg-blue-50/50 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-blue-500 dark:text-slate-100 dark:placeholder:text-slate-600 dark:focus:bg-blue-950/40"
                        />
                        <p className="px-3 pb-1 text-xs text-slate-600">Separate with commas</p>
                      </td>

                      {/* Row Actions */}
                      <td className="border-b border-slate-200 px-2 py-1 text-center dark:border-slate-700/80">
                        {canManage ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              title="Duplicate row below"
                              onClick={() => handleDuplicateRow(row)}
                              className="rounded px-1.5 py-0.5 text-xs font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                            >
                              Copy
                            </button>
                            <button
                              type="button"
                              title="Delete row"
                              onClick={() =>
                                setConfirmDeleteRow({
                                  clientKey: row.clientKey,
                                  label:
                                    [row.subjectCode.trim(), row.subjectName.trim()]
                                      .filter(Boolean)
                                      .join(" · ") || "this subject row",
                                })
                              }
                              className="rounded px-1.5 py-0.5 text-xs font-semibold text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/50"
                            >
                              ×
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">
                            View
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Bottom Sheet Status & Summary Bar */}
      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-white px-5 py-2.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-shell dark:text-slate-400">
        <div className="flex flex-wrap items-center gap-4">
          <span className="font-semibold text-brand dark:text-slate-200">
            {formatOrdinalYear(activeYear)} · {termLabel} {activeTerm}
          </span>
          <span>
            Subjects:{" "}
            <strong className="text-slate-900 dark:text-slate-100">
              {activeTabTotals.count}
            </strong>
          </span>
          <span>
            Credits:{" "}
            <strong className="text-slate-900 dark:text-slate-100">
              {activeTabTotals.credits}
            </strong>
          </span>
          <span>
            Theory/wk:{" "}
            <strong className="text-slate-900 dark:text-slate-100">
              {activeTabTotals.theory} hrs
            </strong>
          </span>
          <span>
            Labs/wk:{" "}
            <strong className="text-slate-900 dark:text-slate-100">
              {activeTabTotals.lab} hrs
            </strong>
          </span>
        </div>

        <p className="text-xs text-slate-400 dark:text-slate-500">
          Tip: Paste rows directly from Excel / Google Sheets · Enter / ↓ = next
          row · Tab = next cell
        </p>
      </footer>

      {/* Confirm Discard Changes Modal */}
      {confirmDiscardOpen && (
        <div className="ui-overlay fixed inset-0 z-60 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-shell">
            <h3 className="text-sm font-bold text-brand dark:text-slate-100">
              Do you want to discard the changes?
            </h3>
            <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">
              {diffStats.hasChanges
                ? `You have ${diffStats.added} new, ${diffStats.edited} edited, and ${diffStats.removed} removed subject(s) that have not been saved yet.`
                : "Any unsaved changes in the Curriculum Editor will be lost."}
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDiscardOpen(false)}
                className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
              >
                Keep Editing
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmDiscardOpen(false);
                  onClose();
                }}
                className="rounded-xl bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
              >
                Discard &amp; Close
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Import CSV Template Prompt Modal */}
      {importPromptOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="ui-overlay fixed inset-0 z-60 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-shell">
            <h3 className="text-sm font-bold text-brand dark:text-slate-100">
              Do you have the CSV template?
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Your CSV must match this course&apos;s configured structure (
              <strong>
                {durationYears} Year{durationYears === 1 ? "" : "s"}
              </strong>{" "}
              ·{" "}
              <strong>
                {maxTerms} {termLabel}s per year
              </strong>
              ). If you don&apos;t have the template yet, download it first.
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setImportPromptOpen(false)}
                className="mr-auto rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  handleDownloadTemplate();
                  showSnackbar(
                    "Downloaded CSV template. Fill it in and import when ready.",
                    "info",
                  );
                  setImportPromptOpen(false);
                }}
                className="rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300"
              >
                Import Template
              </button>
              <button
                type="button"
                onClick={() => {
                  setImportPromptOpen(false);
                  csvInputRef.current?.click();
                }}
                className="rounded-xl bg-brand px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-brand-hover dark:bg-blue-600 dark:hover:bg-blue-500"
              >
                I have it
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDeleteModal
        open={confirmDeleteRow !== null}
        title="Delete Subject Row"
        itemName={confirmDeleteRow?.label || ""}
        confirmLabel="Delete Row"
        onCancel={() => setConfirmDeleteRow(null)}
        onConfirm={() => {
          if (confirmDeleteRow) handleDeleteRow(confirmDeleteRow.clientKey);
          setConfirmDeleteRow(null);
        }}
      />
    </div>
  );
}
