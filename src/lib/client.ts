export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: {
      ...(init?.body instanceof FormData ? {} : { "content-type": "application/json" }),
      ...(init?.headers ?? {}),
    },
  });
  const contentType = response.headers.get("content-type") ?? "";
  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    if (contentType.includes("application/json")) {
      const body = (await response.json()) as { error?: string; code?: string };
      message = body.error || message;
      const error = new Error(message) as Error & { status: number; code?: string };
      error.status = response.status;
      error.code = body.code;
      throw error;
    }
    throw new Error(message);
  }
  if (contentType.includes("application/json")) return (await response.json()) as T;
  return undefined as T;
}

export function money(value: number | null | undefined) {
  if (value == null) return "—";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(value);
}
