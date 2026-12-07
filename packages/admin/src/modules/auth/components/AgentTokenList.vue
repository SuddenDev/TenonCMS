<script setup lang="ts">
import { computed, inject, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { AGENT_TOKEN_DAYS } from "../../../../../core/src/agent-tokens/types";
import { client, type AgentToken, type NewAgentToken } from "@/shared/api";
import { sessionKey } from "@/shared/options";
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
import KeyDialog from "@/modules/api-keys/components/KeyDialog.vue";

const { t, locale } = useI18n();
const { user } = inject(sessionKey)!;
const admin = computed(() => user.value?.role === "admin");
const tokens = ref<AgentToken[]>([]);
const everyUser = ref(false);
const name = ref("");
const days = ref<(typeof AGENT_TOKEN_DAYS)[number]>(90);
const created = ref<NewAgentToken>();
const secretOpen = ref(false);
const error = ref("");
const busy = ref(false);

async function run(action: () => Promise<unknown>) {
  if (busy.value) return;
  busy.value = true;
  error.value = "";
  try {
    await action();
    tokens.value = await client.agentTokens.list({ all: everyUser.value });
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}

const reload = () => run(async () => {});
onMounted(reload);

const create = () =>
  run(async () => {
    created.value = await client.agentTokens.create({
      name: name.value.trim(),
      expiresIn: days.value * 86_400,
    });
    secretOpen.value = true;
    name.value = "";
  });

const revoke = (token: AgentToken) => {
  if (!confirm(t("account.agents.revokeConfirm", { name: token.name }))) return;
  run(() => client.agentTokens.revoke(token.id));
};

const date = (iso: string) =>
  new Date(iso).toLocaleDateString(locale.value, { dateStyle: "medium" });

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
    <label v-if="admin" class="flex items-center gap-2 text-sm">
      <Switch v-model="everyUser" data-testid="agent-token-all" @update:model-value="reload" />
      {{ t("account.agents.allUsers") }}
    </label>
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
    <KeyDialog
      v-if="created"
      v-model:open="secretOpen"
      :name="created.name"
      :secret="created.token"
      :title="t('account.agents.secretTitle', { name: created.name })"
      :text="t('account.agents.secretText')"
    />
  </div>
</template>
