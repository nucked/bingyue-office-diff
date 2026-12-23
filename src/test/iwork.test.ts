import { describe, expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { IworkDocument } from '@file-viewer/renderer-iwork';
import type { ParsedPpt, ParsedWord } from '../types';
import { mapIworkDocument, parseIwork } from '../lib/parsers/parseIwork';
import { comparePresentations, compareWords } from '../lib/compare';

function syntheticDocument(
  kind: IworkDocument['kind'],
  scenes: Array<Record<string, unknown>>,
  limitedPreview = false,
): IworkDocument {
  return {
    kind,
    generation: 'iwork-2013-plus',
    title: '',
    scenes,
    diagnostics: [],
    limits: [],
    objectCount: 0,
    limitedPreview,
  } as unknown as IworkDocument;
}

function scene(name: string, blocks: Array<Record<string, unknown>>, tables: Array<Record<string, unknown>> = [], notes: string[] = []) {
  return { id: name, name, width: 800, height: 1000, blocks, tables, objects: [], notes };
}

function textBlock(text: string, y: number, fontSize = 12, extra: Record<string, unknown> = {}) {
  return { id: `b-${y}`, text, x: 40, y, width: 720, height: 20, fontSize, ...extra };
}

function table(rows: string[][], y: number) {
  return { id: `t-${y}`, rows, x: 40, y, width: 720, height: 100 };
}

describe('iWork Pages mapping', () => {
  test('splits Pages text flows into headings, paragraphs, lists and tables', () => {
    const doc = syntheticDocument('pages', [
      scene(
        'Page 1',
        [
          textBlock('年度服务方案', 20, 28, { bold: true }),
          textBlock('第一段说明文字。\n1. 第一条内容。\n2. 第二条内容。\n• 补充要点', 100, 12),
        ],
        [table([['项目', '金额'], ['设备', '100'], ['', '']], 200)],
      ),
    ]);

    const mapped = mapIworkDocument(doc, 'pages') as ParsedWord;
    expect(mapped.kind).toBe('pages');
    expect(mapped.blocks.map((block) => block.type)).toEqual([
      'heading',
      'paragraph',
      'paragraph',
      'paragraph',
      'list',
      'table',
    ]);
    expect(mapped.blocks[0].text).toBe('年度服务方案');
    expect(mapped.blocks[1].text).toBe('第一段说明文字。');
    // Numbered clauses keep their numbering; only real bullets become list blocks.
    expect(mapped.blocks[2].text).toBe('1. 第一条内容。');
    expect(mapped.blocks[4].text).toBe('补充要点');
    expect(mapped.blocks[5].rows).toEqual([
      [{ text: '项目' }, { text: '金额' }],
      [{ text: '设备' }, { text: '100' }],
    ]);
  });

  test('marks Chinese section headings and handles split paragraphs', () => {
    const doc = syntheticDocument('pages', [
      scene('Page 1', [
        textBlock('项目说明', 20, 28, { bold: true }),
        textBlock('一、项目目标\n说明内容。\n二、实施计划\n另一段说明。', 80, 12),
      ]),
    ]);
    const mapped = mapIworkDocument(doc, 'pages') as ParsedWord;
    expect(mapped.blocks.map((block) => block.type)).toEqual(['heading', 'heading', 'paragraph', 'heading', 'paragraph']);
    expect(mapped.blocks.filter((block) => block.type === 'heading').map((block) => block.level)).toEqual([1, 2, 2]);
  });

  test('parses a real Pages document created by Pages Creator Studio', async () => {
    const bufferOf = (name: string) => {
      const buffer = readFileSync(resolve('samples', name));
      return buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) as ArrayBuffer;
    };
    const oldDoc = (await parseIwork(bufferOf('页面文稿_原版.pages'), 'pages')) as ParsedWord;
    const newDoc = (await parseIwork(bufferOf('页面文稿_修订版.pages'), 'pages')) as ParsedWord;

    expect(oldDoc.kind).toBe('pages');
    expect(oldDoc.blocks.length).toBeGreaterThan(15);
    expect(oldDoc.blocks[0]).toMatchObject({ type: 'heading', text: '仓储服务项目说明' });
    expect(newDoc.blocks.some((block) => block.text.includes('12,000 单'))).toBe(true);

    const result = compareWords(oldDoc, newDoc);
    expect(result.kind).toBe('pages');
    expect(result.stats).toMatchObject({ modified: 6, added: 2, removed: 1 });
    expect(result.changes).toHaveLength(9);
    expect(result.scopeNote).toContain('Pages');
    expect(result.changes.find((change) => change.kind === 'removed')?.snippet).toContain('旧版条款');
  });
});

describe('iWork Numbers mapping', () => {
  const makeWorkbook = (price: string, extraRow: boolean) =>
    syntheticDocument('numbers', [
      scene(
        '报价明细',
        [textBlock('表格 1', 20)],
        [
          table(
            [
              ['序号', '服务项目', '单价', '数量', '金额'],
              ['1', '入库管理', price, '1', price],
              ['2', '出库管理', '480', '1', '480'],
              ...(extraRow ? [['3', '退货管理', '120', '1', '120']] : []),
              ['', '', '', '', ''],
            ],
            100,
          ),
        ],
      ),
      scene(
        '交付计划',
        [textBlock('表格 1', 20)],
        [table([['阶段', '日期'], ['部署', '2026-04']], 100)],
      ),
    ]);

  test('creates a sheet heading per scene and trims trailing blank rows/columns', () => {
    const mapped = mapIworkDocument(makeWorkbook('360', false), 'numbers') as ParsedWord;
    expect(mapped.kind).toBe('numbers');
    expect(mapped.blocks.map((block) => block.type)).toEqual(['heading', 'table', 'heading', 'table']);
    expect(mapped.blocks[0].text).toBe('报价明细');
    expect(mapped.blocks[1].rows?.length).toBe(3);
    expect(mapped.blocks[1].rows?.[2].map((cell) => cell.text)).toEqual(['2', '出库管理', '480', '1', '480']);
    expect(mapped.blocks.some((block) => block.text === '表格 1')).toBe(false);

    const result = compareWords(mapped, mapIworkDocument(makeWorkbook('360', false), 'numbers') as ParsedWord);
    expect(result.stats.modified + result.stats.added + result.stats.removed).toBe(0);
    expect(result.scopeNote).toContain('Numbers');
  });

  test('flags the changed table block and reports cell-level changes in the snippet', () => {
    const oldDoc = mapIworkDocument(makeWorkbook('360', false), 'numbers') as ParsedWord;
    const newDoc = mapIworkDocument(makeWorkbook('400', true), 'numbers') as ParsedWord;
    const result = compareWords(oldDoc, newDoc);
    expect(result.stats).toMatchObject({ modified: 1, equal: 3 });
    expect(result.kind).toBe('numbers');
    const change = result.changes.find((item) => item.title === '表格');
    expect(change?.snippet).toMatch(/表格中有 \d+ 个单元格发生变化/);
  });

  test('exposes limited-preview diagnostics as a warning', () => {
    const doc = syntheticDocument('numbers', [scene('Sheet 1', [textBlock('内容', 20)])], true);
    const mapped = mapIworkDocument(doc, 'numbers') as ParsedWord;
    expect(mapped.warnings.join('')).toContain('通用解析模式');
  });
});

describe('iWork Keynote mapping', () => {
  const makeDeck = (capacity: string) =>
    syntheticDocument('keynote', [
      scene(
        '封面',
        [textBlock('仓储服务方案', 40, 54, { bold: true }), textBlock('星川科技 · 2026', 140, 24)],
      ),
      scene(
        '项目目标',
        [
          textBlock('项目目标', 30, 40, { bold: true }),
          textBlock('日均出库能力达到 ' + capacity + ' 单。', 120, 18),
          textBlock('• 提升分拣效率\n• 降低差错率', 220, 18),
        ],
        [table([['指标', '目标'], ['准确率', '99.9%']], 380)],
        ['请与客户确认最终数据。'],
      ),
    ]);

  test('extracts titles, body paragraphs, bullets, tables and speaker notes', () => {
    const mapped = mapIworkDocument(makeDeck('8,000'), 'keynote') as ParsedPpt;
    expect(mapped.kind).toBe('keynote');
    expect(mapped.slides).toHaveLength(2);
    expect(mapped.slides[0].title).toBe('仓储服务方案');
    const second = mapped.slides[1];
    expect(second.title).toBe('项目目标');
    expect(second.blocks.map((block) => block.type)).toEqual(['paragraph', 'list', 'list', 'table']);
    expect(second.blocks[1].text).toBe('提升分拣效率');
    expect(second.notes).toContain('请与客户确认');
  });

  test('compares two Keynote decks and keeps the keynote result kind', () => {
    const oldDoc = mapIworkDocument(makeDeck('8,000'), 'keynote') as ParsedPpt;
    const newDoc = mapIworkDocument(makeDeck('12,000'), 'keynote') as ParsedPpt;
    const result = comparePresentations(oldDoc, newDoc);
    expect(result.kind).toBe('keynote');
    expect(result.stats).toMatchObject({ modified: 1, added: 0, removed: 0, equal: 1 });
    expect(result.changes[0].title).toBe('第 2 页');
    expect(result.scopeNote).toContain('Keynote');
  });
});
