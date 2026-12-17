declare module "#tenon/admin-html" {
  /** The standalone admin page as an HTML string. The Nuxt module and `tenoncms/vite` generate it. */
  const html: string;
  export default html;
}

declare module "#tenon/page-cache" {
  /** The id of the build, for the Nuxt module's page cache. */
  export const build: string;
}

declare module "*?bytes" {
  /** The file's bytes, inlined in the server bundle by `bytesImports()`. */
  const bytes: Uint8Array<ArrayBuffer>;
  export default bytes;
}
