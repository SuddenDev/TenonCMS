<script setup lang="ts">
import { useI18n } from "vue-i18n";
import { client, type ConnectedAgent } from "@/shared/api";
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
import { Label } from "@/shared/components/ui/label";
import { useTimeZone } from "@/shared/composables/useTimeZone";
import { useAgentList } from "../composables/useAgentList";
import { formatDate } from "@/shared/utils";

const { t, locale } = useI18n();
const { timeZone } = useTimeZone();
const {
  items: agents,
  admin,
  everyUser,
  error,
  busy,
  run,
  reload,
} = useAgentList((options) => client.connectedAgents.list(options));

const label = (agent: ConnectedAgent) => agent.name ?? agent.host;

const revoke = (agent: ConnectedAgent) => {
  if (!confirm(t("account.connectedAgents.revokeConfirm", { name: label(agent) }))) return;
  run(() => client.connectedAgents.revoke(agent.id));
};

function details(agent: ConnectedAgent) {
  const date = formatDate(agent.connectedAt, locale.value, timeZone.value);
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
    <Label v-if="admin" class="leading-5 font-normal">
      <Switch v-model="everyUser" data-testid="connected-agent-all" @update:model-value="reload" />
      {{ t("account.connectedAgents.allUsers") }}
    </Label>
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
