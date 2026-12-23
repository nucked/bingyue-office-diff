import JSZip from 'jszip';
import type { Block, ParsedWord, TableCell } from '../../types';
import {
  FileParseError,
  allByLocal,
  attr,
  childElements,
  firstByLocal,
  firstChild,
  parseXml,
} from './ooxml';

interface StyleInfo {
  name: string;
  basedOn?: string;
  outlineLevel?: number;
}

function headingLevelFromName(name: string): number | null {
  const normalized = name.trim().toLowerCase();
  const english = normalized.match(/^heading\s*([1-9])/);
  if (english) return Math.min(6, Number(english[1]));
  const chinese = normalized.match(/^标题\s*([1-9])/);
  if (chinese) return Math.min(6, Number(chinese[1]));
  if (normalized === 'title' || normalized === '标题') return 1;
  return null;
}

function collectStyleInfo(stylesXml: string | null): Map<string, StyleInfo> {
  const map = new Map<string, StyleInfo>();
  if (!stylesXml) return map;
  try {
    const doc = parseXml(stylesXml);
    for (const style of allByLocal(doc, 'style')) {
      const type = attr(style, 'type');
      if (type && type !== 'paragraph') continue;
      const id = attr(style, 'styleId');
      if (!id) continue;
      const name = attr(firstChild(style, 'name'), 'val') ?? id;
      const basedOn = attr(firstChild(style, 'basedOn'), 'val');
      const pPr = firstChild(style, 'pPr');
      const outlineRaw = attr(firstChild(pPr, 'outlineLvl'), 'val');
      const outline = outlineRaw !== undefined ? Number.parseInt(outlineRaw, 10) : undefined;
      map.set(id, {
        name,
        basedOn,
        outlineLevel: Number.isFinite(outline) ? outline : undefined,
      });
    }
  } catch {
    // Style information is optional; content can still be compared without it.
  }
  return map;
}

function resolveHeadingLevel(styleId: string | undefined, styles: Map<string, StyleInfo>, paragraphOutline?: number): number | null {
  let id = styleId;
  const seen = new Set<string>();
  while (id && !seen.has(id)) {
    seen.add(id);
    const info = styles.get(id);
    if (!info) break;
    if (info.outlineLevel !== undefined && info.outlineLevel >= 0 && info.outlineLevel < 9) {
      return Math.min(6, info.outlineLevel + 1);
    }
    const fromName = headingLevelFromName(info.name);
    if (fromName) return fromName;
    id = info.basedOn;
  }
  if (paragraphOutline !== undefined && paragraphOutline >= 0 && paragraphOutline < 9) {
    return Math.min(6, paragraphOutline + 1);
  }
  // Some producers omit a style definition but keep conventional IDs.
  if (styleId) {
    const fromId = styleId.match(/^Heading([1-6])$/i);
    if (fromId) return Number(fromId[1]);
  }
  return null;
}

/** Text of a paragraph as Word would show it with tracked changes accepted. */
function extractParagraphText(paragraph: Element): string {
  let output = '';
  const walk = (element: Element) => {
    for (const child of childElements(element)) {
      const name = child.localName;
      if (
        name === 'pPr' ||
        name === 'rPr' ||
        name === 'instrText' ||
        name === 'delText' ||
        name === 'del' ||
        name === 'moveFrom' ||
        name === 'Fallback'
      ) {
        continue;
      }
      if (name === 't') {
        output += child.textContent ?? '';
      } else if (name === 'br' || name === 'cr') {
        output += '\n';
      } else if (name === 'tab') {
        if (child.parentElement?.localName !== 'tabs') output += '\t';
      } else if (name === 'noBreakHyphen') {
        output += '-';
      } else {
        walk(child);
      }
    }
  };
  walk(paragraph);
  return output.replace(/\u00a0/g, ' ').replace(/\r/g, '').trim();
}

function paragraphHasImage(paragraph: Element): boolean {
  return allByLocal(paragraph, 'drawing').length > 0 || allByLocal(paragraph, 'pict').length > 0;
}

function parseParagraph(paragraph: Element, styles: Map<string, StyleInfo>): Block | null {
  const text = extractParagraphText(paragraph);
  const hasImage = paragraphHasImage(paragraph);
  if (!text && !hasImage) return null;

  const pPr = firstChild(paragraph, 'pPr');
  const styleId = attr(firstChild(pPr, 'pStyle'), 'val');
  const outlineRaw = attr(firstChild(pPr, 'outlineLvl'), 'val');
  const outline = outlineRaw !== undefined ? Number.parseInt(outlineRaw, 10) : undefined;
  const headingLevel = resolveHeadingLevel(styleId, styles, Number.isFinite(outline) ? outline : undefined);

  if (headingLevel) {
    return { type: 'heading', text: text || '〔图片〕', level: headingLevel, hasImage };
  }

  const numPr = firstChild(pPr, 'numPr');
  const styleName = styleId ? styles.get(styleId)?.name?.toLowerCase() ?? '' : '';
  const looksLikeList = Boolean(numPr) || styleName.includes('list') || styleName.includes('列表');
  if (looksLikeList) {
    const rawLevel = attr(firstChild(numPr, 'ilvl'), 'val');
    const level = Math.max(0, Math.min(8, Number.parseInt(rawLevel ?? '0', 10) || 0));
    return { type: 'list', text: text || '〔图片〕', level, hasImage };
  }

  return { type: 'paragraph', text: text || '〔图片〕', hasImage };
}

function parseTable(table: Element, styles: Map<string, StyleInfo>): Block | null {
  const rows: TableCell[][] = [];
  for (const row of childElements(table, 'tr')) {
    const cells: TableCell[] = [];
    for (const cell of childElements(row, 'tc')) {
      const cellParts: string[] = [];
      for (const child of childElements(cell)) {
        if (child.localName === 'p') {
          const text = extractParagraphText(child);
          if (text) cellParts.push(text);
        } else if (child.localName === 'tbl') {
          const nested = parseTable(child, styles);
          if (nested?.rows?.length) {
            cellParts.push(nested.rows.map((r) => r.map((c) => c.text).join(' | ')).join('\n'));
          }
        }
      }
      const tcPr = firstChild(cell, 'tcPr');
      const spanRaw = attr(firstChild(tcPr, 'gridSpan'), 'val');
      const span = Math.max(1, Math.min(64, Number.parseInt(spanRaw ?? '1', 10) || 1));
      const merged = attr(firstChild(tcPr, 'vMerge'), 'val');
      const isContinuation = firstChild(tcPr, 'vMerge') !== undefined && (merged === undefined || merged === 'continue');
      cells.push({ text: isContinuation ? '' : cellParts.join('\n'), span });
    }
    if (cells.length > 0 && cells.some((cell) => cell.text.trim() !== '' || (cell.span ?? 1) > 1)) {
      rows.push(cells);
    }
  }
  if (rows.length === 0) return null;
  return {
    type: 'table',
    text: rows.map((r) => r.map((c) => c.text).join(' | ')).join('\n'),
    rows,
  };
}

function walkBlockContainer(parent: Element, out: Block[], styles: Map<string, StyleInfo>): void {
  for (const child of childElements(parent)) {
    const name = child.localName;
    if (name === 'p') {
      const block = parseParagraph(child, styles);
      if (block) out.push(block);
    } else if (name === 'tbl') {
      const block = parseTable(child, styles);
      if (block) out.push(block);
    } else if (
      name === 'sdt' ||
      name === 'sdtContent' ||
      name === 'customXml' ||
      name === 'smartTag' ||
      name === 'ins' ||
      name === 'moveTo'
    ) {
      walkBlockContainer(child, out, styles);
    }
  }
}

export async function parseDocx(buffer: ArrayBuffer): Promise<ParsedWord> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    throw new FileParseError('无法打开这个 Word 文件。它可能已损坏、受密码保护，或并不是 .docx 格式。');
  }

  const documentFile = zip.file('word/document.xml');
  if (!documentFile) {
    throw new FileParseError('这不是一个有效的 Word（.docx）文档，未找到正文内容。');
  }

  const documentXml = await documentFile.async('string');
  const stylesFile = zip.file('word/styles.xml');
  const stylesXml = stylesFile ? await stylesFile.async('string') : null;
  const styles = collectStyleInfo(stylesXml);

  const documentDom = parseXml(documentXml);
  const body = firstByLocal(documentDom, 'body');
  if (!body) throw new FileParseError('Word 文档缺少正文结构，无法读取。');

  const blocks: Block[] = [];
  walkBlockContainer(body, blocks, styles);

  const warnings: string[] = [];
  if (blocks.length === 0) warnings.push('文档中没有找到可比较的正文文字或表格。');

  return { kind: 'word', blocks, warnings };
}
