<script setup lang="ts">
import { ref } from "vue";
import { useI18n } from "vue-i18n";
import { AGENT_TOKEN_DAYS, DAY_IN_SECONDS } from "@core/agent-tokens/types";
import { client, type AgentToken, type NewAgentToken } from "@/shared/api";
import Icon from "@/shared/components/Icon.vue";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
} from "@/shared/components/ui/item";
import { NativeSelect, NativeSelectOption } from "@/shared/components/ui/native-select";
import { Switch } from "@/shared/components/ui/switch";
import { Label } from "@/shared/components/ui/label";
import CopyDialog from "@/shared/components/CopyDialog.vue";
import { useTimeZone } from "@/shared/composables/useTimeZone";
import { useAgentList } from "../composables/useAgentList";
import { formatDate } from "@/shared/utils";

const { t, locale } = useI18n();
const { timeZone } = useTimeZone();
const {
  items: tokens,
  admin,
  everyUser,
  error,
  busy,
  run,
  reload,
} = useAgentList((options) => client.agentTokens.list(options));
const name = ref("");
const days = ref<(typeof AGENT_TOKEN_DAYS)[number]>(90);
const created = ref<NewAgentToken>();
const secretOpen = ref(false);

const create = () =>
  run(async () => {
    created.value = await client.agentTokens.create({
      name: name.value.trim(),
      expiresIn: days.value * DAY_IN_SECONDS,
    });
    secretOpen.value = true;
    name.value = "";
  });

const revoke = (token: AgentToken) => {
  if (!confirm(t("account.agents.revokeConfirm", { name: token.name }))) return;
  run(() => client.agentTokens.revoke(token.id));
};

const date = (iso: string) => formatDate(iso, locale.value, timeZone.value);

function details(token: AgentToken) {
  const expired = Date.parse(token.expiresAt) < Date.now();
  return [
    everyUser.value && (token.user?.email ?? t("account.agents.noUser")),
    token.start && `${token.start}…`,
    t(expired ? "account.agents.expired" : "account.agents.expiresOn", {
      date: date(token.expiresAt),
    }),
    token.lastUsedAt
      ? t("account.agents.lastUsed", { date: date(token.lastUsedAt) })
      : t("account.agents.neverUsed"),
  ]
    .filter(Boolean)
    .join(" · ");
}
</script>

<template>
  <div class="grid gap-3">
    <Label v-if="admin" class="leading-5 font-normal">
      <Switch v-model="everyUser" data-testid="agent-token-all" @update:model-value="reload" />
      {{ t("account.agents.allUsers") }}
    </Label>
    <ItemGroup v-if="tokens.length" class="gap-2">
      <Item
        v-for="token in tokens"
        :key="token.id"
        variant="outline"
        size="sm"
        data-testid="agent-token-row"
      >
        <ItemContent>
          <ItemTitle>{{ token.name }}</ItemTitle>
          <ItemDescription>{{ details(token) }}</ItemDescription>
        </ItemContent>
        <ItemActions>
          <Button
            variant="ghost"
            size="icon-sm"
            :disabled="busy"
            :aria-label="t('account.agents.revoke', { name: token.name })"
            data-testid="agent-token-revoke"
            @click="revoke(token)"
          >
            <Icon name="trash" />
          </Button>
        </ItemActions>
      </Item>
    </ItemGroup>
    <p v-else-if="!busy" class="text-muted-foreground text-sm">{{ t("account.agents.empty") }}</p>
    <form class="flex gap-2" @submit.prevent="create">
      <Input
        v-model="name"
        required
        maxlength="32"
        :placeholder="t('account.agents.name')"
        :aria-label="t('account.agents.name')"
        data-testid="agent-token-name"
      />
      <NativeSelect
        v-model.number="days"
        :aria-label="t('account.agents.expiry')"
        class="shrink-0"
        data-testid="agent-token-expiry"
      >
        <NativeSelectOption v-for="d in AGENT_TOKEN_DAYS" :key="d" :value="d">
          {{ t("account.agents.days", { n: d }) }}
        </NativeSelectOption>
      </NativeSelect>
      <Button
        type="submit"
        variant="outline"
        size="lg"
        :disabled="busy"
        data-testid="agent-token-create"
      >
        <Icon name="plus" />{{ t("account.agents.create") }}
      </Button>
    </form>
    <p v-if="error" role="alert" class="text-destructive text-sm">{{ error }}</p>
    <CopyDialog
      v-if="created"
      v-model:open="secretOpen"
      class="w-full max-w-100"
      :title="t('account.agents.secretTitle', { name: created.name })"
      :value="created.token"
      mono
      test-id="key-secret"
    >
      {{ t("account.agents.secretText") }}
    </CopyDialog>
  </div>
</template>
