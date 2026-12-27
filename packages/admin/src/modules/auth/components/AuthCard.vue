<script setup lang="ts">
import { useI18n } from "vue-i18n";
import { useBrand } from "@/shared/composables/useBrand";
import Themed from "@/shared/components/Themed.vue";
import Icon from "@/shared/components/Icon.vue";
import { adminLocaleNames, useAdminLocale } from "@/shared/i18n";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";
import { Button } from "@/shared/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";

defineProps<{
  title: string;
  description?: string;
  /** Shows the title and description. Otherwise only screen readers get them. */
  heading?: boolean;
}>();
const { name, loginLogo, icon } = useBrand();
const { locale, locales } = useAdminLocale();
const { t } = useI18n();
</script>

<template>
  <main class="flex min-h-svh w-full flex-col items-center justify-center gap-4 p-6 md:p-10">
    <div class="mb-2 flex items-center gap-2 px-6">
      <Themed
        :src="loginLogo ?? icon"
        :alt="name"
        full
        class="max-w-48 object-contain"
        :class="loginLogo || icon ? 'h-8' : 'h-6'"
      />
      <span v-if="!loginLogo && icon" class="font-medium">{{ name }}</span>
    </div>
    <Card class="w-full max-w-sm gap-6 py-5">
      <CardHeader class="px-5" :class="!heading && 'sr-only'">
        <CardTitle class="text-lg">{{ title }}</CardTitle>
        <CardDescription v-if="description">{{ description }}</CardDescription>
      </CardHeader>
      <CardContent class="px-5">
        <slot></slot>
      </CardContent>
    </Card>
    <div class="flex w-full max-w-sm items-center justify-between gap-2">
      <Button variant="ghost" size="sm" class="text-muted-foreground" as-child>
        <a href="/"><Icon name="arrow-left" />{{ t("auth.backToSite") }}</a>
      </Button>
      <DropdownMenu v-if="locales.length">
        <DropdownMenuTrigger as-child>
          <Button
            variant="ghost"
            size="sm"
            class="text-muted-foreground"
            :aria-label="t('nav.language')"
          >
            <Icon name="languages" />{{ adminLocaleNames[locale] }}<Icon name="chevron-down" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuRadioGroup v-model="locale">
            <DropdownMenuRadioItem v-for="code in locales" :key="code" :value="code">
              {{ adminLocaleNames[code] }}
            </DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  </main>
</template>
