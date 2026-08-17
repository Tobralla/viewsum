import type { AppError, AppErrorCode } from "./types";

export function createAppError(code: AppErrorCode, message: string): AppError {
  return { code, message };
}

export function isAppError(e: unknown): e is AppError {
  return (
    !!e &&
    typeof e === "object" &&
    "code" in e &&
    "message" in e &&
    typeof (e as AppError).code === "string"
  );
}