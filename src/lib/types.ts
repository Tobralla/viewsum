export type Completeness = "complete" | "partial";

export interface HighestVideo {
  videoId: string;
  url: string;
  title: string;
  playCount: number;
}

export interface ManualTop {
  raw: string;
  value: number;
}

export interface ViewSumResult {
  username: string;
  profileUrl: string | null;
  provider: string;
  mode: "api" | "manual";
  totalViews: number;
  videosCounted: number;
  reportedVideoCount: number | null;
  completeness: Completeness;
  averageViews: number;
  highestVideo: HighestVideo | null;
  lowestVideo: HighestVideo | null;
  manualTop: ManualTop | null;
  retrievedAt: string;
  warnings: string[];
}

export type AppErrorCode =
  | "INVALID_USERNAME"
  | "ACCOUNT_NOT_FOUND"
  | "NO_VIDEOS"
  | "RATE_LIMITED"
  | "TIMEOUT"
  | "PROVIDER_ERROR"
  | "INTERNAL";

export interface AppError {
  code: AppErrorCode;
  message: string;
}

export type ProgressEvent =
  | { type: "stage"; stage: "resolving" | "fetching" }
  | {
      type: "progress";
      videosFetched: number;
      page: number;
      reportedVideoCount: number | null;
    }
  | { type: "result"; result: ViewSumResult }
  | { type: "error"; code: AppErrorCode; message: string };
