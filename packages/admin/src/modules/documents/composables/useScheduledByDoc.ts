import { ref } from "vue";
import type { Job } from "../../../../../core/src/jobs/types";
import type { Collection } from "../../../../../core/src/schema";
import { can } from "@/shared/access";
import { listScheduledByDoc } from "@/modules/jobs/jobs";

/**
 * The queued publishes and unpublishes of a collection by document id, read in one request for a whole list.
 * `refresh()` reads them when the collection has `schedule` and the user MAY update it. A newer refresh wins.
 */
export function useScheduledByDoc(name: string, collection: () => Collection | undefined) {
  const scheduled = ref(new Map<string, Job[]>());
  let refreshes = 0;

  function refresh() {
    const entry = collection();
    if (!entry?.schedule || !can(entry, "update")) return;
    const at = ++refreshes;
    listScheduledByDoc(name)
      .then((byDoc) => {
        if (at === refreshes) scheduled.value = byDoc;
      })
      .catch(() => {});
  }

  return { scheduled, refresh };
}
