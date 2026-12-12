"use client";

import { useLayoutEffect } from "react";
import { Editor, Extension, Mark, mergeAttributes, type JSONContent } from "@tiptap/core";
import { Document } from "@tiptap/extension-document";
import { Paragraph } from "@tiptap/extension-paragraph";
import { Text } from "@tiptap/extension-text";
import { CharacterCount, UndoRedo } from "@tiptap/extensions";
import { Fragment, Slice } from "@tiptap/pm/model";
import { Plugin, TextSelection, type EditorState } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { EditorContent, useEditor } from "@tiptap/react";
import { resolveRun, type CellBase, type ResolvedRun, type SheetCell } from "@/lib/engagement-sheet";
import {
  cleanStyle,
  MAX_LINES,
  stepSize,
  tidy,
  withDefaults,
  type Alignment,
  type RichStyle,
  type RichText,
  type StylePatch,
} from "@/lib/rich-text";
import { cellLimit } from "@/lib/sheet-edit";
import { lineSizes, runStyle } from "./sheet-text";

/** Where the cursor goes when a cell opens: the two ends of a drag, everything, or the end. */
export type CursorStart = { from: Point; to: Point } | "all" | "end";
interface Point {
  x: number;
  y: number;
}

const cssText = (style: React.CSSProperties) =>
  Object.entries(style)
    .filter(([, value]) => value !== undefined)
    .map(([name, value]) => `${name.startsWith("--") ? name : name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}:${value}`)
    .join(";");

const NO_STYLE = { color: null, highlight: null, bold: null, italic: null, underline: null, font: null, size: null };

/** All formatting is one mark. A property left null follows the cell, which is how bold can be the default. */
const look = (base: CellBase) =>
  Mark.create({
    name: "look",
    addAttributes: () =>
      Object.fromEntries(
        Object.keys(NO_STYLE).map((name) => [
          name,
          {
            default: null,
            rendered: false,
            parseHTML: (element: HTMLElement) => readLook(element)[name as keyof RichStyle] ?? null,
          },
        ])
      ),
    parseHTML: () => [{ tag: "span[data-look]" }],
    renderHTML: ({ mark, HTMLAttributes }) => {
      const style = cleanStyle(mark.attrs);
      return ["span", mergeAttributes(HTMLAttributes, { "data-look": JSON.stringify(style), style: cssText(runStyle(style, base)) }), 0];
    },
  });

function readLook(element: HTMLElement): RichStyle {
  try {
    return cleanStyle(JSON.parse(element.dataset.look ?? "{}"));
  } catch {
    return {};
  }
}

const Line = Paragraph.extend({
  addAttributes: () => ({
    align: {
      default: null,
      parseHTML: (element: HTMLElement) => element.dataset.align ?? null,
      renderHTML: ({ align }: { align: Alignment | null }) => (align ? { "data-align": align, style: `text-align:${align}` } : {}),
    },
  }),
});

/** Keeps lines the same height while editing as they are on the finished sheet. */
const lineHeights = (base: CellBase) =>
  Extension.create({
    name: "lineHeights",
    addProseMirrorPlugins: () => [
      new Plugin({
        props: {
          decorations: ({ doc }) => {
            const lines: Decoration[] = [];
            doc.forEach((node, offset) => {
              const { full, fit } = lineSizes(node.children.map((child) => cleanStyle(child.marks[0]?.attrs)), base);
              lines.push(Decoration.node(offset, offset + node.nodeSize, { style: `--full:${full};--fit:${fit}` }));
            });
            return DecorationSet.create(doc, lines);
          },
        },
        filterTransaction: (tr) => !tr.docChanged || tr.doc.childCount <= MAX_LINES || tr.doc.childCount <= tr.before.childCount,
      }),
    ],
  });

const toContent = (text: RichText): JSONContent => ({
  type: "doc",
  content: text.map((line) => ({
    type: "paragraph",
    attrs: { align: line.align ?? null },
    content: line.runs.map(({ text: words, ...style }) => ({
      type: "text",
      text: words,
      marks: Object.keys(style).length > 0 ? [{ type: "look", attrs: style }] : [],
    })),
  })),
});

export const readEditor = (editor: Editor): RichText =>
  tidy(
    editor.state.doc.children.map((line) => {
      const runs = line.children.map((node) => ({ ...cleanStyle(node.marks[0]?.attrs), text: node.text ?? "" }));
      return line.attrs.align ? { align: line.attrs.align as Alignment, runs } : { runs };
    })
  );

export type SelectionLook = { [K in keyof Omit<ResolvedRun, "text" | "strike">]: ResolvedRun[K] | null } & { align: Alignment | null };

/** What the toolbar shows for the selected text. Null where the selection is mixed. */
export function selectionLook({ selection, doc, storedMarks }: EditorState, base: CellBase): SelectionLook {
  const runs: ResolvedRun[] = [];
  const aligns = new Set<Alignment>();
  const add = (attrs: unknown) => runs.push(resolveRun({ ...cleanStyle(attrs), text: "" }, base));
  doc.nodesBetween(selection.from, selection.to, (node) => {
    if (node.type.name === "paragraph") aligns.add((node.attrs.align as Alignment | null) ?? base.align);
    if (node.isText && !selection.empty) add(node.marks[0]?.attrs);
  });
  if (runs.length === 0) add((storedMarks ?? selection.$from.marks())[0]?.attrs);
  return sharedLook(runs, [...aligns]);
}

export function sharedLook(runs: ResolvedRun[], aligns: Alignment[]): SelectionLook {
  const same = <K extends keyof ResolvedRun>(key: K) => (runs.every((run) => run[key] === runs[0][key]) ? runs[0][key] : null);
  return {
    color: same("color"),
    highlight: same("highlight"),
    bold: same("bold"),
    italic: same("italic"),
    underline: same("underline"),
    font: same("font"),
    size: same("size"),
    align: aligns.every((align) => align === aligns[0]) ? aligns[0] : null,
  };
}

/**
 * Gives each stretch of text in the selection a new look made from its old one. With only a cursor
 * in the cell that is all of its text, or the size controls would seem to do nothing.
 */
function relook(editor: Editor, change: (style: RichStyle) => StylePatch) {
  const { selection, storedMarks, doc } = editor.state;
  const { from, to, empty, $from } = selection;
  // A cell with no text yet: the look is for what gets typed.
  if (!doc.textContent) return editor.chain().focus().setMark("look", change(cleanStyle((storedMarks ?? $from.marks())[0]?.attrs))).run();
  return editor
    .chain()
    .focus()
    .command(({ tr, state }) => {
      state.doc.nodesBetween(empty ? 0 : from, empty ? state.doc.content.size : to, (node, at) => {
        if (!node.isText) return;
        const mark = state.schema.marks.look.create({ ...node.marks[0]?.attrs, ...change(cleanStyle(node.marks[0]?.attrs)) });
        tr.addMark(empty ? at : Math.max(at, from), empty ? at + node.nodeSize : Math.min(at + node.nodeSize, to), mark);
      });
      return true;
    })
    .run();
}

export const styleSelection = (editor: Editor, patch: StylePatch) =>
  patch.size === undefined
    ? editor.chain().focus().setMark("look", withDefaults(patch)).run()
    : relook(editor, () => patch);

/** One size larger or smaller, each stretch of text from its own size. */
export const stepSelection = (editor: Editor, base: CellBase, change: 1 | -1) =>
  relook(editor, (style) => ({ size: stepSize(resolveRun({ ...style, text: "" }, base).size, change) }));

export const alignSelection = (editor: Editor, align: Alignment) =>
  editor.chain().focus().updateAttributes("paragraph", { align }).run();
export const clearSelection = (editor: Editor) =>
  editor.chain().focus().setMark("look", NO_STYLE).updateAttributes("paragraph", { align: null }).run();

export interface CellEditorKeys {
  onLeave: () => void;
  onMove: (step: 1 | -1) => void;
  onSelectAll: () => void;
  onUndo: () => void;
  onRedo: () => void;
}

export function SheetCellEditor({
  cell,
  start,
  onReady,
  keys,
}: {
  cell: SheetCell;
  start: CursorStart;
  onReady: (editor: Editor) => void;
  keys: CellEditorKeys;
}) {
  const editor = useEditor({
    immediatelyRender: true,
    shouldRerenderOnTransaction: false,
    injectCSS: false,
    extensions: [
      Document,
      Line,
      Text,
      UndoRedo,
      CharacterCount.configure({ limit: cellLimit(cell.key) }),
      look(cell.base),
      lineHeights(cell.base),
    ],
    content: toContent(cell.text),
    editorProps: {
      attributes: { role: "textbox", "aria-multiline": "true", "aria-label": cell.label },
      // Text from elsewhere takes on the look of the sheet. Text copied within it keeps its own.
      handlePaste: (view, event) => {
        const data = event.clipboardData;
        if (!data || data.getData("text/html").includes("data-pm-slice")) return false;
        const { schema, selection, storedMarks, tr } = view.state;
        const { $from } = selection;
        const lines = data.getData("text/plain").trimEnd().replace(/\t/g, " ").split(/\r?\n/);
        const nodes = lines.map((line) =>
          schema.nodes.paragraph.create($from.parent.attrs, line ? schema.text(line, storedMarks ?? $from.marks()) : null)
        );
        view.dispatch(tr.replaceSelection(new Slice(Fragment.from(nodes), 1, 1)).scrollIntoView());
        return true;
      },
    },
  });

  useLayoutEffect(() => {
    const { view } = editor;
    const size = view.state.doc.content.size;
    const at = (point: Point) => view.posAtCoords({ left: point.x, top: point.y })?.pos ?? size;
    const selection =
      start === "all"
        ? TextSelection.create(view.state.doc, 1, size - 1)
        : start === "end"
          ? TextSelection.atEnd(view.state.doc)
          : TextSelection.between(view.state.doc.resolve(at(start.from)), view.state.doc.resolve(at(start.to)));
    view.dispatch(view.state.tr.setSelection(selection));
    view.focus();
    onReady(editor);
    // Only when the cell opens: after that the cursor is the person's own.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor]);

  const onKeyDown = (event: React.KeyboardEvent) => {
    const command = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    const run = (action: () => void) => {
      event.preventDefault();
      event.stopPropagation();
      action();
    };
    const toggle = (name: "bold" | "italic" | "underline") =>
      styleSelection(editor, { [name]: !selectionLook(editor.state, cell.base)[name] });

    if (key === "escape") run(keys.onLeave);
    else if (key === "enter" && (event.shiftKey || command)) run(() => editor.commands.splitBlock());
    else if (key === "tab") run(() => keys.onMove(event.shiftKey ? -1 : 1));
    else if (command && key === "b") run(() => toggle("bold"));
    else if (command && key === "i") run(() => toggle("italic"));
    else if (command && key === "u") run(() => toggle("underline"));
    else if (command && key === "\\") run(() => clearSelection(editor));
    else if (command && key === "a") {
      const { from, to } = editor.state.selection;
      const size = editor.state.doc.content.size;
      run(() => (from <= 1 && to >= size - 1 ? keys.onSelectAll() : editor.commands.setTextSelection({ from: 1, to: size - 1 })));
    } else if (command && key === "z" && !event.shiftKey && !editor.can().undo()) run(keys.onUndo);
    else if (command && (key === "y" || (key === "z" && event.shiftKey)) && !editor.can().redo()) run(keys.onRedo);
  };

  return <EditorContent editor={editor} onKeyDownCapture={onKeyDown} />;
}
