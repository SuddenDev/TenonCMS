import { computed, inject, onMounted, ref, shallowRef } from "vue";
import { sessionKey } from "@/shared/options";
import { useBusy } from "@/shared/composables/useBusy";

/**
 * The rows of an agent list, whether an admin sees every user's rows, and the error of the last action. Loads the
 * list on mount. One action runs at a time: `run()` ignores a call while another runs, and reloads the list after
 * each action.
 */
export function useAgentList<T>(list: (options: { all: boolean }) => Promise<T[]>) {
  const { user } = inject(sessionKey)!;
  const admin = computed(() => user.value?.role === "admin");
  const items = shallowRef<T[]>([]);
  const everyUser = ref(false);
  const { busy, error, run: runOne } = useBusy();

  const run = (action: () => Promise<unknown>) =>
    runOne(async () => {
      await action();
      items.value = await list({ all: everyUser.value });
    });

  const reload = () => run(async () => {});
  onMounted(reload);

  return { items, admin, everyUser, error, busy, run, reload };
}
