import { defineCms } from "tenoncms";
import { posts } from "./cms/collections/posts";
// @tenon-imports

// The collections, the database, media and sign-in. Docs: https://tenoncms.com/docs
export default defineCms({
  // @tenon-options
  collections: { posts },
});
