import type { TFunction } from "i18next";
import { CLIENT_ERROR_CODES } from "@/constants";
import type { ApiError, ApiErrorDetail } from "@/types/api";

/**
 * Fallback for an error that carries no usable message. The code lets `resolveErrorMessage`
 * localize it; the English message is only seen if the locale key is missing.
 * Return copies (`{ ...GENERIC_ERROR }`) so no caller can mutate the shared object.
 */
const GENERIC_ERROR: ApiError = {
  message: "An unexpected error occurred",
  code: CLIENT_ERROR_CODES.UNKNOWN_ERROR,
};

/**
 * Type guard for the `ApiError` shape: a non-null object with a string `message`.
 * Only `message` is checked — `code` and `details` are optional in `ApiError`.
 *
 * @param {unknown} value - Any value, typically a caught error.
 * @returns {boolean} True if `value` can be used as an `ApiError`.
 */
export function isApiError(value: unknown): value is ApiError {
  return (
    value !== null &&
    typeof value === "object" &&
    "message" in value &&
    typeof (value as { message: unknown }).message === "string"
  );
}

/**
 * Converts a caught value to an `ApiError` without assuming its type: returns it unchanged if it
 * already has the `ApiError` shape (what `apiFetch` always throws), otherwise a generic error.
 * Synchronous counterpart of `normalizeApiError` for catch blocks and toast callbacks.
 *
 * @param {unknown} error - The caught value.
 * @returns {ApiError} `error` itself, or a copy of `GENERIC_ERROR` (code `UNKNOWN_ERROR`).
 */
export function toApiError(error: unknown): ApiError {
  return isApiError(error) ? error : { ...GENERIC_ERROR };
}

/**
 * Normalizes any thrown error into a consistent `ApiError` shape.
 *
 * Handles four error forms:
 * - A raw `Response` object (thrown by `apiFetch` when `res.ok` is false) — parsed as JSON;
 *   a non-JSON body gets the generic fallback (code `UNKNOWN_ERROR`).
 * - A `TypeError` (thrown by fetch on network failure) — sets NO_INTERNET or SERVER_UNREACHABLE code.
 * - An object with a `message` property (already-normalized or custom errors).
 * - Anything else — returns the generic fallback (code `UNKNOWN_ERROR`).
 *
 * @param {unknown} error - The raw thrown value to normalize.
 * @returns {Promise<ApiError>} Normalized error object.
 */
export async function normalizeApiError(error: unknown): Promise<ApiError> {
  // Check if it's a Response object (fetch failure)
  if (error instanceof Response) {
    try {
      const data = await error.json();
      return {
        message: data?.message ?? "An error occurred",
        code: data?.code as string | undefined,
        details: Array.isArray(data?.details)
          ? (data.details as ApiErrorDetail[])
          : undefined,
      };
    } catch {
      // Body isn't JSON (e.g. a proxy's HTML error page), so there is no backend message to show.
      return { ...GENERIC_ERROR };
    }
  }

  // TypeError = genuine network failure (offline or server unreachable); AbortError is caught by
  // apiFetch before reaching here, so TypeError is safe to treat as a connection error
  if (error instanceof TypeError) {
    const code = navigator.onLine ? CLIENT_ERROR_CODES.SERVER_UNREACHABLE : CLIENT_ERROR_CODES.NO_INTERNET;
    return { message: error.message, code };
  }

  // If the error is already an object with a message property (already-normalized or custom errors)
  if (error !== null && typeof error === "object" && "message" in error) {
    const err = error as { message: string; code?: string; details?: unknown };
    return {
      message: err.message,
      code: err.code,
      details: Array.isArray(err.details) ? (err.details as ApiErrorDetail[]) : undefined,
    };
  }

  return { ...GENERIC_ERROR };
}

/**
 * Returns the localized string for an `ApiError`, falling back to the English message from the backend.
 * Looks up `errors.<code>` in the active locale; if the key is missing, returns `error.message`.
 *
 * @param {TFunction} t - i18next translate function from `useTranslation()`
 * @param {ApiError} error - Normalized error object
 * @returns {string} Localized message, or the backend's English message as fallback
 */
export function resolveErrorMessage(t: TFunction, error: ApiError): string {
  if (error.code) {
    const key = `errors.${error.code}`;
    // Dynamic key — bypasses i18next strict typing intentionally; falls back to message if missing
    const translated = (t as unknown as (k: string) => string)(key);
    if (translated !== key) return translated;
  }
  return error.message;
}

/**
 * Returns the localized string for a field-level validation detail, falling back to the server's message.
 * Looks up `errors.<code>` using the Zod issue code (e.g. `too_small`, `invalid_type`).
 *
 * @param {TFunction} t - i18next translate function from `useTranslation()`
 * @param {ApiErrorDetail} detail - Field-level error detail from the API response
 * @returns {string} Localized message, or the server's English message as fallback
 */
export function resolveDetailMessage(t: TFunction, detail: ApiErrorDetail): string {
  if (detail.code) {
    const key = `errors.${detail.code}`;
    const translated = (t as unknown as (k: string) => string)(key);
    if (translated !== key) return translated;
  }
  return detail.message;
}
