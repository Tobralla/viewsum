"use client";

import type { ViewSumResult } from "@/lib/types";
import { formatExact } from "@/lib/format";
import type { ProgressState } from "./types";

export function ProgressPanel({
  stage,
  progress,
}: {
  stage: "resolving" | "fetching";
  progress: ProgressState;
}) {
  const reported = progress.reportedVideoCount;
  const pct =
    reported && reported > 0
      ? Math.min(100, Math.round((progress.videosFetched / reported) * 100))
      : null;
  const stageLabel =
    stage === "resolving" ? "Finding account…" : `Counting videos · page ${progress.page}`;

  return (
    <div className="progress" role="status" aria-live="polite">
      <div className="progress-row">
        <span>{stageLabel}</span>
        <span>{formatExact(progress.videosFetched)} fetched</span>
      </div>
      <div
        className={`meter ${pct === null ? "indeterminate" : ""}`}
        aria-hidden="true"
      >
        <span className="meter-fill" style={pct !== null ? { width: `${pct}%` } : undefined} />
      </div>
      <div className="progress-foot">
        {reported
          ? `About ${formatExact(reported)} videos reported`
          : "Reading the public profile"}
      </div>
    </div>
  );
}
