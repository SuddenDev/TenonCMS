import { afterEach, describe, expect, it, vi } from "vitest";
import { publicFetch } from "./public-fetch.ts";

const lookup = vi.hoisted(() => vi.fn());
vi.mock("node:dns/promises", () => ({ lookup }));

const onWorkerd = () => vi.stubGlobal("navigator", { userAgent: "Cloudflare-Workers" });

afterEach(() => {
  vi.unstubAllGlobals();
  lookup.mockReset();
});

describe("publicFetch", () => {
  it.each([
    "http://example.com/a.png",
    "https://user:secret@example.com/a.png",
    "https://127.0.0.1/a.png",
    "https://10.0.0.1/a.png",
    "https://169.254.169.254/latest/meta-data",
    "https://[::1]/a.png",
    "https://localhost/a.png",
    "ftp://example.com/a.png",
  ])("refuses %s without a request or a lookup", async (url) => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    await expect(publicFetch(url)).rejects.toThrow(TypeError);
    onWorkerd();
    await expect(publicFetch(url)).rejects.toThrow(TypeError);
    expect(fetch).not.toHaveBeenCalled();
    expect(lookup).not.toHaveBeenCalled();
  });

  it("refuses another method than GET and HEAD", async () => {
    await expect(publicFetch("https://example.com/", { method: "POST" })).rejects.toThrow(
      TypeError,
    );
  });

  it("refuses a name that resolves to a private address on workerd", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    onWorkerd();
    lookup.mockResolvedValue([{ address: "93.184.216.34" }, { address: "10.0.0.1" }]);
    await expect(publicFetch("https://rebind.example/a.png")).rejects.toThrow(TypeError);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("fetches a public name on workerd without following a redirect", async () => {
    const fetch = vi.fn(async () => new Response("ok"));
    vi.stubGlobal("fetch", fetch);
    onWorkerd();
    lookup.mockResolvedValue([{ address: "93.184.216.34" }]);
    const res = await publicFetch("https://example.com/a.png", { headers: { accept: "*/*" } });
    expect(await res.text()).toBe("ok");
    expect(fetch).toHaveBeenCalledWith(
      "https://example.com/a.png",
      expect.objectContaining({ redirect: "manual", headers: { accept: "*/*" } }),
    );
  });
});
