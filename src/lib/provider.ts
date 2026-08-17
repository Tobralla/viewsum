import { randomBytes } from "node:crypto";
import { createAppError, isAppError } from "./errors";
import type { Completeness, HighestVideo, ProgressEvent, ViewSumResult } from "./types";

const JOB_TIMEOUT_MS = clampInt(process.env.TIKTOK_JOB_TIMEOUT_MS, 30_000, 600_000, 120_000);
const REQUEST_TIMEOUT_MS = 20_000;
const PAGE_SIZE = 15;
const MAX_PAGES = clampInt(process.env.TIKTOK_MAX_PAGES, 50, 1_000, 500);
const MAX_VIDEOS = clampInt(process.env.TIKTOK_MAX_VIDEOS, 500, 20_000, 5_000);
const MAX_ATTEMPTS = 3;
const MAX_CONCURRENT_JOBS = 2;
const MIN_REQUEST_GAP_MS = clampInt(process.env.TIKTOK_REQUEST_GAP_MS, 75, 2_000, 100);
const PARALLEL_MIN_VIDEOS = clampInt(
  process.env.TIKTOK_PARALLEL_MIN_VIDEOS,
  100,
  20_000,
  300
);
const HISTORY_WORKERS = clampInt(process.env.TIKTOK_HISTORY_WORKERS, 1, 6, 4);
const MAX_HISTORY_WINDOWS = clampInt(process.env.TIKTOK_HISTORY_WINDOWS, 4, 64, 32);
const VIDEOS_PER_WINDOW_TARGET = 100;

const CREATOR_API_URL = "https://www.tiktok.com/api/creator/item_list/";
const WEB_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) " +
  "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/151.0.0.0 Safari/537.36";

let activeJobs = 0;
let nextRequestAt = 0;

type UnknownRecord = Record<string, unknown>;

interface UserInfo {
  secUid: string;
  nickname: string;
  videoCount: number;
  privateAccount: boolean;
  createdAtMs: number;
}

interface PageVideo {
  videoId: string;
  title: string;
  playCount: number;
  createdAtMs: number;
}

interface CreatorPage {
  videos: PageVideo[];
  hasMorePrevious: boolean;
  nextCursor: number;
}

class TikTokRequestError extends Error {
  status: number;

  constructor(message: string, status = 0) {
    super(message);
    this.name = "TikTokRequestError";
    this.status = status;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function clampInt(raw: string | undefined, min: number, max: number, fallback: number): number {
  const value = Number(raw);
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

function asRecord(value: unknown): UnknownRecord | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as UnknownRecord)
    : null;
}

function toInt(value: unknown): number | null {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(0, Math.floor(number)) : null;
}

function randomHex(length: number): string {
  return randomBytes(Math.ceil(length / 2)).toString("hex").slice(0, length);
}

function createDeviceId(): string {
  return `72${Array.from(randomBytes(17), (byte) => String(byte % 10)).join("").slice(0, 17)}`;
}

async function acquireRequestSlot(): Promise<void> {
  const now = Date.now();
  const waitMs = Math.max(0, nextRequestAt - now);
  nextRequestAt = Math.max(now, nextRequestAt) + MIN_REQUEST_GAP_MS;
  if (waitMs > 0) await sleep(waitMs);
}

async function fetchText(
  url: string,
  headers: Record<string, string>,
  outerSignal?: AbortSignal
): Promise<{ status: number; text: string }> {
  await acquireRequestSlot();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const abortOuter = () => controller.abort();
  outerSignal?.addEventListener("abort", abortOuter, { once: true });

  try {
    const response = await fetch(url, {
      headers,
      cache: "no-store",
      redirect: "follow",
      signal: controller.signal,
    });
    return { status: response.status, text: await response.text() };
  } catch (error) {
    if (outerSignal?.aborted) throw createAppError("TIMEOUT", "The lookup was cancelled.");
    throw new TikTokRequestError(
      error instanceof Error ? error.message : "TikTok did not respond."
    );
  } finally {
    clearTimeout(timer);
    outerSignal?.removeEventListener("abort", abortOuter);
  }
}

async function fetchWithRetries(
  url: string,
  headers: Record<string, string>,
  outerSignal: AbortSignal | undefined,
  allowEmpty = false
): Promise<string> {
  let lastError: unknown;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    try {
      const response = await fetchText(url, headers, outerSignal);
      if (response.status === 404) {
        throw createAppError("ACCOUNT_NOT_FOUND", "That TikTok account could not be found.");
      }
      if (response.status === 429) {
        lastError = createAppError("RATE_LIMITED", "TikTok is temporarily rate-limiting lookups.");
      } else if (response.status >= 400) {
        lastError = new TikTokRequestError(
          `TikTok returned HTTP ${response.status}.`,
          response.status
        );
      } else if (response.text.trim() || allowEmpty) {
        return response.text;
      } else {
        lastError = new TikTokRequestError("TikTok returned an empty response.");
      }
    } catch (error) {
      if (isAppError(error)) throw error;
      lastError = error;
    }

    if (attempt < MAX_ATTEMPTS - 1) {
      await sleep(700 * 2 ** attempt + Math.floor(Math.random() * 250));
    }
  }

  if (isAppError(lastError)) throw lastError;
  throw lastError instanceof TikTokRequestError
    ? lastError
    : new TikTokRequestError("TikTok could not be reached.");
}

function parseUserInfo(raw: string, requestedUsername: string): UserInfo {
  let root: UnknownRecord;
  try {
    root = JSON.parse(raw) as UnknownRecord;
  } catch {
    throw createAppError(
      "PROVIDER_ERROR",
      "TikTok returned a profile page ViewSum could not read. Its page format may have changed."
    );
  }

  const scope = asRecord(root.__DEFAULT_SCOPE__);
  const detail = asRecord(scope?.["webapp.user-detail"]);
  const statusCode = toInt(detail?.statusCode) ?? 0;
  const userInfo = asRecord(detail?.userInfo);
  const user = asRecord(userInfo?.user);
  const stats = asRecord(userInfo?.stats);
  const statsV2 = asRecord(userInfo?.statsV2);
  const secUid = typeof user?.secUid === "string" ? user.secUid : "";
  const uniqueId = typeof user?.uniqueId === "string" ? user.uniqueId : "";

  if (statusCode !== 0 || !secUid || !uniqueId) {
    throw createAppError(
      "ACCOUNT_NOT_FOUND",
      `@${requestedUsername} could not be found, is private, or has no public profile.`
    );
  }

  return {
    secUid,
    nickname: typeof user?.nickname === "string" ? user.nickname : uniqueId,
    videoCount: toInt(stats?.videoCount) ?? toInt(statsV2?.videoCount) ?? 0,
    privateAccount: Boolean(user?.privateAccount),
    createdAtMs: (toInt(user?.createTime) ?? Math.floor(Date.UTC(2015, 0, 1) / 1000)) * 1000,
  };
}

function parseHydrationFromHtml(html: string, username: string): UserInfo {
  const match = html.match(
    /<script[^>]*id="__UNIVERSAL_DATA_FOR_REHYDRATION__"[^>]*>([\s\S]*?)<\/script>/
  );
  if (!match) {
    throw createAppError(
      "PROVIDER_ERROR",
      "TikTok did not expose public profile data. It may be showing a verification challenge."
    );
  }
  return parseUserInfo(match[1], username);
}

async function fetchUserInfo(username: string, signal?: AbortSignal): Promise<UserInfo> {
  const html = await fetchWithRetries(
    `https://www.tiktok.com/@${encodeURIComponent(username)}?lang=en`,
    {
      Accept: "text/html,application/xhtml+xml",
      "Accept-Language": "en-US,en;q=0.9",
      "User-Agent": WEB_USER_AGENT,
    },
    signal
  );
  return parseHydrationFromHtml(html, username);
}

function parseWebVideo(value: unknown): PageVideo | null {
  const item = asRecord(value);
  const stats = asRecord(item?.stats);
  if (!item || !stats) return null;
  const videoId = typeof item.id === "string" ? item.id : String(item.id ?? "");
  const playCount = toInt(stats.playCount);
  const createdAtSeconds = toInt(item.createTime);
  if (!videoId || playCount === null) return null;
  return {
    videoId,
    title: typeof item.desc === "string" ? item.desc : "",
    playCount,
    createdAtMs: createdAtSeconds ? createdAtSeconds * 1000 : 0,
  };
}

function parseEmbedVideo(value: unknown): PageVideo | null {
  const item = asRecord(value);
  if (!item) return null;
  const videoId = typeof item.id === "string" ? item.id : String(item.id ?? "");
  const playCount = toInt(item.playCount);
  const createdAtSeconds = toInt(item.createTime);
  if (!videoId || playCount === null || Boolean(item.privateItem)) return null;
  return {
    videoId,
    title: typeof item.desc === "string" ? item.desc : "",
    playCount,
    createdAtMs: createdAtSeconds ? createdAtSeconds * 1000 : 0,
  };
}

async function fetchEmbedVideos(username: string, signal?: AbortSignal): Promise<PageVideo[]> {
  try {
    const html = await fetchWithRetries(
      `https://www.tiktok.com/embed/@${encodeURIComponent(username)}`,
      {
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": "en-US,en;q=0.9",
        "User-Agent": WEB_USER_AGENT,
      },
      signal,
      true
    );
    const match = html.match(
      /<script[^>]*id="__FRONTITY_CONNECT_STATE__"[^>]*>([\s\S]*?)<\/script>/
    );
    if (!match) return [];
    const root = asRecord(JSON.parse(match[1]));
    const data = asRecord(asRecord(root?.source)?.data);
    if (!data) return [];
    const entry = Object.values(data)
      .map(asRecord)
      .find((candidate) => Array.isArray(candidate?.videoList));
    const list = Array.isArray(entry?.videoList) ? entry.videoList : [];
    return list.map(parseEmbedVideo).filter((video): video is PageVideo => video !== null);
  } catch {
    return [];
  }
}

function creatorPageUrl(secUid: string, cursor: number, deviceId: string): string {
  const url = new URL(CREATOR_API_URL);
  const params: Record<string, string> = {
    aid: "1988",
    app_language: "en",
    app_name: "tiktok_web",
    browser_language: "en-US",
    browser_name: "Mozilla",
    browser_online: "true",
    browser_platform: "Win32",
    browser_version: "5.0 (Windows)",
    channel: "tiktok_web",
    cookie_enabled: "true",
    count: String(PAGE_SIZE),
    cursor: String(cursor),
    device_id: deviceId,
    device_platform: "web_pc",
    focus_state: "true",
    from_page: "user",
    history_len: "2",
    is_fullscreen: "false",
    is_page_visible: "true",
    language: "en",
    os: "windows",
    priority_region: "",
    referer: "",
    region: "US",
    screen_height: "1080",
    screen_width: "1920",
    secUid,
    type: "1",
    tz_name: "UTC",
    verifyFp: `verify_${randomHex(7)}`,
    webcast_language: "en",
  };
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  return url.toString();
}

async function fetchCreatorPage(
  username: string,
  secUid: string,
  cursor: number,
  deviceId: string,
  signal?: AbortSignal
): Promise<CreatorPage> {
  const raw = await fetchWithRetries(
    creatorPageUrl(secUid, cursor, deviceId),
    {
      Accept: "application/json, text/plain, */*",
      "Accept-Language": "en-US,en;q=0.9",
      Referer: `https://www.tiktok.com/@${username}`,
      "User-Agent": WEB_USER_AGENT,
    },
    signal
  );

  let payload: UnknownRecord;
  try {
    payload = JSON.parse(raw) as UnknownRecord;
  } catch {
    throw new TikTokRequestError("TikTok returned an unreadable video-list response.");
  }

  const statusCode = toInt(payload.statusCode) ?? 0;
  if (statusCode !== 0) {
    throw new TikTokRequestError(
      typeof payload.statusMsg === "string" ? payload.statusMsg : "TikTok rejected the video-list request."
    );
  }

  const list = Array.isArray(payload.itemList) ? payload.itemList : [];
  const videos = list.map(parseWebVideo).filter((video): video is PageVideo => video !== null);
  const last = asRecord(list.at(-1));
  const lastCreatedSeconds = toInt(last?.createTime);
  const nextCursor = lastCreatedSeconds ? lastCreatedSeconds * 1000 : cursor - 7 * 86_400_000;

  return {
    videos,
    hasMorePrevious: Boolean(payload.hasMorePrevious),
    nextCursor,
  };
}

type HistoryLimit = "time" | "tiktok" | "cap" | "pages" | null;

interface HistoryFetchResult {
  videos: Map<string, PageVideo>;
  reachedEnd: boolean;
  limitHit: HistoryLimit;
  pagesFetched: number;
  warnings: string[];
}

interface HistoryFetchOptions {
  username: string;
  info: UserInfo;
  deadline: number;
  deviceId: string;
  onProgress: (event: ProgressEvent) => void;
  signal?: AbortSignal;
}

function pageKey(videos: PageVideo[]): string {
  return videos.map((video) => video.videoId).sort().join(",");
}

function addUniqueWarning(warnings: string[], warning: string): void {
  if (!warnings.includes(warning)) warnings.push(warning);
}

async function fetchSequentialHistory({
  username,
  info,
  deadline,
  deviceId,
  onProgress,
  signal,
}: HistoryFetchOptions): Promise<HistoryFetchResult> {
  const videos = new Map<string, PageVideo>();
  const seenPages = new Set<string>();
  const warnings: string[] = [];
  let cursor = Date.now();
  let reachedEnd = false;
  let limitHit: HistoryLimit = null;
  let pagesFetched = 0;

  while (!reachedEnd && !limitHit) {
    if (Date.now() >= deadline) {
      limitHit = "time";
      break;
    }
    if (pagesFetched >= MAX_PAGES) {
      limitHit = "pages";
      break;
    }

    let result: CreatorPage;
    try {
      result = await fetchCreatorPage(username, info.secUid, cursor, deviceId, signal);
    } catch (error) {
      if (signal?.aborted) throw error;
      addUniqueWarning(
        warnings,
        isAppError(error) && error.code === "RATE_LIMITED"
          ? "TikTok rate-limited a page request before the profile was complete."
          : "TikTok stopped returning profile-history pages before the profile was complete."
      );
      limitHit = "tiktok";
      break;
    }

    const key = pageKey(result.videos);
    if (key && seenPages.has(key)) {
      addUniqueWarning(
        warnings,
        "TikTok repeated the same profile page, so ViewSum stopped to avoid double-counting."
      );
      limitHit = "tiktok";
      break;
    }
    if (key) seenPages.add(key);

    pagesFetched++;
    for (const video of result.videos) {
      if (!videos.has(video.videoId) && videos.size >= MAX_VIDEOS) {
        limitHit = "cap";
        break;
      }
      videos.set(video.videoId, video);
    }
    onProgress({
      type: "progress",
      videosFetched: videos.size,
      page: pagesFetched,
      reportedVideoCount: info.videoCount,
    });

    if (limitHit) break;
    if (!result.hasMorePrevious) {
      reachedEnd = true;
      break;
    }
    if (result.nextCursor >= cursor) {
      addUniqueWarning(
        warnings,
        "TikTok returned an invalid pagination cursor, so the lookup stopped early."
      );
      limitHit = "tiktok";
      break;
    }
    cursor = result.nextCursor;
  }

  return { videos, reachedEnd, limitHit, pagesFetched, warnings };
}

interface HistoryWindow {
  lowerMs: number;
  upperMs: number;
}

function buildHistoryWindows(createdAtMs: number, videoCount: number): HistoryWindow[] {
  const upperEdge = Date.now() + 60_000;
  const earliestTikTokMs = Date.UTC(2015, 0, 1);
  const lowerEdge = Math.min(
    upperEdge - 1,
    Math.max(earliestTikTokMs, createdAtMs || earliestTikTokMs)
  );
  const windowCount = Math.min(
    MAX_HISTORY_WINDOWS,
    Math.max(HISTORY_WORKERS, Math.ceil(videoCount / VIDEOS_PER_WINDOW_TARGET))
  );
  const span = upperEdge - lowerEdge;
  const windows: HistoryWindow[] = [];

  for (let index = 0; index < windowCount; index++) {
    windows.push({
      upperMs: upperEdge - Math.floor((span * index) / windowCount),
      lowerMs: upperEdge - Math.floor((span * (index + 1)) / windowCount),
    });
  }
  return windows;
}

async function fetchParallelHistory({
  username,
  info,
  deadline,
  deviceId,
  onProgress,
  signal,
}: HistoryFetchOptions): Promise<HistoryFetchResult> {
  const videos = new Map<string, PageVideo>();
  const warnings: string[] = [];
  const windows = buildHistoryWindows(info.createdAtMs, info.videoCount);
  let nextWindowIndex = 0;
  let pagesFetched = 0;
  let limitHit: HistoryLimit = null;

  async function worker(): Promise<void> {
    while (!limitHit) {
      const windowIndex = nextWindowIndex++;
      const window = windows[windowIndex];
      if (!window) return;

      const seenPages = new Set<string>();
      let cursor = window.upperMs;

      while (!limitHit) {
        if (Date.now() >= deadline) {
          limitHit = "time";
          return;
        }
        if (pagesFetched >= MAX_PAGES) {
          limitHit = "pages";
          return;
        }

        let result: CreatorPage;
        try {
          result = await fetchCreatorPage(username, info.secUid, cursor, deviceId, signal);
        } catch (error) {
          if (signal?.aborted) throw error;
          addUniqueWarning(
            warnings,
            isAppError(error) && error.code === "RATE_LIMITED"
              ? "TikTok rate-limited a page request before the profile was complete."
              : "TikTok stopped returning profile-history pages before the profile was complete."
          );
          limitHit = "tiktok";
          return;
        }

        const key = pageKey(result.videos);
        if (key && seenPages.has(key)) {
          addUniqueWarning(
            warnings,
            "TikTok repeated a profile-history page, so ViewSum stopped to avoid double-counting."
          );
          limitHit = "tiktok";
          return;
        }
        if (key) seenPages.add(key);

        pagesFetched++;
        for (const video of result.videos) {
          const belongsToWindow =
            video.createdAtMs === 0 ||
            (video.createdAtMs >= window.lowerMs && video.createdAtMs < window.upperMs);
          if (!belongsToWindow) continue;
          if (!videos.has(video.videoId) && videos.size >= MAX_VIDEOS) {
            limitHit = "cap";
            break;
          }
          videos.set(video.videoId, video);
        }
        onProgress({
          type: "progress",
          videosFetched: videos.size,
          page: pagesFetched,
          reportedVideoCount: info.videoCount,
        });

        if (limitHit) return;
        if (!result.hasMorePrevious || result.nextCursor <= window.lowerMs) break;
        if (result.nextCursor >= cursor) {
          addUniqueWarning(
            warnings,
            "TikTok returned an invalid pagination cursor, so the lookup stopped early."
          );
          limitHit = "tiktok";
          return;
        }
        cursor = result.nextCursor;
      }
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(HISTORY_WORKERS, windows.length) }, () => worker())
  );

  return {
    videos,
    reachedEnd: limitHit === null,
    limitHit,
    pagesFetched,
    warnings,
  };
}

export function providerDisplayName(): string {
  return "TikTok direct scraper";
}

export function providerConfigured(): boolean {
  return true;
}

export function jobTimeoutSeconds(): number {
  return Math.round(JOB_TIMEOUT_MS / 1000);
}

export async function collectLifetimeViews(
  username: string,
  onProgress: (event: ProgressEvent) => void,
  externalSignal?: AbortSignal
): Promise<ViewSumResult> {
  if (activeJobs >= MAX_CONCURRENT_JOBS) {
    throw createAppError(
      "RATE_LIMITED",
      "The direct scraper is already handling its maximum number of lookups. Try again shortly."
    );
  }

  activeJobs++;
  const startedAt = new Date().toISOString();
  const deadline = Date.now() + JOB_TIMEOUT_MS;
  const warnings: string[] = [];
  const profileUrl = `https://www.tiktok.com/@${username}`;

  try {
    onProgress({ type: "stage", stage: "resolving" });
    const embedPromise = fetchEmbedVideos(username, externalSignal);
    const info = await fetchUserInfo(username, externalSignal);

    if (info.privateAccount) {
      throw createAppError("ACCOUNT_NOT_FOUND", `@${username} is private, so its videos cannot be counted.`);
    }
    if (info.videoCount === 0) {
      throw createAppError("NO_VIDEOS", `@${username} has no public videos.`);
    }

    onProgress({ type: "stage", stage: "fetching" });
    const deviceId = createDeviceId();
    const historyOptions: HistoryFetchOptions = {
      username,
      info,
      deadline,
      deviceId,
      onProgress,
      signal: externalSignal,
    };
    const history =
      info.videoCount >= PARALLEL_MIN_VIDEOS && info.videoCount <= MAX_VIDEOS
        ? await fetchParallelHistory(historyOptions)
        : await fetchSequentialHistory(historyOptions);
    const { videos, reachedEnd, limitHit } = history;
    for (const warning of history.warnings) addUniqueWarning(warnings, warning);

    const embedVideos = await embedPromise;
    const directCount = videos.size;
    for (const video of embedVideos) videos.set(video.videoId, video);

    if (videos.size === 0) {
      throw createAppError(
        "PROVIDER_ERROR",
        "TikTok loaded the account but did not return its public video list. Try again in a moment."
      );
    }

    if (limitHit === "time") {
      warnings.push("The direct scrape hit its time limit before every page loaded. This is a partial total.");
    } else if (limitHit === "cap") {
      warnings.push(
        `The direct scrape stopped at its ${MAX_VIDEOS.toLocaleString("en-US")}-video safety cap. This is a partial total.`
      );
    } else if (limitHit === "pages") {
      warnings.push(
        `The direct scrape stopped at its ${MAX_PAGES.toLocaleString("en-US")}-page safety cap. This is a partial total.`
      );
    }
    if (directCount === 0 && embedVideos.length > 0) {
      warnings.push(
        `Only the ${embedVideos.length.toLocaleString("en-US")} videos in TikTok's creator embed were available, so this is a partial total.`
      );
    }

    const completeness: Completeness = reachedEnd && !limitHit ? "complete" : "partial";
    const gap = info.videoCount - videos.size;
    if (gap > 0) {
      warnings.push(
        completeness === "complete"
          ? `TikTok reports ${gap.toLocaleString("en-US")} more video${gap === 1 ? "" : "s"} than its public list exposed. Deleted, private, region-restricted, and age-restricted videos are not part of this total.`
          : `At least ${gap.toLocaleString("en-US")} video${gap === 1 ? "" : "s"} (of ${info.videoCount.toLocaleString("en-US")} reported) may not have loaded.`
      );
    }

    let totalViews = 0;
    let highest: HighestVideo | null = null;
    let lowest: HighestVideo | null = null;
    for (const video of videos.values()) {
      totalViews += video.playCount;
      if (!highest || video.playCount > highest.playCount) {
        highest = {
          videoId: video.videoId,
          url: `${profileUrl}/video/${video.videoId}`,
          title: video.title,
          playCount: video.playCount,
        };
      }
      if (!lowest || video.playCount < lowest.playCount) {
        lowest = {
          videoId: video.videoId,
          url: `${profileUrl}/video/${video.videoId}`,
          title: video.title,
          playCount: video.playCount,
        };
      }
    }

    return {
      username,
      profileUrl,
      provider: providerDisplayName(),
      mode: "api",
      totalViews,
      videosCounted: videos.size,
      reportedVideoCount: info.videoCount,
      completeness,
      averageViews: Math.round(totalViews / videos.size),
      highestVideo: highest,
      lowestVideo: lowest,
      manualTop: null,
      retrievedAt: startedAt,
      warnings,
    };
  } catch (error) {
    if (isAppError(error)) throw error;
    if (externalSignal?.aborted) throw createAppError("TIMEOUT", "The lookup was cancelled.");
    if (Date.now() >= deadline) {
      throw createAppError("TIMEOUT", "The direct TikTok scrape exceeded its time budget.");
    }
    console.error("[viewsum] direct scraper failure:", error);
    throw createAppError(
      "PROVIDER_ERROR",
      "The direct TikTok scraper failed unexpectedly. TikTok may be showing a verification challenge."
    );
  } finally {
    activeJobs--;
  }
}
