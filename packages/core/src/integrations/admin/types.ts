/** Options of the Astro and Nuxt adapters. */
export type AdapterOptions = {
  /** File that exports the `cms` instance, relative to the project root. Defaults to `./tenon.config.ts`. */
  entry?: string;
  /**
   * Serves `/sitemap.xml` from the CMS. Defaults to `true`. The adapter skips it when the host serves the path itself
   * (a file in `public/` or its own route).
   */
  sitemap?: boolean;
  /** Serves `/robots.txt` from the CMS. Defaults to `true`, and skipped like `sitemap`. */
  robots?: boolean;
  /** Serves `/llms.txt` from the CMS. Defaults to `true`, and skipped like `sitemap`. */
  llms?: boolean;
  /**
   * Runs the due jobs every minute. Nuxt schedules a Nitro task, Astro starts an interval on Node. Defaults to
   * `true`. `false` leaves the clock to the host, e.g. on Vercel Hobby, which allows a cron job once a day.
   */
  jobs?: boolean;
};
