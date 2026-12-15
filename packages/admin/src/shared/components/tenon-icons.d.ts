/** Icon groups from `scripts/icon-groups.mjs`. */
declare module "virtual:tenon-icons" {
  export type IconData = { name: string; size: number; node: import("@lucide/vue").IconNode };
  /** `admin` has the icons the admin uses, and a letter the other icons that start with it. */
  export const groups: Record<string, () => Promise<{ default: Map<string, IconData> }>>;
}
