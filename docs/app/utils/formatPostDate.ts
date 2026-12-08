/** Formats the date of a blog post like "Dec 6, 2026", the same in every time zone. */
export function formatPostDate(date: string): string {
  return new Date(date).toLocaleDateString("en", { dateStyle: "medium", timeZone: "UTC" });
}
