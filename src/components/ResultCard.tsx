"use client";

import { useState } from "react";
import type { ViewSumResult } from "@/lib/types";
import { formatCompact, formatExact, formatTime } from "@/lib/format";
import { buildReportText, copyText, downloadCsv } from "@/lib/report";

export function ResultCard({ result }: { result: ViewSumResult }) {
  const [copied, setCopied] = useState(false);

  async function onCopy() {
    const ok = await copyText(buildReportText(result));
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  }

  const partial = result.completeness === "partial";

  return (
    <article className="result-card">
      <header className="result-head">
        <span className={`badge ${partial ? "badge-partial" : ""}`}>
          {partial ? "Partial total" : "Lifetime total"}
        </span>
        {result.profileUrl ? (
          <a className="head-account" href={result.profileUrl} target="_blank" rel="noreferrer">
            @{result.username} <span aria-hidden="true">↗</span>
          </a>
        ) : (
          <span className="head-account">{result.username}</span>
        )}
      </header>

      <p className="total-compact">
        {formatCompact(result.totalViews)}
        <span className="suffix"> views</span>
      </p>
      <p className="total-exact">
        {formatExact(result.totalViews)} exact views
      </p>

      <dl className={`stats ${result.mode === "api" ? "stats-api" : ""}`}>
        <div className="stat-cell">
          <dt>Videos counted</dt>
          <dd>
            {formatExact(result.videosCounted)}
            {result.reportedVideoCount !== null && (
              <span className="stat-note"> · {formatExact(result.reportedVideoCount)} reported</span>
            )}
          </dd>
        </div>
        <div className="stat-cell">
          <dt>Average views / video</dt>
          <dd>{formatExact(result.averageViews)}</dd>
        </div>
        <div className="stat-cell">
          <dt>{result.mode === "api" ? "Highest-viewed video" : "Highest value supplied"}</dt>
          <dd>
            {result.mode === "api" && result.highestVideo ? (
              <a href={result.highestVideo.url} target="_blank" rel="noreferrer">
                {formatExact(result.highestVideo.playCount)}
                <span className="ext" aria-hidden="true">
                  {" "}
                  ↗
                </span>
              </a>
            ) : result.manualTop ? (
              <>
                {formatExact(result.manualTop.value)}
                <span className="stat-note"> (“{result.manualTop.raw}”)</span>
              </>
            ) : (
              "—"
            )}
          </dd>
        </div>
        {result.mode === "api" && (
          <div className="stat-cell">
            <dt>Lowest-viewed video</dt>
            <dd>
              {result.lowestVideo ? (
                <a href={result.lowestVideo.url} target="_blank" rel="noreferrer">
                  {formatExact(result.lowestVideo.playCount)}
                  <span className="ext" aria-hidden="true">
                    {" "}
                    ↗
                  </span>
                </a>
              ) : (
                "—"
              )}
            </dd>
          </div>
        )}
      </dl>

      {(partial || result.warnings.length > 0) && (
        <details className={`result-details ${partial ? "result-details-partial" : ""}`}>
          <summary>
            {partial
              ? `Why only ${formatExact(result.videosCounted)} videos were counted`
              : "About this total"}
          </summary>
          <div className="result-details-body">
            {partial && (
              <p>This is the exact sum of the videos TikTok returned, not an estimate.</p>
            )}
            {result.warnings.length > 0 && (
              <ul className="warnings">
                {result.warnings.map((warning, index) => (
                  <li key={index}>{warning}</li>
                ))}
              </ul>
            )}
          </div>
        </details>
      )}

      <div className="result-meta">
        <span>Checked {formatTime(result.retrievedAt)}</span>
      </div>

      <div className="actions">
        <button type="button" className="ghost-btn" onClick={onCopy}>
          {copied ? "Copied ✓" : "Copy exact result"}
        </button>
        <button type="button" className="ghost-btn" onClick={() => downloadCsv(result)}>
          Download CSV report
        </button>
      </div>
    </article>
  );
}
