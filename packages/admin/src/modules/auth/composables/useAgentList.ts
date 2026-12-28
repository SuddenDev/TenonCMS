import { computed, inject, onMounted, ref, shallowRef } from "vue";
import { sessionKey } from "@/shared/options";
import { errorMessage } from "@/shared/api";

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
  const error = ref("");
  const busy = ref(false);

  async function run(action: () => Promise<unknown>) {
    if (busy.value) return;
    busy.value = true;
    error.value = "";
    try {
      await action();
      items.value = await list({ all: everyUser.value });
    } catch (e) {
      error.value = errorMessage(e);
    } finally {
      busy.value = false;
    }
  }

  const reload = () => run(async () => {});
  onMounted(reload);

  return { items, admin, everyUser, error, busy, run, reload };
}
