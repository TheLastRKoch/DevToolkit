/**
 * Page harnesses for the DevToolkit pages.
 *
 * Each harness builds a mock DOM for the page's elements, runs the page script in
 * the sandbox provided by helpers/mock-dom.js, and exposes the elements, the
 * shared header, the session store, and the navigate-away events so tests can
 * assert browser-stored state.
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const sessionsModule = require('../../public/static/scripts/browser-session.js');
const pageHeaderModule = require('../../public/static/scripts/page-header.js');
const codeLanguageModule = require('../../public/static/scripts/code-language.js');
const editorMarginsModule = require('../../public/static/scripts/editor-margins.js');
const editorTextWrapModule = require('../../public/static/scripts/editor-text-wrap.js');
const { createDom, createWindow, runScript, withDocument } = require('./mock-dom.js');

const root = path.join(__dirname, '../..');

function readScript(file) {
    return fs.readFileSync(path.join(root, 'public/static/scripts', file), 'utf8');
}

function readPage(file) {
    return fs.readFileSync(path.join(root, 'public', file), 'utf8');
}

function sessionGlobals({ storage, clock }) {
    return Object.assign({}, sessionsModule, {
        browserStorage: () => storage,
        openStore: (kind, target, options) => sessionsModule.openStore(
            kind,
            target,
            Object.assign({}, options, clock ? { now: clock } : {}),
        ),
    });
}

function storedSession(storage, kind, id) {
    let targetId = id;
    if (targetId === undefined || targetId === null) {
        const matches = sessionsModule.listAll(storage).filter((session) => session.kind === kind);
        if (matches.length !== 1) {
            return null;
        }
        targetId = matches[0].id;
    }
    const raw = storage.getItem(sessionsModule.sessionKey(kind, targetId));
    return raw ? JSON.parse(raw) : null;
}

/** Seeds a stored, titled session so a page load can restore it. */
function seedSession(storage, kind, { title, content, variables }, clock, id) {
    const options = Object.assign(
        {},
        clock ? { now: clock } : {},
        id === undefined || id === null ? {} : { sessionId: id },
    );
    const store = sessionsModule.openStore(kind, storage, options);
    store.save({ title, content, variables });
    store.snapshot();
    return store;
}

function pageHarness({ dom, window, kind, storage }) {
    const headerElement = () => dom.document.getElementById('pageHeader').children[0];
    const sessionId = () => sessionsModule.sessionIdFromPath(window.location.pathname, kind);

    return {
        document: dom.document,
        window,
        element: (id) => dom.document.getElementById(id),
        headerElement,
        sessionId,
        url: () => window.location.pathname,
        titleInput: () => dom.document.getElementById('pageTitleInput'),
        optionItems: () => dom.document.getElementById('pageOptionsMenu').children.map((item) => item.children[0]),
        openOptions: () => dom.document.getElementById('pageOptionsToggle').dispatch('click', { preventDefault() {} }),
        selectOption: (index) => dom.document.getElementById('pageOptionsMenu').children[index].children[0].dispatch('click', {}),
        /** Types into an element and fires its input event, like a user would. */
        type: (id, value) => {
            const element = dom.document.getElementById(id);
            element.value = value;
            element.dispatch('input', {});
        },
        /** Types a title into the shared header's textbox. */
        typeTitle: (value) => {
            const input = dom.document.getElementById('pageTitleInput');
            input.value = value;
            input.dispatch('input', {});
        },
        blurTitle: () => {
            dom.document.getElementById('pageTitleInput').dispatch('blur', {});
        },
        /** Leaves the tab: the visibility change a page snapshots on. */
        hide: () => {
            dom.document.visibilityState = 'hidden';
            dom.document.dispatch('visibilitychange', {});
        },
        show: () => {
            dom.document.visibilityState = 'visible';
            dom.document.dispatch('visibilitychange', {});
        },
        unload: () => window.dispatch('pagehide', {}),
        beforeUnloadProbe: () => {
            let prevented = false;
            window.dispatch('beforeunload', {
                preventDefault() {
                    prevented = true;
                },
                set returnValue(value) {
                    prevented = true;
                },
            });
            return prevented;
        },
        storedSession: () => storedSession(storage, kind, sessionId()),
    };
}

function buildHarness({ ids, script, globals, storage, kind, clock, sessionId }) {
    const dom = createDom(ids.concat(['pageHeader']));
    const window = createWindow(sessionsModule.pagePath(kind, sessionId));
    window.requestAnimationFrame = (cb) => cb();
    runScript(script, {
        document: dom.document,
        window,
        globals: Object.assign({}, globals, {
            DevToolkitSessions: sessionGlobals({ storage, clock }),
            DevToolkitPageHeader: withDocument(pageHeaderModule, dom.document),
            DevToolkitEditorMargins: editorMarginsModule,
            DevToolkitEditorTextWrap: withDocument(editorTextWrapModule, dom.document),
        }),
    });
    return pageHarness({ dom, window, kind, storage });
}

function openTemplatePage(storage, { clock, sessionId } = {}) {
    return buildHarness({
        ids: ['txtInput', 'txtOutput', 'txtVariables', 'variablesPanel', 'templatePanel', 'templateTab', 'variablesTab', 'currentYear'],
        script: readScript('template.js'),
        storage,
        clock,
        sessionId,
        kind: 'template',
        globals: {},
    });
}

function textNodesIn(node, out) {
    const children = node.childNodes || [];
    for (const child of children) {
        if (child.nodeType === 3) {
            out.push(child);
        } else if (child.nodeType === 1) {
            textNodesIn(child, out);
        }
    }
    return out;
}

function setSelectionCaret(page, node, offset) {
    page.window.getSelection().collapse(node, offset);
}

function placeCaretAtEnd(page, preview) {
    const textNodes = textNodesIn(preview, []);
    if (textNodes.length > 0) {
        const last = textNodes[textNodes.length - 1];
        setSelectionCaret(page, last, last.nodeValue.length);
        return;
    }
    const blocks = preview.children;
    if (blocks.length > 0) {
        setSelectionCaret(page, blocks[blocks.length - 1], 0);
        return;
    }
    const paragraph = page.document.createElement('p');
    preview.appendChild(paragraph);
    setSelectionCaret(page, paragraph, 0);
}

function insertTextAtCaret(page, preview, char) {
    const selection = page.window.getSelection();
    let node = selection.anchorNode;
    let offset = selection.anchorOffset;
    if (!node || !preview.contains(node)) {
        placeCaretAtEnd(page, preview);
        node = selection.anchorNode;
        offset = selection.anchorOffset;
    }
    if (node.nodeType === 3) {
        const value = node.nodeValue;
        node.nodeValue = value.slice(0, offset) + char + value.slice(offset);
        setSelectionCaret(page, node, offset + char.length);
        return;
    }
    if (node.nodeType === 1) {
        const childNodes = node.childNodes;
        if (offset < childNodes.length) {
            const child = childNodes[offset];
            if (child.nodeType === 3) {
                child.nodeValue = char + child.nodeValue;
                setSelectionCaret(page, child, char.length);
                return;
            }
            const textNode = page.document.createTextNode(char);
            node.insertBefore(textNode, child);
            setSelectionCaret(page, textNode, char.length);
            return;
        }
        const last = childNodes[childNodes.length - 1];
        if (last && last.nodeType === 3) {
            last.nodeValue += char;
            setSelectionCaret(page, last, last.nodeValue.length);
            return;
        }
        const textNode = page.document.createTextNode(char);
        node.appendChild(textNode);
        setSelectionCaret(page, textNode, char.length);
    }
}

function directBlockOf(preview, node) {
    let current = node;
    if (current && current.nodeType === 3) {
        current = current.parentNode;
    }
    while (current && current !== preview) {
        if (current.parentNode === preview && current.nodeType === 1) {
            return current;
        }
        current = current.parentNode;
    }
    return null;
}

function caretTextOffset(block, node, offset) {
    const textNodes = textNodesIn(block, []);
    if (node && node.nodeType === 3) {
        let count = 0;
        for (const textNode of textNodes) {
            if (textNode === node) {
                return count + offset;
            }
            count += textNode.nodeValue.length;
        }
        return count;
    }
    if (node === block) {
        const total = (block.textContent || '').length;
        if (offset >= block.childNodes.length) {
            return total;
        }
        let count = 0;
        for (let index = 0; index < offset; index += 1) {
            const child = block.childNodes[index];
            count += child.nodeType === 3 ? child.nodeValue.length : (child.textContent || '').length;
        }
        return count;
    }
    return (block.textContent || '').length;
}

function openMarkdownPage(storage, { clock, sessionId, marked } = {}) {
    const page = buildHarness({
        ids: [
            'mdPreview', 'charCount', 'previewPane', 'editorWorkspace', 'currentYear',
            'importModal', 'importDialog', 'importModalTitle', 'importTextarea',
            'btnImportConfirm', 'btnImportCancel', 'btnImportClose',
        ],
        script: readScript('markdown-editor.js'),
        storage,
        clock,
        sessionId,
        kind: 'markdown-editor',
        globals: { marked: marked || { parse: (text) => `<p>${text}</p>` } },
    });

    page.previewHtml = () => page.element('mdPreview').innerHTML;
    page.charCount = () => page.element('charCount').textContent;
    page.caret = () => {
        const selection = page.window.getSelection();
        return { node: selection.anchorNode, offset: selection.anchorOffset };
    };
    page.setCaret = (node, offset) => setSelectionCaret(page, node, offset);
    page.caretAtEnd = () => placeCaretAtEnd(page, page.element('mdPreview'));
    page.typeInPreview = (text) => {
        const preview = page.element('mdPreview');
        for (const char of Array.from(String(text))) {
            insertTextAtCaret(page, preview, char);
            preview.dispatch('input', { inputType: 'insertText', data: char });
        }
    };
    page.pressEnter = () => {
        const preview = page.element('mdPreview');
        const selection = page.window.getSelection();
        const block = directBlockOf(preview, selection.anchorNode);
        if (!block) {
            const paragraph = page.document.createElement('p');
            preview.appendChild(paragraph);
            setSelectionCaret(page, paragraph, 0);
            preview.dispatch('input', { inputType: 'insertParagraph' });
            return;
        }
        const text = block.textContent || '';
        const offset = caretTextOffset(block, selection.anchorNode, selection.anchorOffset);
        block.textContent = text.slice(0, offset);
        const next = page.document.createElement('p');
        const after = text.slice(offset);
        if (after !== '') {
            next.textContent = after;
        }
        const children = preview.childNodes;
        const index = children.indexOf(block);
        const reference = index >= 0 && index + 1 < children.length ? children[index + 1] : null;
        preview.insertBefore(next, reference);
        setSelectionCaret(page, next, 0);
        preview.dispatch('input', { inputType: 'insertParagraph' });
    };
    page.isImportModalOpen = () => !page.element('importModal').hidden;
    page.openImportModal = () => {
        page.openOptions();
        page.selectOption(1);
    };
    page.typeImportText = (value) => {
        page.element('importTextarea').value = value;
    };
    page.confirmImport = () => page.element('btnImportConfirm').dispatch('click', {});
    page.cancelImport = () => page.element('btnImportCancel').dispatch('click', {});
    page.closeImportModal = () => page.element('btnImportClose').dispatch('click', {});
    page.escapeImportModal = () => page.document.dispatch('keydown', { key: 'Escape' });
    return page;
}

function createQuillStub() {
    const conversions = [];
    const instances = [];
    function Quill(selector, options) {
        const matchers = [];
        const root = {
            innerHTML: '',
            contains: (node) => node === root,
        };
        const instance = {
            selector,
            options,
            contents: null,
            appliedSource: null,
            handlers: {},
            root,
            matchers,
            clipboard: {
                convert: ({ html }) => {
                    conversions.push(html);
                    return { ops: [{ insert: html === '' ? '\n' : html }] };
                },
                addMatcher: (matcherSelector, matcher) => {
                    matchers.push({ selector: matcherSelector, matcher });
                },
            },
            setContents: (delta, source) => {
                instance.contents = delta;
                instance.appliedSource = source;
            },
            on: (type, handler) => {
                instance.handlers[type] = handler;
            },
            emit: (type, ...args) => {
                (instance.handlers[type] || [])(...args);
            },
        };
        instances.push(instance);
        return instance;
    }
    return { Quill, instances, conversions };
}

/** Renders a pasted delta the way Quill would insert it, for stored-HTML assertions. */
function renderDeltaHtml(delta) {
    return (delta.ops || []).map((op) => {
        if (typeof op.insert !== 'string') {
            return '';
        }
        const styles = [];
        if (op.attributes && op.attributes.color) {
            styles.push(`color: ${op.attributes.color}`);
        }
        if (op.attributes && op.attributes.background) {
            styles.push(`background-color: ${op.attributes.background}`);
        }
        const data = [];
        if (op.attributes && op.attributes.font) {
            data.push(`data-font="${op.attributes.font}"`);
        }
        if (op.attributes && op.attributes.size) {
            data.push(`data-size="${op.attributes.size}"`);
        }
        if (op.attributes && op.attributes.header) {
            data.push(`data-header="${op.attributes.header}"`);
        }
        const marker = styles.length > 0 || data.length > 0;
        if (!marker) {
            return op.insert;
        }
        const attributes = styles.length > 0 ? [`style="${styles.join('; ')}"`] : [];
        return `<span ${attributes.concat(data).join(' ')}>${op.insert}</span>`;
    }).join('');
}


function openRawTextEditorPage(storage, { clock, initialHtml, title, sessionId } = {}) {
    const seeded = title || initialHtml !== undefined ? { title: title || 'Restored session', content: initialHtml || '' } : null;
    let targetId = sessionId;
    if (seeded) {
        const store = seedSession(storage, 'raw-text-editor', seeded, clock, targetId);
        targetId = store.getId();
    }
    const quillStub = createQuillStub();
    const page = buildHarness({
        ids: ['txtOutput', 'editorWorkspace', 'currentYear'],
        script: readScript('raw-text-editor.js'),
        storage,
        clock,
        sessionId: targetId,
        kind: 'raw-text-editor',
        globals: { Quill: quillStub.Quill },
    });
    page.quill = quillStub.instances[0];
    page.conversions = quillStub.conversions;
    /**
     * Simulates a Quill paste: dispatches the page's paste event, then runs the
     * registered element matchers over the pasted delta and appends the result
     * like Quill would, emitting the user text-change.
     */
    page.paste = (delta, { target } = {}) => {
        page.document.dispatch('paste', {
            target: target === undefined ? page.quill.root : target,
        });
        const pasted = page.quill.matchers
            .filter((entry) => entry.selector === 1)
            .reduce((current, entry) => entry.matcher(page.quill.root, current), delta);
        page.quill.root.innerHTML += renderDeltaHtml(pasted);
        page.quill.emit('text-change', [], [], 'user');
        return pasted;
    };
    return page;
}

function createCodeSurfaceStub() {
    const instances = [];
    function create(config) {
        const instance = {
            config,
            value: typeof config.doc === 'string' ? config.doc : '',
            languages: [],
            writes: [],
            getValue: () => instance.value,
            getLength: () => instance.value.length,
            setValue: (value, options) => {
                instance.value = value;
                instance.writes.push({ value, silent: Boolean(options && options.silent) });
                if (!(options && options.silent) && typeof config.onChange === 'function') {
                    config.onChange(value);
                }
            },
            setLanguage: (id) => {
                instance.languages.push(id);
            },
            lineWrapping: [],
            setLineWrapping: (enabled) => {
                instance.lineWrapping.push(enabled);
            },
            focus: () => {},
            destroy: () => {},
        };
        instances.push(instance);
        return instance;
    }
    return { surface: { create }, instances };
}

function openCodeEditorPage(storage, { clock, title, content, sessionId, withoutSurface } = {}) {
    let targetId = sessionId;
    if (title !== undefined) {
        const store = seedSession(storage, 'code-editor', { title, content: content || '' }, clock, targetId);
        targetId = store.getId();
    }
    const stub = createCodeSurfaceStub();
    const page = buildHarness({
        ids: [
            'codeEditorMount', 'codeEditorWorkspace', 'languageLabel', 'charCount', 'languageDialog',
            'languageSelect', 'languageApply', 'languageCancel',
        ],
        script: readScript('code-editor.js'),
        storage,
        clock,
        sessionId: targetId,
        kind: 'code-editor',
        globals: withoutSurface
            ? { DevToolkitCodeLanguage: codeLanguageModule }
            : {
                DevToolkitCodeLanguage: codeLanguageModule,
                DevToolkitCodeEditorSurface: stub.surface,
            },
    });
    page.element('languageDialog').hidden = true;
    page.surface = stub.instances[0];
    page.typeCode = (value) => page.surface.setValue(value);
    page.charCount = () => page.element('charCount').textContent;
    page.languageLabel = () => page.element('languageLabel').textContent;
    page.languageLabels = () => page.element('languageSelect').children.map((option) => option.textContent);
    page.languageSelection = () => page.element('languageSelect').value;
    page.openLanguageDialog = () => {
        page.openOptions();
        page.selectOption(0);
    };
    page.isLanguageDialogOpen = () => !page.element('languageDialog').hidden;
    page.chooseLanguage = (label) => {
        const option = page.element('languageSelect').children
            .find((child) => child.textContent === label);
        if (!option) {
            throw new Error(`No language option labelled ${label}`);
        }
        page.element('languageSelect').value = option.value;
    };
    page.applyLanguage = () => page.element('languageApply').dispatch('click', {});
    page.cancelLanguage = () => page.element('languageCancel').dispatch('click', {});
    page.escapeLanguageDialog = () => page.document.dispatch('keydown', { key: 'Escape' });
    page.backdropClickLanguageDialog = () => {
        const dialog = page.element('languageDialog');
        dialog.dispatch('click', { target: dialog });
    };
    page.waitForDetection = () => new Promise((resolve) => setTimeout(resolve, 250));
    return page;
}

const LIST_COMPARE_IDS = [
    'inputA', 'inputB', 'badgeA', 'badgeB', 'compareBtn', 'caseInsensitive', 'trimWhitespace',
    'replacementTool', 'replaceSearch', 'replaceWith', 'replaceRegex', 'replaceError',
    'toggleReplacement', 'applyReplacement', 'resultsSection', 'outputOnlyA', 'outputOnlyB',
    'outputInBoth', 'countBadgeOnlyA', 'countBadgeOnlyB', 'countBadgeInBoth', 'statInA',
    'statOnlyA', 'statInB', 'statOnlyB', 'statDiff', 'statInBoth', 'fileA', 'fileB', 'copyA',
    'copyB',
];

function openListComparePage(storage, { clock, sessionId, title, listA, listB } = {}) {
    let targetId = sessionId;
    if (title !== undefined) {
        const content = JSON.stringify({ listA: listA || '', listB: listB || '' });
        const store = seedSession(storage, 'list-compare', { title, content }, clock, targetId);
        targetId = store.getId();
    }
    return buildHarness({
        ids: LIST_COMPARE_IDS,
        script: readScript('list-compare.js'),
        storage,
        clock,
        sessionId: targetId,
        kind: 'list-compare',
        globals: {},
    });
}

function openGalleryPage(storage, { clock } = {}) {
    const dom = createDom(['filters', 'search', 'gallery', 'resultCount', 'emptyState', 'resetFilters', 'currentYear']);
    const window = createWindow('/');
    const sandbox = {};
    runScript(readScript('gallery.js'), {
        document: dom.document,
        window,
        sandbox,
        globals: {
            DevToolkitSessions: sessionGlobals({ storage, clock }),
        },
    });
    return {
        render: () => sandbox.DevToolkitGallery && sandbox.DevToolkitGallery.init({ document: dom.document }),
        window,
        document: dom.document,
        element: (id) => dom.document.getElementById(id),
        cards: () => dom.document.getElementById('gallery').children,
        filterButtons: () => dom.document.getElementById('filters').children,
        clickFilter: (label) => {
            const button = dom.document.getElementById('filters').children.find((item) => item.textContent === label);
            if (!button) {
                throw new Error(`No filter button labelled ${label}`);
            }
            button.dispatch('click', { target: button });
        },
        search: (query) => {
            const input = dom.document.getElementById('search');
            input.value = query;
            input.dispatch('input', {});
        },
        removeCard: (index) => {
            const target = findRemoveButton(dom.document.getElementById('gallery').children[index]);
            assertRemoveButton(target);
            target.dispatch('click', { target });
        },
        storedKinds: () => sessionsModule.listAll(storage).map((session) => session.kind),
    };
}

function assertRemoveButton(button) {
    if (!button) {
        throw new Error('No remove button found on the card');
    }
}

function findRemoveButton(node) {
    for (const child of node.children) {
        if (child.getAttribute && child.getAttribute('class') && child.getAttribute('class').includes('remove-btn')) {
            return child;
        }
        const nested = findRemoveButton(child);
        if (nested) {
            return nested;
        }
    }
    return null;
}

module.exports = {
    openTemplatePage,
    openMarkdownPage,
    openRawTextEditorPage,
    openListComparePage,
    openCodeEditorPage,
    openGalleryPage,
    seedSession,
    storedSession,
    readPage,
    readScript,
    sessionsModule,
    pageHeaderModule,
};
