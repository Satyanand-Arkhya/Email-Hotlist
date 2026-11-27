"use client";

import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { BackgroundColor, Color, FontFamily, FontSize, TextStyle } from "@tiptap/extension-text-style";
import TextAlign from "@tiptap/extension-text-align";
import { useState } from "react";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Highlighter,
  Italic,
  Link2,
  List,
  ListOrdered,
  Palette,
  RemoveFormatting,
  Strikethrough,
  Underline as UnderlineIcon,
} from "lucide-react";
import { isSafeHref } from "@/lib/html-policy";
import { cn } from "@/lib/utils";

/** Fonts and sizes offered in the toolbar (PRD F14). */
const FONTS = [
  ["Arial, Helvetica, sans-serif", "Arial"],
  ["Georgia, serif", "Georgia"],
  ['"Times New Roman", Times, serif', "Times New Roman"],
  ["Verdana, Geneva, sans-serif", "Verdana"],
  ["Tahoma, sans-serif", "Tahoma"],
  ['"Trebuchet MS", sans-serif', "Trebuchet MS"],
  ['"Courier New", Courier, monospace', "Courier New"],
] as const;
const SIZES = [
  ["13px", "Small"],
  ["", "Normal"],
  ["18px", "Medium"],
  ["22px", "Large"],
  ["28px", "Extra large"],
] as const;

type Icon = React.ComponentType<{ className?: string }>;

/**
 * Message editor with a formatting toolbar (PRD F14): font, size, bold, italic, underline, strikethrough, text colour,
 * highlight, align left / centre / right, bulleted and numbered lists, link, clear formatting. Only formatting the
 * server keeps is possible; pasted content is reduced to the same (and cleaned again on the server).
 */
export function MessageEditor({
  onChange,
  invalid,
  describedBy,
}: {
  onChange: (html: string) => void;
  invalid?: boolean;
  describedBy?: string;
}) {
  const editor = useEditor({
    immediatelyRender: false, // rendered in the browser only (no server/browser mismatch)
    injectCSS: false, // CSP: our stylesheet carries the editor's CSS
    extensions: [
      StarterKit.configure({
        heading: false,
        code: false,
        codeBlock: false,
        blockquote: false,
        horizontalRule: false,
        link: {
          openOnClick: false,
          autolink: true,
          defaultProtocol: "https",
          isAllowedUri: (url) => isSafeHref(url),
          HTMLAttributes: { target: "_blank", rel: "noopener noreferrer" },
        },
      }),
      TextStyle,
      Color,
      BackgroundColor,
      FontFamily,
      FontSize,
      TextAlign.configure({ types: ["paragraph"], alignments: ["left", "center", "right"] }),
    ],
    editorProps: {
      attributes: {
        "aria-label": "Message",
        "aria-multiline": "true",
        role: "textbox",
        ...(invalid ? { "aria-invalid": "true" } : {}),
        ...(describedBy ? { "aria-describedby": describedBy } : {}),
        class:
          "rich-text min-h-[260px] max-h-[520px] overflow-y-auto px-3.5 py-3 text-[0.95rem] leading-relaxed outline-none",
      },
    },
    onUpdate: ({ editor: e }) => onChange(e.isEmpty ? "" : e.getHTML()),
  });

  return (
    <div
      className={cn(
        "overflow-hidden rounded-lg border bg-surface focus-within:border-brand focus-within:ring-3 focus-within:ring-brand-soft",
        invalid ? "border-bad" : "border-line",
      )}
    >
      {editor ? <Toolbar editor={editor} /> : <div className="h-11 border-b border-line" />}
      <EditorContent editor={editor} />
    </div>
  );
}

function Toolbar({ editor }: { editor: Editor }) {
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      underline: e.isActive("underline"),
      strike: e.isActive("strike"),
      bullet: e.isActive("bulletList"),
      ordered: e.isActive("orderedList"),
      link: e.isActive("link"),
      left: e.isActive({ textAlign: "left" }),
      center: e.isActive({ textAlign: "center" }),
      right: e.isActive({ textAlign: "right" }),
    }),
  });
  const [linkOpen, setLinkOpen] = useState(false);
  const [href, setHref] = useState("");
  const [linkError, setLinkError] = useState<string | null>(null);
  const chain = () => editor.chain().focus();

  function applyLink() {
    const v = href.trim();
    if (!isSafeHref(v)) {
      setLinkError("Use a web address starting with https:// (or http://), or a mailto: address.");
      return;
    }
    chain().extendMarkRange("link").setLink({ href: v }).run();
    setLinkOpen(false);
    setHref("");
    setLinkError(null);
  }

  return (
    <div className="border-b border-line bg-sunk">
      <div role="toolbar" aria-label="Formatting" className="flex flex-wrap items-center gap-0.5 px-2 py-1.5">
        <select
          aria-label="Font"
          className="h-[30px] rounded-md border border-line bg-surface px-1 text-[0.84rem]"
          value=""
          onChange={(e) => {
            if (e.target.value) chain().setFontFamily(e.target.value).run();
          }}
        >
          <option value="">Font</option>
          {FONTS.map(([v, label]) => (
            <option key={label} value={v}>
              {label}
            </option>
          ))}
        </select>
        <select
          aria-label="Size"
          className="h-[30px] rounded-md border border-line bg-surface px-1 text-[0.84rem]"
          value="size"
          onChange={(e) => {
            const v = e.target.value;
            if (v === "size") return;
            if (v === "") chain().unsetFontSize().run();
            else chain().setFontSize(v).run();
          }}
        >
          <option value="size">Size</option>
          {SIZES.map(([v, label]) => (
            <option key={label} value={v}>
              {label}
            </option>
          ))}
        </select>
        <Sep />
        <Tool label="Bold" active={s.bold} onClick={() => chain().toggleBold().run()} icon={Bold} />
        <Tool label="Italic" active={s.italic} onClick={() => chain().toggleItalic().run()} icon={Italic} />
        <Tool
          label="Underline"
          active={s.underline}
          onClick={() => chain().toggleUnderline().run()}
          icon={UnderlineIcon}
        />
        <Tool
          label="Strikethrough"
          active={s.strike}
          onClick={() => chain().toggleStrike().run()}
          icon={Strikethrough}
        />
        <Sep />
        <ColorTool label="Text colour" icon={Palette} onPick={(c) => chain().setColor(c).run()} />
        <ColorTool
          label="Highlight"
          icon={Highlighter}
          initial="#fff3a3"
          onPick={(c) => chain().setBackgroundColor(c).run()}
        />
        <Sep />
        <Tool label="Align left" active={s.left} onClick={() => chain().setTextAlign("left").run()} icon={AlignLeft} />
        <Tool
          label="Align centre"
          active={s.center}
          onClick={() => chain().setTextAlign("center").run()}
          icon={AlignCenter}
        />
        <Tool
          label="Align right"
          active={s.right}
          onClick={() => chain().setTextAlign("right").run()}
          icon={AlignRight}
        />
        <Sep />
        <Tool label="Bulleted list" active={s.bullet} onClick={() => chain().toggleBulletList().run()} icon={List} />
        <Tool
          label="Numbered list"
          active={s.ordered}
          onClick={() => chain().toggleOrderedList().run()}
          icon={ListOrdered}
        />
        <Tool
          label="Link"
          active={s.link || linkOpen}
          onClick={() => {
            setHref((editor.getAttributes("link").href as string | undefined) ?? "");
            setLinkError(null);
            setLinkOpen((o) => !o);
          }}
          icon={Link2}
        />
        <Tool
          label="Clear formatting"
          onClick={() => chain().unsetAllMarks().clearNodes().unsetTextAlign().run()}
          icon={RemoveFormatting}
        />
      </div>
      {linkOpen ? (
        <div className="flex flex-wrap items-center gap-2 border-t border-sunk px-2 py-2">
          <input
            type="url"
            aria-label="Link address"
            placeholder="https://"
            value={href}
            onChange={(e) => setHref(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                applyLink();
              }
            }}
            className="h-8 min-w-60 flex-1 rounded border border-line px-2 text-sm"
            autoFocus
          />
          <button
            type="button"
            onClick={applyLink}
            className="h-8 rounded-md bg-brand px-3 text-sm font-medium text-brand-ink"
          >
            Apply
          </button>
          {s.link ? (
            <button
              type="button"
              onClick={() => {
                chain().extendMarkRange("link").unsetLink().run();
                setLinkOpen(false);
              }}
              className="h-8 rounded border border-line px-3 text-sm"
            >
              Remove link
            </button>
          ) : null}
          {linkError ? (
            <p role="alert" className="w-full text-sm text-destructive">
              {linkError}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function Tool({
  label,
  active,
  onClick,
  icon: IconComp,
}: {
  label: string;
  active?: boolean;
  onClick: () => void;
  icon: Icon;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active === undefined ? undefined : active}
      onMouseDown={(e) => e.preventDefault()} // keep the text selection
      onClick={onClick}
      className={cn(
        "inline-flex h-[30px] min-w-[30px] items-center justify-center rounded-md px-1.5 text-ink hover:bg-surface",
        active && "bg-brand-soft text-brand-strong",
      )}
    >
      <IconComp className="size-4" />
    </button>
  );
}

function ColorTool({
  label,
  icon: IconComp,
  onPick,
  initial = "#c2410c",
}: {
  label: string;
  icon: Icon;
  onPick: (c: string) => void;
  initial?: string;
}) {
  return (
    <label
      title={label}
      className="relative inline-flex size-8 cursor-pointer items-center justify-center rounded text-ink hover:bg-sunk"
    >
      <IconComp className="size-4" />
      <input
        type="color"
        aria-label={label}
        defaultValue={initial}
        onChange={(e) => onPick(e.target.value)}
        className="absolute inset-0 cursor-pointer opacity-0"
      />
    </label>
  );
}

const Sep = () => <span aria-hidden className="mx-0.5 h-5 w-px bg-line" />;
