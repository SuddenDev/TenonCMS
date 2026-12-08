import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { describe, expect, it, vi } from "vitest";
import { MCP_INSTRUCTIONS } from "../../mcp/instructions.ts";
import { png } from "../../tests/fixtures.ts";
import { admin, origin, setup, withMedia } from "../../tests/setup.ts";
import { bridge } from "../mcp/bridge.ts";
import { siteFetch, siteRemote } from "../mcp/site-remote.ts";
import { resolveUpload, uploader } from "../mcp/upload-media.ts";
import { serveBridge } from "./mcp.command.ts";

const project = () => mkdtempSync(join(tmpdir(), "tenon-mcp-"));
const ok = () => new Response("{}", { status: 200 });
const text = (result: { content: unknown[] }) => (result.content[0] as { text: string }).text;

describe("resolveUpload", () => {
  it("resolves a file inside the folder", async () => {
    const dir = project();
    writeFileSync(join(dir, "hero.png"), png);
    expect(await resolveUpload(dir, "hero.png")).toMatch(/hero\.png$/);
  });

  it("refuses a path outside the folder, and a symlink that leaves it", async () => {
    const dir = project();
    const outside = project();
    writeFileSync(join(outside, "secret.png"), png);
    symlinkSync(join(outside, "secret.png"), join(dir, "link.png"));

    await expect(resolveUpload(dir, "../secret.png")).rejects.toThrow(/outside/);
    await expect(resolveUpload(dir, "../secret.png")).rejects.toThrow(/create_upload/);
    await expect(resolveUpload(dir, join(outside, "secret.png"))).rejects.toThrow(/outside/);
    await expect(resolveUpload(dir, "link.png")).rejects.toThrow(/outside/);
  });

  it("refuses a missing file and a folder", async () => {
    const dir = project();
    mkdirSync(join(dir, "images"));
    await expect(resolveUpload(dir, "nope.png")).rejects.toThrow(/No file/);
    await expect(resolveUpload(dir, "images")).rejects.toThrow(/not a file/);
  });
});

describe("siteFetch", () => {
  const site = "https://example.com";
  const token = async () => ({ token: "t0ken", email: "a@b.co" });

  it("signs a request to the site and reads the session on every call", async () => {
    const inner = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => ok());
    const credential = vi.fn(token);
    const fetch = siteFetch(site, inner, credential);
    await fetch(`${site}/_tenon/mcp`);
    await fetch(`${site}/_tenon/mcp`);

    expect(new Headers(inner.mock.calls[0]![1]!.headers).get("authorization")).toBe("Bearer t0ken");
    expect(credential).toHaveBeenCalledTimes(2);
  });

  it("sends no credential to another origin", async () => {
    const inner = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => ok());
    await siteFetch(site, inner, token)("https://bucket.example.org/part");
    expect(new Headers(inner.mock.calls[0]![1]!.headers).has("authorization")).toBe(false);
  });

  it.each([
    [
      "no stored session",
      async () => undefined,
      async () => ok(),
      /tenon login https:\/\/example\.com/,
    ],
    ["a 401", token, async () => new Response("{}", { status: 401 }), /tenon login/],
    ["a 404 of the endpoint", token, async () => new Response("{}", { status: 404 }), /mcp: true/],
    [
      "a 403",
      token,
      async () => Response.json({ message: "Forbidden" }, { status: 403 }),
      /Forbidden/,
    ],
    [
      "a site that is down",
      token,
      async () => Promise.reject(new TypeError("fetch failed")),
      /Cannot reach/,
    ],
  ])("names what to do after %s", async (_, credential, inner, message) => {
    await expect(siteFetch(site, inner, credential)(`${site}/_tenon/mcp`)).rejects.toThrow(message);
  });
});

describe("bridge", () => {
  const remote = {
    connect: async () => {},
    listTools: async () => [{ name: "get_schema", inputSchema: { type: "object" as const } }],
    callTool: vi.fn(async () => ({ content: [{ type: "text" as const, text: "{}" }] })),
  };

  it("lists the site's tools, and upload_media when the site lists create_upload", async () => {
    const { tools } = await bridge(remote, async () => ({})).list();
    expect(tools.map((tool) => tool.name)).toEqual(["get_schema"]);

    const uploads = {
      ...remote,
      listTools: async () => [
        ...(await remote.listTools()),
        { name: "create_upload", inputSchema: { type: "object" as const } },
      ],
    };
    const listed = await bridge(uploads, async () => ({})).list();
    expect(listed.tools.map((tool) => tool.name)).toContain("upload_media");
  });

  it("sends a tool call to the site, and upload_media to the uploader", async () => {
    const upload = vi.fn(async (_input: unknown) => ({ id: "m1" }));
    const { call } = bridge(remote, upload);

    await call("get_schema", {});
    expect(remote.callTool).toHaveBeenCalledWith("get_schema", {});
    const result = await call("upload_media", { path: "hero.png" });
    expect(upload).toHaveBeenCalledWith({ path: "hero.png" });
    expect(result.content[0]).toMatchObject({ text: expect.stringContaining("m1") });
  });

  it("returns a failure as a tool error, and works again on the next call", async () => {
    const failing = { ...remote, callTool: vi.fn() };
    failing.callTool.mockRejectedValueOnce(new Error("wrapped", { cause: new Error("inner") }));
    failing.callTool.mockResolvedValueOnce({ content: [{ type: "text", text: "{}" }] });
    const { call } = bridge(failing, async () => ({}));

    expect(await call("get_schema", {})).toMatchObject({ isError: true });
    expect(await call("get_schema", {})).not.toHaveProperty("isError", true);
  });
});

describe("the bridge against a site", () => {
  it("calls a tool and uploads a file with its alt text", async () => {
    const env = withMedia({}, { mcp: true });
    await env.client.signUp(admin);
    const dir = project();
    writeFileSync(join(dir, "hero.png"), png);
    const { list, call } = bridge(siteRemote(origin, env.fetch), uploader(origin, env.fetch, dir));

    const names = (await list()).tools.map((tool) => tool.name);
    expect(names).toHaveLength(18);
    expect(names).toEqual(
      expect.arrayContaining([
        "upload_media",
        "create_upload",
        "complete_upload",
        "upload_from_url",
      ]),
    );

    const upload = await call("upload_media", { path: "hero.png", alt: "A hero" });
    const media = JSON.parse(text(upload));
    expect(media).toMatchObject({ alt: "A hero" });

    const created = await call("create_document", {
      collection: "posts",
      data: { title: "With image", hero: media.id },
    });
    expect(created).not.toHaveProperty("isError", true);
    expect(await env.cms.find("posts")).toHaveLength(1);
  });

  it("refuses an unknown file type without mimeType", async () => {
    const env = withMedia({}, { mcp: true });
    await env.client.signUp(admin);
    const dir = project();
    writeFileSync(join(dir, "data.xyz"), "x");
    const { call } = bridge(siteRemote(origin, env.fetch), uploader(origin, env.fetch, dir));

    const result = await call("upload_media", { path: "data.xyz" });
    expect(result).toMatchObject({ isError: true });
    expect(text(result)).toContain("mimeType");
  });

  it("refuses upload_media when the site has mcp off", async () => {
    const env = withMedia();
    await env.client.signUp(admin);
    const dir = project();
    writeFileSync(join(dir, "hero.png"), png);
    // The cookie of the sign-up is the session, so the test token MUST NOT reach the site.
    const cookieFetch: typeof fetch = (input, init) => {
      const headers = new Headers(init?.headers);
      headers.delete("authorization");
      return env.fetch(input as string, { ...init, headers });
    };
    const fetch = siteFetch(origin, cookieFetch, async () => ({ token: "t0ken", email: "a@b.co" }));
    const { call } = bridge(siteRemote(origin, fetch), uploader(origin, fetch, dir));

    const result = await call("upload_media", { path: "hero.png" });
    expect(result).toMatchObject({ isError: true });
    expect(text(result)).toContain("no MCP endpoint");
    expect(await env.cms.find("media")).toEqual([]);
  });

  it.each([
    ["without a stored session", async () => undefined, /tenon login/],
    ["when the site is down", async () => ({ token: "t0ken", email: "a@b.co" }), /Cannot reach/],
  ])("names the failure of upload_media %s", async (_, credential, message) => {
    const dir = project();
    writeFileSync(join(dir, "hero.png"), png);
    const fetch = siteFetch(
      origin,
      async () => Promise.reject(new TypeError("fetch failed")),
      credential,
    );
    const { call } = bridge(siteRemote(origin, fetch), uploader(origin, fetch, dir));

    const result = await call("upload_media", { path: "hero.png" });
    expect(result).toMatchObject({ isError: true });
    expect(text(result)).toMatch(message);
  });

  it("tells the agent to run tenon login without a stored session", async () => {
    const env = setup();
    const fetch = siteFetch(origin, env.fetch, async () => undefined);
    const { call } = bridge(siteRemote(origin, fetch), uploader(origin, fetch));

    const result = await call("get_schema", {});
    expect(result).toMatchObject({ isError: true });
    expect(text(result)).toContain(`tenon login ${origin}`);
  });

  it("tells the agent to run tenon login when the site refuses the session", async () => {
    const env = setup();
    const fetch = siteFetch(origin, env.fetch, async () => ({ token: "expired", email: "a@b.co" }));
    const { call } = bridge(siteRemote(origin, fetch), uploader(origin, fetch));

    const result = await call("get_schema", {});
    expect(result).toMatchObject({ isError: true });
    expect(text(result)).toContain(`tenon login ${origin}`);
  });
});

describe("serveBridge", () => {
  it("answers the handshake while the site is down, and names the failure on list and call", async () => {
    const down = siteFetch(
      origin,
      async () => Promise.reject(new TypeError("fetch failed")),
      async () => ({
        token: "t0ken",
        email: "a@b.co",
      }),
    );
    const [agentSide, bridgeSide] = InMemoryTransport.createLinkedPair();
    const stderr = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    const handle = serveBridge(
      bridge(siteRemote(origin, down), uploader(origin, down)),
      bridgeSide,
    );
    const client = new Client({ name: "agent", version: "1.0.0" });

    try {
      await client.connect(agentSide);
      expect(client.getInstructions()).toBe(MCP_INSTRUCTIONS);

      await expect(client.listTools()).rejects.toThrow(/Cannot reach/);
      expect(stderr).toHaveBeenCalledWith(expect.stringContaining("Cannot reach"));

      const result = await client.callTool({ name: "get_schema", arguments: {} });
      expect(result.isError).toBe(true);
      expect(text(result as { content: unknown[] })).toMatch(/Cannot reach/);
    } finally {
      stderr.mockRestore();
      await client.close();
      await handle.close();
    }
  });
});
