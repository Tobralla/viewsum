export function formatExact(n: number): string {
  return Math.round(n).toLocaleString("en-US");
}

function trunc(v: number, digits: number): string {
  const f = 10 ** digits;
  return (Math.floor(v * f) / f).toFixed(digits);
}

export function formatCompact(n: number): string {
  const abs = Math.abs(n);
  if (abs < 1000) return formatExact(n);
  if (abs < 1_000_000) return abs >= 100_000 ? `${trunc(n / 1e3, 0)}K` : `${trunc(n / 1e3, 1)}K`;
  if (abs < 1_000_000_000) return `${trunc(n / 1e6, 1)}M`;
  return `${trunc(n / 1e9, 2)}B`;
}

export function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "medium" });
}