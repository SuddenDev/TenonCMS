<script setup lang="ts">
import { computed, onScopeDispose, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import Icon from "@/shared/components/Icon.vue";
import { Button } from "@/shared/components/ui/button";
import { Separator } from "@/shared/components/ui/separator";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "@/shared/components/ui/sheet";
import { useAction } from "@/shared/composables/useAction";
import { useBrand } from "@/shared/composables/useBrand";
import ContentMenu from "@/shell/components/ContentMenu.vue";
import type { Tool } from "@/shell/composables/useMenu";

// The menu of small screens: the tools of the top bar, the content menu and the link to the site.
const props = defineProps<{ tools: Tool[] }>();
const { t } = useI18n();
const { name } = useBrand();
const { run, isRunning } = useAction();

// Small screens have no room for the visual editor.
const menuTools = computed(() => props.tools.filter((tool) => tool.to !== "/presentation"));
// The menu closes on every navigation, also a link to the page that is already open.
const menuOpen = ref(false);
onScopeDispose(useRouter().afterEach(() => (menuOpen.value = false)));
</script>

<template>
  <Sheet v-model:open="menuOpen">
    <SheetTrigger as-child>
      <Button variant="ghost" size="icon-sm" class="sm:hidden" :aria-label="t('nav.menu')">
        <Icon name="menu" />
      </Button>
    </SheetTrigger>
    <SheetContent side="left" class="gap-1 overflow-y-auto p-3">
      <SheetTitle class="px-2 py-1.5">{{ name }}</SheetTitle>
      <SheetClose v-for="tool in menuTools" :key="tool.action ?? tool.href ?? tool.to" as-child>
        <Button v-if="tool.href" as-child variant="ghost" class="justify-start gap-2">
          <a :href="tool.href" target="_blank" rel="noopener noreferrer">
            <Icon :name="tool.icon" />{{ tool.label }}
          </a>
        </Button>
        <Button
          v-else-if="tool.action"
          variant="ghost"
          class="justify-start gap-2"
          :disabled="isRunning(tool.action)"
          @click="run(tool.action, tool.label, tool.confirm)"
        >
          <Icon :name="tool.icon" />{{ tool.label }}
        </Button>
        <Button
          v-else
          as-child
          :variant="tool.active ? 'secondary' : 'ghost'"
          class="justify-start gap-2"
        >
          <RouterLink :to="tool.to"><Icon :name="tool.icon" />{{ tool.label }}</RouterLink>
        </Button>
      </SheetClose>
      <Separator class="my-2" />
      <ContentMenu class="p-0" />
      <Separator class="my-2" />
      <Button as-child variant="ghost" class="justify-start gap-2">
        <a href="/" rel="noopener noreferrer"><Icon name="globe" />{{ t("nav.goToSite") }}</a>
      </Button>
    </SheetContent>
  </Sheet>
</template>
