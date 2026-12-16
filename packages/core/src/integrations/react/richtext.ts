import {
  type HTMLAttributes,
  type ReactNode,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { richtextRenderer } from "#tenon/richtext-renderer";
import { isObject } from "../../schema/condition.ts";
import type { RichtextProps } from "../../richtext/runtime/render.ts";
import { type PrimitiveProps, renderPrimitive } from "./primitive.ts";

export type { RichtextProps } from "../../richtext/runtime/render.ts";

// React never writes the HTML it hydrates. Its value MUST differ from every rendered one, so a later change is written.
const SERVED = { __html: "<!--served-->" };
const EMPTY = { __html: "" };

/**
 * Renders rich text into an unstyled `as` element (a `div`), or its child with `asChild`, during SSR too.
 *
 * In the browser, the HTML of the server stays until `content` is another value. Only then, or for content the
 * server did not render, the renderer loads. New content is empty until it is there. HTML content needs no renderer.
 */
export function Richtext({
  content,
  extensions,
  as = "div",
  asChild,
  children,
  ...attrs
}: RichtextProps &
  PrimitiveProps &
  Omit<HTMLAttributes<HTMLElement>, "content" | "children" | "dangerouslySetInnerHTML"> & {
    children?: ReactNode;
  }) {
  // A server whose bundler picked the browser build. Streaming renders wait for a thrown promise.
  if (typeof document === "undefined" && !richtextRenderer.current && isObject(content))
    throw richtextRenderer.load();

  const { html, hydrated } = useRichtextHtml(content, extensions);
  const props = { ...attrs, dangerouslySetInnerHTML: html };
  return renderPrimitive(
    as,
    asChild,
    hydrated ? { ...props, suppressHydrationWarning: true } : props,
    undefined,
    children,
  );
}

const subscribe = () => () => {};

function useRichtextHtml(
  content: RichtextProps["content"],
  extensions: RichtextProps["extensions"],
) {
  // React uses the server snapshot on the server and during hydration.
  const hydrating = useSyncExternalStore(
    subscribe,
    () => false,
    () => !richtextRenderer.current,
  );
  const [hydrated] = useState(hydrating);
  const [servedContent] = useState(content);
  const [keepsServed, setKeepsServed] = useState(hydrated);
  if (keepsServed && content !== servedContent) setKeepsServed(false);

  const [render, setRender] = useState(() => richtextRenderer.current);
  const needsRenderer = !render && !keepsServed && isObject(content);
  useEffect(() => {
    if (needsRenderer) void richtextRenderer.load().then((loaded) => setRender(() => loaded));
  }, [needsRenderer]);

  const html = useMemo(() => {
    if (keepsServed) return SERVED;
    if (!isObject(content)) return content ? { __html: content } : EMPTY;
    if (render) return { __html: render(content, extensions) };
    return hydrated ? SERVED : EMPTY;
  }, [content, extensions, render, keepsServed, hydrated]);

  return { html, hydrated };
}
