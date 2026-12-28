<script setup lang="ts">
import { useHead } from "@unhead/vue";
import { computed, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";
import { client, CmsError, errorMessage } from "@/shared/api";
import { Button } from "@/shared/components/ui/button";
import AuthCard from "../components/AuthCard.vue";

const route = useRoute();
const router = useRouter();
const { t } = useI18n();
// better-auth signed the query. The answer sends it back, so the page never builds one of its own.
const query = route.fullPath.split("#")[0]!.split("?")[1] ?? "";
const clientId = typeof route.query.client_id === "string" ? route.query.client_id : "";
const redirect = typeof route.query.redirect_uri === "string" ? route.query.redirect_uri : "";
const state = ref<"loading" | "ready" | "approved" | "denied" | "invalid" | "forbidden">("loading");
const name = ref("");
const user = ref({ email: "", role: "" });
const busy = ref(false);
const error = ref("");

useHead({ title: () => t("auth.consent.title") });

const host = (url: string) => (URL.canParse(url) ? new URL(url).host : "");
const clientHost = host(clientId);
const redirectUrl = URL.canParse(redirect) ? new URL(redirect) : undefined;
const redirectHost = redirectUrl?.host ?? "";
// An agent on this computer gets the answer on a loopback address. Any local program can ask this way.
const local = ["localhost", "127.0.0.1", "[::1]"].includes(redirectUrl?.hostname ?? "");

// Signs in first and comes back with the same query.
onMounted(async () => {
  try {
    const session = await client.getSession();
    if (!session) {
      await router.replace({ path: "/login", query: { redirect: route.fullPath } });
      return;
    }
    user.value = { email: session.user.email, role: session.user.role ?? "" };
    if (!clientHost || !redirectHost) throw new Error("incomplete request");
    // `/schema` has `mcp` only for a user whose role MAY use the agent tools.
    if (!(await client.getSchema()).mcp) {
      state.value = "forbidden";
      return;
    }
    name.value = (await client.oauth.client(clientId)).client_name ?? clientHost;
    state.value = "ready";
  } catch {
    state.value = "invalid";
  }
});

async function answer(accept: boolean) {
  if (busy.value) return;
  busy.value = true;
  error.value = "";
  try {
    const { url } = await client.oauth.answer(accept, query);
    state.value = accept ? "approved" : "denied";
    window.location.assign(url);
  } catch (e) {
    const body = e instanceof CmsError ? (e.body as { error_description?: string }) : undefined;
    error.value = body?.error_description ?? errorMessage(e);
  } finally {
    busy.value = false;
  }
}

const description = computed(() =>
  state.value === "ready"
    ? t("auth.consent.description", { name: name.value, email: user.value.email })
    : "",
);
</script>

<template>
  <AuthCard :title="t('auth.consent.title')" :description="description" :heading="true">
    <p
      v-if="state === 'invalid'"
      role="alert"
      class="text-destructive text-sm"
      data-testid="consent-invalid"
    >
      {{ t("auth.consent.invalid") }}
    </p>
    <p
      v-else-if="state === 'forbidden'"
      role="alert"
      class="text-destructive text-sm"
      data-testid="consent-forbidden"
    >
      {{ t("auth.consent.forbidden", { role: user.role }) }}
    </p>
    <p v-else-if="state === 'approved'" role="status" class="text-sm">
      {{ t("auth.consent.approved") }}
    </p>
    <p v-else-if="state === 'denied'" role="status" class="text-sm">
      {{ t("auth.consent.denied") }}
    </p>
    <div v-else-if="state === 'ready'" class="flex flex-col gap-3" :aria-busy="busy">
      <p class="text-muted-foreground text-sm">
        {{ t("auth.consent.access", { role: user.role }) }}
      </p>
      <dl class="bg-muted grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-md p-3 text-sm">
        <dt class="text-muted-foreground">{{ t("auth.consent.client") }}</dt>
        <dd class="break-all" data-testid="consent-client">{{ name }} ({{ clientHost }})</dd>
        <dt class="text-muted-foreground">{{ t("auth.consent.redirect") }}</dt>
        <dd class="break-all" data-testid="consent-redirect">{{ redirectHost }}</dd>
      </dl>
      <p v-if="local" role="note" class="text-sm" data-testid="consent-warning">
        {{ t("auth.consent.local") }}
      </p>
      <p v-if="error" role="alert" class="text-destructive text-sm" data-testid="consent-error">
        {{ error }}
      </p>
      <Button size="lg" :disabled="busy" data-testid="consent-approve" @click="answer(true)">
        {{ t(busy ? "auth.pleaseWait" : "auth.consent.approve") }}
      </Button>
      <Button
        variant="outline"
        size="lg"
        :disabled="busy"
        data-testid="consent-deny"
        @click="answer(false)"
      >
        {{ t("auth.consent.deny") }}
      </Button>
    </div>
  </AuthCard>
</template>
