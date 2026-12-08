import { HTTPException } from "hono/http-exception";
import { publicFetch } from "../auth/public-fetch.ts";
import { countBytes } from "../media/operations/uploads/count-bytes.ts";

const REDIRECTS = 3;
const TIMEOUT = 30_000;
const REDIRECT = new Set([301, 302, 303, 307, 308]);
// What a server names when it does not know the type.
const NO_TYPE = new Set(["", "application/octet-stream", "binary/octet-stream"]);

/** A file the server fetched for a caller. */
export type RemoteFile = {
  /** A stream when the answer names its length, which is then `size`. Else the bytes. */
  data: ReadableStream<Uint8Array> | Uint8Array;
  size?: number;
  /** The type the answer names. Missing when it names none. */
  mimeType?: string;
  /** The last path segment of the URL that answered. Empty for a path that ends in `/`. */
  filename: string;
};

const refuse = (message: string) => new HTTPException(400, { message });
const timedOut = () => refuse(`The URL took longer than ${TIMEOUT / 1000} seconds.`);

/**
 * Fetches a file for a caller and hands it to `store`. The caller picks the URL, so every request goes through
 * `publicFetch()`, the first and each of at most three redirects: `https` and public hosts only.
 * The body is counted while it streams. It fails past its `Content-Length`, and past `maxSize` without one. The
 * fetch and `store` together end after 30 seconds.
 * @throws {HTTPException} 400 with a message for the agent. A failed fetch names its status and never its body.
 */
export async function withRemoteFile<T>(
  url: string,
  maxSize: number,
  store: (file: RemoteFile) => Promise<T>,
): Promise<T> {
  const signal = AbortSignal.timeout(TIMEOUT);
  const answer = await fetchFile(url, signal);

  const announced = Number(answer.response.headers.get("content-length"));
  const size = Number.isSafeInteger(announced) && announced > 0 ? announced : undefined;
  const max = size ?? maxSize;
  const counter = countBytes(max);
  const body = answer.response.body!.pipeThrough(counter.stream);
  const type = answer.response.headers.get("content-type")?.split(";")[0]!.trim().toLowerCase();

  try {
    return await store({
      // ponytail: a body without a length is held in memory, up to `maxSize`. Stream it when uploads take an unknown size.
      data: size === undefined ? new Uint8Array(await new Response(body).arrayBuffer()) : body,
      size,
      mimeType: NO_TYPE.has(type ?? "") ? undefined : type,
      filename: lastSegment(answer.url),
    });
  } catch (error) {
    if (counter.count() > max) throw refuse(`The file has more than ${max} bytes.`);
    if (signal.aborted) throw timedOut();
    throw error;
  } finally {
    await body.cancel().catch(() => {});
  }
}

// Follows redirects by hand, so each one passes the checks of `publicFetch()`. Returns the answer with a body.
async function fetchFile(start: string, signal: AbortSignal) {
  let url = start;

  for (let hop = 0; ; hop++) {
    let response: Response;
    let next: string | undefined;
    try {
      // `publicFetch()` does not decode on Node, so the server MUST NOT compress.
      response = await publicFetch(url, { signal, headers: { "accept-encoding": "identity" } });
      const location = REDIRECT.has(response.status) ? response.headers.get("location") : null;
      next = location === null ? undefined : new URL(location, url).href;
    } catch (error) {
      if (signal.aborted) throw timedOut();
      // A `TypeError` is a rule of `publicFetch()` or a broken URL. Any other error MAY name an internal address.
      const reason = error instanceof TypeError ? error.message : "It could not be reached";
      throw refuse(`Cannot fetch the URL. ${reason}.`);
    }

    const encoding = response.headers.get("content-encoding") ?? "identity";
    if (next === undefined && response.ok && response.body && encoding === "identity")
      return { response, url };

    await response.body?.cancel().catch(() => {});
    if (next === undefined) {
      throw refuse(
        response.ok
          ? "The URL answered without a file, or with a compressed one."
          : `The URL answered ${response.status}.`,
      );
    }
    if (hop === REDIRECTS) throw refuse("The URL redirects more than three times.");
    url = next;
  }
}

function lastSegment(url: string) {
  const segment = new URL(url).pathname.split("/").pop() ?? "";
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}
