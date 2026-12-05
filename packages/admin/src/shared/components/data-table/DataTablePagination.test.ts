// @vitest-environment happy-dom
import { afterEach, expect, it } from "vitest";
import { createApp, defineComponent, h, nextTick, ref, type App } from "vue";
import { i18n } from "@/shared/i18n";
import DataTablePagination from "./DataTablePagination.vue";

let app: App | undefined;
afterEach(() => {
  app?.unmount();
  document.body.innerHTML = "";
});

function mount(total: number, start = 1, sizes?: number[]) {
  const page = ref(start);
  const size = ref(50);
  app = createApp(
    defineComponent({
      render: () =>
        h(DataTablePagination, {
          total,
          sizes,
          page: page.value,
          pageSize: size.value,
          "onUpdate:page": (p: number) => (page.value = p),
          "onUpdate:pageSize": (s: number) => (size.value = s),
        }),
    }),
  ).use(i18n);
  app.mount(document.body.appendChild(document.createElement("div")));
  return { page, size };
}

const q = (testid: string) =>
  document.querySelector<HTMLButtonElement>(`[data-testid="${testid}"]`)!;

it("names the rows on the page", async () => {
  mount(312);
  expect(q("range").textContent).toBe("1–50 of 312");
});

it("goes to the next, a numbered and the previous page", async () => {
  const { page } = mount(312);

  q("page-next").click();
  await nextTick();
  expect(page.value).toBe(2);
  expect(q("range").textContent).toBe("51–100 of 312");

  q("page-5").click();
  await nextTick();
  expect(page.value).toBe(5);

  q("page-prev").click();
  await nextTick();
  expect(page.value).toBe(4);
});

it("stops at the first and the last page", async () => {
  mount(312);
  expect(q("page-prev").disabled).toBe(true);

  q("page-7").click();
  await nextTick();
  expect(q("page-next").disabled).toBe(true);
  expect(q("range").textContent).toBe("301–312 of 312");
});

it("has no page buttons for a single page and nothing without rows", () => {
  mount(12);
  expect(q("range").textContent).toBe("1–12 of 12");
  expect(q("page-next")).toBeNull();

  app?.unmount();
  document.body.innerHTML = "";
  mount(0);
  expect(q("pagination")).toBeNull();
});

it("offers the page sizes, also for a single page", async () => {
  expect((mount(312), q("page-size"))).toBeNull();
  app?.unmount();
  document.body.innerHTML = "";

  const { size } = mount(12, 1, [25, 50, 100]);
  const select = q("page-size") as unknown as HTMLSelectElement;
  expect([...select.options].map((o) => o.value)).toEqual(["25", "50", "100"]);

  select.value = "25";
  select.dispatchEvent(new Event("change", { bubbles: true }));
  await nextTick();

  expect(size.value).toBe(25);
});
