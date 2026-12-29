/**
 * Minimal DOM stand-in for page script tests.
 *
 * The repository has no jsdom dependency, so page scripts are exercised the same
 * way test/markdown-editor.test.js does it: the script source runs inside a
 * `new Function` sandbox with mock `document` and `window` objects. This helper
 * builds those mocks with just enough behavior for the shared page header, the
 * gallery, the markdown editor's contenteditable preview, and the page scripts
 * (elements, text nodes, attributes, classes, events, parent links, a tiny
 * innerHTML parser/serializer, and dispatching).
 */
'use strict';

const VOID_TAGS = new Set([
    'AREA', 'BASE', 'BR', 'COL', 'EMBED', 'HR', 'IMG', 'INPUT', 'LINK',
    'META', 'PARAM', 'SOURCE', 'TRACK', 'WBR',
]);

function escapeHtmlText(text) {
    return String(text)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

function escapeHtmlAttribute(text) {
    return String(text)
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

function decodeEntities(text) {
    return String(text)
        .replace(/&nbsp;/g, '\u00a0')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&amp;/g, '&');
}

function matchesSelector(element, selector) {
    if (selector.startsWith('.')) {
        return element.classList.contains(selector.slice(1));
    }
    if (selector.startsWith('#')) {
        return element.getAttribute('id') === selector.slice(1);
    }
    if (selector.startsWith('[') && selector.endsWith(']')) {
        const name = selector.slice(1, -1).split('=')[0];
        return element.getAttribute(name) !== null;
    }
    return element.tagName === selector.toUpperCase();
}

function createTextNode(text) {
    const value = text === undefined || text === null ? '' : String(text);
    return {
        nodeType: 3,
        parentNode: null,
        _text: value,
        get nodeValue() {
            return this._text;
        },
        set nodeValue(next) {
            this._text = String(next);
        },
        get textContent() {
            return this._text;
        },
        set textContent(next) {
            this._text = String(next);
        },
        get data() {
            return this._text;
        },
        set data(next) {
            this._text = String(next);
        },
        remove() {
            if (this.parentNode) {
                this.parentNode.removeChild(this);
            }
        },
        contains(node) {
            return node === this;
        },
    };
}

function parseAttributes(source, element) {
    const pattern = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
    let match = pattern.exec(source);
    while (match !== null) {
        const name = match[1];
        const raw = match[2] !== undefined
            ? match[2]
            : match[3] !== undefined
                ? match[3]
                : match[4] !== undefined
                    ? match[4]
                    : '';
        element.setAttribute(name, decodeEntities(raw));
        match = pattern.exec(source);
    }
}

function parseHtmlInto(parent, html, registry) {
    const source = String(html);
    const stack = [parent];
    let index = 0;
    while (index < source.length) {
        const next = source.indexOf('<', index);
        if (next === -1) {
            const text = source.slice(index);
            if (text) {
                stack[stack.length - 1].appendChild(createTextNode(decodeEntities(text)));
            }
            break;
        }
        if (next > index) {
            const text = source.slice(index, next);
            stack[stack.length - 1].appendChild(createTextNode(decodeEntities(text)));
        }
        if (source.startsWith('<!--', next)) {
            const end = source.indexOf('-->', next + 4);
            index = end === -1 ? source.length : end + 3;
            continue;
        }
        const rest = source.slice(next);
        const tagMatch = /^<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>/.exec(rest);
        if (!tagMatch) {
            stack[stack.length - 1].appendChild(createTextNode('<'));
            index = next + 1;
            continue;
        }
        const [full, closing, rawName, rawAttrs] = tagMatch;
        const name = rawName.toUpperCase();
        const selfClosing = /\/\s*$/.test(rawAttrs) || VOID_TAGS.has(name);
        if (closing) {
            for (let depth = stack.length - 1; depth > 0; depth -= 1) {
                if (stack[depth].tagName === name) {
                    stack.length = depth;
                    break;
                }
            }
        } else {
            const element = createElement(rawName, registry);
            parseAttributes(rawAttrs.replace(/\/\s*$/, ''), element);
            stack[stack.length - 1].appendChild(element);
            if (!selfClosing) {
                stack.push(element);
            }
        }
        index = next + full.length;
    }
}

function serializeNode(node) {
    if (!node) {
        return '';
    }
    if (node.nodeType === 3) {
        return escapeHtmlText(node.nodeValue);
    }
    if (node.nodeType !== 1) {
        return '';
    }
    const tag = node.tagName.toLowerCase();
    const attrs = Object.entries(node._attributes || {})
        .map(([name, value]) => ` ${name}="${escapeHtmlAttribute(value)}"`)
        .join('');
    if (VOID_TAGS.has(node.tagName)) {
        return `<${tag}${attrs}>`;
    }
    return `<${tag}${attrs}>${node.childNodes.map(serializeNode).join('')}</${tag}>`;
}

function createElement(tag, registry) {
    const classes = new Set();
    const attributes = {};
    const listeners = {};
    const childNodes = [];

    const element = {
        nodeType: 1,
        tagName: String(tag).toUpperCase(),
        parentNode: null,
        hidden: false,
        disabled: false,
        value: '',
        _attributes: attributes,
        get childNodes() {
            return childNodes;
        },
        get children() {
            return childNodes.filter((node) => node.nodeType === 1);
        },
        get textContent() {
            return childNodes.map((node) => node.textContent).join('');
        },
        set textContent(value) {
            childNodes.length = 0;
            const text = value === undefined || value === null ? '' : String(value);
            if (text !== '') {
                element.appendChild(createTextNode(text));
            }
        },
        get innerHTML() {
            return childNodes.map(serializeNode).join('');
        },
        set innerHTML(html) {
            childNodes.length = 0;
            const value = html === undefined || html === null ? '' : String(html);
            if (value !== '') {
                parseHtmlInto(element, value, registry);
            }
        },
        classList: {
            add: (...names) => names.forEach((name) => classes.add(name)),
            remove: (...names) => names.forEach((name) => classes.delete(name)),
            contains: (name) => classes.has(name),
            toggle: (name, force) => {
                const wanted = force === undefined ? !classes.has(name) : Boolean(force);
                if (wanted) {
                    classes.add(name);
                } else {
                    classes.delete(name);
                }
                return wanted;
            },
        },
        setAttribute: (name, value) => {
            attributes[name] = String(value);
            if (name === 'id' && registry) {
                registry.set(String(value), element);
            }
        },
        getAttribute: (name) => (name in attributes ? attributes[name] : null),
        removeAttribute: (name) => {
            delete attributes[name];
        },
        appendChild: (child) => {
            if (child.parentNode && typeof child.parentNode.removeChild === 'function') {
                child.parentNode.removeChild(child);
            }
            child.parentNode = element;
            childNodes.push(child);
            return child;
        },
        insertBefore: (child, reference) => {
            if (child.parentNode && typeof child.parentNode.removeChild === 'function') {
                child.parentNode.removeChild(child);
            }
            child.parentNode = element;
            const index = reference ? childNodes.indexOf(reference) : -1;
            if (index === -1) {
                childNodes.push(child);
            } else {
                childNodes.splice(index, 0, child);
            }
            return child;
        },
        removeChild: (child) => {
            const index = childNodes.indexOf(child);
            if (index >= 0) {
                childNodes.splice(index, 1);
                child.parentNode = null;
            }
            return child;
        },
        replaceChildren: (...newChildren) => {
            childNodes.length = 0;
            newChildren.forEach((child) => element.appendChild(child));
        },
        addEventListener: (type, handler) => {
            listeners[type] = listeners[type] || [];
            listeners[type].push(handler);
        },
        dispatch: (type, event) => {
            const detail = event || {};
            detail.target = detail.target || element;
            let node = element;
            while (node) {
                (node.__listeners && node.__listeners[type] ? node.__listeners[type] : [])
                    .forEach((handler) => handler(detail));
                node = node.parentNode;
            }
        },
        contains: (node) => {
            if (node === element) {
                return true;
            }
            return childNodes.some((child) => (
                typeof child.contains === 'function' ? child.contains(node) : child === node
            ));
        },
        closest: (selector) => {
            let node = element;
            while (node) {
                if (node.nodeType === 1 && matchesSelector(node, selector)) {
                    return node;
                }
                node = node.parentNode;
            }
            return null;
        },
        focus: () => {
            element._focused = true;
        },
        blur: () => {
            element._focused = false;
        },
        remove: () => {
            if (element.parentNode) {
                element.parentNode.removeChild(element);
            }
        },
    };
    element.__listeners = listeners;
    return element;
}

function createRange() {
    return {
        startContainer: null,
        startOffset: 0,
        endContainer: null,
        endOffset: 0,
        setStart(node, offset) {
            this.startContainer = node;
            this.startOffset = offset;
        },
        setEnd(node, offset) {
            this.endContainer = node;
            this.endOffset = offset;
        },
        collapse(toStart) {
            if (toStart === false) {
                this.startContainer = this.endContainer;
                this.startOffset = this.endOffset;
            } else {
                this.endContainer = this.startContainer;
                this.endOffset = this.startOffset;
            }
        },
        insertNode(node) {
            if (!this.startContainer) {
                return;
            }
            if (this.startContainer.nodeType === 3) {
                const parent = this.startContainer.parentNode;
                const value = this.startContainer.nodeValue;
                const before = value.slice(0, this.startOffset);
                const after = value.slice(this.startOffset);
                this.startContainer.nodeValue = before;
                parent.insertBefore(node, this.startContainer.nextSibling || null);
                if (after) {
                    parent.insertBefore(createTextNode(after), node.nextSibling || null);
                }
            } else if (this.startContainer.insertBefore) {
                const reference = this.startContainer.childNodes[this.startOffset] || null;
                this.startContainer.insertBefore(node, reference);
            }
        },
        deleteContents() {},
    };
}

function createSelection() {
    let range = null;
    const selection = {
        rangeCount: 0,
        anchorNode: null,
        anchorOffset: 0,
        focusNode: null,
        focusOffset: 0,
        getRangeAt: (index) => (index === 0 ? range : null),
        removeAllRanges: () => {
            range = null;
            selection.rangeCount = 0;
            selection.anchorNode = null;
            selection.anchorOffset = 0;
            selection.focusNode = null;
            selection.focusOffset = 0;
        },
        addRange: (nextRange) => {
            range = nextRange;
            selection.rangeCount = 1;
            selection.anchorNode = nextRange.startContainer;
            selection.anchorOffset = nextRange.startOffset;
            selection.focusNode = nextRange.endContainer;
            selection.focusOffset = nextRange.endOffset;
        },
        collapse: (node, offset) => {
            const nextRange = createRange();
            nextRange.setStart(node, offset);
            nextRange.collapse(true);
            selection.addRange(nextRange);
        },
    };
    return selection;
}

function createDom(ids) {
    const registry = new Map();
    const documentListeners = {};
    const document = {
        title: '',
        visibilityState: 'visible',
        body: createElement('body', registry),
        createElement: (tag) => createElement(tag, registry),
        createTextNode: (text) => createTextNode(text),
        createRange: () => createRange(),
        getElementById: (id) => registry.get(String(id)) || null,
        createDocumentFragment: () => createElement('fragment', registry),
        addEventListener: (type, handler) => {
            documentListeners[type] = documentListeners[type] || [];
            documentListeners[type].push(handler);
        },
        dispatch: (type, event) => {
            const detail = event || {};
            detail.target = detail.target || document;
            (documentListeners[type] || []).forEach((handler) => handler(detail));
        },
    };

    for (const id of ids || []) {
        const element = createElement('div', registry);
        element.setAttribute('id', id);
    }

    return { document, registry };
}

function createWindow(pathname) {
    const listeners = {};
    const opened = [];
    const selection = createSelection();
    const location = { pathname };
    const history = {
        replaceState: (state, title, url) => {
            if (typeof url === 'string' && url.startsWith('/')) {
                location.pathname = url;
            }
        },
    };
    return {
        location,
        history,
        opened,
        navigator: {},
        getSelection: () => selection,
        addEventListener: (type, handler) => {
            listeners[type] = listeners[type] || [];
            listeners[type].push(handler);
        },
        dispatch: (type, event) => {
            const detail = event || { preventDefault() {} };
            detail.target = detail.target || null;
            (listeners[type] || []).forEach((handler) => handler(detail));
        },
        open: (url) => {
            opened.push(url);
            return { focus() {} };
        },
    };
}

function runScript(source, { document, window, globals, sandbox }) {
    const names = Object.keys(globals || {});
    const fn = new Function('document', 'window', 'globalThis', ...names, source);
    fn(document, window, sandbox || {}, ...names.map((name) => globals[name]));
    return fn;
}

/**
 * Binds a module's document-aware factories to the sandbox document, because a
 * module required by Node resolves `document` from its own scope, not the
 * sandbox's.
 */
function withDocument(api, document) {
    const bound = Object.assign({}, api);
    if (typeof api.initPageHeader === 'function') {
        bound.initPageHeader = (config) => api.initPageHeader(Object.assign({ document }, config));
    }
    if (typeof api.createTextWrapToggle === 'function') {
        bound.createTextWrapToggle = (config) => api.createTextWrapToggle(
            Object.assign({ document }, config || {}),
        );
    }
    return bound;
}

module.exports = {
    createDom,
    createElement,
    createTextNode,
    createRange,
    createSelection,
    createWindow,
    runScript,
    withDocument,
};
