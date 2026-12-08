<script setup lang="ts">
import type { BadgeProps, ContentNavigationLink } from "#ui/types";

// The header menu passes one section. Without a prop the sidebar shows the current section.
const props = defineProps<{ navigation?: ContentNavigationLink[] }>();

const { sidebarNavigation } = useSubNavigation();
const route = useRoute();

const contentNavVariants = useUIConfig("contentNavigation");

const BADGE_DAYS = 30;

// The server renders with the build time. The same value hydrates the page, then the browser's time
// takes over, so a badge ends without a new build.
const now = useState("docs-badge-now", () => Date.now());
onMounted(() => (now.value = Date.now()));

// Section headings stay open. Folders below them, like Fields, start closed unless they hold the current page.
// A section without folders, like CLI, lists its pages at the top level. Those MUST stay links.
const navigation = computed<ContentNavigationLink[] | undefined>(() =>
  (props.navigation ?? sidebarNavigation.value)?.map((section) =>
    section.children?.length
      ? { ...section, disabled: true, children: section.children.map(markLink) }
      : markBadge(section),
  ),
);

function markLink(link: ContentNavigationLink): ContentNavigationLink {
  if (!link.children?.length) return markBadge(link);

  const children = link.children.map(markLink);
  const badge = children.find((child) => child.badge)?.badge;
  return {
    ...link,
    // `active: false` gives the folder the muted and hover styles of a page link.
    active: false,
    defaultOpen: holdsPath(link, route.path),
    ui: { trigger: "cursor-pointer font-normal", content: "ps-4", linkTrailing: "inline-flex" },
    // A closed folder shows the badge of its first page that has one. An open folder shows the page.
    badge: badge && { ...toBadge(badge), class: "group-data-[state=open]:hidden" },
    children,
  };
}

/**
 * Keeps the `badge` of a page for 30 days after `since`, both from `navigation` in its frontmatter.
 * A badge without `since` stays. A `since` that is no date hides the badge, so a typo shows at once.
 */
function markBadge(link: ContentNavigationLink): ContentNavigationLink {
  if (!link.badge) return link;

  const age = now.value - new Date(String(link.since)).getTime();
  const isCurrent = link.since === undefined || age < BADGE_DAYS * 24 * 60 * 60 * 1000;
  if (!isCurrent) return { ...link, badge: undefined };

  return { ...link, ui: { linkTrailing: "inline-flex" } };
}

function toBadge(badge: NonNullable<ContentNavigationLink["badge"]>): BadgeProps {
  return typeof badge === "object" ? badge : { label: badge };
}

function holdsPath(link: ContentNavigationLink, path: string): boolean {
  return link.path === path || !!link.children?.some((child) => holdsPath(child, path));
}
</script>

<template>
  <!-- Only folders show a caret. -->
  <UContentNavigation
    :highlight="contentNavVariants.highlight ?? true"
    :highlight-color="contentNavVariants.highlightColor"
    :variant="contentNavVariants.variant ?? 'link'"
    :color="contentNavVariants.color"
    :navigation="navigation"
    :ui="{
      linkTrailing: 'hidden',
      linkTrailingIcon: 'size-3.5 pr-12 group-data-[state=open]:rotate-90',
    }"
    trailing-icon="i-lucide-chevron-right"
  />
</template>
