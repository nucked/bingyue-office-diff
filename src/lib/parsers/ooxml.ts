export class FileParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FileParseError';
  }
}

export function parseXml(text: string): Document {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  const error = doc.getElementsByTagName('parsererror')[0];
  if (error) {
    throw new FileParseError('文档内部结构无法读取，文件可能已损坏。');
  }
  return doc;
}

/** All descendant elements with the given XML local name, in document order. */
export function allByLocal(root: Document | Element, localName: string): Element[] {
  return Array.from(root.getElementsByTagNameNS('*', localName));
}

export function firstByLocal(root: Document | Element, localName: string): Element | undefined {
  return root.getElementsByTagNameNS('*', localName)[0] ?? undefined;
}

export function childElements(parent: Element, localName?: string): Element[] {
  const elements = Array.from(parent.children).filter((node) => node.nodeType === 1);
  return localName ? elements.filter((el) => el.localName === localName) : elements;
}

export function firstChild(parent: Element | undefined, localName: string): Element | undefined {
  if (!parent) return undefined;
  return childElements(parent, localName)[0];
}

/** Attribute lookup by local name (namespace prefixes differ between producers). */
export function attr(el: Element | undefined | null, name: string): string | undefined {
  if (!el) return undefined;
  const direct = el.getAttribute(name);
  if (direct !== null) return direct;
  for (const attribute of Array.from(el.attributes)) {
    if (attribute.localName === name || attribute.name === name) return attribute.value;
  }
  const lower = name.toLowerCase();
  for (const attribute of Array.from(el.attributes)) {
    if (attribute.localName.toLowerCase() === lower) return attribute.value;
  }
  return undefined;
}

export function attrAny(el: Element | undefined | null, names: string[]): string | undefined {
  for (const name of names) {
    const value = attr(el, name);
    if (value !== undefined) return value;
  }
  return undefined;
}

export function normalizeZipPath(path: string): string {
  const segments: string[] = [];
  for (const part of path.replace(/\\/g, '/').split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') segments.pop();
    else segments.push(part);
  }
  return segments.join('/');
}

export function resolveRelative(baseDir: string, target: string): string {
  if (target.startsWith('/')) return normalizeZipPath(target.slice(1));
  return normalizeZipPath(`${baseDir}/${target}`);
}

export function stripExtension(name: string): string {
  const index = name.lastIndexOf('.');
  return index > 0 ? name.slice(0, index) : name;
}
