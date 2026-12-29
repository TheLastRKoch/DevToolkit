const assert = require('node:assert/strict');
const test = require('node:test');

const { openMarkdownPage, readPage, readScript, sessionsModule } = require('./helpers/pages.js');

const markdownScript = readScript('markdown-editor.js');
const markdownHtml = readPage('markdown-editor.html');

function latestVersion(page) {
    const session = page.storedSession();
    return session ? session.versions[session.versions.length - 1] : null;
}

test('the markdown page declares the shared header with its own options', () => {
    const page = openMarkdownPage(sessionsModule.memoryStorage());

    assert.deepEqual(
        page.optionItems().map((item) => item.textContent),
        ['Toggle margins', 'Import markdown', 'Copy text', 'Copy raw markdown', 'Clear editor'],
    );
    assert.equal(page.titleInput().getAttribute('placeholder'), 'DevToolKit');
    assert.equal(page.document.title, 'Devtoolkit');
});

test('a new markdown session starts empty on the editable preview', () => {
    const page = openMarkdownPage(sessionsModule.memoryStorage());
    assert.equal(page.element('mdInput'), null, 'the raw editor is gone');
    assert.equal(page.element('mdPreview').innerHTML, '<p></p>');
    assert.equal(page.charCount(), '0');
    assert.equal(page.element('importModal').hidden, true, 'the import modal starts hidden');
    assert.equal(page.storedSession(), null, 'an untitled session is not stored');
});

test('markdown text and title are stored on the browser session', () => {
    const storage = sessionsModule.memoryStorage();
    const page = openMarkdownPage(storage);

    page.typeInPreview('# Notes');
    assert.equal(page.element('mdPreview').children[0].tagName, 'H1');
    assert.equal(page.element('mdPreview').children[0].textContent, 'Notes');
    assert.equal(page.charCount(), String('Notes'.length));
    assert.equal(sessionsModule.listAll(storage).length, 0, 'untitled work is not stored');

    page.typeTitle('Scratch pad');
    assert.equal(page.document.title, 'Scratch pad');
    assert.equal(page.titleInput().getAttribute('disabled'), null, 'the title stays editable while focused');
    page.blurTitle();
    assert.equal(page.titleInput().getAttribute('disabled'), 'true', 'the title locks when focus is lost');

    const session = page.storedSession();
    assert.equal(session.kind, 'markdown-editor');
    assert.equal(session.title, 'Scratch pad');
    assert.equal(latestVersion(page).content, '# Notes');
    assert.ok(!('variables' in latestVersion(page)), 'markdown versions carry no variables');
});

test('a later load restores the stored markdown session', () => {
    const storage = sessionsModule.memoryStorage();
    const first = openMarkdownPage(storage);
    first.typeInPreview('## Remember me');
    first.typeTitle('Notes');
    first.hide();

    const reloaded = openMarkdownPage(storage, { sessionId: first.sessionId() });
    assert.equal(reloaded.element('mdPreview').innerHTML, '<p>## Remember me</p>');
    assert.equal(reloaded.charCount(), String('## Remember me'.length));
    assert.equal(reloaded.titleInput().value, 'Notes');
    assert.equal(reloaded.document.title, 'Notes');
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
    assert.equal(latestVersion(page).content, '', 'the cleared content is versioned');
    assert.equal(page.titleInput().value, 'Keep me', 'the title is kept');
});

test('leaving the page snapshots changed markdown and skips unchanged markdown', () => {
    const storage = sessionsModule.memoryStorage();
    const page = openMarkdownPage(storage);
    page.typeInPreview('first');
    page.typeTitle('Notes');
    assert.equal(page.storedSession().versions.length, 1);

    page.hide();
    assert.equal(page.storedSession().versions.length, 1, 'unchanged markdown is not snapshotted twice');

    page.typeInPreview(' second');
    page.unload();
    assert.equal(latestVersion(page).content, 'first second');

    page.typeInPreview('!');
    page.hide();
    assert.equal(page.storedSession().versions.length, 3, 'three snapshots are kept');
});

test('an untitled markdown session with changes is confirmed, a titled one is not', () => {
    const page = openMarkdownPage(sessionsModule.memoryStorage());
    assert.equal(page.beforeUnloadProbe(), false, 'an untouched untitled page does not warn');

    page.typeInPreview('draft');
    assert.equal(page.beforeUnloadProbe(), true, 'an untitled session with changes warns');

    page.typeTitle('Notes');
    page.typeInPreview('saved');
    assert.equal(page.beforeUnloadProbe(), false, 'a titled session is auto-versioned instead');
});

test('the rendered preview is not enclosed in a card panel', () => {
    assert.ok(markdownHtml.includes('id="mdPreview"'), 'the page must keep the preview element');
    assert.doesNotMatch(
        markdownHtml,
        /id="editorWorkspace"[^>]*class="[^"]*\b(?:border|rounded|shadow-sm|overflow-hidden|bg-white)\b/,
        'the workspace must not render a bordered card'
    );
    assert.doesNotMatch(
        markdownHtml,
        /id="mdPreview"[^>]*class="[^"]*\b(?:overflow-auto|bg-white)\b/,
        'the preview must not own a scroll region or card background'
    );
});

test('the markdown page shares the header markup instead of duplicating it', () => {
    assert.ok(markdownHtml.includes('id="pageHeader"'), 'the page mounts the shared header');
    assert.ok(markdownHtml.includes('browser-session.js'), 'the page loads the session store');
    assert.ok(markdownHtml.includes('page-header.js'), 'the page loads the shared header');
    assert.ok(!markdownHtml.includes('breadcrumb') && !markdownScript.includes('breadcrumb'), 'the page must not include breadcrumb markup');
    assert.ok(!/\/api\//.test(markdownScript), 'the page must not call /api/ routes');
});
