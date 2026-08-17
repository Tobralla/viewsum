import type { ViewSumResult } from "./types";
import { formatCompact, formatExact, formatTime } from "./format";

export function buildReportText(r: ViewSumResult): string {
  const lines: string[] = [];
  lines.push("ViewSum — lifetime views report");
  lines.push("---------------------------------");
  if (r.mode === "api") {
    lines.push(`Account: @${r.username}`);
  } else {
    lines.push(`Source: ${r.username}`);
  }
  if (r.profileUrl) lines.push(`Profile: ${r.profileUrl}`);
  lines.push(`Provider: ${r.provider}`);
  lines.push(`Status: ${r.completeness === "complete" ? "COMPLETE" : "PARTIAL TOTAL"}`);
  lines.push("");
  lines.push(`Total views: ${formatExact(r.totalViews)} (${formatCompact(r.totalViews)})`);
  lines.push(`Videos counted: ${formatExact(r.videosCounted)}`);
  if (r.reportedVideoCount !== null) {
    lines.push(`Reported public videos: ${formatExact(r.reportedVideoCount)}`);
  }
  lines.push(`Average views per video: ${formatExact(r.averageViews)}`);
  if (r.mode === "api" && r.highestVideo) {
    lines.push(`Highest-viewed video: ${formatExact(r.highestVideo.playCount)} views — ${r.highestVideo.url}`);
    if (r.lowestVideo) {
      lines.push(`Lowest-viewed video: ${formatExact(r.lowestVideo.playCount)} views — ${r.lowestVideo.url}`);
    }
  } else if (r.manualTop) {
    lines.push(`Highest single value supplied: ${formatExact(r.manualTop.value)} views ("${r.manualTop.raw}")`);
  }
  lines.push(`Checked: ${formatTime(r.retrievedAt)}`);
  if (r.warnings.length > 0) {
    lines.push("");
    lines.push("Warnings:");
    for (const w of r.warnings) lines.push(`- ${w}`);
  }
  lines.push("");
  lines.push("Deleted, private, region-restricted and age-restricted videos cannot be counted.");
  return lines.join("\n");
}

function csvCell(value: string): string {
  if (!/[",\r\n]/.test(value)) return value;
  return `"${value.replace(/"/g, '""')}"`;
}

export function buildReportCsv(r: ViewSumResult): string {
  const rows: Array<[string, string]> = [
    ["ViewSum report", r.mode === "api" ? `@${r.username}` : r.username],
  ];

  if (r.profileUrl) rows.push(["TikTok profile", r.profileUrl]);
  rows.push(
    ["Total views", formatExact(r.totalViews)],
    ["Videos counted", formatExact(r.videosCounted)]
  );
  if (r.reportedVideoCount !== null) {
    rows.push(["Videos shown on profile", formatExact(r.reportedVideoCount)]);
  }
  rows.push(["Average views per video", formatExact(r.averageViews)]);

  if (r.mode === "api" && r.highestVideo) {
    rows.push(["Highest-viewed video", `${formatExact(r.highestVideo.playCount)} views`]);
    rows.push(["Highest-viewed video link", r.highestVideo.url]);
    if (r.lowestVideo) {
      rows.push(["Least-viewed video", `${formatExact(r.lowestVideo.playCount)} views`]);
      rows.push(["Least-viewed video link", r.lowestVideo.url]);
    }
  } else if (r.manualTop) {
    rows.push(["Highest value supplied", formatExact(r.manualTop.value)]);
  }

  rows.push(
    ["Status", r.completeness === "complete" ? "Complete" : "Partial total"],
    ["Checked", formatTime(r.retrievedAt)]
  );

  if (r.warnings.length > 0) rows.push(["Note", r.warnings.join(" ")]);

  return [["Metric", "Value"], ...rows]
    .map((row) => row.map(csvCell).join(","))
    .join("\r\n");
}

export function downloadCsv(r: ViewSumResult): void {
  const blob = new Blob(["\uFEFF", buildReportCsv(r)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  const safeName = r.username.replace(/[^a-z0-9_-]/gi, "-");
  const date = new Date(r.retrievedAt).toISOString().slice(0, 10);
  a.href = url;
  a.download = `viewsum-${safeName}-${date}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}
