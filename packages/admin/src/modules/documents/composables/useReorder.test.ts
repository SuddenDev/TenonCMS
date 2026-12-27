// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { nextTick, ref } from "vue";
import { toast } from "vue-sonner";
import { client } from "@/shared/api";
import { pendingConfirm } from "@/shared/composables/useAction";
import { placementOf, useHasCustomOrder, useReorder } from "./useReorder";

vi.mock("vue-sonner", () => ({ toast: { error: vi.fn() } }));

afterEach(() => {
  vi.restoreAllMocks();
  pendingConfirm.value = undefined;
});

const ids = ["a", "b", "c", "d"];

describe("placementOf", () => {
  it("puts a document after the one it passes going down", () => {
    expect(placementOf(ids, 0, 2)).toEqual({ after: "c" });
    expect(placementOf(ids, 2, 3)).toEqual({ after: "d" });
  });

  it("puts a document before the one it passes going up", () => {
    expect(placementOf(ids, 3, 1)).toEqual({ before: "b" });
    expect(placementOf(ids, 1, 0)).toEqual({ before: "a" });
  });
});

describe("useHasCustomOrder", () => {
  it("asks the server whether a document of an orderable collection has a place", async () => {
    const count = vi.spyOn(client, "count").mockResolvedValue(2);

    const has = useHasCustomOrder("faq", () => true);
    expect(has.value).toBeUndefined();
    await vi.waitFor(() => expect(has.value).toBe(true));

    expect(count).toHaveBeenCalledWith("faq", { where: { custom: { ne: null } } });
  });

  it("is false at once for a collection that is not orderable", () => {
    const count = vi.spyOn(client, "count");

    expect(useHasCustomOrder("posts", () => false).value).toBe(false);
    expect(count).not.toHaveBeenCalled();
  });
});

describe("useReorder", () => {
  const order = (list: { value: { id: string }[] }) => list.value.map((d) => d.id);
  function mount(hasOrder: boolean) {
    const list = ref(ids.map((id) => ({ id })));
    const has = ref<boolean | undefined>(hasOrder);
    const reload = vi.fn();
    return { list, has, reload, reorder: useReorder("faq", list, reload, has) };
  }

  it("moves the document in the list at once and sends the placement", async () => {
    const sent = vi.spyOn(client, "reorder").mockResolvedValue();
    const { list, reload, reorder } = mount(true);

    const done = reorder(3, 0);
    expect(order(list)).toEqual(["d", "a", "b", "c"]);

    expect(await done).toBe(true);
    expect(sent).toHaveBeenCalledWith("faq", "d", { before: "a" }, undefined);
    expect(reload).not.toHaveBeenCalled();
  });

  it("sends the order on screen after a yes when it replaces the custom order", async () => {
    const sent = vi.spyOn(client, "reorder").mockResolvedValue();
    const { list, reorder } = mount(true);

    const done = reorder(3, 0, { sort: "title", locale: "de" });
    await nextTick();
    pendingConfirm.value!.answer(true);

    expect(await done).toBe(true);
    expect(sent).toHaveBeenCalledWith("faq", "d", { before: "a" }, { sort: "title", locale: "de" });
    expect(order(list)).toEqual(["d", "a", "b", "c"]);
  });

  it("keeps the list as it is when the editor says no", async () => {
    const sent = vi.spyOn(client, "reorder").mockResolvedValue();
    const { list, reorder } = mount(true);

    const done = reorder(3, 0, { sort: "title" });
    await nextTick();
    pendingConfirm.value!.answer(false);

    expect(await done).toBe(false);
    expect(sent).not.toHaveBeenCalled();
    expect(order(list)).toEqual(ids);
  });

  it("asks nothing when there is no custom order yet, and has one after the move", async () => {
    const sent = vi.spyOn(client, "reorder").mockResolvedValue();
    const { has, reorder } = mount(false);

    expect(await reorder(0, 1, { sort: "-updatedAt" })).toBe(true);

    expect(pendingConfirm.value).toBeUndefined();
    expect(sent).toHaveBeenCalledWith("faq", "a", { after: "b" }, { sort: "-updatedAt" });
    expect(has.value).toBe(true);
  });

  it("shows the error and loads the list again when the server refuses", async () => {
    vi.spyOn(client, "reorder").mockRejectedValue(new Error("Forbidden"));
    const { reload, reorder } = mount(true);

    expect(await reorder(0, 1)).toBe(false);

    expect(toast.error).toHaveBeenCalledWith("Forbidden");
    expect(reload).toHaveBeenCalledOnce();
  });

  it("sends nothing for a move past the ends or onto itself", async () => {
    const sent = vi.spyOn(client, "reorder").mockResolvedValue();
    const { list, reorder } = mount(true);

    await reorder(0, -1);
    await reorder(3, 4);
    await reorder(2, 2);

    expect(sent).not.toHaveBeenCalled();
    expect(order(list)).toEqual(ids);
  });

  it("sends the language of the list with a move in the custom order", async () => {
    const sent = vi.spyOn(client, "reorder").mockResolvedValue();
    const list = ref(ids.map((id) => ({ id })));
    const reorder = useReorder("faq", list, vi.fn(), ref(true), {
      read: () => ({ locale: "de", fallback: true }),
    });

    expect(await reorder(3, 0)).toBe(true);
    expect(sent).toHaveBeenCalledWith(
      "faq",
      "d",
      { before: "a" },
      { locale: "de", fallback: true },
    );
  });

  it("asks with the texts it is given before it replaces the custom order", async () => {
    vi.spyOn(client, "reorder").mockResolvedValue();
    const list = ref(ids.map((id) => ({ id })));
    const reorder = useReorder("faq", list, vi.fn(), ref(true), {
      replace: () => ({ title: "Replace level order", text: "Only this level." }),
    });

    const done = reorder(3, 0, { sort: "title" });
    await nextTick();

    expect(pendingConfirm.value).toMatchObject({
      label: "Replace level order",
      question: "Only this level.",
    });
    pendingConfirm.value!.answer(true);
    expect(await done).toBe(true);
  });
});
