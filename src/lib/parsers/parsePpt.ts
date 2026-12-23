import JSZip from 'jszip';
import type { Block, ParsedPpt, Slide, TableCell } from '../../types';
import {
  FileParseError,
  allByLocal,
  attr,
  childElements,
  firstByLocal,
  firstChild,
  parseXml,
  resolveRelative,
} from './ooxml';

interface Relationship {
  id: string;
  target: string;
  type: string;
}

async function readRelationships(zip: JSZip, path: string): Promise<Relationship[]> {
  const file = zip.file(path);
  if (!file) return [];
  try {
    const dom = parseXml(await file.async('string'));
    return allByLocal(dom, 'Relationship')
      .map((rel) => ({
        id: attr(rel, 'Id') ?? '',
        target: attr(rel, 'Target') ?? '',
        type: attr(rel, 'Type') ?? '',
      }))
      .filter((rel) => rel.id && rel.target);
  } catch {
    return [];
  }
}

function dirname(path: string): string {
  const index = path.lastIndexOf('/');
  return index >= 0 ? path.slice(0, index) : '';
}

function relsPathFor(partPath: string): string {
  const dir = dirname(partPath);
  const base = partPath.slice(dir.length + 1);
  return `${dir}/_rels/${base}.rels`;
}

function textOfParagraph(paragraph: Element): string {
  let text = '';
  for (const node of allByLocal(paragraph, 't')) text += node.textContent ?? '';
  return text.replace(/\u00a0/g, ' ').replace(/\r/g, '').trim();
}

function collectShapes(container: Element, out: Element[]): void {
  for (const child of childElements(container)) {
    const name = child.localName;
    if (name === 'sp' || name === 'graphicFrame' || name === 'pic' || name === 'cxnSp') {
      out.push(child);
    } else if (name === 'grpSp') {
      collectShapes(child, out);
    }
  }
}

function placeholderType(shape: Element): string | undefined {
  const ph = firstByLocal(shape, 'ph');
  if (!ph) return undefined;
  return attr(ph, 'type') ?? 'body';
}

function parseTextShape(shape: Element, titleParts: string[], bodyBlocks: Block[]): void {
  const phType = placeholderType(shape);
  if (phType === 'sldNum' || phType === 'dt' || phType === 'ftr' || phType === 'hdr' || phType === 'sldImg') {
    return;
  }
  const isTitle = phType === 'title' || phType === 'ctrTitle';
  for (const paragraph of allByLocal(shape, 'p')) {
    const text = textOfParagraph(paragraph);
    if (!text) continue;
    if (isTitle) {
      titleParts.push(text);
    } else {
      const pPr = firstChild(paragraph, 'pPr');
      const rawLevel = attr(pPr, 'lvl');
      const level = Math.max(0, Math.min(8, Number.parseInt(rawLevel ?? '0', 10) || 0));
      bodyBlocks.push({ type: 'list', text, level });
    }
  }
}

function parseTableShape(shape: Element, bodyBlocks: Block[]): boolean {
  let found = false;
  for (const table of allByLocal(shape, 'tbl')) {
    const rows: TableCell[][] = [];
    for (const row of childElements(table, 'tr')) {
      const cells: TableCell[] = [];
      for (const cell of childElements(row, 'tc')) {
        const paragraphs = allByLocal(cell, 'p')
          .map((paragraph) => textOfParagraph(paragraph))
          .filter(Boolean);
        const spanRaw = attr(cell, 'gridSpan');
        cells.push({
          text: paragraphs.join('\n'),
          span: Math.max(1, Math.min(64, Number.parseInt(spanRaw ?? '1', 10) || 1)),
        });
      }
      if (cells.length) rows.push(cells);
    }
    if (rows.length) {
      bodyBlocks.push({
        type: 'table',
        text: rows.map((row) => row.map((cell) => cell.text).join(' | ')).join('\n'),
        rows,
      });
      found = true;
    }
  }
  return found;
}

async function readSlideNotes(zip: JSZip, slidePath: string): Promise<string | undefined> {
  const rels = await readRelationships(zip, relsPathFor(slidePath));
  const notesRel = rels.find((rel) => rel.type.endsWith('/notesSlide'));
  if (!notesRel) return undefined;
  const notesPath = resolveRelative(dirname(slidePath), notesRel.target);
  const file = zip.file(notesPath);
  if (!file) return undefined;
  try {
    const dom = parseXml(await file.async('string'));
    const spTree = firstByLocal(dom, 'spTree');
    if (!spTree) return undefined;
    const shapes: Element[] = [];
    collectShapes(spTree, shapes);
    const lines: string[] = [];
    for (const shape of shapes) {
      if (placeholderType(shape) !== 'body') continue;
      for (const paragraph of allByLocal(shape, 'p')) {
        const text = textOfParagraph(paragraph);
        if (text) lines.push(text);
      }
    }
    return lines.length ? lines.join('\n') : undefined;
  } catch {
    return undefined;
  }
}

async function parseSlide(zip: JSZip, slidePath: string): Promise<Slide | null> {
  const file = zip.file(slidePath);
  if (!file) return null;
  const dom = parseXml(await file.async('string'));
  const spTree = firstByLocal(dom, 'spTree');
  if (!spTree) return null;

  const shapes: Element[] = [];
  collectShapes(spTree, shapes);
  const titleParts: string[] = [];
  const blocks: Block[] = [];
  for (const shape of shapes) {
    if (shape.localName === 'sp') {
      parseTextShape(shape, titleParts, blocks);
    } else if (shape.localName === 'graphicFrame') {
      parseTableShape(shape, blocks);
    } else if (shape.localName === 'pic') {
      blocks.push({ type: 'paragraph', text: '〔图片〕', hasImage: true });
    }
  }

  const notes = await readSlideNotes(zip, slidePath);
  return {
    title: titleParts.join('\n').trim(),
    blocks,
    ...(notes ? { notes } : {}),
  };
}

export async function parsePptx(buffer: ArrayBuffer): Promise<ParsedPpt> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    throw new FileParseError('无法打开这个 PowerPoint 文件。它可能已损坏、受密码保护，或并不是 .pptx 格式。');
  }

  const presentationFile = zip.file('ppt/presentation.xml');
  if (!presentationFile) {
    throw new FileParseError('这不是一个有效的 PowerPoint（.pptx）演示文稿，未找到演示结构。');
  }

  const presentationDom = parseXml(await presentationFile.async('string'));
  const rels = await readRelationships(zip, 'ppt/_rels/presentation.xml.rels');
  const relById = new Map(rels.map((rel) => [rel.id, rel]));
  const slidePaths: string[] = [];

  for (const slideId of allByLocal(presentationDom, 'sldId')) {
    // <p:sldId id="256" r:id="rId2">: read the relationship id, not the numeric id.
    const relId = attr(slideId, 'r:id');
    if (!relId) continue;
    const rel = relById.get(relId);
    if (rel) slidePaths.push(resolveRelative('ppt', rel.target));
  }

  const slides: Slide[] = [];
  for (const path of slidePaths) {
    const slide = await parseSlide(zip, path);
    if (slide) slides.push(slide);
  }

  const warnings: string[] = [];
  if (slides.length === 0) warnings.push('演示文稿中没有找到幻灯片。');

  return { kind: 'ppt', slides, warnings };
}
