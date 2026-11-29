# Block types docs draft

A rough cut for the website docs. Move it into the docs on `main`, then delete this file. The repository's own guide already has the final text: [Components → Blocks](./guide/components.md#blocks) and [Reading → Browser client](./guide/reading.md#browser-client).

## What changed

- `BlockOf<"hero">` finds a block by its name in the registered CMS. Before, it only took a `blocks` value: `BlockOf<Page["content"], "hero">`. That form stays.
- `BlockProps<"hero">` types the `block` and `edit` props of a block component. It comes from `tenoncms/client`, `tenoncms/react` and `tenoncms/astro/components`. `BlockProps<{ title: string }>` still takes the block's type itself.
- The `website` starter has no `blocks/types.ts` anymore. Its block components import the types from tenoncms.

## Where it goes

1. **Components → Blocks**: the component examples, one per framework, and the rules below.
2. **Reading → Browser client**, next to `DocumentOf` and `BlockOf`: one paragraph on the name form, with a link to Components.
3. **Release notes**: the first two points of "What changed".

## Examples

React (TanStack Start):

```tsx
import type { BlockProps } from "tenoncms/react";

export function Hero({ block, edit }: BlockProps<"hero">) {
  return <h1 data-cms={edit("title")}>{block.title}</h1>;
}
```

Astro:

```astro
---
import type { BlockProps } from "tenoncms/astro/components";

type Props = BlockProps<"hero">;
const { block, edit } = Astro.props;
---

<h1 data-cms={edit("title")}>{block.title}</h1>
```

Vue (Nuxt). Vue blocks get only `block`; `useBlockEdit()` gives `edit`:

```vue
<script setup lang="ts">
import type { BlockOf } from "tenoncms/client";

const props = defineProps<{ block: BlockOf<"hero"> }>();
const edit = useBlockEdit(props.block);
</script>

<template>
  <h1 :data-cms="edit('title')">{{ block.title }}</h1>
</template>
```

## Rules

- The name MUST be a block of some `blocks` field: in a collection or a global, also inside a group, an array or another block. A typo is a type error.
- The block reads like a document's field with default options. For a read with `select` or its own `populate`, type it from that read: `BlockOf<DocumentOf<"pages", typeof options>["content"], "hero">`.
- Blocks of different fields with the same name give the union of their types. A shared block from `defineCms({ blocks })` is the same type everywhere.
- It needs the registered CMS type. The Astro and Nuxt adapters register it; elsewhere, load `tenoncms/register` (see Reading → Browser client). Without it, any name gives a loose item.

## Not covered yet

- `<Blocks components={…}>` does not check its keys against the block names. A misspelled key renders nothing and gives no type error.
