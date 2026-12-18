const ALLOWED_TAGS = new Set([
  'p', 'br', 'strong', 'b', 'em', 'i', 'u', 's',
  'blockquote', 'ul', 'ol', 'li',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'a', 'img', 'code', 'pre', 'span', 'div', 'hr', 'mark',
  'table', 'thead', 'tbody', 'tr', 'th', 'td',
  'figure', 'figcaption', 'sup', 'sub',
]);

const DROP_WITH_CONTENT = new Set([
  'script', 'style', 'iframe', 'object', 'embed', 'svg', 'math', 'noscript', 'template',
]);

const ALLOWED_ATTRS = {
  '*': new Set(['class']),
  a: new Set(['href', 'title', 'rel', 'target']),
  img: new Set(['src', 'alt', 'title', 'width', 'height', 'loading']),
  th: new Set(['colspan', 'rowspan']),
  td: new Set(['colspan', 'rowspan']),
  ol: new Set(['start', 'type']),
};

const isSafeUrl = (value) => {
  const trimmed = String(value || '').trim();
  if (!trimmed || trimmed.startsWith('#')) return true;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  try {
    const parsed = new URL(trimmed, 'https://indoquran.web.id');
    return ['http:', 'https:', 'mailto:'].includes(parsed.protocol);
  } catch {
    return false;
  }
};

const sanitizeNodeChildren = (parent) => {
  const children = Array.from(parent.childNodes);

  for (const node of children) {
    if (node.nodeType === 8) {
      // Comment node
      parent.removeChild(node);
      continue;
    }

    if (node.nodeType !== 1) {
      continue;
    }

    const tag = node.tagName.toLowerCase();

    if (DROP_WITH_CONTENT.has(tag)) {
      parent.removeChild(node);
      continue;
    }

    if (!ALLOWED_TAGS.has(tag)) {
      sanitizeNodeChildren(node);
      while (node.firstChild) {
        parent.insertBefore(node.firstChild, node);
      }
      parent.removeChild(node);
      continue;
    }

    const tagAttrs = ALLOWED_ATTRS[tag];
    const globalAttrs = ALLOWED_ATTRS['*'];

    for (const attr of Array.from(node.attributes)) {
      const name = attr.name.toLowerCase();
      const allowed = globalAttrs.has(name) || (tagAttrs && tagAttrs.has(name));
      if (name.startsWith('on') || !allowed) {
        node.removeAttribute(attr.name);
        continue;
      }

      if ((name === 'href' || name === 'src') && !isSafeUrl(attr.value)) {
        node.removeAttribute(attr.name);
      }
    }

    if (tag === 'a' && node.getAttribute('target')?.toLowerCase() === '_blank') {
      node.setAttribute('rel', 'noopener noreferrer');
    }

    sanitizeNodeChildren(node);
  }
};

/**
 * Sanitize HTML using an explicit allowlist via DOMParser before rendering with dangerouslySetInnerHTML.
 */
export const sanitizeHtml = (html) => {
  if (!html || typeof html !== 'string') return '';
  if (typeof DOMParser === 'undefined') return '';

  const doc = new DOMParser().parseFromString(html, 'text/html');
  sanitizeNodeChildren(doc.body);
  return doc.body.innerHTML;
};

/**
 * Escape JSON-LD payloads so "</script>" cannot break out of a <script> tag.
 */
export const safeJsonLd = (data) => JSON.stringify(data).replace(/</g, '\\u003c');

export default sanitizeHtml;
