import { shallowRef } from "vue";
import { CmsError } from "./api";
import type { DeleteOptions, LinkedReference } from "../../../core/src/errors";

export class DeletionCancelled extends Error {}
export const linkedDeletion = shallowRef<{
  references: LinkedReference[];
  finish(confirmed: boolean): void;
}>();

/** Retries only the server's explicit linked-content warning after the editor confirms. */
export async function withLinkedDeletion<T>(
  action: (options: DeleteOptions) => Promise<T>,
): Promise<T> {
  try {
    return await action({});
  } catch (error) {
    if (
      !(error instanceof CmsError) ||
      error.status !== 409 ||
      error.body?.code !== "LINKED_CONTENT"
    )
      throw error;

    if (!(await confirmLinkedDeletion(error.body.references))) throw new DeletionCancelled();
    return action({ allowBrokenLinks: true });
  }
}

/**
 * Lists `references`, the links a delete would break, and waits for the editor. A question that is still open is
 * answered with no.
 * @returns Whether the editor confirmed.
 */
export function confirmLinkedDeletion(references: LinkedReference[]): Promise<boolean> {
  linkedDeletion.value?.finish(false);
  return new Promise((resolve) => {
    linkedDeletion.value = {
      references,
      finish: (value) => {
        linkedDeletion.value = undefined;
        resolve(value);
      },
    };
  });
}
