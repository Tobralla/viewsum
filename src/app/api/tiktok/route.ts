import { NextRequest } from "next/server";
import { collectLifetimeViews } from "@/lib/provider";
import { normalizeUsername } from "@/lib/username";
import { isAppError } from "@/lib/errors";
import type { ProgressEvent } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const IP_LIMIT = 25;
const IP_WINDOW_MS = 60_000;
const ipHits = new Map<string, number[]>();

function clientIp(req: NextRequest): string {
  const fwd = req.headers.get("x-forwarded-for");
  const real = req.headers.get("x-real-ip");
  return (fwd?.split(",")[0]?.trim() || real || "local").slice(0, 100);
}

function allowIp(ip: string): boolean {
  const now = Date.now();
  const arr = (ipHits.get(ip) ?? []).filter((t) => now - t < IP_WINDOW_MS);
  if (arr.length >= IP_LIMIT) {
    ipHits.set(ip, arr);
    return false;
  }
  arr.push(now);
  ipHits.set(ip, arr);
  return true;
}

function jsonError(status: number, code: string, message: string): Response {
  return new Response(JSON.stringify({ code, message }), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

export async function POST(req: NextRequest): Promise<Response> {
  const ip = clientIp(req);
  if (!allowIp(ip)) {
    return jsonError(429, "RATE_LIMITED", "Too many lookups from this connection. Wait a minute and try again.");
  }

  let body: { username?: unknown };
  try {
    body = (await req.json()) as { username?: unknown };
  } catch {
    return jsonError(400, "INVALID_USERNAME", "Send a JSON body with a username field.");
  }

  const username = typeof body.username === "string" ? normalizeUsername(body.username) : null;
  if (!username) {
    return jsonError(
      400,
      "INVALID_USERNAME",
      "That doesn't look like a TikTok username. Try “6foot4bp”, “@6foot4bp”, or a tiktok.com/@… URL."
    );
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (evt: ProgressEvent) => {
        try {
          controller.enqueue(
            encoder.encode(`event: ${evt.type}\ndata: ${JSON.stringify(evt)}\n\n`)
          );
        } catch {
          /* client went away */
        }
      };
      try {
        const result = await collectLifetimeViews(username, send, req.signal);
        send({ type: "result", result });
      } catch (e) {
        if (isAppError(e)) {
          send({ type: "error", code: e.code, message: e.message });
        } else {
          console.error("[viewsum] unexpected lookup failure:", e);
          send({
            type: "error",
            code: "PROVIDER_ERROR",
            message: "Unexpected failure while counting views. Please try again.",
          });
        }
      } finally {
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-store, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}

export async function GET() {
  return jsonError(405, "PROVIDER_ERROR", "Method not allowed.");
}
