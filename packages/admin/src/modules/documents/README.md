# Documents

The admin views of a collection: the pane list, the table, the document editor and its breadcrumb. Requests use the [shared client](../../shared/api.ts). Validation, access and persistence belong to core; this module owns browser state and presentation.

## Follow a list

`views/CollectionList.vue` → `views/CollectionPaneList.vue` or `views/CollectionTable.vue` → `views/CollectionDocument.vue`

`CollectionList.vue` picks the layout. A collection with `view: "table"` in `/schema` gets the table when the screen is at least `sm` wide (`useMediaQuery`). Otherwise it gets the pane list, which is the only layout on a phone. It provides `tableBackKey`: the table route with the current query, without `ref`. `DocPane.vue` reads it for the breadcrumb (`DocCrumbs.vue`) and keeps the query when it replaces the route after a first save or a duplicate. `useKeptPane()` keeps the open document mounted while the route changes inside the same collection.

The pane list loads 50 documents at a time. The next 50 load while the skeleton row at the end of the list is in view (`useElementVisibility()`), until a chunk comes back short. A reload after a save loads as many rows as are on show. Its filters, search and sort are local state; `buildWhere()` (`table/query.ts`) turns the filters and the title search into `where`, so the server applies them. The title search needs a text title field, the name sort a sortable one. Both lists read the active language with fallback (`useListLocale()`) and load the scheduled jobs of all rows in one request (`useScheduledByDoc()`). The detailed layout lists the table's columns under each title, each with its label, and a dash for an empty value. A long value wraps to a second line and is cut after it. It leaves out the title, the status and what does not fit a line: images, textareas and `other` columns. Its rows grow with the list and align to the top. The layout is stored per collection in `localStorage` (`tenon-pane-layout:<name>`). A collection's `thumbnailField` is populated and its first image fills the square of each row.

## Follow a table load

`views/CollectionTable.vue` → `useTableState()` (`table/url-state.ts`) → `table/query.ts` → `useTableRows()` → `client.find()` and `client.count()`

The route query is the state: `sort`, `q`, `page` and repeated `f=key:op:value` filters. `useTableState()` holds it. `readState()` drops what the columns cannot do, `writeState()` keeps foreign keys such as `ref`. `buildQuery()` maps the state to `where`, `sort`, `limit` and `offset`. The title search uses `contains`, a day filter becomes a range in the browser's time zone and the Status column maps to `publishedAt` and, for unpublished changes, `hasDraft`. The default sort is `-updatedAt`. `useTableRows()` loads the page and the count. A newer request wins, and an empty last page moves to the last page with rows. `useTableColumns()` holds the visible columns, in order, per collection in `localStorage` (`tenon-table-columns:<name>`), for the table and the pane list. `columns.ts` lists the columns that fit a cell and starts from the collection's `columns`. `DataTable.vue` moves a column by drag and drop or with Alt and an arrow key and emits the new order. The page size is stored for all tables (`tenon-table-page-size`, `usePageSize()`).

`TableFilterForm.vue` holds the condition of one filter. The filter menu shows it after a column is picked, and a chip shows it filled with its filter; `putFilter()` (`table/filters.ts`) puts the result in place of the edited one. `useChoices()` lists the fixed values (yes and no, the status, select options), searches a relation's collection on the server by its title (50 at a time) and names values for chips. It reads a related document that no search found once, by id.

## Move a document

An `orderable` collection lists the last edited first until it has a custom order, then in its custom order: `useHasCustomOrder()` counts the placed documents (`where: { custom: { ne: null } }`), and `defaultSort()` (`table/query.ts`) gives the order without a sort. Both lists wait for that answer before they load. The display menu offers the custom order as "Custom order", and `readState()` keeps `sort=custom` only for an orderable collection. While a list shows the custom order first to last, each row the editor MAY update (`can(collection, "update", row)`) moves: `movable` of `DataTable.vue`, `canMove()` in the pane list. In another order, every row moves when the `update` rule allows every document (`canAll()`): the move sends the order on screen as `sort`, the server makes it the custom order, and the list switches to the custom order. When a custom order exists already, `useReorder()` asks first (`askConfirm()`), because the move replaces it. Such a row carries `data-drag-handle`, so the whole row or card is the drag handle. Filters and search stay on.

[`useSortableRows()`](../../shared/composables/useSortableRows.ts) runs SortableJS (`useSortable()` of `@vueuse/integrations`) on the rows' parent: the tbody, or the wrapper of the pane items. A drag starts only inside `[data-drag-handle]`, on a touch screen after a 300 ms press so a swipe still scrolls, and the other rows slide aside (150 ms, none with reduced motion). A click without a drag still opens the document. On drop it puts the row back in the DOM and reports the old and the new index, so Vue moves it. Alt with the up or down arrow key moves the row by one while it or a control in it has the focus, and the focus stays where it was. `useReorder()` moves the document in the loaded list at once (`moveItem()`), then calls `client.reorder()` with `placementOf()`: after the row it passes going down, before it going up. A refused move shows the error and loads the list again. A row moves within the loaded page or chunk.

Bulk publish, unpublish and delete (`useBulkActions()`) send one request to `POST /collections/:name/bulk`. The server changes each document on its own. Documents that others link to come back as `LINKED_CONTENT` failures: `confirmLinkedDeletion()` lists all their links once, and on yes they go again with `allowBrokenLinks`. Row delete takes the same path.

## Export CSV

`TableExportSheet.vue` asks for the rows (all results, this page or the selected rows), the columns (visible or all fields, with the `id`), the values (display or raw), the language of a localized collection and the separator of `useCsvSeparator()` (stored in `localStorage` as `tenon-csv-separator`). The separator is any one character other than a quote or a line break. `csvSeparator()` turns an empty or invalid one into the comma.

`table/export.ts` always reads from the server. For all results, it counts the matching documents and reads them in pages of 200, and `useCsvExport()` shows the progress on the export button. The page and the selected rows are the current page read again: a new page clears the selection. `useCsvExport()` adds the column names and status labels in the admin's language. `cells.ts` turns a value into text: select labels, the title of a related document, ISO dates. A raw export reads without `populate` and writes stored values: ids, lists as JSON, `published` or `draft`, with the field keys as headers. The file is built with [`shared/csv.ts`](../../shared/csv.ts). The Backup page uses the same function for any collection, with all fields.

## Files

| Path                                                         | Responsibility                                                                                |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| `views/CollectionList.vue`                                   | Chooses the table or the pane list.                                                           |
| `views/CollectionTable.vue`                                  | Toolbar, table, pagination, bulk bar and row menu.                                            |
| `views/CollectionPaneList.vue`                               | The list next to the open document: filters, fields and thumbnails.                           |
| `views/CollectionDocument.vue`                               | The document pane inside the table layout.                                                    |
| `composables/useListLocale.ts`                               | The language a list reads, and whether a document has a version in it.                        |
| `composables/useScheduledByDoc.ts`                           | The scheduled jobs of a list, by document id.                                                 |
| `composables/useReorder.ts`                                  | Whether a collection has a custom order, and moving a document of a loaded list in it.        |
| `table/filters.ts`                                           | Filter comparisons per column kind, and `putFilter()`.                                        |
| `table/url-state.ts`                                         | Route query to table state and back.                                                          |
| `table/query.ts`                                             | Table state to `find` options.                                                                |
| `table/columns.ts`                                           | Available and visible columns.                                                                |
| `table/cells.ts`                                             | Cell values as text, and which paths to populate.                                             |
| `table/export.ts`                                            | CSV export of all matching rows or of one page, with progress.                                |
| `table/composables/useTableState.ts`                         | The table state in the route query, the search box and the page size.                         |
| `table/composables/useTableRows.ts`                          | Loads a page, its count and its scheduled jobs; holds the selection.                          |
| `table/composables/useBulkActions.ts`                        | Bulk publish, unpublish and delete, with the confirm for broken links.                        |
| `table/composables/useTableColumns.ts`                       | The stored visible columns of a collection.                                                   |
| `table/composables/useChoices.ts`                            | Filter values: fixed choices, relation search, chip labels.                                   |
| `table/composables/useCsvExport.ts`                          | `exportCsv()` with column names and labels in the admin's language.                           |
| `table/components/TableFilterForm.vue`                       | The condition of one filter, new or edited.                                                   |
| `table/components/TableExportSheet.vue`                      | Rows, columns, values, language and separator of an export.                                   |
| `table/components/ChoiceCards.vue`                           | A radio group of cards, for the export options.                                               |
| `table/components/Table*.vue`                                | Cell, row menu, filter menu, filter chips, display menu and bulk bar.                         |
| `../../shared/components/data-table/DataTable.vue`           | The generic table: sort, selection, row menu, column and row order. Jobs and cron use it too. |
| `../../shared/components/data-table/DataTablePagination.vue` | Range, page size, previous, next and page numbers.                                            |
| `../../shared/composables/useSortableRows.ts`                | Drag and drop of whole rows, and the Alt + arrow key step.                                    |
