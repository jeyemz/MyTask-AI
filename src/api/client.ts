type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

const TOKEN_KEY = "mytaskai_token";

export function getToken(): string | null {
  try {
    const token = localStorage.getItem(TOKEN_KEY);
    if (!token || token === "null") return null;
    return token;
  } catch {
    return null;
  }
}

export function setToken(token: string | null) {
  try {
    if (!token) {
      localStorage.removeItem(TOKEN_KEY);
      return;
    }
    localStorage.setItem(TOKEN_KEY, token);
  } catch {
    // ignore
  }
}

export function clearToken() {
  try {
    localStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore
  }
}

export class ApiError extends Error {
  status: number;
  details?: unknown;

  constructor(message: string, status: number, details?: unknown) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export async function apiRequest<T>(
  path: string,
  options?: {
    method?: HttpMethod;
    body?: unknown;
    token?: string | null;
  },
): Promise<T> {
  const method = options?.method ?? "GET";
  const token = options?.token ?? getToken();

  const res = await fetch(path, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      "Content-Type": options?.body ? "application/json" : undefined,
    },
    body: options?.body ? JSON.stringify(options.body) : undefined,
  });

  if (!res.ok) {
    let details: unknown = undefined;
    try {
      details = await res.json();
    } catch {
      // ignore
    }
    throw new ApiError(`Request failed: ${res.status}`, res.status, details);
  }

  return (await res.json()) as T;
}

