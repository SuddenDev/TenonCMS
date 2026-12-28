/** The `tenoncms` version the admin was built with. */
declare const __TENON_VERSION__: string;
/** The short git commit the admin was built from. Empty outside a git checkout. */
declare const __TENON_COMMIT__: string;

/** Icon groups from `scripts/icon-groups.mjs`. */
declare module "virtual:tenon-icons" {
  export type IconData = { name: string; size: number; node: import("@lucide/vue").IconNode };
  /** `admin` has the icons the admin uses, and a letter the other icons that start with it. */
  export const groups: Record<string, () => Promise<{ default: Map<string, IconData> }>>;
}
