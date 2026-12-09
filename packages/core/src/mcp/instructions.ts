/** What every agent reads in the handshake. The CLI bridge sends the same text. */
export const MCP_INSTRUCTIONS = `This is a Tenon CMS site. Its content is documents in collections, and globals.

- Call get_schema first, and again after the schema changed. It lists the collections, globals, fields, blocks and locales, and what you may do.
- A block item is an object with "blockType" and the fields of that block. Keep the "id" of an item you read.
- A rich text value is a Tiptap document: {"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Hello"}]}]}. Use only the features the field allows.
- A rich text field without "allowed" in get_schema takes at least heading (attrs.level 1-6), bold, italic, link, bulletList, orderedList (listItem holds paragraphs) and blockquote.
- A link field holds {"href":"https://example.com"} or {"reference":{"collection":"pages","id":"<id>"}}. A rich text link is a mark with either one as attrs: {"type":"link","attrs":{"href":"https://example.com"}}. A link to a document MAY add "suffix" with a query or an anchor, like "#team". A URL keeps its anchor in "href".
- A relation, image or file field holds the id of its target. Upload a file first, then use its id.
- To upload a file the user attached in the chat, or a file with a public https URL, call upload_from_url. The site fetches the file, so you need no shell.
- To upload a file from disk, call upload_media when you have it and the file is in the project folder. Else call create_upload, send each part with curl -i -T and keep its ETag, then call complete_upload with the ETags. If curl cannot resolve or reach the site, your shell has no network: call upload_from_url instead.
- If you cannot upload a file at all, ask the user to add it to the media library in the admin, then find it with find_documents on "media".
- The address of a document's page is the site's address and the "permalink" a write or a read returns. Never make up an address. null means the document has no page.
- Writes publish at once. Pass draft: true to save a draft for review, and draft: true to read it back.
- update_document and set_global replace each top-level field you send as a whole and keep the others. A group, a list and a block array count as one field: read the document, change the value and send all of it.
- A failed write returns one message per field path, like "sections.2.text". Fix the data and call again. A field that get_schema does not list is dropped without an error.
- To write many documents, send the calls together in one turn instead of one call per turn.
- Never write a seed script or other code to add content. Call these tools.`;
