<script setup lang="ts">
import { computed, inject, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { client, type ConnectedAgent } from "@/shared/api";
import { sessionKey } from "@/shared/options";
import Icon from "@/shared/components/Icon.vue";
import { Button } from "@/shared/components/ui/button";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
} from "@/shared/components/ui/item";
import { Switch } from "@/shared/components/ui/switch";

const { t, locale } = useI18n();
const { user } = inject(sessionKey)!;
const admin = computed(() => user.value?.role === "admin");
const agents = ref<ConnectedAgent[]>([]);
const everyUser = ref(false);
const error = ref("");
const busy = ref(false);

async function run(action: () => Promise<unknown>) {
  if (busy.value) return;
  busy.value = true;
  error.value = "";
  try {
    await action();
    agents.value = await client.connectedAgents.list({ all: everyUser.value });
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}

const reload = () => run(async () => {});
onMounted(reload);

const label = (agent: ConnectedAgent) => agent.name ?? agent.host;

const revoke = (agent: ConnectedAgent) => {
  if (!confirm(t("account.connectedAgents.revokeConfirm", { name: label(agent) }))) return;
  run(() => client.connectedAgents.revoke(agent.id));
};

function details(agent: ConnectedAgent) {
  const date = new Date(agent.connectedAt).toLocaleDateString(locale.value, {
    dateStyle: "medium",
  });
  return [
    everyUser.value && (agent.user?.email ?? t("account.agents.noUser")),
    agent.host,
    t("account.connectedAgents.connectedOn", { date }),
  ]
    .filter(Boolean)
    .join(" · ");
}
</script>

<template>
  <div class="grid gap-3">
    <label v-if="admin" class="flex items-center gap-2 text-sm">
      <Switch v-model="everyUser" data-testid="connected-agent-all" @update:model-value="reload" />
      {{ t("account.connectedAgents.allUsers") }}
    </label>
    <ItemGroup v-if="agents.length" class="gap-2">
      <Item
        v-for="agent in agents"
        :key="agent.id"
        variant="outline"
        size="sm"
        data-testid="connected-agent-row"
      >
        <ItemContent>
          <ItemTitle>{{ label(agent) }}</ItemTitle>
          <ItemDescription>{{ details(agent) }}</ItemDescription>
        </ItemContent>
        <ItemActions>
          <Button
            variant="ghost"
            size="icon-sm"
            :disabled="busy"
            :aria-label="t('account.connectedAgents.revoke', { name: label(agent) })"
            data-testid="connected-agent-revoke"
            @click="revoke(agent)"
          >
            <Icon name="trash" />
          </Button>
        </ItemActions>
      </Item>
    </ItemGroup>
    <p v-else-if="!busy" class="text-muted-foreground text-sm">
      {{ t("account.connectedAgents.empty") }}
    </p>
    <p v-if="error" role="alert" class="text-destructive text-sm">{{ error }}</p>
  </div>
</template>
