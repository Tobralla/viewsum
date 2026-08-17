"use client";

import { useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { buildManualResult, parseManualInput } from "@/lib/manual";
import type { ViewSumResult } from "@/lib/types";
import { ResultCard } from "./ResultCard";

export function ManualPanel() {
  const [text, setText] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [result, setResult] = useState<ViewSumResult | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function handleFile(file: File) {
    let contents: string;
    try {
      contents = await file.text();
    } catch {
      setError("That file could not be read.");
      return;
    }
    setText(contents);
    setFileName(file.name);
    setResult(null);
    setError(null);
    setInfo(null);
  }

  function onFileChange(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (f) void handleFile(f);
  }

  function onDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    const f = e.dataTransfer.files?.[0];
    if (f) void handleFile(f);
  }

  function calculate() {
    setError(null);
    setInfo(null);
    setResult(null);
    const outcome = parseManualInput(text);
    if (outcome.error) {
      setError(outcome.error);
      return;
    }
    const res = buildManualResult(outcome.entries, {
      sourceLabel: fileName ?? "pasted-counts",
      skipped: outcome.skippedLines,
      hadAbbreviations: outcome.hadAbbreviations,
    });
    setResult(res);
    setInfo(
      `${outcome.entries.length.toLocaleString("en-US")} value${outcome.entries.length === 1 ? "" : "s"} added${outcome.skippedLines > 0 ? ` · ${outcome.skippedLines} skipped` : ""}`
    );
  }

  return (
    <section className="panel" aria-label="Count views from pasted or uploaded counts">
      <div className="manual-grid">
        <div>
          <label htmlFor="manual-text" className="mono-label">
            Paste view counts
          </label>
          <textarea
            id="manual-text"
            className="textarea"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setResult(null);
              setInfo(null);
            }}
            spellCheck={false}
            placeholder={"12,345,678\n450K\n2.1M\n987,654"}
            aria-describedby="manual-hint"
          />
          <p id="manual-hint" className="username-hint mono">
            Numbers, K / M / B abbreviations, or CSV rows.
          </p>
        </div>

        <div
          className={`dropzone ${dragging ? "drag" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          onClick={() => fileRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              fileRef.current?.click();
            }
          }}
        >
          <span>{fileName ? `Loaded · ${fileName}` : "Drop a CSV or TXT here"}</span>
          <span className="dropzone-sub">or click to browse</span>
          <input
            ref={fileRef}
            type="file"
            accept=".csv,.txt,.tsv,.tab,text/csv,text/plain"
            className="sr-only"
            onChange={onFileChange}
            tabIndex={-1}
          />
        </div>
      </div>

      <div className="form-actions">
        <button type="button" className="primary-btn" onClick={calculate} disabled={!text.trim()}>
          Get total <span aria-hidden="true">→</span>
        </button>
        {text.trim() && (
          <button
            type="button"
            className="ghost-btn"
            onClick={() => {
              setText("");
              setFileName(null);
              setResult(null);
              setInfo(null);
              setError(null);
            }}
          >
            Clear
          </button>
        )}
      </div>

      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      {info && (
        <p className="field-note mono" aria-live="polite">
          {info}
        </p>
      )}

      {result && <ResultCard result={result} />}
    </section>
  );
}
