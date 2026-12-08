import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { SELF } from "cloudflare:test";
import { createClient } from "../client/index.ts";
import { isSignedPart, signPart } from "../media/operations/uploads/part-signature.ts";
import { expect, it, onTestFinished, vi } from "vitest";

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

it("signs an agent in with OAuth on workerd: discovery, the client document, the token and a tool call", async () => {
  const AUTH = "http://localhost/_tenon/auth";
  const MCP = "http://localhost/_tenon/mcp";
  // An IP literal needs no lookup, so only the stubbed fetch leaves the Worker.
  const CLIENT_ID = "https://93.184.216.34/oauth/client.json";
  const REDIRECT = "http://127.0.0.1:33418/callback";
  const outbound = vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
    Response.json({
      client_id: CLIENT_ID,
      client_name: "Test Agent",
      redirect_uris: [REDIRECT],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    }),
  );
  onTestFinished(() => outbound.mockRestore());
  const base64url = (bytes: ArrayBuffer | Uint8Array) =>
    btoa(String.fromCharCode(...new Uint8Array(bytes as ArrayBuffer)))
      .replaceAll("+", "-")
      .replaceAll("/", "_")
      .replaceAll("=", "");

  const { fetch, client } = session();
  const admin = { name: "Admin", email: "a@b.co", password: "password123" };
  await client.signUp(admin).catch(() => client.signIn(admin));

  const resource = await SELF.fetch(
    "http://localhost/.well-known/oauth-protected-resource/_tenon/mcp",
  );
  expect(await resource.json()).toMatchObject({ resource: MCP, authorization_servers: [AUTH] });
  const server = await SELF.fetch(
    "http://localhost/.well-known/oauth-authorization-server/_tenon/auth",
  );
  expect(await server.json()).toMatchObject({ issuer: AUTH });

  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = base64url(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)),
  );
  const query = new URLSearchParams({
    response_type: "code",
    client_id: CLIENT_ID,
    redirect_uri: REDIRECT,
    code_challenge: challenge,
    code_challenge_method: "S256",
    resource: MCP,
    state: "s1",
  });
  const authorize = await fetch(`${AUTH}/oauth2/authorize?${query}`, { redirect: "manual" });
  const page = new URL(authorize.headers.get("location") ?? "", "http://localhost");
  expect(page.pathname).toBe("/admin/consent");
  expect(outbound).toHaveBeenCalledWith(CLIENT_ID, expect.objectContaining({ redirect: "manual" }));

  const answer = await fetch(`${AUTH}/oauth2/consent`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ accept: true, oauth_query: page.search.slice(1) }),
  });
  const { url } = (await answer.json()) as { url: string };
  const tokens = await SELF.fetch(`${AUTH}/oauth2/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code: new URL(url).searchParams.get("code") ?? "",
      code_verifier: verifier,
      client_id: CLIENT_ID,
      redirect_uri: REDIRECT,
      resource: MCP,
    }),
  });
  const { access_token } = (await tokens.json()) as { access_token: string };

  const agent = (input: RequestInfo | URL, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    headers.set("authorization", `Bearer ${access_token}`);
    return SELF.fetch(new Request(input, { ...init, headers }));
  };
  const mcp = new Client({ name: "test", version: "1.0.0" });
  await mcp.connect(new StreamableHTTPClientTransport(new URL(MCP), { fetch: agent }));
  const created = await mcp.callTool({
    name: "create_document",
    arguments: { collection: "authors", data: { name: "From OAuth" } },
  });
  expect(created.isError).toBeFalsy();
});
