# markdown-editor-page Specification

## Purpose
Defines page-level layout requirements for the Markdown Editor page, ensuring adequate vertical separation between the shared page header controls and the editor workspace panes.

## Requirements

### Requirement: Vertical separation between page header and editor workspace
The markdown editor page (`/markdown-editor`) SHALL provide vertical separation between the shared page header row (`#pageHeader`) and the editor workspace container (`#editorWorkspace`), ensuring the options dropdown and title input do not visually touch or stick to the top border of the editor panes.

#### Scenario: Spacing separates header from editor panes
- **WHEN** the user views the `/markdown-editor` page on mobile, tablet, or desktop viewports
- **THEN** vertical margin space exists between the bottom of the shared page header row and the top of `#editorWorkspace`
- **AND** the options toggle and title input are visually separated from the raw markdown textarea and preview pane

### Requirement: The preview is the full-width editing surface

On `/markdown-editor` the rendered markdown preview SHALL occupy the full editor
workspace width and SHALL be the page's only editing surface. The raw markdown
textarea, raw editor pane, pane divider, and per-pane expand/restore controls
SHALL be removed.

#### Scenario: The raw markdown pane is gone

- **WHEN** the user opens `/markdown-editor`
- **THEN** the page shows the rendered preview without a raw markdown textarea or a side-by-side split
- **AND** the preview spans the workspace width, subject to the `Toggle margins` inset when enabled

#### Scenario: No expand/restore controls remain

- **WHEN** the user views `/markdown-editor`
- **THEN** no per-pane expand or restore controls are shown

#### Scenario: Narrow and wide viewports both show the full preview

- **WHEN** the user views `/markdown-editor` on a narrow or wide viewport
- **THEN** the preview is the single visible editing surface, with no stacked raw editor pane

### Requirement: The preview can be edited directly

The rendered preview SHALL accept direct editing: the user SHALL be able to move
the caret, modify text, add spaces, and insert new lines. Direct edits SHALL
update the page's markdown content, character count, and stored session content.

#### Scenario: Editing text updates the markdown content

- **WHEN** the user edits text inside the preview
- **THEN** the markdown content used for copying, session storage, and character count reflects the edit

#### Scenario: Adding spaces and new lines works

- **WHEN** the user types spaces or presses Enter inside the preview
- **THEN** the spaces or new lines appear in the edited content and are persisted with the session

#### Scenario: Edits persist to the browser session

- **WHEN** the user edits a titled session and leaves the page
- **THEN** the stored session version contains the edited content and reopening the session restores those edits
- **AND** an untitled session with edits is treated as unsaved work like before

### Requirement: Typing shortcuts convert markdown while editing

While editing the preview, the page SHALL convert the recognized markdown
prefixes and delimiters into their rendered forms: `# ` into an `h1` heading,
`## ` into an `h2` heading, `### ` into an `h3` heading, backtick-delimited text
into inline code, `>> ` into a blockquote, and ` ``` ` into a fenced code block.

#### Scenario: Heading shortcuts convert at line start

- **WHEN** the user types `# `, `## `, or `### ` at the start of a line in the preview
- **THEN** the line becomes an `h1`, `h2`, or `h3` heading respectively and further typing stays inside that heading

#### Scenario: Backticks create inline code

- **WHEN** the user types backtick-delimited text such as `` `code` `` in the preview
- **THEN** the delimited text renders as inline code

#### Scenario: Double-angle prefix creates a blockquote

- **WHEN** the user types `>> ` at the start of a line in the preview
- **THEN** the line becomes a blockquote and further typing stays inside that blockquote

#### Scenario: Triple backticks create a fenced code block

- **WHEN** the user types ` ``` ` at the start of a line in the preview
- **THEN** the line becomes a rendered code block and the caret is placed inside it so further typing stays as preformatted code

#### Scenario: Code block serializes with fences

- **WHEN** the user copies raw markdown, persists the session, or leaves a code block created by the shortcut
- **THEN** the markdown source contains the code block enclosed in ` ``` ` fences on their own lines

### Requirement: Options menu provides import and copy actions

The shared Options dropdown on `/markdown-editor` SHALL include `Import
markdown`, `Copy text`, and `Copy raw markdown` in addition to the existing
`Toggle margins` and `Clear editor` options. Selecting an option SHALL close the
dropdown before performing its action.

#### Scenario: The new options are listed

- **WHEN** the user opens the Options dropdown on `/markdown-editor`
- **THEN** it lists `Toggle margins`, `Import markdown`, `Copy text`, `Copy raw markdown`, and `Clear editor`

#### Scenario: Selecting an option closes the dropdown

- **WHEN** the user selects any of the listed options
- **THEN** the dropdown closes and the selected action runs

### Requirement: Import markdown opens a paste modal

Selecting `Import markdown` SHALL open a modal containing a large rectangular
textarea and an `Import` action. Activating `Import` SHALL replace the editor
content with the textarea's markdown and render it in the preview.

#### Scenario: The modal opens with a paste area

- **WHEN** the user selects `Import markdown`
- **THEN** a modal opens containing a large rectangular textarea and an `Import` button

#### Scenario: Importing renders the pasted markdown

- **WHEN** the user pastes raw markdown into the modal's textarea and activates `Import`
- **THEN** the modal closes, the preview renders the imported markdown, and the markdown content and character count reflect the imported text as rendered in the preview

#### Scenario: Import closes the modal and updates the character count automatically

- **WHEN** the user activates `Import`
- **THEN** the modal closes immediately without requiring a further action
- **AND** the character count updates to the rendered preview text length without requiring an additional edit

#### Scenario: Import replaces previous content

- **WHEN** the editor already contains content and the user imports different markdown
- **THEN** the previous content is replaced by the imported markdown

#### Scenario: Imported content is persisted

- **WHEN** the user imports markdown into a titled session and leaves the page
- **THEN** the stored session version contains the imported markdown

#### Scenario: Imported line breaks are preserved without added new lines

- **WHEN** the user imports multi-line markdown and then edits, persists, or copies raw markdown
- **THEN** ordinary lines keep their original newlines and no additional blank lines are inserted between them

#### Scenario: New lines appear only after headings

- **WHEN** the preview is serialized to markdown
- **THEN** a new line is emitted immediately after `# `, `## `, or `### ` headings, and no other extra new lines are added

#### Scenario: Imported lines render with zero extra line spacing

- **WHEN** the user imports markdown and the preview renders its lines
- **THEN** ordinary lines and paragraphs render with no extra vertical spacing (zero top/bottom margin) and no blank lines caused by whitespace between rendered block elements

#### Scenario: Rendered preview matches formatted copy-text output

- **WHEN** the preview renders imported markdown that contains soft line breaks or whitespace between blocks
- **THEN** that source whitespace collapses as normal HTML whitespace so the preview shows no extra spaces or line breaks not present in the formatted output
- **AND** literal whitespace inside fenced code blocks is preserved

#### Scenario: Import can be cancelled

- **WHEN** the user cancels or closes the modal without activating `Import`
- **THEN** the editor content and preview are unchanged

#### Scenario: Preview rendering works with browser DOM collections

- **WHEN** the page renders, imports, or clears markdown in a browser where `childNodes` is an array-like `NodeList`
- **THEN** rendering completes without throwing and the preview input handling and character count remain wired

### Requirement: Copy text copies the rendered preview as rich text

Selecting `Copy text` SHALL copy the current rendered preview content to the
clipboard as rich text with a plain-text fallback.

#### Scenario: Copying rich text writes HTML

- **WHEN** the user selects `Copy text` with rendered markdown in the preview
- **THEN** the clipboard receives an HTML representation of the rendered preview content and a plain-text fallback

#### Scenario: Copying rich text with an empty preview

- **WHEN** the user selects `Copy text` while the preview is empty
- **THEN** the action completes without errors and the editor content is unchanged

### Requirement: Copy raw markdown copies the markdown source

Selecting `Copy raw markdown` SHALL copy the current markdown source to the
clipboard as plain text.

#### Scenario: Copying raw markdown writes plain text

- **WHEN** the user selects `Copy raw markdown`
- **THEN** the clipboard receives the current markdown source as plain text

#### Scenario: Editing is reflected in copied raw markdown

- **WHEN** the user edits the preview and then selects `Copy raw markdown`
- **THEN** the copied text reflects the edited markdown content

### Requirement: Existing page behavior is preserved

The markdown editor SHALL keep its shared page header and title behavior,
workspace margins toggle, `Clear editor` option, live character count, and
browser session persistence, adapted to the single preview surface.

#### Scenario: Clear editor empties the preview

- **WHEN** the user selects `Clear editor`
- **THEN** the preview and markdown content become empty, the character count is zero, and the title is kept

#### Scenario: Toggle margins still insets the workspace

- **WHEN** the user selects `Toggle margins`
- **THEN** the workspace margins inset the full-width preview on viewports 768 px and wider and toggle off again on the next selection

#### Scenario: Character count tracks the preview content

- **WHEN** the user types, edits, applies a shortcut, imports, or clears content
- **THEN** the displayed character count matches the character length of the rendered preview text in `#mdPreview`
