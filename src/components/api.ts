const inflightGets = new Map<string, Promise<unknown>>();

export async function api<T = Record<string, unknown>>(
  path: string,
  data?: unknown,
  form?: FormData | string,
): Promise<T> {
  const method =
    typeof form === "string"
      ? form
      : data !== undefined || form
        ? "POST"
        : "GET";

  if (method === "GET") {
    const existing = inflightGets.get(path);
    if (existing) {
      return existing as Promise<T>;
    }
  }

  const body =
    form && typeof form !== "string"
      ? form
      : data !== undefined
        ? JSON.stringify(data)
        : undefined;

  const requestPromise = (async (): Promise<T> => {
    const res = await fetch(path, {
      method,
      headers:
        form && typeof form !== "string"
          ? undefined
          : data !== undefined
            ? { "Content-Type": "application/json" }
            : undefined,
      body,
      cache: "no-store",
    });
    let result: any = {};
    try {
      result = await res.json();
    } catch {
      // Non-JSON reply (proxy error page, timeout, oversized upload)
      if (!res.ok)
        result = {
          message:
            res.status === 413
              ? "That file is too large."
              : res.status >= 500
                ? "The server is not responding right now. Please try again in a moment."
                : "Please try again.",
        };
    }
    if (!res.ok) {
      const e = new Error(result.message || result.error || "Please try again.");
      Object.assign(e, { code: result.error, status: res.status });
      throw e;
    }
    return result as T;
  })();

  if (method === "GET") {
    inflightGets.set(path, requestPromise);
    requestPromise.finally(() => {
      if (inflightGets.get(path) === requestPromise) {
        inflightGets.delete(path);
      }
    }).catch(() => {});
  }

  return requestPromise;
}
