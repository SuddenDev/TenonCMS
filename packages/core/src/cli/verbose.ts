/**
 * Wraps `fetchFn` for `--verbose`: each request logs one line with its method, URL, status and time, plus the body of
 * a failed answer. Headers MUST NOT be logged, because they carry the API key or session. The query is left out too,
 * because a presigned storage URL carries its signature there.
 * @returns A `fetch` that answers like `fetchFn`. A failed answer's body stays readable.
 */
export function traceFetch(fetchFn: typeof fetch, log: (line: string) => void): typeof fetch {
  return async (input, init) => {
    const request = input instanceof Request ? input : undefined;
    const method = init?.method ?? request?.method ?? "GET";
    const url = new URL(request?.url ?? String(input));
    const target = `${method} ${url.origin}${url.pathname}`;
    const start = performance.now();

    const res = await fetchFn(input, init).catch((error: unknown) => {
      log(`${target} → ${(error as Error).message}`);
      throw error;
    });
    const line = `${target} → ${res.status} (${Math.round(performance.now() - start)} ms)`;
    log(res.ok ? line : `${line}\n${(await res.clone().text()).slice(0, 2000)}`);
    return res;
  };
}
