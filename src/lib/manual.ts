import type { ManualTop, ViewSumResult } from "./types";

const SUFFIX: Record<string, number> = { k: 1e3, m: 1e6, b: 1e9 };

const VALID_GROUPED = /^\d{1,3}(,\d{3})+(?:\.\d+)?([kmb])?$/i;

export function parseViewCountToken(token: string): number | null {
  let t = token.trim();
  if (!t) return null;
  t = t.replace(/[$€£¥₹,\u00A0]/g, "");
  t = t.replace(/(?:views?|plays?|likes?|watches?|counts?)$/i, "").trim();
  const m = /^(\d+)(?:\.(\d+))?([kmb])?$/i.exec(t);
  if (!m) return null;
  const whole = Number(m[1]);
  const frac = m[2] ? Number(`0.${m[2]}`) : 0;
  const value = (whole + frac) * (SUFFIX[(m[3] ?? "").toLowerCase()] ?? 1);
  if (!Number.isFinite(value) || value <= 0) return null;
  return Math.round(value);
}

function tokenizeLine(line: string): string[] {
  const tokens: string[] = [];
  for (const chunk of line.split(/\s+/)) {
    if (!chunk) continue;
    const bare = chunk
      .replace(/^[$€£¥₹]+/, "")
      .replace(/(?:views?|plays?|likes?|watches?|counts?)$/i, "");
    if (chunk.includes(",") && !VALID_GROUPED.test(bare)) {
      for (const part of chunk.split(",")) {
        const p = part.trim();
        if (p) tokens.push(p);
      }
    } else {
      tokens.push(chunk);
    }
  }
  return tokens;
}

function parseCsvRows(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else inQuotes = false;
      } else cell += c;
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === delimiter) {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      cell = "";
      if (row.length) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.length && row.some((c) => c.trim() !== "")) rows.push(row);
  return rows;
}

function countOutsideQuotes(d: string, text: string): number {
  let count = 0;
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') inQuotes = false;
      continue;
    }
    if (c === '"') inQuotes = true;
    else if (c === d) count++;
  }
  return count;
}

interface CommaStructure {
  consistent: boolean;
  hasNonNumericHeader: boolean;
}

function commaStructure(text: string): CommaStructure {
  const lines = text.split("\n");
  const parts: number[] = [];
  let hasNonNumericHeader = false;
  lines.forEach((ln, i) => {
    const cells = ln
      .split(",")
      .map((c) => c.trim())
      .filter((c) => c !== "");
    if (cells.length >= 2) parts.push(cells.length);
    if (i === 0 && cells.length >= 2 && cells.some((c) => parseViewCountToken(c) === null)) {
      hasNonNumericHeader = true;
    }
  });
  const consistent = parts.length >= 2 && parts.every((p) => p === parts[0]) && parts[0] >= 2;
  return { consistent, hasNonNumericHeader };
}

function pickDelimiter(text: string): { delimiter: string; isCsv: boolean } {
  const { consistent, hasNonNumericHeader } = commaStructure(text);
  if (hasNonNumericHeader || consistent) return { delimiter: ",", isCsv: true };
  let best = "";
  let bestCount = 0;
  for (const d of ["\t", ";", "|"]) {
    const n = countOutsideQuotes(d, text);
    if (n > bestCount) {
      bestCount = n;
      best = d;
    }
  }
  if (best) return { delimiter: best, isCsv: true };
  return { delimiter: ",", isCsv: false };
}

export interface ManualEntry {
  raw: string;
  value: number;
}

export interface ManualParseOutcome {
  entries: ManualEntry[];
  skippedLines: number;
  hadAbbreviations: boolean;
  error: string | null;
}

export function parseManualInput(raw: string): ManualParseOutcome {
  const text = raw.replace(/\r\n?/g, "\n").trim();
  if (!text) {
    return {
      entries: [],
      skippedLines: 0,
      hadAbbreviations: false,
      error: "Paste at least one view count or upload a file.",
    };
  }

  const { delimiter, isCsv } = pickDelimiter(text);
  const entries: ManualEntry[] = [];
  let skipped = 0;
  let hadAbbreviations = false;

  const push = (rawValue: string, v: number) => {
    entries.push({ raw: rawValue, value: v });
    if (/[kmb]/i.test(rawValue)) hadAbbreviations = true;
  };

  if (!isCsv) {
    for (const line of text.split("\n")) {
      if (!line.trim()) continue;
      const tokens = tokenizeLine(line);
      const values = tokens
        .map((t) => parseViewCountToken(t))
        .filter((v): v is number => v !== null);
      if (values.length === 0) skipped++;
      else {
        for (const v of values) push(line.trim(), v);
      }
    }
  } else {
    const rows = parseCsvRows(text, delimiter);
    const first = rows[0] ?? [];
    let numericHeaderCells = 0;
    for (const cell of first) if (parseViewCountToken(cell) !== null) numericHeaderCells++;
    const headerFound = first.length >= 2 && numericHeaderCells < first.length;
    const dataRows = rows.slice(headerFound ? 1 : 0);

    const colCounts: number[] = [];
    const colSums: number[] = [];
    let multiCellRows = 0;
    for (const row of dataRows) {
      if (row.length < 2) continue;
      multiCellRows++;
      while (colCounts.length < row.length) {
        colCounts.push(0);
        colSums.push(0);
      }
      row.forEach((cell, i) => {
        const v = parseViewCountToken(cell);
        if (v !== null) {
          colCounts[i]++;
          colSums[i] += v;
        }
      });
    }

    let sniffCol = -1;
    let bestSum = -1;
    let bestCount = -1;
    for (let i = 0; i < colCounts.length; i++) {
      if (colCounts[i] === 0) continue;
      if (colSums[i] > bestSum || (colSums[i] === bestSum && colCounts[i] > bestCount)) {
        bestSum = colSums[i];
        bestCount = colCounts[i];
        sniffCol = i;
      }
    }

    for (const row of dataRows) {
      if (sniffCol >= 0 && row.length >= 2) {
        const cell = row[sniffCol] ?? "";
        const v = parseViewCountToken(cell);
        if (v !== null) push(cell, v);
        else skipped++;
        continue;
      }
      for (const cell of row) {
        for (const token of tokenizeLine(cell)) {
          const v = parseViewCountToken(token);
          if (v !== null) push(token, v);
        }
      }
    }
  }

  if (entries.length === 0) {
    return {
      entries: [],
      skippedLines: skipped,
      hadAbbreviations: false,
      error: "No valid view counts found. Use plain numbers with optional K / M / B suffixes.",
    };
  }

  return { entries, skippedLines: skipped, hadAbbreviations, error: null };
}

export function buildManualResult(
  entries: ManualEntry[],
  opts: { sourceLabel: string; skipped: number; hadAbbreviations: boolean }
): ViewSumResult {
  const total = entries.reduce((s, e) => s + e.value, 0);
  let top: ManualTop | null = null;
  for (const e of entries) {
    if (!top || e.value > top.value) top = { raw: e.raw, value: e.value };
  }
  const warnings = [
    "Counts reflect exactly the values you supplied — ViewSum did not query TikTok.",
    "Deleted, private, region-restricted and age-restricted videos could not be verified.",
  ];
  if (opts.skipped > 0) {
    warnings.push(
      `${opts.skipped} row${opts.skipped === 1 ? "" : "s"} skipped because they contained no valid view count.`
    );
  }
  if (opts.hadAbbreviations) {
    warnings.push("K / M / B abbreviations were expanded to their exact values.");
  }
  const videosCounted = entries.length;
  return {
    username: opts.sourceLabel,
    profileUrl: null,
    provider: "user-supplied",
    mode: "manual",
    totalViews: total,
    videosCounted,
    reportedVideoCount: null,
    completeness: "complete",
    averageViews: videosCounted > 0 ? Math.round(total / videosCounted) : 0,
    highestVideo: null,
    lowestVideo: null,
    manualTop: top,
    retrievedAt: new Date().toISOString(),
    warnings,
  };
}
