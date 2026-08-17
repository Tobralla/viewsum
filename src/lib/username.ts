export function normalizeUsername(input: string): string | null {
  let s = input.trim();
  if (!s) return null;

  const tiktokMatch = /tiktok\.com\/@([A-Za-z0-9_.-]+)/i.exec(s);
  if (/^https?:\/\//i.test(s)) {
    if (!tiktokMatch) return null;
    s = tiktokMatch[1];
  } else if (s.includes("tiktok.com/")) {
    s = tiktokMatch ? tiktokMatch[1] : s;
  }

  s = s.replace(/^@+/, "");
  if (!/^[A-Za-z0-9][A-Za-z0-9_.-]{1,23}$/.test(s)) return null;
  return s.toLowerCase();
}