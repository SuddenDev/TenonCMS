import {
  computed,
  defineComponent,
  getCurrentInstance,
  type PropType,
  ref,
  shallowRef,
  watch,
} from "vue";
import { richtextRenderer } from "#tenon/richtext-renderer";
import { isObject } from "../../schema/condition.ts";
import type { RichtextProps } from "../../richtext/runtime/render.ts";
import { primitiveProps, renderPrimitive } from "./primitive.ts";

export type { RichtextProps } from "../../richtext/runtime/render.ts";

/**
 * Renders reactive rich text into an unstyled `as` element (a `div`), or its child with `asChild`, during SSR too.
 *
 * In the browser, the HTML of the server stays until `content` changes. Only then, or for content the server did not
 * render, the renderer loads. A `Suspense` around a new component waits for it. HTML content needs no renderer.
 */
export const Richtext = defineComponent({
  name: "Richtext",
  inheritAttrs: false,
  props: {
    content: [String, Object] as PropType<RichtextProps["content"]>,
    extensions: Object as PropType<RichtextProps["extensions"]>,
    ...primitiveProps,
  },
  setup(props, { attrs, slots }) {
    const instance = getCurrentInstance() as { vnode: { el: unknown }; suspense?: unknown } | null;
    const renderer = shallowRef(richtextRenderer.current);
    // During hydration, the component already has the element of the server.
    const served = renderer.value
      ? undefined
      : (instance?.vnode.el as Element | null | undefined)?.innerHTML;
    const keepsServed = ref(served !== undefined);

    const load = async () => void (renderer.value = await richtextRenderer.load());
    const needsRenderer = () => !renderer.value && !keepsServed.value && isObject(props.content);

    if (keepsServed.value)
      watch(
        () => props.content,
        () => (keepsServed.value = false),
        { deep: true, once: true },
      );
    watch(needsRenderer, (needed) => void (needed && load()));

    const html = computed<string>((shown = served ?? "") => {
      if (keepsServed.value) return shown;
      if (!isObject(props.content)) return props.content ?? "";
      return renderer.value ? renderer.value(props.content, props.extensions) : shown;
    });
    const render = () =>
      renderPrimitive(props, { ...attrs, innerHTML: html.value }, undefined, slots.default);

    if (!needsRenderer()) return render;
    // A server renders once, and a `Suspense` shows nothing until its content is ready. Both wait for the HTML.
    const waits = typeof document === "undefined" || !!instance?.suspense;
    const loading = load();
    return (waits ? loading.then(() => render) : render) as typeof render;
  },
});
