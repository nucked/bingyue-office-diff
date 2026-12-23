import { describe, expect, test } from 'vitest';
import type { Block, TableCell } from '../types';
import {
  alignBlocks,
  alignTableRows,
  alignItems,
  blockSignature,
  countTableCellChanges,
  tableColumnCount,
} from '../lib/align';
import { diffText, sideSegments, similarity, tokenize } from '../lib/diff';
import { classifyFile, formatPercent } from '../lib/files';

const paragraph = (text: string): Block => ({ type: 'paragraph', text });
const table = (rows: TableCell[][]): Block => ({
  type: 'table',
  rows,
  text: rows.map((row) => row.map((cell) => cell.text).join(' | ')).join('\n'),
});

describe('token diff', () => {
  test('splits Chinese by character and keeps Latin words together', () => {
    expect(tokenize('甲方支付 20 个工作日')).toEqual(['甲', '方', '支', '付', ' ', '20', ' ', '个', '工', '作', '日']);
    expect(tokenize('Hello, world')).toEqual(['Hello', ',', ' ', 'world']);
  });

  test('marks only the changed Chinese token', () => {
    const parts = diffText('交付期限为 30 个工作日。', '交付期限为 20 个工作日。');
    const oldText = sideSegments(parts, 'old');
    const newText = sideSegments(parts, 'new');
    expect(oldText.filter((segment) => segment.kind === 'removed').map((segment) => segment.value)).toEqual(['30']);
    expect(newText.filter((segment) => segment.kind === 'added').map((segment) => segment.value)).toEqual(['20']);
    expect(oldText.find((segment) => segment.kind === 'removed')).toBeTruthy();
  });

  test('handles empty sides without throwing', () => {
    expect(sideSegments(diffText('', 'new'), 'old')).toEqual([]);
    expect(sideSegments(diffText('old', ''), 'new')).toEqual([]);
    expect(diffText('same', 'same')).toEqual([{ value: 'same' }]);
  });

  test('similarity is bounded and reacts to edits', () => {
    expect(similarity('相同的文字', '相同的文字')).toBe(1);
    expect(similarity('', '')).toBe(1);
    expect(similarity('', 'x')).toBe(0);
    const close = similarity('付款周期：30 个工作日', '付款周期：20 个工作日');
    const far = similarity('付款周期：30 个工作日', '违约责任另行约定');
    expect(close).toBeGreaterThan(far);
    expect(close).toBeGreaterThan(0.5);
    expect(close).toBeLessThanOrEqual(1);
  });
});

describe('sequence alignment', () => {
  test('finds equal items, pairs similar items, and keeps additions in order', () => {
    const oldItems = ['alpha', 'beta', 'gamma'];
    const newItems = ['alpha', 'beta revised', 'gamma', 'delta'];
    const rows = alignItems(oldItems, newItems, {
      key: (item) => item,
      similarity: (a, b) => similarity(a, b),
      threshold: 0.3,
    });
    expect(rows.map((row) => row.kind)).toEqual(['equal', 'modified', 'equal', 'added']);
    expect(rows[1].oldIndex).toBe(1);
    expect(rows[1].newIndex).toBe(1);
    expect(rows[3].newItem).toBe('delta');
    expect(rows[3].newIndex).toBe(3);
  });

  test('unpaired blocks on both sides become remove/add, not modified', () => {
    const rows = alignItems(['完全不同的甲'], ['nothing like it'], {
      key: (item) => item,
      similarity: (a, b) => similarity(a, b),
      threshold: 0.3,
    });
    expect(rows.map((row) => row.kind)).toEqual(['removed', 'added']);
  });

  test('alignBlocks pairs a changed paragraph and a changed table', () => {
    const oldBlocks = [
      paragraph('第一段不变。'),
      paragraph('付款周期为 30 个工作日。'),
      table([[{ text: '项目' }, { text: '数量' }], [{ text: '设备' }, { text: '1' }]]),
      paragraph('甲乙双方应当遵守保密义务，不得向第三方披露。'),
    ];
    const newBlocks = [
      paragraph('第一段不变。'),
      paragraph('付款周期为 20 个工作日。'),
      table([[{ text: '项目' }, { text: '数量' }], [{ text: '设备' }, { text: '2' }]]),
      paragraph('本协议自签署之日起生效。'),
    ];
    const rows = alignBlocks(oldBlocks, newBlocks);
    expect(rows.map((row) => row.kind)).toEqual(['equal', 'modified', 'modified', 'removed', 'added']);
    expect(rows[1].oldIndex).toBe(1);
    expect(rows[1].newIndex).toBe(1);
    expect(rows[2].oldBlock?.type).toBe('table');
    expect(rows[2].oldBlock?.rows?.[1][1].text).toBe('1');
    expect(rows[2].newBlock?.rows?.[1][1].text).toBe('2');
    expect(rows[1].oldBlock && blockSignature(rows[1].oldBlock)).toContain('paragraph');
  });

  test('aligns table rows around an inserted row', () => {
    const oldRows: TableCell[][] = [
      ['序号', '名称', '金额'].map((text) => ({ text })),
      ['1', '设备', '100'].map((text) => ({ text })),
      ['2', '安装', '20'].map((text) => ({ text })),
    ];
    const newRows: TableCell[][] = [
      ['序号', '名称', '金额'].map((text) => ({ text })),
      ['1', '设备', '120'].map((text) => ({ text })),
      ['2', '安装', '20'].map((text) => ({ text })),
      ['3', '培训', '6'].map((text) => ({ text })),
    ];
    const aligned = alignTableRows(oldRows, newRows);
    expect(aligned.map((row) => row.kind)).toEqual(['equal', 'modified', 'equal', 'added']);
    expect(aligned[1].oldCells?.[2].text).toBe('100');
    expect(aligned[1].newCells?.[2].text).toBe('120');
    expect(aligned[3].newIndex).toBe(3);

    const oldTable = table(oldRows);
    const newTable = table(newRows);
    expect(tableColumnCount(newTable)).toBe(3);
    // 1 changed cell in the modified row + 3 cells in the inserted row.
    expect(countTableCellChanges(oldTable, newTable)).toBe(4);
  });

  test('a multi-cell value with paragraph newlines stays inside its cell', () => {
    const aligned = alignTableRows(
      [[{ text: '第一行\n第二行' }, { text: 'B' }]],
      [[{ text: '第一行\n第二行（修订）' }, { text: 'B' }]],
    );
    expect(aligned).toHaveLength(1);
    expect(aligned[0].kind).toBe('modified');
  });
});

describe('file classification and formatting', () => {
  test('accepts modern Office and iWork formats and rejects legacy or unsupported files politely', () => {
    expect(classifyFile({ name: '合同.DOCX', size: 100 })).toEqual({ ok: true, category: 'word' });
    expect(classifyFile({ name: '报价.xlsx', size: 100 })).toEqual({ ok: true, category: 'excel' });
    expect(classifyFile({ name: '方案.pptx', size: 100 })).toEqual({ ok: true, category: 'ppt' });
    expect(classifyFile({ name: '报告.pages', size: 100 })).toEqual({ ok: true, category: 'pages' });
    expect(classifyFile({ name: '预算.NUMBERS', size: 100 })).toEqual({ ok: true, category: 'numbers' });
    expect(classifyFile({ name: '路演.key', size: 100 })).toEqual({ ok: true, category: 'keynote' });
    expect(classifyFile({ name: '说明.md', size: 100 })).toEqual({ ok: true, category: 'text' });

    const doc = classifyFile({ name: '旧合同.doc', size: 100 });
    expect(doc.ok).toBe(false);
    if (!doc.ok) expect(doc.message).toContain('.docx');
    const pdf = classifyFile({ name: 'report.pdf', size: 100 });
    expect(pdf.ok).toBe(false);
    const huge = classifyFile({ name: '大文件.docx', size: 2 * 1024 * 1024 * 1024 });
    expect(huge).toEqual({ ok: true, category: 'word' });
  });

  test('never rounds a slightly-different document up to 100%', () => {
    expect(formatPercent(1)).toBe('100%');
    expect(formatPercent(0.99996)).toBe('100%');
    expect(formatPercent(0.9997)).toBe('99.97%');
    expect(formatPercent(0.92)).toBe('92.0%');
    expect(formatPercent(0)).toBe('0.0%');
  });
});
