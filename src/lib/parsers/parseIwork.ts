import type {
  IworkDocument,
  IworkScene,
  IworkTable,
  IworkTextBlock,
} from '@file-viewer/renderer-iwork';
import type { Block, ParsedPpt, ParsedWord, Slide, TableCell } from '../../types';
import { FileParseError } from './ooxml';

export type IworkCategory = 'pages' | 'numbers' | 'keynote';

const BULLET_RE = /^(?:[•·▪◦●○■□\-–—*]\s+)/;
const SECTION_HEADING_RE =
  /^(?:[一二三四五六七八九十百]+[、.．]|第[一二三四五六七八九十百零〇0-9]+[章节篇部]|(?:chapter|section)\s+\d+)/i;
const GENERIC_SCENE_NAME_RE = /^(?:slide|page|sheet|table|工作表|页面|幻灯片|表格)\s*\d+$/i;
// The app intentionally has no file-size or row-count quota. Only the
// device's available memory limits how large a document can be opened.
const UNBOUNDED_IWORK_LIMITS = {
  maxUncompressedBytes: Number.MAX_SAFE_INTEGER,
  maxCompressionRatio: Number.MAX_SAFE_INTEGER,
  maxObjects: Number.MAX_SAFE_INTEGER,
  maxImagePixels: Number.MAX_SAFE_INTEGER,
  maxNestingDepth: Number.MAX_SAFE_INTEGER,
};

function normalizeBlockText(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/\u00a0/g, ' ')
    .replace(/[\u200b-\u200d\ufeff]/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .trim();
}

function normalizeInline(text: string): string {
  return text.replace(/\u00a0/g, ' ').replace(/[\u200b-\u200d\ufeff]/g, '').replace(/\s+/g, ' ').trim();
}

interface IworkParagraphLike {
  text?: string;
  bullet?: boolean;
  runs?: Array<{ text?: string }>;
}

function paragraphRunsText(paragraph: IworkParagraphLike): string {
  if (Array.isArray(paragraph.runs) && paragraph.runs.length > 0) {
    return paragraph.runs.map((run) => run.text ?? '').join('');
  }
  return paragraph.text ?? '';
}

function textParagraphs(block: IworkTextBlock): IworkParagraph[] {
  const nativeParagraphs = block.paragraphs as unknown as IworkParagraphLike[] | undefined;
  if (Array.isArray(nativeParagraphs) && nativeParagraphs.length > 0) {
    return nativeParagraphs
      .map((paragraph) => ({
        text: paragraphRunsText(paragraph),
        bullet: Boolean(paragraph.bullet),
      }))
      .map((paragraph) => ({ ...paragraph, text: normalizeInline(paragraph.text) }))
      .filter((paragraph) => paragraph.text);
  }

  return normalizeBlockText(block.text)
    .split('\n')
    .map((line) => normalizeInline(line))
    .filter(Boolean)
    .map((text) => ({ text, bullet: false }));
}

interface IworkParagraph {
  text: string;
  bullet: boolean;
}

function headingBlock(text: string, level: number): Block {
  return { type: 'heading', text, level: Math.max(1, Math.min(6, level)) };
}

function listBlock(text: string, level = 0): Block {
  return { type: 'list', text, level };
}

function paragraphBlock(text: string): Block {
  return { type: 'paragraph', text };
}

/**
 * Pages stores most body copy in one large text flow. Split it back into
 * paragraph-like blocks so the diff can align and highlight lines of prose
 * instead of treating the whole page as a single changed block.
 */
function blocksFromPagesText(block: IworkTextBlock, firstParagraphIsTitle: boolean): Block[] {
  const paragraphs = textParagraphs(block);
  const result: Block[] = [];
  const largeTitleBlock =
    (block.fontSize ?? 0) >= 24 &&
    paragraphs.length > 0 &&
    paragraphs.length <= 2 &&
    paragraphs.reduce((sum, p) => sum + p.text.length, 0) <= 160;

  paragraphs.forEach((paragraph, index) => {
    if (largeTitleBlock && index === 0) {
      result.push(headingBlock(paragraph.text, 1));
      return;
    }
    if (paragraph.bullet || BULLET_RE.test(paragraph.text)) {
      const text = paragraph.text.replace(BULLET_RE, '').trim();
      if (text) result.push(listBlock(text));
      return;
    }
    if (firstParagraphIsTitle && index === 0 && paragraph.text.length <= 70) {
      result.push(headingBlock(paragraph.text, 1));
      return;
    }
    if (SECTION_HEADING_RE.test(paragraph.text) && paragraph.text.length <= 80) {
      result.push(headingBlock(paragraph.text, 2));
      return;
    }
    result.push(paragraphBlock(paragraph.text));
  });

  return result;
}

function blocksFromGeneralText(block: IworkTextBlock, allowBulletMarkers: boolean): Block[] {
  const result: Block[] = [];
  for (const paragraph of textParagraphs(block)) {
    const hasBullet = paragraph.bullet || (allowBulletMarkers && BULLET_RE.test(paragraph.text));
    if (hasBullet) {
      const text = paragraph.text.replace(BULLET_RE, '').trim();
      if (text) result.push(listBlock(text));
    } else {
      result.push(paragraphBlock(paragraph.text));
    }
  }
  return result;
}

function tableBlock(table: IworkTable): Block | null {
  const sourceRows = Array.isArray(table.rows) ? table.rows : [];
  let rows: TableCell[][] = sourceRows.map((row) =>
    (Array.isArray(row) ? row : []).map((value) => ({
      text: String(value ?? '')
        .replace(/\r\n?/g, '\n')
        .replace(/\u00a0/g, ' ')
        .replace(/[ \t]+$/g, '')
        .trim(),
    })),
  );

  while (rows.length > 0 && rows[rows.length - 1].every((cell) => cell.text === '')) {
    rows.pop();
  }

  let maxColumns = 0;
  for (const row of rows) {
    row.forEach((cell, index) => {
      if (cell.text !== '') maxColumns = Math.max(maxColumns, index + 1);
    });
  }
  if (rows.length === 0 || maxColumns === 0) return null;

  rows = rows.map((row) => {
    const normalized = row.slice(0, maxColumns);
    while (normalized.length < maxColumns) normalized.push({ text: '' });
    return normalized;
  });

  return {
    type: 'table',
    rows,
    text: rows.map((row) => row.map((cell) => cell.text).join(' | ')).join('\n'),
  };
}

interface PositionedBlocks {
  y: number;
  x: number;
  order: number;
  blocks: Block[];
}

function flattenPositioned(items: PositionedBlocks[]): Block[] {
  return [...items]
    .sort((a, b) => a.y - b.y || a.x - b.x || a.order - b.order)
    .flatMap((item) => item.blocks);
}

function sceneTableEntries(scene: IworkScene): PositionedBlocks[] {
  return scene.tables
    .map((table, index) => ({
      y: Number.isFinite(table.y) ? table.y : 0,
      x: Number.isFinite(table.x) ? table.x : 0,
      order: 10_000 + index,
      blocks: tableBlock(table) ? [tableBlock(table) as Block] : [],
    }))
    .filter((entry) => entry.blocks.length > 0);
}

function sceneTextEntries(scene: IworkScene): { block: IworkTextBlock; index: number }[] {
  return scene.blocks
    .map((block, index) => ({ block, index }))
    .filter(({ block }) => normalizeBlockText(block.text).length > 0)
    .sort((a, b) => (a.block.y ?? 0) - (b.block.y ?? 0) || (a.block.x ?? 0) - (b.block.x ?? 0) || a.index - b.index);
}

function mapPagesScenes(scenes: IworkScene[]): Block[] {
  const output: Block[] = [];
  scenes.forEach((scene, sceneIndex) => {
    const entries: PositionedBlocks[] = [];
    let firstText = sceneIndex === 0;

    for (const { block, index } of sceneTextEntries(scene)) {
      const blocks = blocksFromPagesText(block, firstText);
      if (firstText) firstText = false;
      if (blocks.length === 0) continue;
      entries.push({
        y: Number.isFinite(block.y) ? block.y : index,
        x: Number.isFinite(block.x) ? block.x : 0,
        order: index,
        blocks,
      });
    }
    entries.push(...sceneTableEntries(scene));
    output.push(...flattenPositioned(entries));
  });
  return output;
}

function mapNumbersScenes(scenes: IworkScene[]): Block[] {
  const output: Block[] = [];
  scenes.forEach((scene, sceneIndex) => {
    const sheetName = normalizeInline(scene.name) || `工作表 ${sceneIndex + 1}`;
    output.push(headingBlock(sheetName, 2));

    const entries: PositionedBlocks[] = [];
    for (const { block, index } of sceneTextEntries(scene)) {
      // Numbers labels its default tables "表格 1" / "Table 1". They add no
      // reviewing value and would clutter every sheet comparison.
      if (GENERIC_SCENE_NAME_RE.test(normalizeInline(block.text))) continue;
      const blocks = blocksFromGeneralText(block, true);
      entries.push({
        y: Number.isFinite(block.y) ? block.y : index,
        x: Number.isFinite(block.x) ? block.x : 0,
        order: index,
        blocks,
      });
    }
    entries.push(...sceneTableEntries(scene));
    output.push(...flattenPositioned(entries));
  });
  return output;
}

function pickTitleBlock(scene: IworkScene): { index: number; text: string } | null {
  const sceneHeight = Number.isFinite(scene.height) ? scene.height : 800;
  let best: { index: number; text: string; score: number } | null = null;

  for (let index = 0; index < scene.blocks.length; index += 1) {
    const block = scene.blocks[index];
    const text = normalizeBlockText(block.text);
    if (!text) continue;
    const fontSize = Number.isFinite(block.fontSize) ? Number(block.fontSize) : 12;
    const plausibleTitle = fontSize >= 20 || (fontSize >= 16 && Boolean(block.bold));
    if (!plausibleTitle) continue;
    const topBonus = (block.y ?? sceneHeight) < sceneHeight * 0.5 ? 6 : 0;
    const lengthPenalty = Math.min(24, Math.max(0, text.length - 80) / 10);
    const score = fontSize + (block.bold ? 5 : 0) + topBonus - lengthPenalty;
    if (!best || score > best.score) best = { index, text, score };
  }

  if (best) {
    const chosen = best as { index: number; text: string; score: number };
    return { index: chosen.index, text: chosen.text };
  }

  const sceneName = normalizeInline(scene.name);
  if (scene.blocks.length === 0 && sceneName && !GENERIC_SCENE_NAME_RE.test(sceneName)) {
    return { index: -1, text: sceneName };
  }
  return null;
}

function mapKeynoteScenes(scenes: IworkScene[]): Slide[] {
  return scenes.map((scene) => {
    const title = pickTitleBlock(scene);
    const entries: PositionedBlocks[] = [];

    scene.blocks.forEach((block, index) => {
      if (index === title?.index) return;
      const text = normalizeBlockText(block.text);
      if (!text) return;
      const blocks = blocksFromGeneralText(block, true);
      if (blocks.length === 0) return;
      entries.push({
        y: Number.isFinite(block.y) ? block.y : index,
        x: Number.isFinite(block.x) ? block.x : 0,
        order: index,
        blocks,
      });
    });
    entries.push(...sceneTableEntries(scene));

    const notes = scene.notes
      .map((note) => normalizeBlockText(note))
      .filter(Boolean)
      .join('\n');

    return {
      title: title?.text ?? '',
      blocks: flattenPositioned(entries),
      ...(notes ? { notes } : {}),
    };
  });
}

function warningsFor(doc: IworkDocument, category: IworkCategory): string[] {
  const warnings: string[] = [];
  if (doc.limitedPreview) {
    warnings.push(
      category === 'keynote'
        ? '这份 Keynote 文件用了通用解析模式，文字、表格或演讲者备注可能不完整。'
        : category === 'numbers'
          ? '这份 Numbers 文件用了通用解析模式，表格数值或工作表信息可能不完整。'
          : '这份 Pages 文件用了通用解析模式，部分文字或表格可能不完整。',
    );
  }
  return warnings;
}

/** Convert the vendor-neutral iWork scene graph into our own diff model. */
export function mapIworkDocument(doc: IworkDocument, category: IworkCategory): ParsedWord | ParsedPpt {
  const warnings = warningsFor(doc, category);
  const emptyMessage = '没有从这份 iWork 文档中提取到可比较的文字或表格。';
  if (category === 'keynote') {
    const slides = mapKeynoteScenes(Array.isArray(doc.scenes) ? doc.scenes : []);
    if (slides.length === 0) warnings.push(emptyMessage);
    return { kind: 'keynote', slides, warnings };
  }

  const scenes = Array.isArray(doc.scenes) ? doc.scenes : [];
  const blocks = category === 'numbers' ? mapNumbersScenes(scenes) : mapPagesScenes(scenes);
  if (blocks.length === 0) warnings.push(emptyMessage);
  return { kind: category, blocks, warnings };
}

export async function parseIwork(
  buffer: ArrayBuffer,
  category: IworkCategory,
): Promise<ParsedWord | ParsedPpt> {
  let parser: typeof import('@file-viewer/renderer-iwork/parser');
  try {
    parser = await import('@file-viewer/renderer-iwork/parser');
  } catch {
    throw new FileParseError('iWork 解析组件加载失败。请刷新页面或重新打开应用后再试。');
  }

  let doc: IworkDocument;
  try {
    doc = await parser.parseIworkDocument(buffer, category, UNBOUNDED_IWORK_LIMITS);
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (/password|encrypt/i.test(message)) {
      throw new FileParseError('这个 iWork 文件受密码保护。请先解除密码保护，再放进并阅对比。');
    }
    if (/mismatch|container|wrong/i.test(message)) {
      throw new FileParseError(
        category === 'pages'
          ? '这不是有效的 Pages 文稿，或文件扩展名与实际内容不一致。'
          : category === 'numbers'
            ? '这不是有效的 Numbers 表格，或文件扩展名与实际内容不一致。'
            : '这不是有效的 Keynote 演示文稿，或文件扩展名与实际内容不一致。',
      );
    }
    throw new FileParseError('无法打开这个 iWork 文件。它可能已损坏、受密码保护，或并不是有效的 iWork 文档。');
  }

  return mapIworkDocument(doc, category);
}
