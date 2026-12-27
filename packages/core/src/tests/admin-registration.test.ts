import { describe, expect, it, vi } from "vitest";
import { defineCms, definePlugin } from "../index.ts";
import { clientRef } from "../admin/config.ts";
import { admin, base, origin, post, setup, withMedia } from "./setup.ts";

describe("admin registration", () => {
  it("exposes only branding publicly and active registrations after sign-in", async () => {
    const plugin = definePlugin({
      name: "reports",
      admin: {
        fields: { color: { mount: clientRef("./color.ts") } },
        pages: { reports: { mount: clientRef("reports/admin#mount") } },
        adminBar: { items: { reports: { label: "Reports", href: "/reports" } } },
      },
    });
    const { client, fetch } = setup(
      defineCms({
        ...base,
        plugins: [plugin],
        site: { name: "My CMS" },
        admin: {
          logo: "/logo.svg",
          adminBar: { items: { help: { label: "Help", href: "/help" } } },
        },
      }),
    );
    expect(await (await fetch(`${origin}/_tenon/admin-brand`)).json()).toEqual({
      name: "My CMS",
      logo: "/logo.svg",
    });
    expect((await fetch(`${origin}/_tenon/schema`)).status).toBe(401);
    expect((await fetch(`${origin}/_tenon/admin-bar?url=/&mode=site`)).status).toBe(401);
    await client.signUp(admin);
    const schema = await client.getSchema();
    expect(schema.admin).toEqual({
      name: "My CMS",
      logo: "/logo.svg",
      fields: { color: { mount: { clientRef: "./color.ts" } } },
      pages: { reports: { mount: { clientRef: "reports/admin#mount" } } },
      actions: {},
    });
    expect(await (await fetch(`${origin}/_tenon/admin-bar?url=/&mode=site`)).json()).toMatchObject({
      position: "bottom-center",
      branding: { name: "My CMS" },
    });
  });

  it("names the site `tenoncms` by default, in the brand and in better-auth", async () => {
    const { cms, fetch } = setup(defineCms(base));
    expect(await (await fetch(`${origin}/_tenon/admin-brand`)).json()).toMatchObject({
      name: "tenoncms",
    });
    expect((await cms.auth()).options.appName).toBe("tenoncms");

    const named = defineCms({ ...base, site: { name: "My CMS" } });
    expect((await named.auth()).options.appName).toBe("My CMS");
  });

  it("sends loader flags but never runs or serializes a loader", async () => {
    const pageLoad = vi.fn(() => ({ secret: "page" }));
    const fieldLoad = vi.fn(() => ({ secret: "field" }));
    const itemLoad = vi.fn(() => ({ secret: "item" }));
    const { client, fetch } = setup(
      defineCms({
        ...base,
        admin: {
          fields: { color: { mount: clientRef("./color"), load: fieldLoad } },
          pages: { stats: { mount: clientRef("./stats"), load: pageLoad } },
          adminBar: {
            items: { x: { label: "X", mount: clientRef("./x"), load: itemLoad } },
          },
        },
      }),
    );
    await client.signUp(admin);
    const text = await (await fetch(`${origin}/_tenon/schema`)).text();
    expect(JSON.parse(text).admin).toMatchObject({
      fields: { color: { load: true } },
      pages: { stats: { load: true } },
    });
    expect(text).not.toContain("secret");
    for (const load of [pageLoad, fieldLoad, itemLoad]) expect(load).not.toHaveBeenCalled();
  });

  it("keeps the registrations of two instances apart", async () => {
    const a = setup(defineCms({ ...base, admin: { pages: { a: { mount: clientRef("./a") } } } }));
    const b = setup(
      defineCms({
        ...base,
        admin: { pages: { b: { mount: clientRef("./b") } }, adminBar: false },
      }),
    );
    await a.client.signUp(admin);
    await b.client.signUp(admin);
    expect(Object.keys((await a.client.getSchema()).admin!.pages)).toEqual(["a"]);
    expect(Object.keys((await b.client.getSchema()).admin!.pages)).toEqual(["b"]);
    expect((await a.fetch(`${origin}/_tenon/admin-bar?url=/&mode=site`)).status).toBe(200);
    expect((await b.fetch(`${origin}/_tenon/admin-bar?url=/&mode=site`)).status).toBe(404);
  });

  it("throws at startup for a bad registration", () => {
    expect(() => defineCms({ ...base, admin: { fields: { color: {} } } } as never)).toThrow(
      "admin.fields.color.mount",
    );
    expect(() => defineCms({ ...base, admin: { adminBar: { position: "top" as never } } })).toThrow(
      "adminBar.position",
    );
  });
});

describe("table view", () => {
  it("sends each collection's view and columns in /schema, with defaults resolved", async () => {
    const { client } = setup(
      defineCms({
        ...base,
        admin: { view: "table" },
        collections: {
          posts: base.collections.posts,
          notes: { view: "pane", fields: { body: { type: "richtext" }, text: { type: "text" } } },
          tags: {
            titleField: "name",
            columns: ["name", "createdAt"],
            fields: { name: { type: "text" } },
          },
        },
      }),
    );
    await client.signUp(admin);
    const { collections } = await client.getSchema();
    expect(collections?.posts).toMatchObject({ view: "table", columns: ["title", "updatedAt"] });
    expect(collections?.notes).toMatchObject({ view: "pane", columns: ["text", "updatedAt"] });
    expect(collections?.tags).toMatchObject({ view: "table", columns: ["name", "createdAt"] });
  });

  it("lets a collection allow both views when the admin fixes one", async () => {
    const { client } = setup(
      defineCms({
        ...base,
        admin: { view: "table" },
        collections: { posts: { ...base.collections.posts, view: "default" } },
      }),
    );
    await client.signUp(admin);
    expect((await client.getSchema()).collections?.posts).toMatchObject({ view: "default" });
  });

  it("lets editors pick the view without an option", async () => {
    const { client } = setup(defineCms(base));
    await client.signUp(admin);
    expect((await client.getSchema()).collections?.posts).toMatchObject({ view: "default" });
  });

  it.each([
    [["nope"], /unknown column "nope"/],
    [["seo"], /group field/],
    [["publishedAt"], /unknown column "publishedAt"/],
  ])("throws at startup for the columns %j", (columns, message) => {
    const posts = { ...base.collections.posts, columns };
    expect(() => defineCms({ ...base, collections: { posts } })).toThrow(message);
  });

  it("sends the thumbnail field of a collection in /schema", async () => {
    const posts = {
      thumbnailField: "hero",
      fields: { title: { type: "text" }, hero: { type: "image" } },
    };
    const { client } = withMedia({}, { collections: { posts } });
    await client.signUp(admin);
    expect((await client.getSchema()).collections?.posts).toMatchObject({
      thumbnailField: "hero",
    });
  });

  it.each([
    ["nope", /unknown thumbnail field "nope"/],
    ["title", /thumbnail field "posts.title" is a text field/],
  ])("throws at startup for the thumbnail field %j", (thumbnailField, message) => {
    const posts = { ...base.collections.posts, thumbnailField };
    expect(() => defineCms({ ...base, collections: { posts } } as never)).toThrow(message);
  });
});

describe("admin path", () => {
  it("defaults to /admin, drops a trailing slash and is undefined without an admin", () => {
    expect(defineCms(base).adminPath).toBe("/admin");
    expect(defineCms({ ...base, admin: {} }).adminPath).toBe("/admin");
    expect(defineCms({ ...base, admin: { path: "/cms/" } }).adminPath).toBe("/cms");
    expect(defineCms({ ...base, admin: false }).adminPath).toBeUndefined();
  });

  it("throws at startup for an invalid path", () => {
    expect(() => defineCms({ ...base, admin: { path: "/" } })).toThrow(/invalid admin path/);
    expect(() => defineCms({ ...base, admin: { path: "/_tenon" } })).toThrow(/invalid admin path/);
  });
});

describe("admin: false", () => {
  it("mounts no admin routes and sends no admin data, while the API works", async () => {
    const { client, fetch } = setup(defineCms({ ...base, admin: false }));
    await client.signUp(admin);

    expect((await fetch(`${origin}/_tenon/admin-brand`)).status).toBe(404);
    expect((await fetch(`${origin}/_tenon/admin-bar?url=/&mode=site`)).status).toBe(404);
    expect((await post(fetch, "/admin/load", { kind: "page", key: "x" })).status).toBe(404);
    expect((await post(fetch, "/admin/actions/x", {})).status).toBe(404);
    expect((await post(fetch, "/auth/device/code", { client_id: "tenon-cli" })).status).toBe(404);
    expect((await client.getSchema()).admin).toBeUndefined();
    expect(await client.create("posts", { title: "Hello" })).toMatchObject({ title: "Hello" });
  });
});
