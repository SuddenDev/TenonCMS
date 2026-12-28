import type { Editor } from "@tiptap/core";
import type { IconName } from "@core/admin/icons";

export type Control = {
  /** The translation key under `richtext.`. In `controls` it is also the feature that switches the control on. */
  name: string;
  icon: IconName;
  run(editor: Editor): boolean;
  active?: (editor: Editor) => boolean;
  disabled?: (editor: Editor) => boolean;
};

const marks: Record<string, IconName> = {
  bold: "letter-b",
  italic: "italic",
  underline: "underline",
  strike: "strikethrough",
  subscript: "subscript",
  superscript: "superscript",
  code: "code",
};

/** Toolbar actions of a feature. They use the same feature names as field restrictions. */
export const controls: Control[] = [
  ...Object.entries(marks).map(([name, icon]) => ({
    name,
    icon,
    run: (e: Editor) => e.chain().focus().toggleMark(name).run(),
    active: (e: Editor) => e.isActive(name),
  })),
  {
    name: "bulletList",
    icon: "list",
    run: (e) => e.chain().focus().toggleBulletList().run(),
    active: (e) => e.isActive("bulletList"),
  },
  {
    name: "orderedList",
    icon: "list-ordered",
    run: (e) => e.chain().focus().toggleOrderedList().run(),
    active: (e) => e.isActive("orderedList"),
  },
  {
    name: "taskList",
    icon: "list-checks",
    run: (e) => e.chain().focus().toggleTaskList().run(),
    active: (e) => e.isActive("taskList"),
  },
  {
    name: "blockquote",
    icon: "quote",
    run: (e) => e.chain().focus().toggleBlockquote().run(),
    active: (e) => e.isActive("blockquote"),
  },
  {
    name: "codeBlock",
    icon: "square-code",
    run: (e) => e.chain().focus().toggleCodeBlock().run(),
    active: (e) => e.isActive("codeBlock"),
  },
  {
    name: "horizontalRule",
    icon: "minus",
    run: (e) => e.chain().focus().setHorizontalRule().run(),
  },
  {
    name: "highlight",
    icon: "highlighter",
    run: (e) => e.chain().focus().toggleHighlight({ color: "#fef08a" }).run(),
    active: (e) => e.isActive("highlight"),
  },
];

/** Toolbar actions every field has. They come last in the toolbar. */
export const endControls: Control[] = [
  {
    name: "clear",
    icon: "remove-formatting",
    run: (e) => e.chain().focus().unsetAllMarks().clearNodes().run(),
  },
  {
    name: "undo",
    icon: "undo-2",
    run: (e) => e.chain().focus().undo().run(),
    disabled: (e) => !e.can().undo(),
  },
  {
    name: "redo",
    icon: "redo-2",
    run: (e) => e.chain().focus().redo().run(),
    disabled: (e) => !e.can().redo(),
  },
];

/** The icon of each text alignment. */
export const aligns = {
  left: "text-align-start",
  center: "text-align-center",
  right: "text-align-end",
  justify: "text-align-justify",
} as const satisfies Record<string, IconName>;

/** Commands of the table menu. Each is also a translation key under `richtext.`. */
export const tableActions = [
  "addColumnBefore",
  "addColumnAfter",
  "deleteColumn",
  "addRowBefore",
  "addRowAfter",
  "deleteRow",
  "toggleHeaderRow",
  "mergeCells",
  "splitCell",
  "deleteTable",
] as const;
