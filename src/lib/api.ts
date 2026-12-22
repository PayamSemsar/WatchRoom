import { NextResponse } from "next/server";
import type { ApiErrorCode, ApiFailure } from "./api-types";

export type { ApiErrorCode, ApiFailure } from "./api-types";

export function jsonOk<T extends object>(data: T, status: number = 200): NextResponse {
  return NextResponse.json(
    { ok: true, ...data },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

export function jsonError(
  error: ApiErrorCode,
  status: number,
  extra?: { fieldErrors?: Record<string, string[]>; headers?: Record<string, string> },
): NextResponse {
  const body: ApiFailure = {
    ok: false,
    error,
    ...(extra?.fieldErrors ? { fieldErrors: extra.fieldErrors } : {}),
  };
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store", ...(extra?.headers ?? {}) },
  });
}

export async function readJsonBody(request: Request): Promise<unknown | null> {
  try {
    return (await request.json()) as unknown;
  } catch {
    return null;
  }
}
