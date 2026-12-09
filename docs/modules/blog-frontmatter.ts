import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { defineNuxtModule } from "nuxt/kit";

const REQUIRED_FIELDS = ["title", "description", "date", "category", "image", "authors"];

/**
 * Stops the build when a blog post misses a required frontmatter field.
 * Nuxt Content only logs a file that fails in its parse hooks and then leaves it out, so this module reads the files itself.
 * It checks that a field has a value, not the type of the value.
 */
export default defineNuxtModule({
  meta: { name: "blog-frontmatter" },
  setup(_options, nuxt) {
    const folder = join(nuxt.options.rootDir, "content/blog");
    const problems = readdirSync(folder)
      .filter((name) => name.endsWith(".md"))
      .flatMap((name) => findMissingFields(readFileSync(join(folder, name), "utf8"), name));

    if (problems.length) {
      throw new Error(`Blog posts with missing frontmatter:\n${problems.join("\n")}`);
    }
  },
});

/** @returns One line per missing field, like `content/blog/post.md: image`. */
function findMissingFields(source: string, name: string): string[] {
  const frontmatter = source.match(/^---\n([\s\S]*?)\n---/)?.[1] ?? "";

  return REQUIRED_FIELDS.filter((field) => !hasValue(frontmatter, field)).map(
    (field) => `content/blog/${name}: ${field}`,
  );
}

/** A field has a value on its own line, or as a list or an object on the lines below it. */
function hasValue(frontmatter: string, field: string): boolean {
  return new RegExp(`^${field}:[ \\t]*(\\S|\\n[ \\t]+\\S)`, "m").test(frontmatter);
}
