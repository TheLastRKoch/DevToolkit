/**
 * Markdown Editor – DevToolkit
 *
 * Handles:
 *  - Browser-stored session content and title
 *  - The shared page header (options, title)
 *  - A full-width, directly editable rendered markdown preview
 *  - Markdown typing shortcuts (#, ##, ###, >>, backticks)
 *  - Import markdown modal and clipboard copy options
 *  - Real-time character count status bar
 */

'use strict';

(function () {
    // ── DOM references ──────────────────────────────────────────────────────
    const mdPreview       = document.getElementById('mdPreview');
    const charCount       = document.getElementById('charCount');
    const importModal     = document.getElementById('importModal');
    const importTextarea  = document.getElementById('importTextarea');
    const btnImportConfirm = document.getElementById('btnImportConfirm');
    const btnImportCancel = document.getElementById('btnImportCancel');
    const btnImportClose  = document.getElementById('btnImportClose');
    const workspace       = document.getElementById('editorWorkspace');
    const currentYearEl   = document.getElementById('currentYear');
    const marginOption    = DevToolkitEditorMargins.createMarginToggle(workspace);

    // ── Year in footer ───────────────────────────────────────────────────────
    if (currentYearEl) {
        currentYearEl.textContent = new Date().getFullYear();
    }

    // ── marked configuration ─────────────────────────────────────────────────
    const markedOptions = {
        breaks: false,
        gfm: true,
        pedantic: false,
    };

    // ── Render markdown ───────────────────────────────────────────────────────
    function renderMarkdown(text) {
        return marked.parse(text, markedOptions);
    }

    function stripInterBlockWhitespace(root) {
        const children = Array.from(root.childNodes || []);
        for (let index = 0; index < children.length; index += 1) {
            const child = children[index];
            if (child.nodeType !== 3) {
                continue;
            }
            const value = normalizeText(child.nodeValue !== undefined ? child.nodeValue : child.textContent);
            if (value.trim() === '' && typeof root.removeChild === 'function') {
                root.removeChild(child);
            }
        }
    }

    function renderIntoPreview(markdown) {
        const html = renderMarkdown(markdown || '');
        mdPreview.innerHTML = html && String(html).trim() !== '' ? html : '<p><br></p>';
        stripInterBlockWhitespace(mdPreview);
    }

    // ── Markdown serialization (DOM -> markdown source) ──────────────────────
    const BLOCK_TAGS = new Set([
        'P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE',
        'PRE', 'UL', 'OL', 'LI', 'SECTION', 'ARTICLE', 'TABLE',
    ]);

    function isBlockElement(node) {
        return node && node.nodeType === 1 && BLOCK_TAGS.has(node.tagName);
    }

    function normalizeText(value) {
        return String(value === undefined || value === null ? '' : value).replace(/\u00a0/g, ' ');
    }

    function textOf(node) {
        if (!node) {
            return '';
        }
        if (node.nodeType === 3) {
            return normalizeText(node.nodeValue !== undefined ? node.nodeValue : node.textContent);
        }
        if (node.nodeType !== 1) {
            return '';
        }
        const children = node.childNodes || [];
        let result = '';
        for (let index = 0; index < children.length; index += 1) {
            result += textOf(children[index]);
        }
        return result;
    }

    function inlineChildren(node) {
        const children = node.childNodes || [];
        let result = '';
        for (let index = 0; index < children.length; index += 1) {
            result += serializeInline(children[index]);
        }
        return result;
    }

    function serializeInline(node) {
        if (!node) {
            return '';
        }
        if (node.nodeType === 3) {
            return normalizeText(node.nodeValue !== undefined ? node.nodeValue : node.textContent);
        }
        if (node.nodeType !== 1) {
            return '';
        }
        const tag = node.tagName;
        if (tag === 'BR') {
            return '\n';
        }
        if (tag === 'CODE') {
            return '`' + inlineChildren(node) + '`';
        }
        if (tag === 'STRONG' || tag === 'B') {
            return '**' + inlineChildren(node) + '**';
        }
        if (tag === 'EM' || tag === 'I') {
            return '*' + inlineChildren(node) + '*';
        }
        if (tag === 'DEL' || tag === 'S') {
            return '~~' + inlineChildren(node) + '~~';
        }
        if (tag === 'A') {
            const label = inlineChildren(node);
            const href = typeof node.getAttribute === 'function' ? node.getAttribute('href') : null;
            return href ? '[' + label + '](' + href + ')' : label;
        }
        if (tag === 'IMG') {
            const alt = (typeof node.getAttribute === 'function' ? node.getAttribute('alt') : '') || '';
            const src = (typeof node.getAttribute === 'function' ? node.getAttribute('src') : '') || '';
            return '![' + alt + '](' + src + ')';
        }
        return inlineChildren(node);
    }

    function serializeBlockContainer(container) {
        const children = container.childNodes || [];
        const parts = [];
        for (let index = 0; index < children.length; index += 1) {
            const child = children[index];
            if (child.nodeType === 1 && isBlockElement(child)) {
                const value = serializeBlock(child);
                if (value.trim() !== '') {
                    parts.push(value);
                }
            } else {
                const value = serializeInline(child);
                if (value.trim() !== '') {
                    parts.push(value);
                }
            }
        }
        return parts.join('\n');
    }

    function joinBlocks(blocks) {
        let result = '';
        for (let index = 0; index < blocks.length; index += 1) {
            if (index > 0) {
                const previous = blocks[index - 1];
                const extra = previous.tag === 'H1' || previous.tag === 'H2' || previous.tag === 'H3';
                result += extra ? '\n\n' : '\n';
            }
            result += blocks[index].value;
        }
        return result;
    }

    function serializeBlock(block) {
        const tag = block.tagName;
        if (/^H[1-6]$/.test(tag)) {
            const level = Number(tag.charAt(1));
            const content = inlineChildren(block).trim();
            return '#'.repeat(level) + ' ' + content;
        }
        if (tag === 'BLOCKQUOTE') {
            const inner = serializeBlockContainer(block);
            if (inner === '') {
                return '';
            }
            return inner.split('\n').map((line) => '>> ' + line).join('\n');
        }
        if (tag === 'PRE') {
            return '```\n' + textOf(block) + '\n```';
        }
        if (tag === 'UL' || tag === 'OL') {
            const items = [];
            let number = 0;
            const children = block.childNodes || [];
            for (let index = 0; index < children.length; index += 1) {
                const child = children[index];
                if (child.nodeType === 1 && child.tagName === 'LI') {
                    number += 1;
                    const marker = tag === 'OL' ? number + '. ' : '- ';
                    items.push(marker + inlineChildren(child).trim());
                }
            }
            return items.join('\n');
        }
        if (tag === 'LI') {
            return '- ' + inlineChildren(block).trim();
        }
        return inlineChildren(block).trim();
    }

    function serializePreview(root) {
        const children = root.childNodes || [];
        const blocks = [];
        for (let index = 0; index < children.length; index += 1) {
            const child = children[index];
            if (child.nodeType === 3) {
                const value = serializeInline(child).trim();
                if (value !== '') {
                    blocks.push({ value, tag: null });
                }
            } else if (child.nodeType === 1) {
                if (isBlockElement(child)) {
                    const value = serializeBlock(child);
                    if (value.trim() !== '') {
                        blocks.push({ value, tag: child.tagName });
                    }
                } else {
                    const value = serializeInline(child);
                    if (value.trim() !== '') {
                        blocks.push({ value, tag: null });
                    }
                }
            }
        }
        return joinBlocks(blocks);
    }

    // ── Selection helpers and typing shortcuts ───────────────────────────────
    const LINE_PREFIXES = [
        { prefix: '### ', tag: 'H3' },
        { prefix: '## ', tag: 'H2' },
        { prefix: '# ', tag: 'H1' },
        { prefix: '>> ', tag: 'BLOCKQUOTE' },
    ];

    function currentSelection() {
        if (window && typeof window.getSelection === 'function') {
            return window.getSelection();
        }
        return null;
    }

    function selectionCaret(selection) {
        if (!selection) {
            return null;
        }
        const node = selection.focusNode || selection.anchorNode;
        if (!node) {
            return null;
        }
        const offset = selection.focusNode ? selection.focusOffset : selection.anchorOffset;
        return { node, offset };
    }

    function closestBlock(node) {
        let current = node;
        if (current && current.nodeType === 3) {
            current = current.parentNode;
        }
        while (current && current !== mdPreview) {
            if (current.nodeType === 1 && isBlockElement(current)
                && current.tagName !== 'UL' && current.tagName !== 'OL') {
                return current;
            }
            current = current.parentNode;
        }
        return null;
    }

    function setCaret(node, offset) {
        const selection = currentSelection();
        if (!selection || typeof document.createRange !== 'function') {
            return;
        }
        const range = document.createRange();
        range.setStart(node, offset);
        if (typeof range.collapse === 'function') {
            range.collapse(true);
        }
        if (typeof selection.removeAllRanges === 'function') {
            selection.removeAllRanges();
        }
        if (typeof selection.addRange === 'function') {
            selection.addRange(range);
        }
    }

    function setCaretAfter(node) {
        const parent = node.parentNode;
        if (!parent) {
            return;
        }
        const children = parent.childNodes || [];
        let position = children.length;
        for (let index = 0; index < children.length; index += 1) {
            if (children[index] === node) {
                position = index + 1;
                break;
            }
        }
        setCaret(parent, position);
    }

    function insideCodeBlock(node) {
        let current = node;
        while (current && current !== mdPreview) {
            if (current.nodeType === 1 && (current.tagName === 'PRE' || current.tagName === 'CODE')) {
                return true;
            }
            current = current.parentNode;
        }
        return false;
    }

    function convertCodeBlockShortcut() {
        const selection = currentSelection();
        const caret = selectionCaret(selection);
        if (!caret) {
            return false;
        }
        const block = closestBlock(caret.node);
        if (!block || insideCodeBlock(caret.node)) {
            return false;
        }
        const text = textOf(block);
        if (!text.startsWith('```')) {
            return false;
        }
        const parent = block.parentNode;
        if (!parent) {
            return false;
        }
        const pre = document.createElement('PRE');
        const code = document.createElement('CODE');
        code.textContent = text.slice(3);
        pre.appendChild(code);
        parent.insertBefore(pre, block);
        parent.removeChild(block);
        if (code.firstChild && code.firstChild.nodeType === 3) {
            setCaret(code.firstChild, 0);
        } else {
            setCaret(code, 0);
        }
        return true;
    }

    function convertPrefixShortcut() {
        const selection = currentSelection();
        const caret = selectionCaret(selection);
        if (!caret) {
            return false;
        }
        const block = closestBlock(caret.node);
        if (!block || block.tagName === 'PRE' || block.tagName === 'CODE') {
            return false;
        }
        const text = textOf(block);
        const match = LINE_PREFIXES.find((entry) => text.startsWith(entry.prefix));
        if (!match) {
            return false;
        }
        const remainder = text.slice(match.prefix.length);
        const replacement = document.createElement(match.tag);
        if (remainder !== '') {
            replacement.textContent = remainder;
        }
        const parent = block.parentNode;
        if (!parent) {
            return false;
        }
        parent.insertBefore(replacement, block);
        parent.removeChild(block);
        setCaret(replacement, 0);
        return true;
    }

    function collectTextNodes(root) {
        const result = [];
        const children = root.childNodes || [];
        for (let index = 0; index < children.length; index += 1) {
            const child = children[index];
            if (child.nodeType === 3) {
                result.push(child);
            } else if (child.nodeType === 1) {
                const nested = collectTextNodes(child);
                for (let nestedIndex = 0; nestedIndex < nested.length; nestedIndex += 1) {
                    result.push(nested[nestedIndex]);
                }
            }
        }
        return result;
    }

    function convertInlineCodeShortcut() {
        const selection = currentSelection();
        const caret = selectionCaret(selection);
        if (!caret) {
            return false;
        }
        const block = closestBlock(caret.node);
        if (!block || block.tagName === 'PRE' || block.tagName === 'CODE') {
            return false;
        }
        const textNodes = collectTextNodes(block);
        const pattern = /`([^`\n]+)`/;
        let changed = false;
        let caretTarget = null;
        for (let index = 0; index < textNodes.length; index += 1) {
            const textNode = textNodes[index];
            const value = normalizeText(textNode.nodeValue);
            if (!pattern.test(value)) {
                continue;
            }
            const parent = textNode.parentNode;
            if (!parent) {
                continue;
            }
            const fragments = [];
            let rest = value;
            let match = pattern.exec(rest);
            while (match !== null) {
                const before = rest.slice(0, match.index);
                if (before !== '') {
                    fragments.push({ type: 'text', value: before });
                }
                fragments.push({ type: 'code', value: match[1] });
                rest = rest.slice(match.index + match[0].length);
                match = pattern.exec(rest);
            }
            if (rest !== '') {
                fragments.push({ type: 'text', value: rest });
            }
            if (fragments.length === 0) {
                continue;
            }
            for (let fragmentIndex = 0; fragmentIndex < fragments.length; fragmentIndex += 1) {
                const fragment = fragments[fragmentIndex];
                let node;
                if (fragment.type === 'code') {
                    node = document.createElement('code');
                    node.textContent = fragment.value;
                    caretTarget = node;
                } else {
                    node = document.createTextNode(fragment.value);
                }
                parent.insertBefore(node, textNode);
            }
            parent.removeChild(textNode);
            changed = true;
        }
        if (changed && caretTarget && caretTarget.parentNode) {
            setCaretAfter(caretTarget);
        }
        return changed;
    }

    // ── Browser session and shared page header ───────────────────────────────
    const KIND = 'markdown-editor';
    let header = null;
    let dirty = false;
    let markdownSource = '';

    const routeSessionId = DevToolkitSessions.sessionIdFromPath(window.location.pathname, KIND);
    const store = DevToolkitSessions.openStore(KIND, DevToolkitSessions.browserStorage(), {
        sessionId: routeSessionId,
        onWriteError: () => {
            if (header) {
                header.warn('Changes will not be persisted in this browser.');
            }
        },
    });
    const session = store.get();
    const stored = store.content();

    /** Stages the markdown in the session; a titled session writes through. */
    function persistContent() {
        dirty = true;
        store.save({ content: markdownSource });
    }

    /** Records the current markdown as a version when it changed. */
    function snapshot() {
        if (store.isTitled()) {
            store.snapshot();
        }
    }

    function updateSessionUrl(saved) {
        if (!saved || !saved.persisted || saved.id === null || saved.id === undefined) {
            return;
        }
        const path = DevToolkitSessions.pagePath(KIND, saved.id);
        if (window.location.pathname === path) {
            return;
        }
        if (window.history && typeof window.history.replaceState === 'function') {
            window.history.replaceState(null, '', path);
        }
    }

    function onTitleChange(value) {
        dirty = true;
        const saved = store.save({ title: value });
        if (!store.isTitled()) {
            return;
        }
        snapshot();
        updateSessionUrl(saved);
    }

    function protectUnsavedWork(event) {
        if (store.isTitled()) {
            snapshot();
            if (store.isPersisted()) {
                return;
            }
        } else if (!dirty) {
            return;
        }
        if (event) {
            event.preventDefault();
            event.returnValue = '';
        }
    }

    function previewCharCount() {
        return (mdPreview.textContent || '').length;
    }

    function syncFromPreview() {
        markdownSource = serializePreview(mdPreview);
        charCount.textContent = String(previewCharCount());
        persistContent();
    }

    function onPreviewInput() {
        if (!convertCodeBlockShortcut()) {
            convertPrefixShortcut();
            convertInlineCodeShortcut();
        }
        syncFromPreview();
    }

    /** Clear editor empties the content only; the title stays. */
    function clearEditor() {
        markdownSource = '';
        renderIntoPreview('');
        charCount.textContent = String(previewCharCount());
        persistContent();
        dirty = false;
    }

    // ── Import markdown modal ────────────────────────────────────────────────
    function openImportModal() {
        if (!importModal) {
            return;
        }
        importModal.hidden = false;
        if (typeof importModal.setAttribute === 'function') {
            importModal.setAttribute('aria-hidden', 'false');
        }
        if (importTextarea) {
            importTextarea.value = '';
            if (typeof importTextarea.focus === 'function') {
                importTextarea.focus();
            }
        }
    }

    function closeImportModal() {
        if (!importModal) {
            return;
        }
        importModal.hidden = true;
        if (typeof importModal.setAttribute === 'function') {
            importModal.setAttribute('aria-hidden', 'true');
        }
        const toggle = document.getElementById('pageOptionsToggle');
        if (toggle && typeof toggle.focus === 'function') {
            toggle.focus();
        }
    }

    function confirmImport() {
        closeImportModal();
        const value = importTextarea ? String(importTextarea.value || '') : '';
        markdownSource = value;
        renderIntoPreview(markdownSource);
        charCount.textContent = String(previewCharCount());
        persistContent();
    }

    // ── Clipboard actions ────────────────────────────────────────────────────
    function getClipboard() {
        const navigatorObject = (window && window.navigator) || null;
        if (navigatorObject && navigatorObject.clipboard) {
            return navigatorObject.clipboard;
        }
        return null;
    }

    function clipboardItemConstructor() {
        if (window && typeof window.ClipboardItem === 'function') {
            return window.ClipboardItem;
        }
        return null;
    }

    function blobConstructor() {
        if (window && typeof window.Blob === 'function') {
            return window.Blob;
        }
        if (typeof Blob === 'function') {
            return Blob;
        }
        return null;
    }

    function warnCopyFailure() {
        if (header) {
            header.warn('Copy to the clipboard is not available in this browser.');
        }
    }

    function copyPlainText(clipboard, text) {
        if (!clipboard || typeof clipboard.writeText !== 'function') {
            warnCopyFailure();
            return Promise.resolve(false);
        }
        try {
            return Promise.resolve(clipboard.writeText(text))
                .then(() => true)
                .catch(() => {
                    warnCopyFailure();
                    return false;
                });
        } catch (error) {
            warnCopyFailure();
            return Promise.resolve(false);
        }
    }

    function copyRichText() {
        const clipboard = getClipboard();
        if (!clipboard) {
            warnCopyFailure();
            return Promise.resolve(false);
        }
        const html = mdPreview.innerHTML || '';
        const text = mdPreview.textContent || '';
        const Item = clipboardItemConstructor();
        if (Item && typeof clipboard.write === 'function') {
            try {
                const BlobCtor = blobConstructor();
                const items = BlobCtor
                    ? {
                        'text/html': new BlobCtor([html], { type: 'text/html' }),
                        'text/plain': new BlobCtor([text], { type: 'text/plain' }),
                    }
                    : { 'text/html': html, 'text/plain': text };
                const item = new Item(items);
                return Promise.resolve(clipboard.write([item]))
                    .then(() => true)
                    .catch(() => copyPlainText(clipboard, text));
            } catch (error) {
                return copyPlainText(clipboard, text);
            }
        }
        return copyPlainText(clipboard, text);
    }

    function copyRawMarkdown() {
        const clipboard = getClipboard();
        return copyPlainText(clipboard, markdownSource);
    }

    // ── Page header options ──────────────────────────────────────────────────
    header = DevToolkitPageHeader.initPageHeader({
        mount: document.getElementById('pageHeader'),
        title: session.title,
        persisted: store.isPersisted(),
        onTitleChange,
        options: [
            ...(marginOption ? [{ id: 'toggle-margins', label: 'Toggle margins', run: marginOption.run }] : []),
            { id: 'import-markdown', label: 'Import markdown', run: openImportModal },
            { id: 'copy-text', label: 'Copy text', run: copyRichText },
            { id: 'copy-raw-markdown', label: 'Copy raw markdown', run: copyRawMarkdown },
            { id: 'clear-editor', label: 'Clear editor', run: clearEditor },
        ],
    });

    // ── Initialize ────────────────────────────────────────────────────────────
    if (importModal) {
        importModal.hidden = true;
        if (typeof importModal.setAttribute === 'function') {
            importModal.setAttribute('aria-hidden', 'true');
        }
    }
    if (btnImportConfirm) {
        btnImportConfirm.addEventListener('click', confirmImport);
    }
    if (btnImportCancel) {
        btnImportCancel.addEventListener('click', closeImportModal);
    }
    if (btnImportClose) {
        btnImportClose.addEventListener('click', closeImportModal);
    }
    document.addEventListener('keydown', (event) => {
        if (event && event.key === 'Escape' && importModal && !importModal.hidden) {
            if (typeof event.preventDefault === 'function') {
                event.preventDefault();
            }
            closeImportModal();
        }
    });

    markdownSource = stored.content || '';
    renderIntoPreview(markdownSource);
    charCount.textContent = String(previewCharCount());

    mdPreview.addEventListener('input', onPreviewInput);

    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') {
            snapshot();
        }
    });

    window.addEventListener('pagehide', snapshot);
    window.addEventListener('beforeunload', protectUnsavedWork);
}());
