"use client";

import { useRef, useState, type FormEvent } from "react";
import { normalizeUsername } from "@/lib/username";
import type { ProgressEvent, ViewSumResult } from "@/lib/types";
import { ProgressPanel } from "./ProgressPanel";
import { ResultCard } from "./ResultCard";

interface ProgressState {
  videosFetched: number;
  page: number;
  reportedVideoCount: number | null;
}

function parseSseBlock(block: string): ProgressEvent | null {
  let eventType = "";
  let data = "";
  for (const line of block.split("\n")) {
    if (line.startsWith("event:")) eventType = line.slice(6).trim();
    else if (line.startsWith("data:")) data = line.slice(5).trim();
  }
  if (!eventType || !data) return null;
  try {
    const payload = JSON.parse(data) as ProgressEvent;
    return payload.type === eventType ? payload : null;
  } catch {
    return null;
  }
}

async function runLookup(
  username: string,
  signal: AbortSignal,
  onEvent: (e: ProgressEvent) => void
): Promise<void> {
  const res = await fetch("/api/tiktok", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username }),
    signal,
  });

  if (!res.ok || !res.body) {
    let message = "The server could not start the lookup. Please try again.";
    try {
      const j = (await res.json()) as { message?: string };
      if (j.message) message = j.message;
    } catch {
      /* keep default message */
    }
    throw new Error(message);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let sep: number;
    while ((sep = buffer.indexOf("\n\n")) !== -1) {
      const block = buffer.slice(0, sep);
      buffer = buffer.slice(sep + 2);
      const evt = parseSseBlock(block);
      if (evt) onEvent(evt);
    }
  }
  if (buffer.trim()) {
    const evt = parseSseBlock(buffer);
    if (evt) onEvent(evt);
  }
}

export function AutoPanel() {
  const [input, setInput] = useState("");
  const [clientError, setClientError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [status, setStatus] = useState<"idle" | "running" | "done" | "error">("idle");
  const [stage, setStage] = useState<"resolving" | "fetching">("resolving");
  const [progress, setProgress] = useState<ProgressState>({
    videosFetched: 0,
    page: 0,
    reportedVideoCount: null,
  });
  const [result, setResult] = useState<ViewSumResult | null>(null);
  const ctrl = useRef<AbortController | null>(null);

  const busy = status === "running";

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const un = normalizeUsername(input);
    if (!un) {
      setClientError(
        "That doesn't look like a TikTok username. Try “6foot4bp”, “@6foot4bp”, or a tiktok.com/@… URL."
      );
      return;
    }
    setClientError(null);
    setServerError(null);
    setResult(null);
    setStatus("running");
    setStage("resolving");
    setProgress({ videosFetched: 0, page: 0, reportedVideoCount: null });

    const ac = new AbortController();
    ctrl.current = ac;
    let finished = false;
    try {
      await runLookup(
        un,
        ac.signal,
        (evt) => {
          if (evt.type === "stage") {
            setStage(evt.stage);
          } else if (evt.type === "progress") {
            setProgress({
              videosFetched: evt.videosFetched,
              page: evt.page,
              reportedVideoCount: evt.reportedVideoCount,
            });
          } else if (evt.type === "result") {
            setResult(evt.result);
            setStatus("done");
            finished = true;
          } else if (evt.type === "error") {
            setServerError(evt.message);
            setStatus("error");
            finished = true;
          }
        }
      );
      if (!finished) {
        setServerError("The connection ended before the lookup completed. Please try again.");
        setStatus("error");
      }
    } catch (err) {
      if (ac.signal.aborted) {
        setStatus("idle");
        return;
      }
      if (err instanceof Error && err.name === "AbortError") {
        setStatus("idle");
        return;
      }
      setServerError(
        err instanceof Error && err.message ? err.message : "The lookup failed. Please try again."
      );
      setStatus("error");
    } finally {
      ctrl.current = null;
    }
  }

  function cancel() {
    ctrl.current?.abort();
    ctrl.current = null;
    setStatus("idle");
  }

  return (
    <section className="panel" aria-label="Count views from TikTok">
      <form className="username-form" onSubmit={onSubmit}>
        <label htmlFor="username" className="sr-only">
          TikTok username or profile URL
        </label>
        <div className="lookup-row">
          <div className="input-wrap">
            <span className="at" aria-hidden="true">
              @
            </span>
            <input
              id="username"
              className="username-input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="username or TikTok URL"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              disabled={busy}
              aria-describedby="username-hint"
            />
          </div>
          <button type="submit" className="primary-btn lookup-submit" disabled={busy}>
            {busy ? "Counting…" : "Get total"}
            {!busy && <span aria-hidden="true">→</span>}
          </button>
          {busy && (
            <button type="button" className="ghost-btn" onClick={cancel}>
              Cancel
            </button>
          )}
        </div>
        <p id="username-hint" className="username-hint">
          Username or full profile link
        </p>
      </form>

      {clientError && (
        <p className="field-error" role="alert">
          {clientError}
        </p>
      )}

      {status === "running" && <ProgressPanel stage={stage} progress={progress} />}

      {status === "error" && (
        <div className="error-card" role="alert">
          <strong className="error-label">Lookup failed.</strong>{" "}
          {serverError}
        </div>
      )}

      {result && <ResultCard result={result} />}
    </section>
  );
}
