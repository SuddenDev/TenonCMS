import { onBeforeRouteLeave, onBeforeRouteUpdate, type RouteLocationNormalized } from "vue-router";

/**
 * Asks before a navigation closes a pane whose form has an edit that is not saved.
 * @param stays Whether the pane shows the same entry at `to`. It is asked only while the route record stays.
 * @param leave The form's answer, `false` to stay on the route. `undefined` while no form shows.
 */
export function useUnsavedGuard(
  stays: (to: RouteLocationNormalized) => boolean,
  leave: () => Promise<boolean> | undefined,
) {
  const guard = async (to: RouteLocationNormalized, from: RouteLocationNormalized) =>
    (to.matched.at(-1) === from.matched.at(-1) && stays(to)) || ((await leave()) ?? true);
  onBeforeRouteUpdate(guard);
  onBeforeRouteLeave(guard);
}
