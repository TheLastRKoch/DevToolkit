# Proposal

## Why

The `/markdown-editor` page splits the workspace between a raw markdown textarea
and a read-only preview. Users who want to write markdown see the rendered result
in only half the page, must switch between raw source and preview to edit, and
have no way to bring in existing markdown or take the result out as rich text.

Issue #52 asks for a preview-first editing experience: a full-width preview that
can be edited directly with markdown typing shortcuts, plus Options menu actions
to import markdown and copy the rendered text or the raw markdown source.

## What Changes

- Remove the raw markdown editor pane (`#rawPane` / `#mdInput`), its divider, and
  the raw/preview split; the rendered markdown preview becomes the single
  full-width editing surface on `/markdown-editor`.
- Make the rendered preview directly editable: users can place the cursor,
  modify text, add spaces and new lines, and the underlying markdown content is
  updated and persisted to the browser session.
- Add live typing shortcuts inside the editable preview:
  - `# [text]` becomes an `h1` heading
  - `## [text]` becomes an `h2` heading
  - `### [text]` becomes an `h3` heading
  - `` `[text]` `` becomes inline code
  - `>> [text]` becomes a markdown blockquote
  - ` ``` ` at the start of a line becomes a fenced code block, rendered as a
    code block in the preview and serialized back as ` ``` ` fences
- Add three Options dropdown entries:
  - **Import markdown** — opens a modal containing a large rectangular textarea;
    pasting raw markdown and activating **Import** replaces the editor content
    and renders the imported markdown in the preview, preserving the imported
    markdown's line breaks without inserting extra new lines between ordinary
    lines.
  - **Copy text** — copies the rendered preview content to the clipboard as rich
    text.
  - **Copy raw markdown** — copies the current markdown source to the clipboard
    as plain text.
- Keep serialization newline behavior minimal: the markdown source SHALL NOT
  gain extra new lines when the preview is serialized; a new line is emitted only
  immediately after `# `, `## `, and `### ` headings.
- Render imported markdown with zero extra vertical line spacing and normal HTML
  whitespace collapsing: ordinary paragraphs have no top/bottom margin, and
  source soft line breaks or whitespace between rendered block elements do not
  display as extra spaces or line breaks in the preview (matching the formatted
  copy-text output). Literal whitespace is preserved only in preformatted code
  blocks.
- Character count reflects the rendered preview: the `Characters:` count is the
  character length of the preview's rendered text (`#mdPreview` text content),
  not the serialized markdown source length, and it refreshes immediately after
  Import.
- Activating `Import` always closes the modal automatically and refreshes the
  preview and character count; preview rendering operations must handle real
  browser DOM collections (array-like `NodeList`s) without throwing.
- Keep the existing page behavior: shared page header and title, Options
  dropdown (`Toggle margins`, `Clear editor`), workspace margins toggle,
  character count, and browser session storage/versioning.
- Remove the per-pane expand/restore controls, which no longer have a purpose
  once the preview occupies the full workspace.

## Capabilities

### New Capabilities

*(none — the change extends the existing `markdown-editor-page` capability)*

### Modified Capabilities

- `markdown-editor-page`: the page becomes a single full-width editable markdown
  preview with import and copy Options actions and live markdown typing
  shortcuts, replacing the raw markdown editor pane and split view.

## Impact

- [`public/markdown-editor.html`](../../../../public/markdown-editor.html) —
  remove the raw pane, divider, and expand controls; make the preview full
  width; add the import modal markup and styles.
- [`public/static/scripts/markdown-editor.js`](../../../../public/static/scripts/markdown-editor.js) —
  editable preview controller, markdown shortcut handling (including the
  fenced code block shortcut), source synchronization/serialization, import
  modal behavior, and clipboard actions.
- [`test/markdown-editor.test.js`](../../../../test/markdown-editor.test.js),
  [`test/markdown-editor-page.test.js`](../../../../test/markdown-editor-page.test.js),
  [`test/helpers/pages.js`](../../../../test/helpers/pages.js) — update layout
  and harness assertions; add coverage for shortcuts, editing persistence,
  import modal, and copy actions.
- [`docs/pages.md`](../../../../docs/pages.md) — document the editable preview,
  new Options entries, and typing shortcuts.
- No server routes, API contracts, session storage schema, or dependencies
  change.

## Assumptions and Open Questions

- **Supersedes the split view from `render-markdown-preview-inline`:** the
  unarchived change `render-markdown-preview-inline` requires the raw editor and
  preview to stay side by side. This proposal intentionally removes the raw pane
  per issue #52, so that earlier change must be reconciled or archived before or
  alongside this one.
- **Options order:** the issue names three new options but not their order.
  Assumed order: `Toggle margins`, `Import markdown`, `Copy text`,
  `Copy raw markdown`, `Clear editor`.
- **Import replaces content:** assumed Import replaces the current editor
  content rather than appending. The modal also offers Cancel/close; imported
  content is persisted and versioned like typed content.
- **Blockquote trigger:** the issue specifies `>> [text]`. The implementation
  will treat a line starting with `>> ` as the blockquote shortcut; whether the
  standard single-`>` markdown prefix should also trigger a blockquote is left as
  an open question.
- **Shortcut timing:** assumed line prefixes (`# `, `## `, `### `, `>> `)
  convert as the user types the leading space, and backtick-delimited inline
  text converts when the closing backtick is typed. Whether conversion should
  wait until the whole line is finished is left as an open question.
- **Copy rich text format:** `Copy text` writes `text/html` with a
  `text/plain` fallback; `Copy raw markdown` writes plain `text/plain` only.
