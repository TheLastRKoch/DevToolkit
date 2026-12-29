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

## 5. Add fenced code block shortcut

- [x] 5.1 In `public/static/scripts/markdown-editor.js`, detect a line-start ` ``` ` prefix on preview input, replace the current block with a `<pre><code>` code block, remove the typed backticks, and place the caret inside the code element; ensure prefix and backtick shortcuts are skipped inside an existing `PRE`; verify typing ` ``` ` creates a rendered code block and further typing stays inside it.
- [x] 5.2 Confirm `serializePreview` writes the created code block back as ` ``` ` fenced markdown, and add tests in `test/markdown-editor.test.js` covering conversion, caret placement, serialization, character count, and session persistence; verify with `node --test test/markdown-editor.test.js`.
- [x] 5.3 Update `docs/pages.md` to list the ` ``` ` code block shortcut; verify the documented shortcut matches the implemented page.

## 6. Integration verification

- [x] 6.1 Run `npm test` and confirm the full suite passes, including the markdown editor, page integration, gallery, margins, and routing tests.
- [x] 6.2 Start the server (`node server.js`), open `/markdown-editor`, and confirm: the preview is full width and editable, spaces/new lines persist, `# `, `## `, `### `, `` `text` ``, and `>> ` convert, the import modal renders pasted markdown, both copy actions write the expected clipboard formats, and `Clear editor`/`Toggle margins` still work.
- [x] 6.3 Run `openspec validate markdown-editor-import-copy-inline-edit --strict` and confirm it passes.

## 7. Preserve imported line breaks in serialization

- [x] 7.1 In `public/static/scripts/markdown-editor.js`, update `serializePreview` (and `serializeBlockContainer`) so blocks are not joined with extra blank lines: ordinary lines keep their original newlines, and a new line is emitted only immediately after `# `, `## `, and `### ` headings; verify importing multi-line markdown and editing does not add blank lines between ordinary lines.
- [x] 7.2 Add tests in `test/markdown-editor.test.js` covering import of multi-line markdown followed by edit/persist/copy raw (no added new lines) and heading serialization (new line only after `#`/`##`/`###`); verify with `node --test test/markdown-editor.test.js`.
- [x] 7.3 Update `docs/pages.md` if it describes serialization or imported markdown line behavior so it matches the heading-newline-only rule; verify the documented behavior matches the page.

## 8. Render preview lines with zero extra vertical spacing

- [x] 8.1 In `public/markdown-editor.html`, add preview CSS so ordinary rendered blocks have zero top/bottom margin (for example `#mdPreview p { margin: 0; }`); verify imported lines render without extra vertical gaps.
- [x] 8.2 In `public/static/scripts/markdown-editor.js`, strip whitespace-only text nodes between top-level block elements after `marked.parse` in `renderIntoPreview` so newlines between rendered block HTML do not display as blank lines; verify imported markdown shows no blank lines not present in the source.
- [x] 8.3 Add tests covering the zero-margin preview CSS and absence of whitespace-only inter-block nodes after rendering imported markdown; verify with `node --test test/markdown-editor.test.js` and `npm test`.

## 9. Collapse rendered whitespace so preview matches formatted copy text

- [x] 9.1 In `public/markdown-editor.html`, remove `white-space: pre-wrap` from `#mdPreview` so rendered soft line breaks and inter-block whitespace collapse like normal HTML, while preformatted code blocks keep their literal whitespace; verify the preview no longer shows extra spaces/new lines that copy text does not show.
- [x] 9.2 Add tests in `test/markdown-editor.test.js` asserting the preview container does not use `pre-wrap` and that rendered code blocks retain preformatted whitespace; verify with `node --test test/markdown-editor.test.js` and `npm test`.

## 10. Count characters from the rendered preview

- [x] 10.1 In `public/static/scripts/markdown-editor.js`, compute the character count from `mdPreview.textContent.length` in `syncFromPreview`, `clearEditor`, `confirmImport`, and initial load so the count matches the rendered preview text instead of serialized markdown; verify typing, shortcuts, import, clear, and reload all update the count.
- [x] 10.2 Update tests in `test/markdown-editor.test.js` to assert the character count matches the rendered preview text length (including heading shortcuts, imported markdown, and clear); verify with `node --test test/markdown-editor.test.js` and `npm test`.
- [x] 10.3 Update `docs/pages.md` to state the character count reflects the rendered preview text; verify docs match the page.

## 11. Make import close reliably and fix browser DOM collection handling

- [x] 11.1 In `public/static/scripts/markdown-editor.js`, change `stripInterBlockWhitespace` to iterate `childNodes` without `.slice()` (use an index loop or `Array.from`) so it works with real browser `NodeList` collections and never aborts initialization or import rendering.
- [x] 11.2 In `public/static/scripts/markdown-editor.js`, have `confirmImport` close the modal first (or in a `finally`) so activating `Import` always closes the modal, then render the imported markdown and update `#charCount` from the rendered preview text; verify both happen without requiring another edit.
- [x] 11.3 Add regression tests in `test/markdown-editor.test.js` simulating a `NodeList`-like `childNodes` without `.slice()` and asserting import closes the modal and updates the character count automatically; verify with `node --test test/markdown-editor.test.js` and `npm test`.

## Workflow follow-up

- Reconcile or archive the conflicting `render-markdown-preview-inline` change before merging this change's implementation.
- Archive this change after review and implementation are complete.
