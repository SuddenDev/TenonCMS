import { API_BASE } from "./constants.ts";
import type { ClientOptions } from "./types/index.ts";

type Fetch = NonNullable<ClientOptions["fetch"]>;
type Answer = { body: string; status: number; headers: Headers };

// Content only. Other state, such as jobs, changes without a write of this client.
const CONTENT = [`${API_BASE}/collections/`, `${API_BASE}/globals/`];

/**
 * Wraps the `fetch` of one client, so equal content reads send one request and each caller gets its own copy of the
 * answer. Any write of the client drops every kept answer, and a failed read is not kept. An answer never expires, so
 * the client MUST live only as long as one page request.
 */
export function sharedReads(fetchFn: Fetch): Fetch {
  const answers = new Map<string, Promise<Answer>>();

  return async (input, init) => {
    const url = String(input);

    if ((init?.method ?? "GET") !== "GET") {
      answers.clear();
      // A read that ran next to the write MAY hold the old content.
      return fetchFn(input, init).finally(() => answers.clear());
    }
    if (!CONTENT.some((path) => url.includes(path))) return fetchFn(input, init);

    let answer = answers.get(url);
    if (!answer) {
      answer = readAnswer(fetchFn(input, init));
      answers.set(url, answer);
      const forget = () => void answers.delete(url);
      void answer.then(({ status }) => status !== 200 && forget(), forget);
    }

    const { body, status, headers } = await answer;
    // A status without a body, such as 204, refuses an empty string.
    return new Response(body || null, { status, headers });
  };
}

async function readAnswer(pending: Promise<Response>): Promise<Answer> {
  const response = await pending;
  return { body: await response.text(), status: response.status, headers: response.headers };
}
