import { env } from "cloudflare:workers";
import {
  evictDurableObject,
  runDurableObjectAlarm,
  runInDurableObject,
  SELF,
} from "cloudflare:test";
import { makeZip } from "client-zip";
import { createClient } from "../client/index.ts";
import { migrationNames } from "../db/migrations/cms.ts";
import { defineCms } from "../index.ts";
import { cmsObjectStub, durableObject } from "../integrations/cloudflare/index.ts";
import { readZip } from "../transfer/read-zip.ts";
import { describe, expect, it, vi } from "vitest";
import type { CmsObject } from "./workerd/worker.ts";

type Cms = InstanceType<typeof CmsObject>["cms"];

const fresh = () => env.CMS.getByName(crypto.randomUUID());
const inCms = <R>(
  stub: DurableObjectStub,
  fn: (cms: Cms, state: DurableObjectState) => Promise<R>,
) =>
  runInDurableObject(stub, (instance: InstanceType<typeof CmsObject>, state) =>
    fn(instance.cms, state),
  );
const names = (state: DurableObjectState, type: string) =>
  state.storage.sql
    .exec<{ name: string }>("SELECT name FROM sqlite_master WHERE type = ?", type)
    .toArray()
    .map((r) => r.name);

describe("migrations", () => {
  it("run on the first call, and again as a no-op after eviction", async () => {
    const stub = fresh();
    await inCms(stub, (cms) => cms.create("authors", { name: "Ada" }));
    await inCms(stub, async (_, state) => {
      expect(names(state, "table")).toEqual(
        expect.arrayContaining(["cms_documents", "cms_versions", "user", "session", "apikey"]),
      );
      expect(names(state, "index")).toContain("cms_media_key_idx");
    });
    await evictDurableObject(stub);
    await inCms(stub, async (cms) => {
      expect((await cms.find("authors")).map((a) => a.name)).toEqual(["Ada"]);
    });
  });
});

describe("objects", () => {
  // Objects share the isolate, and with it the module's `cms`. Each MUST still read its own storage.
  it("keep their own data in one isolate", async () => {
    const [a, b] = [fresh(), fresh()];
    await inCms(a, (cms) => cms.create("authors", { name: "Ada" }));
    await inCms(b, async (cms) => expect(await cms.find("authors")).toEqual([]));
  });

  // Local workerd has no jurisdictions, so this covers the hint and the fallback to the plain namespace.
  it("answer with a jurisdiction and a location hint in the config", async () => {
    const placed = defineCms({
      database: durableObject({ jurisdiction: "eu", locationHint: "weur" }),
      secret: "workerd-test-secret-workerd-test-secret",
    });
    const response = await cmsObjectStub(env.CMS, placed).fetch(
      new Request("http://localhost/_tenon/collections/authors"),
    );
    expect(response.status).toBe(200);
  });
});

describe("writes", () => {
  it("commit a nested write from a hook", () =>
    inCms(fresh(), async (cms) => {
      await cms.create("posts", { title: "ok" });
      expect((await cms.find("posts")).map((p) => p.title)).toEqual(["ok"]);
      expect((await cms.find("logs")).map((l) => l.message)).toEqual(["ok"]);
    }));

  it("roll back the write and the nested write when a later hook throws", () =>
    inCms(fresh(), async (cms, state) => {
      await expect(cms.create("posts", { title: "fail" })).rejects.toThrow("forced failure");
      expect(await cms.find("posts")).toEqual([]);
      expect(await cms.find("logs")).toEqual([]);
      const { n } = state.storage.sql
        .exec<{ n: number }>("SELECT count(*) AS n FROM cms_documents")
        .one();
      expect(n).toBe(0);
    }));

  it("run concurrent writes of one request one after another", () =>
    inCms(fresh(), async (cms) => {
      const results = await Promise.allSettled([
        cms.create("posts", { title: "fail" }),
        cms.create("posts", { title: "ok" }),
      ]);
      expect(results.map((r) => r.status)).toEqual(["rejected", "fulfilled"]);
      expect((await cms.find("posts")).map((p) => p.title)).toEqual(["ok"]);
      expect((await cms.find("logs")).map((l) => l.message)).toEqual(["ok"]);
    }));
});

describe("reads and integrity", () => {
  it("filter, populate, read drafts and restrict deletes", () =>
    inCms(fresh(), async (cms) => {
      const ada = await cms.create("authors", { name: "Ada" });
      const bob = await cms.create("authors", { name: "Bob" });
      await cms.create("posts", { title: "a", featured: true, author: ada.id });
      await cms.create("posts", { title: "b", featured: false });
      await cms.create("pages", { sections: [{ blockType: "quote", text: "q", by: bob.id }] });
      await cms.create("posts", { title: "draft" }, { draft: true });

      expect((await cms.find("posts", { where: { featured: true } })).map((p) => p.title)).toEqual([
        "a",
      ]);
      expect((await cms.findOne("posts", { where: { title: "a" } }))?.author).toMatchObject({
        name: "Ada",
      });
      expect((await cms.find("posts")).map((p) => p.title)).toEqual(["b", "a"]);
      expect((await cms.withDrafts().find("posts")).map((p) => p.title)).toEqual([
        "draft",
        "b",
        "a",
      ]);

      await expect(cms.delete("authors", ada.id)).rejects.toMatchObject({
        references: [expect.any(Object)],
      });
      await expect(cms.delete("authors", bob.id)).rejects.toMatchObject({
        references: [expect.any(Object)],
      });
    }));

  it("populate more relations than the 100 bound parameters of one query", () =>
    inCms(fresh(), async (cms) => {
      const ids: string[] = [];
      for (let i = 0; i < 150; i++) ids.push((await cms.create("authors", { name: `a${i}` })).id);
      const post = await cms.create("posts", { title: "many", contributors: ids });
      const read = await cms.findById("posts", post.id);
      expect(read?.contributors).toHaveLength(150);
      expect(read?.contributors?.[149]).toMatchObject({ name: "a149" });
    }));
});

describe("alarm", () => {
  const later = () => Date.now() + 3_600_000;
  const alarmOf = (stub: DurableObjectStub) =>
    inCms(stub, async (_, state) => state.storage.getAlarm());
  // A slot that ran keeps its row. Only slots after now count, so a minute boundary adds none.
  const upcomingCronSlots = (stub: DurableObjectStub) =>
    inCms(
      stub,
      async (_, state) =>
        state.storage.sql
          .exec<{ n: number }>(
            "SELECT count(*) AS n FROM cms_jobs WHERE cron IS NOT NULL AND run_at > ?",
            Date.now(),
          )
          .one().n,
    );

  // The alarm is set after the commit, without the caller waiting for it.
  it("runs a job that is due once the job is queued", () =>
    inCms(fresh(), async (cms) => {
      await cms.jobs.queue("log", "queued");
      await vi.waitFor(async () =>
        expect((await cms.find("logs")).map((l) => l.message)).toEqual(["queued"]),
      );
    }));

  it("moves the alarm forward for a job that is due sooner", async () => {
    const stub = fresh();
    const at = later();
    await inCms(stub, (cms) => cms.jobs.queue("log", "later", { runAt: new Date(at) }));
    await vi.waitFor(async () => expect(await alarmOf(stub)).toBe(at));
    await inCms(stub, (cms) => cms.jobs.queue("log", "sooner", { runAt: new Date(at - 1000) }));
    await vi.waitFor(async () => expect(await alarmOf(stub)).toBe(at - 1000));
  });

  it("sets itself again for a job that is not due yet", async () => {
    const stub = fresh();
    const at = later();
    await inCms(stub, (cms) => cms.jobs.queue("log", "later", { runAt: new Date(at) }));
    await vi.waitFor(async () => expect(await alarmOf(stub)).toBe(at));
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    expect(await alarmOf(stub)).toBeLessThanOrEqual(at);
    await inCms(stub, async (cms) => expect(await cms.find("logs")).toEqual([]));
  });

  // workerd keeps the alarm in its internal `_cf_KV` table, which Kysely's introspection cannot read.
  it("leaves migrations working after an eviction", async () => {
    const stub = fresh();
    const at = later();
    await inCms(stub, (cms) => cms.jobs.queue("log", "later", { runAt: new Date(at) }));
    await vi.waitFor(async () => expect(await alarmOf(stub)).toBe(at));
    await evictDurableObject(stub);
    await inCms(stub, async (cms) => expect(await cms.find("logs")).toEqual([]));
  });

  it("starts with the first request, which seeds the cron entries", async () => {
    const stub = fresh();
    await stub.fetch("http://localhost/_tenon/posts");
    await vi.waitFor(async () => expect(await upcomingCronSlots(stub)).toBe(1));
    expect(await alarmOf(stub)).not.toBeNull();
  });
});

describe("over HTTP through the Worker", () => {
  it("signs up, writes with a session, and accepts an invite", async () => {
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
    const client = createClient({ baseUrl: "http://localhost", fetch });

    await client.signUp({ name: "Admin", email: "a@b.co", password: "password123" });
    await client.create("posts", { title: "over http" });
    expect((await client.find("posts")).map((p: any) => p.title)).toEqual(["over http"]);

    const invite = await client.invites.create({
      email: "e@b.co",
      role: "editor",
      url: "http://localhost/admin/invite",
    });
    const token = new URL((invite as any).link).searchParams.get("token");
    jar.clear();
    const accepted = await fetch("http://localhost/_tenon/invites/accept", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token, name: "Ed", password: "password123" }),
    });
    expect(accepted.status).toBe(200);
    expect(await client.getSession()).toMatchObject({ user: { email: "e@b.co", role: "editor" } });
  });
});

describe("full backup", () => {
  const clientOf = (stub: DurableObjectStub) => {
    const jar = new Map<string, string>();
    const fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      headers.set("origin", "http://localhost");
      if (jar.size) headers.set("cookie", [...jar].map(([k, v]) => `${k}=${v}`).join("; "));
      const res = await stub.fetch(new Request(input, { ...init, headers }));
      for (const c of res.headers.getSetCookie()) {
        const [name, value] = c.split(";")[0].split(/=(.*)/);
        if (value) jar.set(name, value);
        else jar.delete(name);
      }
      return res;
    };
    return createClient({ baseUrl: "http://localhost", fetch });
  };

  it("restores users and content into an object that has its own admin", async () => {
    const [a, b] = [fresh(), fresh()];
    const source = clientOf(a);
    await source.signUp({ name: "Ada", email: "a@b.co", password: "password123" });
    await source.create("posts", { title: "from a" });
    const archive = await inCms(a, async (cms) =>
      new Response(await cms.export({ scope: "full" })).blob(),
    );

    const target = clientOf(b);
    await target.signUp({ name: "Bob", email: "b@b.co", password: "password123" });
    await target.import(archive, { mode: "replace" });

    expect((await target.find("posts")).map((p: any) => p.title)).toEqual(["from a"]);
    await target.signIn({ email: "a@b.co", password: "password123" });
    expect(await target.getSession()).toMatchObject({ user: { email: "a@b.co" } });
  });

  // workerd cannot run Postgres, so the archive of an object is rewritten as Postgres writes it: booleans instead of 0
  // and 1, and the Postgres migrations.
  const BOOLEANS = new Set(["emailVerified", "banned", "enabled", "rateLimitEnabled"]);
  const withBooleans = (line: string) =>
    JSON.stringify(
      Object.fromEntries(
        Object.entries(JSON.parse(line)).map(([k, v]) => [
          k,
          BOOLEANS.has(k) && v !== null ? v === 1 : v,
        ]),
      ),
    );
  async function asPostgres(archive: Blob) {
    const files = [];
    for (const [name, file] of await readZip(archive)) {
      const text = () => new Response(file.stream()).text();
      if (name === "manifest.json") {
        const postgres = { dialect: "postgres", migrations: migrationNames.get("postgres") };
        files.push({ name, input: JSON.stringify({ ...JSON.parse(await text()), ...postgres }) });
      } else if (name.startsWith("tables/")) {
        const lines = (await text()).split("\n").filter(Boolean);
        files.push({ name, input: lines.map(withBooleans).join("\n") });
      } else files.push({ name, input: file.stream() });
    }
    return new Response(makeZip(files)).blob();
  }

  it("restores a full archive from Postgres", async () => {
    const [a, b] = [fresh(), fresh()];
    const source = clientOf(a);
    await source.signUp({ name: "Ada", email: "a@b.co", password: "password123" });
    await source.create("posts", { title: "from a" });
    const old = await source.apiKeys.create({ name: "Old", permissions: {} });
    await source.apiKeys.revoke(old.id);
    const keys = await source.apiKeys.list();
    const archive = await inCms(a, async (cms) =>
      new Response(await cms.export({ scope: "full" })).blob(),
    );

    const target = clientOf(b);
    await target.signUp({ name: "Bob", email: "b@b.co", password: "password123" });
    await target.import(await asPostgres(archive), { mode: "replace" });

    expect((await target.find("posts")).map((p: any) => p.title)).toEqual(["from a"]);
    await target.signIn({ email: "a@b.co", password: "password123" });
    expect(await target.apiKeys.list()).toEqual(keys);
  });
});

describe("import", () => {
  // SQLite in a Durable Object binds at most 100 parameters per query.
  it("restores more rows than one query may bind, in every mode", async () => {
    const [a, b] = [fresh(), fresh()];
    const archive = await inCms(a, async (cms) => {
      for (let i = 0; i < 120; i++) await cms.create("authors", { name: `Author ${i}` });
      return new Response(await cms.export()).blob();
    });

    await inCms(b, async (cms) => {
      // `missing` skips the documents that `replace` wrote.
      const written = { replace: 120, missing: 0, merge: 120 } as const;
      for (const [mode, n] of Object.entries(written))
        expect(await cms.import(archive, { mode: mode as keyof typeof written })).toMatchObject({
          cms_documents: n,
        });
      expect(await cms.find("authors", { limit: 200 })).toHaveLength(120);
    });
  });
});

describe("custom order", () => {
  // A Durable Object binds at most 100 parameters per query.
  it("takes a new order for a level of more than 100 documents", async () => {
    await inCms(fresh(), async (cms) => {
      const parent = await cms.create("sections", { title: "Parent" });
      const ids: string[] = [];
      for (let i = 0; i < 110; i++) {
        const title = `S${String(i).padStart(3, "0")}`;
        ids.push((await cms.create("sections", { title, parent: parent.id })).id);
      }

      await cms.reorder("sections", ids[109]!, { before: ids[0]! }, { sort: "title" });

      const level = await cms.find("sections", { where: { parent: parent.id } });
      expect(level.slice(0, 3).map((d) => d.title)).toEqual(["S109", "S000", "S001"]);
      const counts = await cms.countNested("sections", [parent.id, ...ids.slice(0, 99)]);
      expect(counts[parent.id]).toBe(110);
    });
  }, 30_000);
});
