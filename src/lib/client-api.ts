import { isApiFailure, type ApiErrorCode } from "./api-types";

export type ApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; error: ApiErrorCode | "network_error"; fieldErrors?: Record<string, string[]> };

async function parseResponse<T>(response: Response): Promise<ApiResult<T>> {
  let payload: unknown = null;
  try {
    payload = (await response.json()) as unknown;
  } catch {
    payload = null;
  }

  if (response.ok && typeof payload === "object" && payload !== null && "ok" in payload && payload.ok === true) {
    return { ok: true, data: payload as T };
  }

  if (isApiFailure(payload)) {
    return {
      ok: false,
      status: response.status,
      error: payload.error,
      ...(payload.fieldErrors ? { fieldErrors: payload.fieldErrors } : {}),
    };
  }

  return { ok: false, status: response.status, error: "server_error" };
}

export async function postJson<T>(url: string, body: unknown): Promise<ApiResult<T>> {
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      credentials: "same-origin",
      body: JSON.stringify(body),
    });
    return await parseResponse<T>(response);
  } catch {
    return { ok: false, status: 0, error: "network_error" };
  }
}

export async function getJson<T>(url: string, signal?: AbortSignal): Promise<ApiResult<T>> {
  try {
    const response = await fetch(url, {
      method: "GET",
      headers: { Accept: "application/json" },
      credentials: "same-origin",
      signal,
    });
    return await parseResponse<T>(response);
  } catch {
    return { ok: false, status: 0, error: "network_error" };
  }
}
