<script setup lang="ts">
import { computed, defineAsyncComponent, inject, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";
import Icon from "@/shared/components/Icon.vue";
import { useTheme } from "@/shared/composables/useTheme";
import { useAdminLocale } from "@/shared/i18n";
import { localeLabel } from "@/shared/locale";
import { sessionKey } from "@/shared/options";
import { loadAuthStatus } from "@/modules/auth/composables/useAuthStatus";
import { passkeysSupported } from "@/modules/auth/passkey";
import { Avatar, AvatarFallback, AvatarImage } from "@/shared/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";

const { t } = useI18n();
const { user, signOut } = inject(sessionKey)!;
const theme = useTheme();
const settings = ref(false);
const recovery = ref(false);
// The dialog loads when it first opens, then stays mounted, so it can animate when it closes.
const UserSettings = defineAsyncComponent(
  () => import("@/modules/auth/components/UserSettings.vue"),
);
const opened = ref(false);
const route = useRoute();
const router = useRouter();
const { locale, locales } = useAdminLocale();
const themes = [
  { value: "light", label: "nav.light", icon: "sun" },
  { value: "dark", label: "nav.dark", icon: "moon" },
] as const;

// A recovery link lands on `?settings=security`. The query goes, so a reload does not open it again. The settings
// open only when they offer a way to sign in.
watch(
  () => route.query.settings,
  async (tab) => {
    if (tab !== "security") return;
    const status = await loadAuthStatus();
    if (status.password || (status.passkeys && passkeysSupported()))
      recovery.value = settings.value = true;
    void router.replace({ query: { ...route.query, settings: undefined } });
  },
  { immediate: true },
);
watch(settings, (open) => {
  if (open) opened.value = true;
  else recovery.value = false;
});

const initials = computed(() =>
  (user.value?.name || user.value?.email || "?")
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join(""),
);
</script>

<template>
  <DropdownMenu v-if="user">
    <DropdownMenuTrigger class="rounded-lg" :aria-label="user.name">
      <Avatar class="size-7 rounded-lg">
        <AvatarImage v-if="user.image" :src="user.image" :alt="user.name" />
        <AvatarFallback class="rounded-lg text-xs">{{ initials }}</AvatarFallback>
      </Avatar>
    </DropdownMenuTrigger>
    <DropdownMenuContent class="min-w-56 rounded-lg" side="bottom" align="end" :side-offset="4">
      <DropdownMenuLabel class="p-0 font-normal">
        <div class="flex items-center gap-2 px-1 py-1.5 text-left text-sm">
          <Avatar class="h-8 w-8 rounded-lg">
            <AvatarImage v-if="user.image" :src="user.image" :alt="user.name" />
            <AvatarFallback class="rounded-lg">{{ initials }}</AvatarFallback>
          </Avatar>
          <div class="grid flex-1 text-left text-sm leading-tight">
            <span class="truncate font-semibold">{{ user.name }}</span>
            <span class="truncate text-xs">{{ user.email }}</span>
          </div>
        </div>
      </DropdownMenuLabel>
      <DropdownMenuSeparator />
      <DropdownMenuRadioGroup v-model="theme">
        <DropdownMenuRadioItem v-for="mode in themes" :key="mode.value" :value="mode.value">
          <Icon :name="mode.icon" />
          {{ t(mode.label) }}
        </DropdownMenuRadioItem>
      </DropdownMenuRadioGroup>
      <DropdownMenuSub>
        <DropdownMenuSubTrigger>
          <Icon name="languages" />
          {{ t("nav.interfaceLanguage") }}
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent>
          <DropdownMenuRadioGroup v-model="locale">
            <DropdownMenuRadioItem v-for="code in locales" :key="code" :value="code">
              {{ localeLabel(code) }}
            </DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </DropdownMenuSubContent>
      </DropdownMenuSub>
      <DropdownMenuSeparator />
      <DropdownMenuItem @select="settings = true">
        <Icon name="user-cog" />
        {{ t("account.settings") }}
      </DropdownMenuItem>
      <DropdownMenuItem @select="signOut">
        <Icon name="log-out" />
        {{ t("nav.logOut") }}
      </DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
  <UserSettings v-if="user && opened" v-model:open="settings" :recovery="recovery" />
</template>
