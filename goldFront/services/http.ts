"use server";
import { updateLastApiRequestTime } from "@/lib/utils/get-last-refresh-time";
import { ApiError } from "./api-error";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

export async function apiFetch<T>(
  endpoint: string,
  options: RequestInit = {},
): Promise<T> {
  // Update last API request time
  updateLastApiRequestTime();

  const token = (await cookies()).get("token")?.value;
  const method = (options.method || "GET").toUpperCase();

  // Always bypass Next.js fetch caching unless a caller explicitly overrides it.
  // This keeps all GET data fresh after create/update/delete actions.
  const cacheOption = options.cache ?? "no-store";

  const res = await fetch(
    `${process.env.NEXT_PUBLIC_API_BASE_URL}${endpoint}`,
    {
      credentials: "include",
      method,
      cache: cacheOption,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.headers || {}),
      },
      ...options,
    },
  );
  let onVacation = false;
  if (!res.ok) {
    let error: ApiError;

    try {
      const data = await res.json();
      if (res.status === 403 && data.code === "ON_VACATION") {
        // Backend vacation lock hit (e.g. a stale page). Handled globally below.
        onVacation = true;
      }
      error = {
        statusCode: data.statusCode || data.err?.statusCode || res.status,
        code: data.code || data.status || "API_ERROR",
        message: data.message || "Something went wrong",
        canArchive: data.canArchive,
        dependencies: data.dependencies,
      };
    } catch {
      error = {
        statusCode: res.status,
        code: "UNKNOWN_ERROR",
        message: "Something went wrong",
      };
    }
    // Global handling: a rep on vacation is sent to the only page they can use.
    // (redirect() must run outside the try/catch above.)
    if (onVacation) redirect("/rep/requests");
    throw error;
  }

  if (res.status === 204) {
    return undefined as T;
  }

  const text = await res.text();
  if (!text.trim()) {
    return undefined as T;
  }

  return JSON.parse(text) as T;
}
