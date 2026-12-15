import { expect, it } from "vitest";
import { groups } from "virtual:tenon-icons";
import { loadIconData } from "./load-icon";

// The keys only: nothing loads the files.
const names = Object.keys(
  import.meta.glob(["./*.mjs", "!./index.mjs"], {
    base: "/node_modules/@lucide/vue/dist/esm/icons",
  }),
).map((file) => file.slice(2, -4));

it("loads every Lucide icon by its file name", async () => {
  const loaded = await Promise.all(names.map((name) => loadIconData(name)));

  expect(names.length).toBeGreaterThan(1000);
  expect(loaded.map((icon) => icon.name)).toEqual(names);
});

it("loads the question mark for a name that is no icon", async () => {
  for (const name of ["", "not-an-icon", "constructor", "Trash", "1"])
    expect((await loadIconData(name)).name).toBe("circle-question-mark");
});

it("has the icons the admin uses in one group", async () => {
  const { default: admin } = await groups.admin!();

  expect(admin.has("trash")).toBe(true);
  expect(admin.has("alarm-clock-minus")).toBe(false);
});

// Every host lists each client file in its server bundle.
it("makes few chunks", () => {
  expect(Object.keys(groups).length).toBeLessThan(40);
});
