/**
 * Recommended lengths in characters. Google cuts titles at about 600px (about 60 characters) and descriptions at about
 * 160 characters on desktop and 120 on mobile.
 */
export const SEO_LENGTHS = {
  title: { min: 30, max: 60 },
  description: { min: 120, max: 160 },
} as const;

type Limits = { min: number; max: number };

export type LengthHint = {
  status: "missing" | "short" | "almost" | "good" | "long";
  /** Fill of the bar, 0 to 1. Below `min` it is the share of `min`, within the range the share of the range. */
  progress: number;
  /** What `n` counts: characters still missing, still free, or over `max`. */
  rest: "toGo" | "leftOver" | "tooMany";
  n: number;
};

/** Rates the length of a text against recommended limits. */
export function lengthHint(text: string, { min, max }: Limits): LengthHint {
  const length = text.length;
  if (length > max) return { status: "long", progress: 1, rest: "tooMany", n: length - max };
  if (length >= min)
    return {
      status: "good",
      progress: (length - min) / (max - min),
      rest: "leftOver",
      n: max - length,
    };

  const share = length / min;
  const started = share > 0.9 ? "almost" : "short";
  const status = length === 0 ? "missing" : started;
  return { status, progress: share, rest: "toGo", n: min - length };
}

const fits = (text: string | undefined, limits: Limits) =>
  !!text && lengthHint(text, limits).status === "good";

/** How many of the three checks pass: title length, description length and an image. */
export function passingChecks(meta: { title?: string; description?: string; image: boolean }) {
  return [
    fits(meta.title, SEO_LENGTHS.title),
    fits(meta.description, SEO_LENGTHS.description),
    meta.image,
  ].filter(Boolean).length;
}
