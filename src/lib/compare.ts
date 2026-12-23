import type {
  Block,
  BlockRow,
  CellDiff,
  ChangeItem,
  ChangeKind,
  ExcelResult,
  ParsedExcel,
  ParsedPpt,
  ParsedWord,
  PptResult,
  SheetData,
  SheetDiff,
  SheetCell,
  SlideRow,
  Stats,
  WordResult,
} from '../types';
import {
  alignBlocks,
  alignSlides,
  blockText,
  countTableCellChanges,
  slideText,
  tableColumnCount,
} from './align';
import { diffText, sideSegments, similarity, snippetOf } from './diff';

let idCounter = 0;
function resultId(prefix: string): string {
  idCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${idCounter}`;
}

function safeRandomId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

function buildStats(
  counts: { modified: number; added: number; removed: number; equal: number },
  unitLabel: string,
): Stats {
  const total = counts.modified + counts.added + counts.removed + counts.equal;
  return {
    ...counts,
    total,
    similarity: total === 0 ? 1 : counts.equal / total,
    unitLabel,
  };
}

function contentSimilarity(oldText: string, newText: string): number {
  if (oldText === newText) return 1;
  if (!oldText || !newText) return 0;
  const sample = (text: string): string => {
    const limit = 90000;
    if (text.length <= limit) return text;
    const third = Math.floor(limit / 3);
    const middle = Math.floor((text.length - third) / 2);
    return text.slice(0, third) + text.slice(middle, middle + third) + text.slice(-third);
  };
  return similarity(sample(oldText), sample(newText));
}

export const kindLabels: Record<ChangeKind, string> = {
  equal: '一致',
  modified: '修改',
  added: '新增',
  removed: '删除',
};

function wordTypeLabel(block: Block, kind: WordResult['kind']): string {
  if (block.type === 'table') return '表格';
  if (block.type === 'heading') return kind === 'numbers' ? '工作表' : '标题';
  if (block.type === 'list') return '列表';
  return '段落';
}

function wordChangeSnippet(oldBlock: Block | undefined, newBlock: Block | undefined, kind: ChangeKind): string {
  const main = newBlock ?? oldBlock;
  if (!main) return '';
  if (main.type === 'table') {
    if (kind === 'modified' && oldBlock && newBlock) {
      const changed = countTableCellChanges(oldBlock, newBlock);
      return `表格中有 ${changed} 个单元格发生变化`;
    }
    const cols = tableColumnCount(main);
    return `${main.rows?.length ?? 0} 行 × ${cols} 列的表格`;
  }
  return snippetOf(main.text || (main.hasImage ? '图片' : '（空）'));
}

function assignWordChangeMeta(
  rows: BlockRow[],
  prefix: string,
  kind: WordResult['kind'],
): { rows: BlockRow[]; changes: ChangeItem[] } {
  const changes: ChangeItem[] = [];
  let changeNo = 0;
  for (const row of rows) {
    if (row.kind === 'equal') continue;
    changeNo += 1;
    row.changeNo = changeNo;
    row.changeId = `${prefix}-${changeNo}`;
    const main = (row.newBlock ?? row.oldBlock) as Block;
    changes.push({
      id: row.changeId,
      kind: row.kind,
      label: kindLabels[row.kind],
      title: wordTypeLabel(main, kind),
      snippet: wordChangeSnippet(row.oldBlock, row.newBlock, row.kind),
    });
  }
  return { rows, changes };
}

export function compareWords(oldDoc: ParsedWord, newDoc: ParsedWord): WordResult {
  const rows = alignBlocks(oldDoc.blocks, newDoc.blocks);
  const { changes } = assignWordChangeMeta(rows, 'w', oldDoc.kind);
  const counts = { modified: 0, added: 0, removed: 0, equal: 0 };
  for (const row of rows) counts[row.kind] += 1;

  const scopeNote =
    oldDoc.kind === 'text'
      ? '比较范围：逐行文字内容，不比较样式与排版'
      : oldDoc.kind === 'pages'
        ? '比较范围：Pages 正文、文本框与表格内容，不比较版式、图形、媒体与批注'
        : oldDoc.kind === 'numbers'
          ? '比较范围：Numbers 工作表与表格中的文本和保存值（逐表对齐单元格），不比较公式、格式与图表'
          : '比较范围：正文文字与表格（按接受修订后的最终内容），不比较版式、批注与图片';

  const stats = buildStats(counts, '处');
  stats.similarity = contentSimilarity(
    oldDoc.blocks.map(blockText).join('\n'),
    newDoc.blocks.map(blockText).join('\n'),
  );

  return {
    id: resultId('word'),
    kind: oldDoc.kind,
    rows,
    changes,
    stats,
    scopeNote,
    warnings: Array.from(new Set([...oldDoc.warnings, ...newDoc.warnings])),
  };
}

function slideTextForSnippet(slide: { title: string; blocks: Block[] }): string {
  if (slide.title.trim()) return snippetOf(slide.title);
  const first = slide.blocks.find((block) => blockText(block).trim());
  return first ? snippetOf(blockText(first)) : '';
}

function slideChangeSnippet(row: SlideRow): string {
  if (row.kind === 'added' && row.newSlide) {
    return slideTextForSnippet(row.newSlide) || '新增幻灯片';
  }
  if (row.kind === 'removed' && row.oldSlide) {
    return slideTextForSnippet(row.oldSlide) || '删除幻灯片';
  }
  if (!row.oldSlide || !row.newSlide) return '';

  const titleChanged = row.oldSlide.title !== row.newSlide.title;
  const oldTitle = row.oldSlide.title.trim();
  const newTitle = row.newSlide.title.trim();
  if (titleChanged && (oldTitle || newTitle)) {
    return `标题：${snippetOf(oldTitle || '（无）', 30)} → ${snippetOf(newTitle || '（无）', 30)}`;
  }

  const blocks = alignBlocks(row.oldSlide.blocks, row.newSlide.blocks);
  const changed = blocks.find((block) => block.kind !== 'equal');
  if (changed) {
    const block = (changed.newBlock ?? changed.oldBlock) as Block;
    if (block.type === 'table') {
      return changed.kind === 'modified' ? '表格内容有修改' : `${changed.kind === 'added' ? '新增' : '删除'}表格`;
    }
    return snippetOf(block.text);
  }
  if (row.oldSlide.notes !== row.newSlide.notes) return '演讲者备注有修改';
  return '幻灯片内容有修改';
}

export function comparePresentations(oldDoc: ParsedPpt, newDoc: ParsedPpt): PptResult {
  const slides = alignSlides(oldDoc.slides, newDoc.slides);
  const counts = { modified: 0, added: 0, removed: 0, equal: 0 };
  const changes: ChangeItem[] = [];
  let changeNo = 0;

  for (const row of slides) {
    counts[row.kind] += 1;
    if (row.kind === 'equal') continue;
    changeNo += 1;
    row.changeNo = changeNo;
    row.changeId = `s-${changeNo}`;
    const page = (row.newIndex ?? row.oldIndex ?? 0) + 1;
    changes.push({
      id: row.changeId,
      kind: row.kind,
      label: kindLabels[row.kind],
      title: `第 ${page} 页`,
      snippet: slideChangeSnippet(row),
    });
  }

  const stats = buildStats(counts, '页');
  stats.similarity = contentSimilarity(
    oldDoc.slides.map(slideText).join('\n\u001e\n'),
    newDoc.slides.map(slideText).join('\n\u001e\n'),
  );

  return {
    id: resultId(oldDoc.kind === 'keynote' ? 'keynote' : 'ppt'),
    kind: oldDoc.kind,
    slides,
    changes,
    stats,
    scopeNote:
      oldDoc.kind === 'keynote'
        ? '比较范围：Keynote 幻灯片中的标题、文本、表格与演讲者备注，不比较版式、主题与媒体'
        : '比较范围：幻灯片中的标题、正文、表格与备注，不比较版式、主题与图片',
    warnings: Array.from(new Set([...oldDoc.warnings, ...newDoc.warnings])),
  };
}

export function columnName(index: number): string {
  let n = index;
  let name = '';
  do {
    name = String.fromCharCode(65 + (n % 26)) + name;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return name;
}

export function cellRef(row: number, col: number): string {
  return `${columnName(col)}${row + 1}`;
}

function cellKey(row: number, col: number): string {
  return `${row}:${col}`;
}

function cellSignature(cell: SheetCell): string {
  return `${cell.cellType ?? ''}\u001f${cell.text}\u001f${cell.formula ?? ''}`;
}

function sortedCells(map: Map<string, SheetCell>): SheetCell[] {
  return Array.from(map.values()).sort((a, b) => a.row - b.row || a.col - b.col);
}

function workbookText(sheets: SheetData[]): string {
  return sheets
    .map((sheet) => {
      const values = sortedCells(sheet.cells)
        .map((cell) => `${cellRef(cell.row, cell.col)}:${cell.text}${cell.formula ? ` =${cell.formula}` : ''}`)
        .join('\n');
      return `[${sheet.name}]\n${values}`;
    })
    .join('\n');
}

export function compareWorkbooks(oldDoc: ParsedExcel, newDoc: ParsedExcel): ExcelResult {
  const oldByName = new Map(oldDoc.sheets.map((sheet) => [sheet.name, sheet]));
  const newByName = new Map(newDoc.sheets.map((sheet) => [sheet.name, sheet]));
  const orderedNames = [
    ...newDoc.sheets.map((sheet) => sheet.name),
    ...oldDoc.sheets.filter((sheet) => !newByName.has(sheet.name)).map((sheet) => sheet.name),
  ];

  const sheets: SheetDiff[] = [];
  const totals = { modified: 0, added: 0, removed: 0, equal: 0 };

  orderedNames.forEach((name, index) => {
    const oldSheet = oldByName.get(name);
    const newSheet = newByName.get(name);
    const cells: CellDiff[] = [];
    const counts = { modified: 0, added: 0, removed: 0, equal: 0 };
    let status: SheetDiff['status'];

    const pushDiff = (ref: string, row: number, col: number, kind: Exclude<ChangeKind, 'equal'>, oldCell?: SheetCell, newCell?: SheetCell) => {
      counts[kind] += 1;
      cells.push({
        row,
        col,
        ref,
        kind,
        oldCell,
        newCell,
        changeId: `x-${index}-${row}-${col}`,
      });
    };

    if (oldSheet && newSheet) {
      status = 'equal';
      const keys = new Set<string>([...oldSheet.cells.keys(), ...newSheet.cells.keys()]);
      for (const key of keys) {
        const before = oldSheet.cells.get(key);
        const after = newSheet.cells.get(key);
        if (before && after) {
          if (cellSignature(before) === cellSignature(after)) {
            counts.equal += 1;
          } else {
            pushDiff(cellRef(before.row, before.col), before.row, before.col, 'modified', before, after);
            status = 'modified';
          }
        } else if (after) {
          pushDiff(cellRef(after.row, after.col), after.row, after.col, 'added', undefined, after);
          status = 'modified';
        } else if (before) {
          pushDiff(cellRef(before.row, before.col), before.row, before.col, 'removed', before, undefined);
          status = 'modified';
        }
      }
    } else if (newSheet) {
      status = 'added';
      for (const cell of sortedCells(newSheet.cells)) {
        pushDiff(cellRef(cell.row, cell.col), cell.row, cell.col, 'added', undefined, cell);
      }
    } else if (oldSheet) {
      status = 'removed';
      for (const cell of sortedCells(oldSheet.cells)) {
        pushDiff(cellRef(cell.row, cell.col), cell.row, cell.col, 'removed', cell, undefined);
      }
    } else {
      return;
    }

    cells.sort((a, b) => a.row - b.row || a.col - b.col);
    totals.modified += counts.modified;
    totals.added += counts.added;
    totals.removed += counts.removed;
    totals.equal += counts.equal;

    sheets.push({
      name,
      index,
      status,
      oldSheet,
      newSheet,
      cells,
      rowCount: Math.max(oldSheet?.rowCount ?? 0, newSheet?.rowCount ?? 0),
      colCount: Math.max(oldSheet?.colCount ?? 0, newSheet?.colCount ?? 0),
      counts,
    });
  });

  // Ensure IDs are unique even if two workbooks contain identically named sheets.
  // The order above already guarantees one SheetDiff per name.
  void safeRandomId;

  const stats = buildStats(totals, '个单元格');
  stats.similarity = contentSimilarity(workbookText(oldDoc.sheets), workbookText(newDoc.sheets));

  return {
    id: resultId('excel'),
    kind: 'excel',
    sheets,
    stats,
    scopeNote: '比较范围：单元格的值、公式与结构，不比较字体、颜色、批注等格式',
  };
}

function changedFragments(oldText: string, newText: string, context = 5): [string, string] {
  const oldNorm = oldText.replace(/\s+/g, ' ').trim();
  const newNorm = newText.replace(/\s+/g, ' ').trim();
  let start = 0;
  const shortest = Math.min(oldNorm.length, newNorm.length);
  while (start < shortest && oldNorm[start] === newNorm[start]) start += 1;
  let oldEnd = oldNorm.length;
  let newEnd = newNorm.length;
  while (oldEnd > start && newEnd > start && oldNorm[oldEnd - 1] === newNorm[newEnd - 1]) {
    oldEnd -= 1;
    newEnd -= 1;
  }
  const prefix = oldNorm.slice(Math.max(0, start - context), start);
  const suffixStart = Math.min(oldNorm.length, oldEnd + context);
  const suffix = oldNorm.slice(oldEnd, suffixStart);
  return [
    snippetOf(`${prefix}${oldNorm.slice(start, oldEnd)}${suffix}`, 30),
    snippetOf(`${prefix}${newNorm.slice(start, newEnd)}${suffix}`, 30),
  ];
}

function cellChangeSnippet(cell: CellDiff): string {
  if (cell.kind !== 'modified' || !cell.oldCell || !cell.newCell) {
    const oldVal = cell.oldCell ? displayCellForSnippet(cell.oldCell) : '（空）';
    const newVal = cell.newCell ? displayCellForSnippet(cell.newCell) : '（空）';
    return `${oldVal} → ${newVal}`;
  }
  const oldCell = cell.oldCell;
  const newCell = cell.newCell;
  if (oldCell.text !== newCell.text) {
    const [before, after] = changedFragments(oldCell.text, newCell.text);
    return `${before} → ${after}`;
  }
  if ((oldCell.formula ?? '') !== (newCell.formula ?? '')) {
    return `公式：=${snippetOf(oldCell.formula ?? '（无）', 26)} → =${snippetOf(newCell.formula ?? '（无）', 26)}`;
  }
  return '内容有修改';
}

export function sheetChangeItems(sheet: SheetDiff): ChangeItem[] {
  return sheet.cells.map((cell) => ({
    id: cell.changeId,
    kind: cell.kind,
    label: kindLabels[cell.kind],
    title: cell.ref,
    snippet: cellChangeSnippet(cell),
    sheetIndex: sheet.index,
    cellRow: cell.row,
    cellCol: cell.col,
  }));
}

export function displayCellForSnippet(cell: SheetCell): string {
  const text = cell.text.trim();
  if (text) return snippetOf(text, 24);
  if (cell.formula) return `=${snippetOf(cell.formula, 22)}`;
  return '（空）';
}

export function resultStatsSummary(result: ExcelResult): string {
  const addedSheets = result.sheets.filter((sheet) => sheet.status === 'added').length;
  const removedSheets = result.sheets.filter((sheet) => sheet.status === 'removed').length;
  const parts: string[] = [];
  if (addedSheets) parts.push(`新增 ${addedSheets} 个工作表`);
  if (removedSheets) parts.push(`删除 ${removedSheets} 个工作表`);
  return parts.join(' · ');
}
