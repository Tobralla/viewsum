import { jobTimeoutSeconds, providerDisplayName } from "@/lib/provider";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return Response.json(
    {
      provider: providerDisplayName(),
      scraperReady: true,
      jobTimeoutSeconds: jobTimeoutSeconds(),
      mode: "direct-scraper",
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
