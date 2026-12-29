# Tasks

## 1. Make the preview the full-width editing surface

- [x] 1.1 In `public/markdown-editor.html`, remove `#rawPane`, `#mdInput`, `#paneDivider`, `#paneDividerMobile`, and the per-pane expand/restore controls, remove the split-pane CSS, move the `#editorStatusBar`/`#charCount` status bar to the bottom of the preview section, and keep the `#editorWorkspace` margins rule; verify with a grep that no `rawPane`, `mdInput`, or `btnExpand` references remain in the page markup.
- [x] 1.2 In `public/markdown-editor.html`, make `#mdPreview` a full-width, contenteditable editing surface (`contenteditable="true"`, `role="textbox"`, `aria-multiline="true"`) with styles that keep the preview usable on narrow and wide viewports; verify the markup and CSS rules render a single full-width preview.
- [x] 1.3 In `public/static/scripts/markdown-editor.js`, remove the pane expand/restore state machine (`focusedPane`, `applyPaneState`) and read content through the preview instead of `mdInput`; verify no `mdInput`, `rawPane`, or `applyPaneState` references remain in the script.

## 2. Add markdown serialization and direct-edit persistence

- [x] 2.1 In `public/static/scripts/markdown-editor.js`, add a `serializePreview` function that converts the editable preview DOM back to markdown for headings (`h1`–`h3` → `# `, `## `, `### `), paragraphs/new lines, blockquotes (`>> `), and inline code (backticks), preserving text for other elements; verify with unit tests covering each supported block and inline shape.
- [x] 2.2 In `public/static/scripts/markdown-editor.js`, handle preview `input` events by serializing the DOM to markdown, updating `#charCount`, and calling `persistContent()` without rerendering the whole preview; keep full rendering with `marked.parse` on load, import, clear, and post-shortcut transformations; verify typing spaces, text, and new lines updates the stored session content and reopening the session restores the edits.
- [x] 2.3 Update `test/helpers/pages.js` `openMarkdownPage` and the markdown test suites to use the editable preview instead of `#mdInput`; verify `node --test test/markdown-editor-page.test.js test/markdown-editor.test.js test/page-integration.test.js test/gallery.test.js` passes.

## 3. Add markdown typing shortcuts

- [x] 3.1 In `public/static/scripts/markdown-editor.js`, detect line-start prefixes `# `, `## `, `### ` and `>> ` on preview input, replace the current block with the matching heading or blockquote element, remove the typed prefix, and place the caret inside the converted block; verify each shortcut converts and subsequent typing stays inside the converted block.
- [x] 3.2 In `public/static/scripts/markdown-editor.js`, detect backtick-delimited text such as `` `code` `` while editing and wrap the enclosed text in inline `<code>`; verify the preview shows inline code and the serialized markdown uses backticks.
- [x] 3.3 Add shortcut assertions to `test/markdown-editor.test.js` covering `# `, `## `, `### `, `>> `, and backtick conversions, caret placement, and that the markdown source and character count update; verify with `node --test test/markdown-editor.test.js`.

## 4. Add import modal and clipboard options

- [x] 4.1 In `public/markdown-editor.html`, add a page-owned hidden modal containing a large rectangular `<textarea>` plus `Import markdown` and `Cancel` actions with dialog ARIA roles; verify the modal is hidden on load and contains the paste area.
- [x] 4.2 In `public/static/scripts/markdown-editor.js`, register `Import markdown`, `Copy text`, and `Copy raw markdown` in the shared Options dropdown alongside `Toggle margins` and `Clear editor`; make `Import markdown` open the modal, focus its textarea, and close on `Import`, `Cancel`, or Escape; verify the option order and dropdown close behavior in tests.
- [x] 4.3 On `Import`, replace the markdown source with the textarea value, render it in the preview, update the character count, mark the page dirty, call `persistContent()`, and close the modal; cancelling leaves content and preview unchanged; verify with tests that importing renders and persists the pasted markdown and cancel is a no-op.
- [x] 4.4 Implement `Copy text` with `navigator.clipboard.write` using a `ClipboardItem` carrying `text/html` (`#mdPreview.innerHTML`) and `text/plain`, falling back to `writeText` when rich clipboard write is unavailable, and implement `Copy raw markdown` with `navigator.clipboard.writeText` of the markdown source; handle unavailable/denied clipboard access without throwing; verify tests mock both Clipboard API paths and empty-preview copy.
- [x] 4.5 Update `docs/pages.md` to describe the editable full-width preview, the import modal, the copy actions, and the typing shortcuts; verify the documented options and shortcuts match the implemented page.

## 5. Integration verification

- [x] 5.1 Run `npm test` and confirm the full suite passes, including the markdown editor, page integration, gallery, margins, and routing tests.
- [x] 5.2 Start the server (`node server.js`), open `/markdown-editor`, and confirm: the preview is full width and editable, spaces/new lines persist, `# `, `## `, `### `, `` `text` ``, and `>> ` convert, the import modal renders pasted markdown, both copy actions write the expected clipboard formats, and `Clear editor`/`Toggle margins` still work.
- [x] 5.3 Run `openspec validate markdown-editor-import-copy-inline-edit --strict` and confirm it passes.

## Workflow follow-up

- Reconcile or archive the conflicting `render-markdown-preview-inline` change before merging this change's implementation.
- Archive this change after review and implementation are complete.
