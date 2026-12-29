const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

const sessionsModule = require('../public/static/scripts/browser-session.js');
const { openMarkdownPage } = require('./helpers/pages.js');

const htmlPath = path.join(__dirname, '../public/markdown-editor.html');
const jsPath = path.join(__dirname, '../public/static/scripts/markdown-editor.js');
const html = fs.readFileSync(htmlPath, 'utf8');
const script = fs.readFileSync(jsPath, 'utf8');

function flush() {
    return new Promise((resolve) => setImmediate(resolve));
}

function latestContent(page) {
    page.hide();
    const session = page.storedSession();
    return session.versions[session.versions.length - 1].content;
}

test('HTML structure: the preview is the only full-width editing surface', () => {
    assert.ok(html.includes('id="mdPreview"'), 'the preview element must exist');
    assert.match(html, /id="mdPreview"[^>]*contenteditable="true"/, 'the preview must be editable');
    assert.match(html, /id="mdPreview"[^>]*role="textbox"/, 'the preview must expose the textbox role');
    assert.match(html, /id="mdPreview"[^>]*aria-multiline="true"/, 'the preview must allow multiple lines');

    assert.ok(html.includes('id="editorStatusBar"'), 'the character count status bar must exist');
    assert.ok(html.includes('id="charCount"'), 'the character count element must exist');
    assert.ok(html.indexOf('id="mdPreview"') < html.indexOf('id="editorStatusBar"'), 'the status bar sits under the preview');

    assert.ok(!html.includes('id="rawPane"'), 'the raw markdown pane must be removed');
    assert.ok(!html.includes('id="mdInput"'), 'the raw markdown textarea must be removed');
    assert.ok(!html.includes('id="paneDivider"'), 'the pane divider must be removed');
    assert.ok(!html.includes('id="paneDividerMobile"'), 'the mobile pane divider must be removed');
    assert.ok(!html.includes('id="previewStatusBar"'), 'the duplicate preview status bar must be removed');
    assert.ok(!html.includes('btnExpand'), 'per-pane expand/restore controls must be removed');
});

test('HTML structure: the import modal is hidden on load with a large textarea and actions', () => {
    assert.match(html, /id="importModal"[^>]*\bhidden\b/, 'the import modal starts hidden');
    assert.ok(html.includes('id="importDialog"'), 'the dialog element must exist');
    assert.match(html, /id="importDialog"[^>]*role="dialog"/, 'the dialog exposes its ARIA role');
    assert.match(html, /id="importDialog"[^>]*aria-modal="true"/, 'the dialog is modal');
    assert.ok(html.includes('id="importTextarea"'), 'the modal contains a paste textarea');
    assert.ok(html.includes('id="btnImportConfirm"'), 'the modal contains an Import action');
    assert.ok(html.includes('id="btnImportCancel"'), 'the modal contains a Cancel action');
    assert.ok(html.includes('id="btnImportClose"'), 'the modal contains a close action');
});

test('JS has no raw pane or split-view references', () => {
    assert.ok(!script.includes('mdInput'), 'the script must not reference the removed raw editor');
    assert.ok(!script.includes('rawPane'), 'the script must not reference the removed raw pane');
    assert.ok(!script.includes('applyPaneState'), 'the pane expand state machine must be removed');
    assert.ok(!script.includes('focusedPane'), 'the focused pane state must be removed');
    assert.ok(!script.includes('btnExpand'), 'the expand/restore handlers must be removed');
    assert.ok(!/addEventListener\('scroll'/.test(script), 'the script must not synchronize pane scroll');
});

test('Layout styling: full-width editable preview with 200px margins', () => {
    assert.match(html, /id="editorWorkspace"[^>]*class="[^"]*mt-3/, 'editorWorkspace must keep its top margin');
    assert.match(html, /@media\s*\(\s*min-width:\s*768px\s*\)\s*\{[\s\S]*?#editorWorkspace\.editor-margins-enabled\s*\{[\s\S]*?margin-left:\s*200px[\s\S]*?margin-right:\s*200px/, 'editorWorkspace must have 200px margins only for the editor-margins-enabled state');
    assert.ok(html.indexOf('/static/scripts/editor-margins.js') < html.indexOf('/static/scripts/markdown-editor.js'), 'editor-margins.js must load before markdown-editor.js');

    assert.doesNotMatch(html, /id="editorWorkspace"[^>]*class="[^"]*\b(?:border|rounded|shadow-sm|overflow-hidden|bg-white)\b/, 'editorWorkspace must not render a bordered card panel');
    const workspaceRule = html.match(/#editorWorkspace\s*\{([\s\S]*?)\}/);
    assert.ok(workspaceRule, 'editorWorkspace CSS rule must exist');
    assert.doesNotMatch(workspaceRule[1], /[^-]height\s*:/, 'editorWorkspace must not have a fixed height');

    const previewRule = html.match(/#mdPreview\s*\{([\s\S]*?)\}/);
    assert.ok(previewRule, 'mdPreview CSS rule must exist');
    assert.doesNotMatch(previewRule[1], /overflow/, 'mdPreview must not scroll independently');
    assert.doesNotMatch(html, /id="mdPreview"[^>]*class="[^"]*\b(?:overflow-auto|bg-white)\b/, 'mdPreview must not own a scroll region or card background');

    assert.doesNotMatch(html, /#rawPane/, 'the split-pane CSS must be removed');
    assert.doesNotMatch(html, /width:\s*50%/, 'the split 50% width rule must be removed');
    assert.match(html, /#previewPane\s*\{[\s\S]*?width:\s*100%/, 'the preview pane spans the full width');
});

test('Options: margins toggle still works and the new options are listed in order', () => {
    const page = openMarkdownPage(sessionsModule.memoryStorage());
    const workspace = page.element('editorWorkspace');
    assert.equal(workspace.classList.contains('editor-margins-enabled'), false, 'margins must be disabled on load');
    assert.deepEqual(
        page.optionItems().map((item) => item.textContent),
        ['Toggle margins', 'Import markdown', 'Copy text', 'Copy raw markdown', 'Clear editor'],
    );

    page.openOptions();
    page.selectOption(0);
    assert.equal(workspace.classList.contains('editor-margins-enabled'), true, 'selecting Toggle margins enables margins');
    assert.equal(page.element('pageOptionsMenu').hidden, true, 'selecting an option closes the dropdown');
    page.openOptions();
    page.selectOption(0);
    assert.equal(workspace.classList.contains('editor-margins-enabled'), false, 'selecting Toggle margins again disables margins');
});

test('Direct editing updates the markdown source and character count', () => {
    const page = openMarkdownPage(sessionsModule.memoryStorage());
    assert.equal(page.charCount(), '0');
    assert.equal(page.beforeUnloadProbe(), false, 'an untouched untitled page does not warn');

    page.typeInPreview('Hello world');
    assert.equal(page.element('mdPreview').textContent, 'Hello world');
    assert.equal(page.charCount(), '11');
    assert.equal(page.beforeUnloadProbe(), true, 'an untitled session with edits warns');
});

test('Spaces and new lines are editable and persist with the session', () => {
    const page = openMarkdownPage(sessionsModule.memoryStorage());
    page.typeInPreview('Hello   spaced');
    page.pressEnter();
    page.typeInPreview('Second line');

    assert.equal(page.element('mdPreview').children.length, 2, 'Enter creates a new editable block');
    assert.equal(page.element('mdPreview').children[0].textContent, 'Hello   spaced');
    assert.equal(page.element('mdPreview').children[1].textContent, 'Second line');

    page.typeTitle('Spaced notes');
    assert.equal(latestContent(page), 'Hello   spaced\nSecond line');
});

test('Heading shortcuts convert on line start and keep typing inside the heading', () => {
    const cases = [
        { prefix: '# ', tag: 'H1', text: 'Title', expected: '# Title' },
        { prefix: '## ', tag: 'H2', text: 'Subtitle', expected: '## Subtitle' },
        { prefix: '### ', tag: 'H3', text: 'Deep', expected: '### Deep' },
    ];
    for (const entry of cases) {
        const page = openMarkdownPage(sessionsModule.memoryStorage());
        page.typeInPreview(entry.prefix);
        const block = page.element('mdPreview').children[0];
        assert.equal(block.tagName, entry.tag, `${entry.prefix} must create ${entry.tag}`);
        const caret = page.caret();
        assert.ok(
            caret.node === block || caret.node.parentNode === block,
            'the caret must stay inside the converted block',
        );

        page.typeInPreview(entry.text);
        assert.equal(page.element('mdPreview').children[0], block, 'further typing stays in the converted heading');
        assert.equal(block.textContent, entry.text);
        assert.equal(page.charCount(), String(entry.text.length));

        page.typeTitle('Heading');
        assert.equal(latestContent(page), entry.expected);
    }
});

test('Double-angle prefix converts into a blockquote and keeps typing inside it', () => {
    const page = openMarkdownPage(sessionsModule.memoryStorage());
    page.typeInPreview('>> ');
    const block = page.element('mdPreview').children[0];
    assert.equal(block.tagName, 'BLOCKQUOTE');

    page.typeInPreview('Quoted');
    assert.equal(page.element('mdPreview').children[0], block);
    assert.equal(block.textContent, 'Quoted');
    assert.equal(page.charCount(), String('Quoted'.length));

    page.typeTitle('Quote');
    assert.equal(latestContent(page), '>> Quoted');
});

test('Triple backticks create a fenced code block and keep typing inside it', () => {
    const storage = sessionsModule.memoryStorage();
    const page = openMarkdownPage(storage);
    page.typeInPreview('```');
    const block = page.element('mdPreview').children[0];
    assert.equal(block.tagName, 'PRE');
    assert.equal(block.children[0].tagName, 'CODE');
    const caret = page.caret();
    assert.ok(
        caret.node === block.children[0] || caret.node.parentNode === block.children[0],
        'the caret must be placed inside the code element',
    );

    page.typeInPreview('const x = 1;');
    assert.equal(page.element('mdPreview').children[0], block, 'further typing stays in the code block');
    assert.equal(block.children[0].textContent, 'const x = 1;');
    assert.equal(page.charCount(), String('const x = 1;'.length));

    page.typeTitle('Snippet');
    assert.equal(latestContent(page), '```\nconst x = 1;\n```');

    const reloaded = openMarkdownPage(storage, { sessionId: page.sessionId() });
    assert.equal(reloaded.charCount(), String('```\nconst x = 1;\n```'.length), 'reloading restores the fenced code block');
    assert.equal(reloaded.titleInput().value, 'Snippet');
});

test('Backtick-delimited text becomes inline code and serializes with backticks', () => {
    const page = openMarkdownPage(sessionsModule.memoryStorage());
    page.typeInPreview('Use `code`');
    const block = page.element('mdPreview').children[0];
    assert.equal(block.children[0].tagName, 'CODE');
    assert.equal(block.children[0].textContent, 'code');
    assert.equal(page.charCount(), String('Use code'.length));

    page.typeInPreview(' here');
    assert.equal(block.textContent, 'Use code here');
    assert.equal(block.children[0].tagName, 'CODE');
    assert.equal(page.charCount(), String('Use code here'.length));

    page.typeTitle('Code');
    assert.equal(latestContent(page), 'Use `code` here');
});

test('Imported multi-line markdown keeps its new lines after editing and copying raw', async () => {
    const page = openMarkdownPage(sessionsModule.memoryStorage());
    page.openImportModal();
    page.typeImportText('line one\nline two\nline three');
    page.confirmImport();
    assert.equal(page.charCount(), String('line one\nline two\nline three'.length));

    page.typeInPreview('!');
    assert.equal(page.charCount(), String('line one\nline two\nline three!'.length), 'editing does not add new lines');

    const plainWrites = [];
    page.window.navigator = {
        clipboard: {
            writeText: (text) => {
                plainWrites.push(text);
                return Promise.resolve();
            },
        },
    };
    page.openOptions();
    page.selectOption(3);
    await flush();
    assert.deepEqual(plainWrites, ['line one\nline two\nline three!'], 'copy raw markdown has no added new lines');
});

test('Heading blocks serialize with a new line after them and ordinary blocks with one', () => {
    const page = openMarkdownPage(sessionsModule.memoryStorage());
    page.typeInPreview('# Title');
    page.pressEnter();
    page.typeInPreview('Body line');
    page.typeTitle('Heading newline');
    assert.equal(latestContent(page), '# Title\n\nBody line');
});

test('Edits persist to the browser session and round-trip on reload', () => {
    const storage = sessionsModule.memoryStorage();
    const first = openMarkdownPage(storage);
    first.typeInPreview('# Notes');
    first.typeTitle('Notes');
    first.hide();

    const reloaded = openMarkdownPage(storage, { sessionId: first.sessionId() });
    assert.equal(reloaded.element('mdPreview').innerHTML, '<p># Notes</p>');
    assert.equal(reloaded.titleInput().value, 'Notes');
    assert.equal(reloaded.charCount(), '7');

    reloaded.typeInPreview('!');
    assert.equal(reloaded.charCount(), String('Notes!'.length), 'the count follows the rendered heading text');
    assert.equal(latestContent(reloaded), '# Notes!');
});

test('Character count reflects rendered preview text for imported markdown', () => {
    const page = openMarkdownPage(sessionsModule.memoryStorage(), {
        marked: { parse: (text) => (text ? '<h1>Title</h1>\n<p>Body</p>\n' : '') },
    });
    page.openImportModal();
    page.typeImportText('# Title\n\nBody');
    page.confirmImport();
    assert.equal(page.charCount(), String(page.element('mdPreview').textContent.length));
    assert.equal(page.charCount(), String('TitleBody'.length), 'markdown syntax is not counted');
    page.typeTitle('Rendered count');
    page.hide();
    assert.equal(latestContent(page), '# Title\n\nBody');
});

test('Clear editor empties the preview and keeps the title', () => {
    const storage = sessionsModule.memoryStorage();
    const page = openMarkdownPage(storage);
    page.typeInPreview('# Keep my title');
    page.typeTitle('Keep me');

    page.openOptions();
    page.selectOption(4);

    assert.equal(page.element('mdPreview').innerHTML, '<p></p>');
    assert.equal(page.charCount(), '0');
    page.hide();
    assert.equal(latestContent(page), '', 'the cleared content is versioned');
    assert.equal(page.titleInput().value, 'Keep me', 'the title is kept');
});

test('Preview CSS resets paragraph margins so imported lines have zero extra spacing', () => {
    assert.match(html, /#mdPreview p\s*\{[\s\S]*?margin-top:\s*0;[\s\S]*?margin-bottom:\s*0;/, 'paragraphs must have zero top and bottom margin');
});

test('Preview CSS collapses rendered whitespace while preformatted code retains it', () => {
    const previewRule = html.match(/#mdPreview\s*\{([\s\S]*?)\}/);
    assert.ok(previewRule, 'mdPreview CSS rule must exist');
    assert.doesNotMatch(previewRule[1], /white-space\s*:\s*pre-wrap/, 'the preview must not render source whitespace with pre-wrap');
    assert.match(html, /#mdPreview pre code\s*\{[\s\S]*?\}/, 'preformatted code styling must remain');
    assert.ok(!/#mdPreview pre code\s*\{[\s\S]*?white-space\s*:\s*normal/.test(html), 'code blocks must keep preformatted whitespace');
});

test('Rendering imported markdown removes whitespace-only inter-block text nodes', () => {
    const page = openMarkdownPage(sessionsModule.memoryStorage(), {
        marked: { parse: (text) => (text ? '<h1>Title</h1>\n<p>Body</p>\n' : '') },
    });
    page.openImportModal();
    page.typeImportText('# Title\n\nBody');
    page.confirmImport();

    const preview = page.element('mdPreview');
    const topLevel = preview.childNodes;
    assert.equal(topLevel.length, 2, 'only rendered block elements remain at the top level');
    assert.deepEqual(topLevel.map((node) => node.tagName), ['H1', 'P']);
    assert.ok(topLevel.every((node) => node.nodeType === 1), 'no whitespace-only text nodes remain between blocks');
    assert.equal(preview.innerHTML, '<h1>Title</h1><p>Body</p>', 'inter-block newlines are not displayed');
});

test('Import closes the modal and updates the character count with a NodeList-like preview', () => {
    const page = openMarkdownPage(sessionsModule.memoryStorage(), {
        marked: { parse: (text) => (text ? '<h1>Title</h1>\n<p>Body</p>\n' : '') },
    });
    const preview = page.element('mdPreview');
    const internal = preview.childNodes;
    Object.defineProperty(preview, 'childNodes', {
        configurable: true,
        get() {
            const list = { length: internal.length };
            for (let index = 0; index < internal.length; index += 1) {
                list[index] = internal[index];
            }
            return list;
        },
    });

    page.openImportModal();
    assert.equal(page.isImportModalOpen(), true);
    page.typeImportText('# Title\n\nBody');
    page.confirmImport();

    assert.equal(page.isImportModalOpen(), false, 'activating Import closes the modal automatically');
    assert.equal(page.charCount(), String('TitleBody'.length), 'character count updates from the rendered preview');
});

test('Import markdown opens a modal and importing replaces and persists the content', () => {
    const storage = sessionsModule.memoryStorage();
    const page = openMarkdownPage(storage);
    page.typeInPreview('Old content');
    page.typeTitle('Import doc');

    assert.equal(page.isImportModalOpen(), false, 'the modal starts hidden');
    page.openImportModal();
    assert.equal(page.isImportModalOpen(), true, 'Import markdown opens the modal');
    assert.equal(page.element('importTextarea')._focused, true, 'the textarea receives focus');

    page.typeImportText('# Imported\n\nBody');
    page.confirmImport();
    assert.equal(page.isImportModalOpen(), false, 'importing closes the modal');
    assert.equal(page.element('mdPreview').innerHTML, '<p># Imported\n\nBody</p>');
    assert.equal(page.charCount(), String('# Imported\n\nBody'.length));
    assert.equal(latestContent(page), '# Imported\n\nBody', 'imported content replaces the previous content');
});

test('Cancelling or closing the import modal leaves the content unchanged', () => {
    const page = openMarkdownPage(sessionsModule.memoryStorage());
    page.typeInPreview('Keep this');
    page.openImportModal();
    page.typeImportText('# Should not import');
    page.cancelImport();
    assert.equal(page.isImportModalOpen(), false);
    assert.equal(page.element('mdPreview').textContent, 'Keep this');

    page.openImportModal();
    page.typeImportText('# Should not import');
    page.escapeImportModal();
    assert.equal(page.isImportModalOpen(), false, 'Escape closes the modal');
    assert.equal(page.element('mdPreview').textContent, 'Keep this');

    page.openImportModal();
    page.typeImportText('# Should not import');
    page.closeImportModal();
    assert.equal(page.isImportModalOpen(), false, 'the close action closes the modal');
    assert.equal(page.element('mdPreview').textContent, 'Keep this');
});

test('Copy text writes the rendered preview as rich text with a plain-text fallback', async () => {
    const page = openMarkdownPage(sessionsModule.memoryStorage());
    page.typeInPreview('Hello');
    const writes = [];
    const plainWrites = [];
    class FakeClipboardItem {
        constructor(items) {
            this.items = items;
        }
    }
    page.window.ClipboardItem = FakeClipboardItem;
    page.window.navigator = {
        clipboard: {
            write: (items) => {
                writes.push(items);
                return Promise.resolve();
            },
            writeText: (text) => {
                plainWrites.push(text);
                return Promise.resolve();
            },
        },
    };

    page.openOptions();
    page.selectOption(2);
    await flush();

    assert.equal(writes.length, 1, 'the rich clipboard API is used when available');
    assert.equal(plainWrites.length, 0);
    const item = writes[0][0];
    assert.ok(item instanceof FakeClipboardItem);
    assert.equal(await item.items['text/html'].text(), '<p>Hello</p>');
    assert.equal(await item.items['text/plain'].text(), 'Hello');
    assert.equal(page.element('mdPreview').textContent, 'Hello', 'copying does not change the preview');
});

test('Copy text falls back to plain clipboard writes when rich clipboard is unavailable', async () => {
    const page = openMarkdownPage(sessionsModule.memoryStorage());
    page.typeInPreview('Hello');
    const plainWrites = [];
    page.window.ClipboardItem = undefined;
    page.window.navigator = {
        clipboard: {
            writeText: (text) => {
                plainWrites.push(text);
                return Promise.resolve();
            },
        },
    };

    page.openOptions();
    page.selectOption(2);
    await flush();

    assert.deepEqual(plainWrites, ['Hello']);
});

test('Copy text with an empty preview completes without errors', async () => {
    const page = openMarkdownPage(sessionsModule.memoryStorage());
    const writes = [];
    page.window.navigator = {
        clipboard: {
            writeText: (text) => {
                writes.push(text);
                return Promise.resolve();
            },
        },
    };

    page.openOptions();
    page.selectOption(2);
    await flush();

    assert.deepEqual(writes, ['']);
    assert.equal(page.element('mdPreview').innerHTML, '<p></p>', 'the editor content is unchanged');
});

test('Copy raw markdown copies the edited markdown source as plain text', async () => {
    const page = openMarkdownPage(sessionsModule.memoryStorage());
    page.typeInPreview('# Notes');
    const plainWrites = [];
    page.window.navigator = {
        clipboard: {
            writeText: (text) => {
                plainWrites.push(text);
                return Promise.resolve();
            },
        },
    };

    page.openOptions();
    page.selectOption(3);
    await flush();
    assert.deepEqual(plainWrites, ['# Notes']);

    page.typeInPreview('!');
    page.openOptions();
    page.selectOption(3);
    await flush();
    assert.deepEqual(plainWrites, ['# Notes', '# Notes!']);
});

test('Clipboard failures warn without throwing or modifying content', async () => {
    const page = openMarkdownPage(sessionsModule.memoryStorage());
    page.typeInPreview('Hello');
    page.window.ClipboardItem = undefined;
    page.window.navigator = {
        clipboard: {
            writeText: () => Promise.reject(new Error('denied')),
        },
    };

    page.openOptions();
    page.selectOption(3);
    await flush();

    assert.equal(page.element('mdPreview').textContent, 'Hello', 'the editor content is never modified');
    assert.equal(page.element('pageHeaderStatus').hidden, false);
    assert.match(page.element('pageHeaderStatus').textContent, /copy/i);
});
