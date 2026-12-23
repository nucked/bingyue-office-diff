import { diffArrays } from 'diff';
import type { Block, BlockRow, ChangeKind, Slide, SlideRow, TableCell } from '../types';
import { similarity } from './diff';

export interface RawRow<T> {
  kind: ChangeKind;
  oldItem?: T;
  newItem?: T;
  oldIndex?: number;
  newIndex?: number;
}

export interface AlignOptions<T> {
  key: (item: T) => string;
  /** Return a score in [0, 1], or null when the two items must not be paired. */
  similarity: (oldItem: T, newItem: T) => number | null;
  threshold?: number;
}

interface Indexed<T> {
  item: T;
  index: number;
}

/** Put removed items before added items inside each run of unpaired changes. */
function normalizeChangeOrder<T>(rows: RawRow<T>[]): RawRow<T>[] {
  const result: RawRow<T>[] = [];
  let index = 0;
  while (index < rows.length) {
    if (rows[index].kind === 'modified') {
      result.push(rows[index]);
      index += 1;
      continue;
    }
    const removed: RawRow<T>[] = [];
    const added: RawRow<T>[] = [];
    while (index < rows.length && rows[index].kind !== 'modified') {
      if (rows[index].kind === 'removed') removed.push(rows[index]);
      else if (rows[index].kind === 'added') added.push(rows[index]);
      index += 1;
    }
    result.push(...removed, ...added);
  }
  return result;
}

function pairHunk<T>(removed: Indexed<T>[], added: Indexed<T>[], options: AlignOptions<T>): RawRow<T>[] {
  const threshold = options.threshold ?? 0.32;
  const n = removed.length;
  const m = added.length;

  const scoreAt = (i: number, j: number): number | null => {
    const value = options.similarity(removed[i].item, added[j].item);
    if (value === null || value < threshold) return null;
    return value;
  };

  // A huge hunk (thousands of blocks) is rare. A linear greedy pass avoids
  // allocating an enormous score matrix and keeps the interface responsive.
  if (n * m > 90000) {
    const result: RawRow<T>[] = [];
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
      const score = scoreAt(i, j);
      if (score !== null) {
        result.push({
          kind: 'modified',
          oldItem: removed[i].item,
          newItem: added[j].item,
          oldIndex: removed[i].index,
          newIndex: added[j].index,
        });
        i += 1;
        j += 1;
        continue;
      }
      // Find the nearest pair when one side has an inserted/deleted item.
      let paired = false;
      if (i + 1 < n && scoreAt(i + 1, j) !== null) {
        result.push({ kind: 'removed', oldItem: removed[i].item, oldIndex: removed[i].index });
        i += 1;
        paired = true;
      } else if (j + 1 < m && scoreAt(i, j + 1) !== null) {
        result.push({ kind: 'added', newItem: added[j].item, newIndex: added[j].index });
        j += 1;
        paired = true;
      }
      if (!paired) {
        result.push({ kind: 'removed', oldItem: removed[i].item, oldIndex: removed[i].index });
        result.push({ kind: 'added', newItem: added[j].item, newIndex: added[j].index });
        i += 1;
        j += 1;
      }
    }
    while (i < n) {
      result.push({ kind: 'removed', oldItem: removed[i].item, oldIndex: removed[i].index });
      i += 1;
    }
    while (j < m) {
      result.push({ kind: 'added', newItem: added[j].item, newIndex: added[j].index });
      j += 1;
    }
    return normalizeChangeOrder(result);
  }

  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  // 1 = pair diagonally, 2 = old-only (removed), 3 = new-only (added)
  const direction: Uint8Array[] = Array.from({ length: n + 1 }, () => new Uint8Array(m + 1));

  for (let i = 1; i <= n; i += 1) {
    for (let j = 1; j <= m; j += 1) {
      let best = dp[i - 1][j];
      let dir: 1 | 2 | 3 = 2;
      if (dp[i][j - 1] > best) {
        best = dp[i][j - 1];
        dir = 3;
      }
      const score = scoreAt(i - 1, j - 1);
      if (score !== null) {
        const candidate = dp[i - 1][j - 1] + score + 0.0001;
        if (candidate > best) {
          best = candidate;
          dir = 1;
        }
      }
      dp[i][j] = best;
      direction[i][j] = dir;
    }
  }

  const reversed: RawRow<T>[] = [];
  let i = n;
  let j = m;
  while (i > 0 || j > 0) {
    if (i === 0) {
      reversed.push({ kind: 'added', newItem: added[j - 1].item, newIndex: added[j - 1].index });
      j -= 1;
    } else if (j === 0) {
      reversed.push({ kind: 'removed', oldItem: removed[i - 1].item, oldIndex: removed[i - 1].index });
      i -= 1;
    } else {
      const dir = direction[i][j];
      if (dir === 1) {
        reversed.push({
          kind: 'modified',
          oldItem: removed[i - 1].item,
          newItem: added[j - 1].item,
          oldIndex: removed[i - 1].index,
          newIndex: added[j - 1].index,
        });
        i -= 1;
        j -= 1;
      } else if (dir === 2) {
        reversed.push({ kind: 'removed', oldItem: removed[i - 1].item, oldIndex: removed[i - 1].index });
        i -= 1;
      } else {
        reversed.push({ kind: 'added', newItem: added[j - 1].item, newIndex: added[j - 1].index });
        j -= 1;
      }
    }
  }
  return normalizeChangeOrder(reversed.reverse());
}

/**
 * Align two sequences. Exact matches are found with an LCS diff; inside every
 * changed hunk, similar items are paired as modifications using order-preserving
 * dynamic programming.
 */
export function alignItems<T>(oldItems: T[], newItems: T[], options: AlignOptions<T>): RawRow<T>[] {
  const oldKeys = oldItems.map(options.key);
  const newKeys = newItems.map(options.key);
  const parts = diffArrays(oldKeys, newKeys);

  const rows: RawRow<T>[] = [];
  let oi = 0;
  let ni = 0;
  let removed: Indexed<T>[] = [];
  let added: Indexed<T>[] = [];

  const flush = () => {
    if (removed.length === 0 && added.length === 0) return;
    rows.push(...pairHunk(removed, added, options));
    removed = [];
    added = [];
  };

  for (const part of parts) {
    const count = part.value.length;
    if (part.added) {
      for (let k = 0; k < count; k += 1) added.push({ item: newItems[ni + k], index: ni + k });
      ni += count;
    } else if (part.removed) {
      for (let k = 0; k < count; k += 1) removed.push({ item: oldItems[oi + k], index: oi + k });
      oi += count;
    } else {
      flush();
      for (let k = 0; k < count; k += 1) {
        rows.push({
          kind: 'equal',
          oldItem: oldItems[oi + k],
          newItem: newItems[ni + k],
          oldIndex: oi + k,
          newIndex: ni + k,
        });
      }
      oi += count;
      ni += count;
    }
  }
  flush();
  return rows;
}

export function tableText(block: Block): string {
  if (!block.rows) return '';
  return block.rows
    .map((row) => row.map((cell) => cell.text.replace(/\s+/g, ' ').trim()).join(' | '))
    .join('\n');
}

export function blockText(block: Block): string {
  if (block.type === 'table') return tableText(block);
  return block.text;
}

export function blockSignature(block: Block): string {
  if (block.type === 'table') return `table:${tableText(block)}`;
  return `${block.type}:${block.level ?? 0}:${block.hasImage ? 1 : 0}:${block.text}`;
}

export function blockSimilarity(oldBlock: Block, newBlock: Block): number | null {
  const oldIsTable = oldBlock.type === 'table';
  const newIsTable = newBlock.type === 'table';
  if (oldIsTable !== newIsTable) return null;
  if (oldIsTable) return similarity(tableText(oldBlock), tableText(newBlock));
  return similarity(oldBlock.text, newBlock.text);
}

export function alignBlocks(oldBlocks: Block[], newBlocks: Block[]): BlockRow[] {
  const raw = alignItems(oldBlocks, newBlocks, {
    key: blockSignature,
    similarity: blockSimilarity,
    threshold: 0.32,
  });
  return raw.map((row) => ({
    kind: row.kind,
    oldBlock: row.oldItem,
    newBlock: row.newItem,
    oldIndex: row.oldIndex,
    newIndex: row.newIndex,
  }));
}

export function slideSignature(slide: Slide): string {
  return [
    slide.title,
    ...slide.blocks.map(blockSignature),
    `notes:${slide.notes ?? ''}`,
  ].join('\u001e');
}

export function slideText(slide: Slide): string {
  return [slide.title, ...slide.blocks.map(blockText), slide.notes ?? ''].join('\n');
}

export function slideSimilarity(oldSlide: Slide, newSlide: Slide): number | null {
  return similarity(slideText(oldSlide), slideText(newSlide));
}

export function alignSlides(oldSlides: Slide[], newSlides: Slide[]): SlideRow[] {
  const raw = alignItems(oldSlides, newSlides, {
    key: slideSignature,
    similarity: slideSimilarity,
    threshold: 0.28,
  });
  return raw.map((row) => ({
    kind: row.kind,
    oldSlide: row.oldItem,
    newSlide: row.newItem,
    oldIndex: row.oldIndex,
    newIndex: row.newIndex,
  }));
}

export interface TableRowAlignment {
  kind: ChangeKind;
  oldCells?: TableCell[];
  newCells?: TableCell[];
  oldIndex?: number;
  newIndex?: number;
}

function rowText(cells: TableCell[]): string {
  return cells.map((cell) => cell.text.replace(/\s+/g, ' ').trim()).join(' | ');
}

/** Align the rows of a modified table, then render cells pairwise by column. */
export function alignTableRows(oldRows: TableCell[][], newRows: TableCell[][]): TableRowAlignment[] {
  const raw = alignItems(oldRows, newRows, {
    key: rowText,
    similarity: (a, b) => similarity(rowText(a), rowText(b)),
    threshold: 0.34,
  });
  return raw.map((row) => ({
    kind: row.kind,
    oldCells: row.oldItem,
    newCells: row.newItem,
    oldIndex: row.oldIndex,
    newIndex: row.newIndex,
  }));
}

export function tableColumnCount(block: Block): number {
  if (!block.rows) return 0;
  let max = 0;
  for (const row of block.rows) {
    const count = row.reduce((sum, cell) => sum + Math.max(1, Math.min(cell.span ?? 1, 64)), 0);
    if (count > max) max = count;
  }
  return max;
}

/** Count changed table cells in a paired table (for summaries and navigation). */
export function countTableCellChanges(oldBlock: Block, newBlock: Block): number {
  if (oldBlock.type !== 'table' || newBlock.type !== 'table' || !oldBlock.rows || !newBlock.rows) {
    return 0;
  }
  const aligned = alignTableRows(oldBlock.rows, newBlock.rows);
  const columns = Math.max(tableColumnCount(oldBlock), tableColumnCount(newBlock));
  let changed = 0;
  for (const row of aligned) {
    if (row.kind === 'equal') continue;
    if (row.kind !== 'modified') {
      changed += row.oldCells?.length ?? row.newCells?.length ?? 0;
      continue;
    }
    for (let c = 0; c < columns; c += 1) {
      const before = row.oldCells?.[c]?.text ?? '';
      const after = row.newCells?.[c]?.text ?? '';
      if (before !== after) changed += 1;
    }
  }
  return changed;
}
