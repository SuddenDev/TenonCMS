import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { SELF } from "cloudflare:test";
import { createClient } from "../client/index.ts";
import { isSignedPart, signPart } from "../media/operations/uploads/part-signature.ts";
import { expect, it } from "vitest";

/** A `fetch` over the Worker that keeps cookies between requests, and a client on it. */
function session() {
  const jar = new Map<string, string>();
  const fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    headers.set("origin", "http://localhost");
    if (jar.size) headers.set("cookie", [...jar].map(([k, v]) => `${k}=${v}`).join("; "));
    const res = await SELF.fetch(new Request(input, { ...init, headers }));
    for (const c of res.headers.getSetCookie()) {
      const [name, value] = c.split(";")[0].split(/=(.*)/);
      if (value) jar.set(name, value);
      else jar.delete(name);
    }
    return res;
  };
  return { fetch, client: createClient({ baseUrl: "http://localhost", fetch }) };
}

it("runs the MCP SDK on workerd: the handshake, the tool list, a read and a write", async () => {
  const { fetch, client } = session();
  await client.signUp({ name: "Admin", email: "a@b.co", password: "password123" });

  const res = await fetch("http://localhost/_tenon/mcp", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: { name: "test", version: "1.0.0" },
      },
    }),
  });

  expect(res.status).toBe(200);
  expect(await res.text()).toContain("get_schema");

  const mcp = new Client({ name: "test", version: "1.0.0" });
  await mcp.connect(
    new StreamableHTTPClientTransport(new URL("http://localhost/_tenon/mcp"), { fetch }),
  );

  const { tools } = await mcp.listTools();
  expect(tools.map((tool) => tool.name)).toContain("get_schema");
  const result = await mcp.callTool({ name: "get_schema", arguments: {} });
  expect(result.isError).toBeFalsy();
  const [first] = result.content as { text: string }[];
  expect(JSON.parse(first!.text).collections.posts.fields.title).toMatchObject({ type: "text" });

  const created = await mcp.callTool({
    name: "create_document",
    arguments: { collection: "posts", data: { title: "From an agent" } },
  });
  expect(created.isError).toBeFalsy();
  const { id } = JSON.parse((created.content as { text: string }[])[0]!.text);
  const read = await mcp.callTool({ name: "get_document", arguments: { collection: "posts", id } });
  expect(JSON.parse((read.content as { text: string }[])[0]!.text)).toMatchObject({
    title: "From an agent",
  });
});

it("signs and checks a part URL on workerd", async () => {
  const secret = "x".repeat(32);
  const q = new URLSearchParams(await signPart(secret, "u1", 1, Date.now() + 60_000));
  expect(await isSignedPart(secret, "u1", 1, q.get("exp")!, q.get("sig")!)).toBe(true);
  expect(await isSignedPart(secret, "u1", 2, q.get("exp")!, q.get("sig")!)).toBe(false);
});
