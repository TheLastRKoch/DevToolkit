# Design

## Context

See `proposal.md` — Why and `specs/markdown-editor-page/spec.md` for required
behavior.

`/markdown-editor` is a single static page (`public/markdown-editor.html`) with
inline CSS and a classic-script controller
(`public/static/scripts/markdown-editor.js`). Today it renders:

- `#rawPane` with a `<textarea id="mdInput">` that is the source of truth and
  holds the character count.
- `#previewPane` with `#mdPreview`, filled by `marked.parse(mdInput.value)` on
  every input.
- A shared `#pageHeader` mounted by `page-header.js` with page-supplied Options
  (`Toggle margins`, `Clear editor`).
- Session persistence through `browser-session.js`: `store.save({ content })`
  stores the raw markdown string, and `store.snapshot()` versions it.

The unarchived change `render-markdown-preview-inline` requires the raw editor
and preview to remain side by side. Issue #52 supersedes that layout by removing
the raw editor, so the two changes conflict on layout and must be reconciled.

## Goals / Non-Goals

**Goals:**

- One editable preview surface that is the canonical DOM view of the markdown
  content, while the stored session content stays a markdown string.
- Markdown typing shortcuts that convert in place without fighting the caret.
- Import and clipboard actions built from existing browser APIs without adding
  a runtime dependency.
- Keep the controller testable with the existing mock-DOM harness
  (`test/helpers/mock-dom.js`, `test/helpers/pages.js`).

**Non-Goals:**

- Changing the `marked` renderer configuration or introducing an HTML
  sanitization policy change.
- Adding a full WYSIWYG editor library (Quill, CodeMirror, ProseMirror) or a
  new build step; markdown round-tripping is limited to content the page
  renders and the shortcuts create.
- Changing server routes, session storage schema, or the shared page header API.
- Persisting margins, modal state, or any UI state beyond the existing content.

## Decisions

### 1. The preview becomes `contenteditable` and remains the markdown rendering view

`#mdPreview` gains `contenteditable="true"` (with `role="textbox"` and
`aria-multiline="true"`). Changes are handled on `input`:

- Read the edited DOM and serialize it back to markdown (`serializePreview`).
- Update the character count from the rendered preview text length
  (`mdPreview.textContent.length`), so the count reflects what the preview
  shows rather than serialized markdown syntax.
- Call `persistContent()` with the serialized markdown.
- Do **not** re-run `marked.parse` on every input, because rerendering the
  whole preview would reset the caret and selection on each keystroke.
  Full rendering happens on load, import, clear, and after shortcut
  transformations.

Alternative rejected: keep the textarea as the source of truth and mirror it
into the preview. It would preserve the split-editor state machine and require
no serializer, but it does not satisfy direct editing of the rendered preview.

### 2. Markdown source stays the persisted format; a small serializer maps DOM back to markdown

Sessions and versions continue to store a markdown string. Serialization covers
the block and inline elements the editor itself produces: `h1`–`h3` → `# `,
`## `, `### `; `p` → paragraph text; `blockquote` → `>> `; inline `code` →
backticks; `br`/newlines preserved. Serialization does not insert extra new
lines between ordinary lines or blocks: blocks are joined with a single newline
only where a line break already exists, and a new line is emitted immediately
after `h1`–`h3` headings. Unknown elements fall back to their text content
rather than dropping user text. Inline emphasis created by imported markdown is
preserved where representable (`strong`/`em`).

Alternative rejected: store rendered HTML in sessions. That breaks existing
stored sessions (markdown strings), gallery previews, and copy-raw/diff
expectations, and would require migration.

### 3. Shortcuts transform the editable DOM on input and move the caret into the new block

A single `input` listener inspects the caret's current text block:

- At a line start, the prefixes `# `, `## `, `### ` (longest first) and `>> `
  replace the current block element with `h1`, `h2`, `h3`, or `blockquote`,
  respectively, removing the typed prefix from its text and placing the caret
  at the start of the new block.
- Backtick-delimited text is recognized when a closing backtick is typed and
  wraps the enclosed text in `<code>`.
- Typing ` ``` ` at a line start replaces the current block with a `<pre><code>`
  element (the code block rendered by `marked`), removing the typed backticks and
  placing the caret at the start of the code element. Inside an existing `PRE`,
  prefix and backtick shortcuts do not trigger. The serializer already maps
  `PRE` back to ` ``` ` fences, so the markdown source, character count, copy
  raw, and session persistence round-trip the code block.

The transformation runs before serialization, so the markdown source and the
rendered preview text used for the character count immediately reflect the
shortcut result. The literal `>> `
prefix from issue #52 is the trigger; standard single-`>` behavior is an open
question rather than an assumption baked into the code.

Alternative rejected: transforming only on `Enter` or blur. Issue #52 describes
typing `# [text]` and seeing it turn into a heading, so conversion during typing
matches the expected feedback and leaves the caret inside the converted block.

### 4. Import modal is a native page-owned modal without Bootstrap JavaScript

The modal is static markup in `markdown-editor.html` (hidden by default) with a
large `<textarea>` and `Import`/`Cancel` buttons, toggled by `hidden` and ARIA
attributes in `markdown-editor.js`. It opens from the `Import markdown` option,
focuses the textarea, closes on `Import`, `Cancel`, or Escape, and returns focus
to the options toggle. On `Import`, the modal closes first so it always closes
automatically, then replaces the markdown source, sets the preview via
`marked.parse`, updates the character count from the rendered preview text,
marks the page dirty, and calls `persistContent()`.

Alternative rejected: Bootstrap's modal plugin. The page deliberately does not
load Bootstrap JavaScript (the shared header owns its own dropdown behavior),
and adding it for one modal would introduce a dependency and break the existing
test harness, which does not provide Bootstrap.

### 5. Clipboard actions use the async Clipboard API with graceful fallbacks

- `Copy text`: `navigator.clipboard.write([new ClipboardItem({ 'text/html':
  ..., 'text/plain': ... })])` using `#mdPreview.innerHTML` and its text
  content. If `ClipboardItem`/`write` is unavailable or rejected, fall back to
  `navigator.clipboard.writeText(...)` with the plain text.
- `Copy raw markdown`: `navigator.clipboard.writeText(markdownSource)`.
- When clipboard access is unavailable or denied, the handler completes without
  throwing and surfaces a warning through the shared header's `warn()` when
  available; editor content is never modified.

Alternative rejected: a hidden textarea plus `document.execCommand('copy')` for
all cases. It cannot write rich HTML reliably and is deprecated; using the
Clipboard API with a plain-text fallback covers modern browsers while keeping
tests mockable.

### 6. Keep the status bar and page chrome, remove only the raw-pane layout

The `#editorStatusBar`/`#charCount` element moves from the removed raw pane to
the bottom of the full-width preview section so character count remains visible.
The workspace loses the split-pane CSS, `#paneDivider`, `#paneDividerMobile`,
`#previewStatusBar` duplication, `#rawPane`, `#mdInput`, and the expand/restore
buttons and `applyPaneState` state machine. `#editorWorkspace.editor-margins-enabled`
still insets the workspace on viewports 768 px and wider.

Alternative rejected: drop the character count with the raw pane. It is an
existing documented behavior asserted across tests and still meaningful for the
edited markdown.

### 7. Render preview lines with normal HTML whitespace collapsing and zero extra vertical spacing

The editable preview's `white-space: pre-wrap` causes source soft line breaks
inside `<p>` and the newline characters that `marked.parse` emits between block
elements to render as visible spaces or line breaks, even though the formatted
copy-text output collapses them. The preview stylesheet therefore does not apply
`pre-wrap` to the preview container (it uses normal HTML whitespace collapsing),
resets ordinary block margins to zero (`#mdPreview p { margin: 0; }`), and
`renderIntoPreview` drops whitespace-only text nodes between top-level block
elements after parsing. The cleanup iterates `childNodes` by index or copies it
into a plain array without calling `NodeList.slice()`, which real browser DOM
collections do not provide; an exception there would abort initialization and
import handling. Fenced code blocks keep their literal whitespace
through preformatted styling. Heading, blockquote, and code styling is
preserved. This keeps imported markdown matching the formatted copy-text output
without changing the markdown source or serializer behavior.

Alternative rejected: keep `pre-wrap` and rewrite soft breaks into spaces during
parsing. That mutates text content and could alter serialized markdown and the
character count; CSS collapsing leaves the markdown source untouched.

Alternative rejected: reduce `line-height` to zero. It would collapse the text
itself; the unwanted spacing is margin and rendered whitespace, not line height.

### 8. Update the harnesses alongside the page

`openMarkdownPage` in `test/helpers/pages.js` swaps removed ids for the editable
preview and modal ids (`mdPreview`, `importModal`, `importTextarea`,
`btnImportConfirm`, `btnImportCancel`, etc.). Tests that previously typed into
`#mdInput` now edit `#mdPreview` (via input/selection simulation) or import
through the modal. Layout tests assert the absence of the raw pane/split and the
full-width preview with margins; new tests cover shortcuts, serialization,
import, copy, and persistence. `docs/pages.md` is updated to match.

## Risks / Trade-offs

- **Markdown round-trip fidelity** → The serializer is intentionally scoped to
  constructs the page produces and the shortcuts create; imported markdown that
  uses unsupported syntax may serialize back in simplified form. Tasks should
  cover headings, paragraphs, blockquotes, inline code, spaces, and new lines,
  and the design keeps the serializer as one module function so it can be
  extended.
- **Rich-text copy support varies by browser** → Fall back to plain text when
  `ClipboardItem`/`write` is unavailable; tests mock the clipboard to assert
  both paths.
- **Contenteditable differences across browsers** → Shortcut handling keys off
  the caret's text block and block tags rather than browser-specific input
  events, and the mock-DOM tests cover the transformation contract.
- **Conflict with `render-markdown-preview-inline`** → That change's split-pane
  requirement is superseded. Reconcile it (archive or update) before or with
  this change so the archived main spec does not claim both layouts.
- **Existing stored sessions** → Stored markdown strings still load and render;
  removing `#mdInput` does not change the session content format.

## Migration Plan

1. Update `public/markdown-editor.html`: remove raw pane, divider, expand
   controls, and split CSS; make `#mdPreview` full-width and contenteditable; add
   the import modal markup and status bar placement.
2. Update `public/static/scripts/markdown-editor.js`: markdown serialization,
   editable-preview input and shortcut handling, import modal, clipboard
   actions, and updated Options entries.
3. Update `test/helpers/pages.js`, `test/markdown-editor-page.test.js`,
   `test/markdown-editor.test.js`, `test/page-integration.test.js`, and
   `test/gallery.test.js` harness expectations.
4. Update `docs/pages.md`.
5. Rollback is a revert of those files; there is no data migration because the
   stored markdown format is unchanged.

## Open Questions

- Should the standard single-`>` markdown prefix also trigger a blockquote, or
  only the `>> ` prefix named in issue #52?
- Should shortcuts convert as the prefix/space or closing backtick is typed, or
  only after the user finishes the line or presses Enter? The design assumes
  immediate conversion.
- Should the fenced code block shortcut support a language info string (for
  example ` ```js `)? The design assumes a plain ` ``` ` fence with no language
  tag.
- Should `Import markdown` offer append/replace choices, or is replace-only the
  desired behavior? The design assumes replace-only.
