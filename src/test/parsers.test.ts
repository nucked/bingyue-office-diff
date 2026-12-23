import { describe, expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseDocx } from '../lib/parsers/parseWord';
import { parseXlsx } from '../lib/parsers/parseExcel';
import { parsePptx } from '../lib/parsers/parsePpt';
import { parsePlainText } from '../lib/parsers/parseText';
import { compareWorkbooks, compareWords, comparePresentations, sheetChangeItems } from '../lib/compare';
import { buildReportHtml } from '../lib/report';

function bufferOf(name: string): ArrayBuffer {
  const buffer = readFileSync(resolve('samples', name));
  return buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) as ArrayBuffer;
}

describe('Word document parsing and comparison', () => {
  test('parses headings, paragraphs and tables from DOCX', async () => {
    const doc = await parseDocx(bufferOf('设备采购合同_原版.docx'));
    expect(doc.kind).toBe('word');
    expect(doc.blocks.length).toBeGreaterThan(15);
    const headings = doc.blocks.filter((block) => block.type === 'heading');
    expect(headings.some((block) => block.text === '一、合作范围')).toBe(true);
    const table = doc.blocks.find((block) => block.type === 'table');
    expect(table?.rows?.length).toBe(5);
    expect(table?.rows?.[0][0].text).toBe('序号');
  });

  test('finds the expected modifications in the demo contract pair', async () => {
    const oldDoc = await parseDocx(bufferOf('设备采购合同_原版.docx'));
    const newDoc = await parseDocx(bufferOf('设备采购合同_修订版.docx'));
    const result = compareWords(oldDoc, newDoc);
    expect(result.stats).toMatchObject({ modified: 4, added: 2, removed: 1, equal: 22 });
    expect(result.changes).toHaveLength(7);
    const tableChange = result.changes.find((change) => change.title === '表格');
    expect(tableChange?.snippet).toContain('10 个单元格');
    const modifiedTexts = result.changes.filter((change) => change.kind === 'modified').map((change) => change.snippet);
    expect(modifiedTexts.join('\n')).toContain('20 个工作日');
    expect(result.stats.similarity).toBeGreaterThan(0.85);
    expect(result.stats.similarity).toBeLessThan(1);
  });

  test('detects identical content', async () => {
    const oldDoc = await parseDocx(bufferOf('设备采购合同_原版.docx'));
    const sameDoc = await parseDocx(bufferOf('设备采购合同_原版.docx'));
    const result = compareWords(oldDoc, sameDoc);
    expect(result.stats.modified + result.stats.added + result.stats.removed).toBe(0);
    expect(result.stats.similarity).toBe(1);
    expect(result.changes).toHaveLength(0);
  });

  test('rejects a non-DOCX payload with a readable error', async () => {
    const fake = new TextEncoder().encode('this is not a zip file').buffer as ArrayBuffer;
    await expect(parseDocx(fake)).rejects.toThrow('无法打开这个 Word 文件');
  });
});

describe('Excel workbook parsing and comparison', () => {
  test('reads formatted values and formulas', async () => {
    const doc = await parseXlsx(bufferOf('报价单_原版.xlsx'));
    expect(doc.sheets.map((sheet) => sheet.name)).toEqual(['报价明细', '交付计划', '旧版备注']);
    const quote = doc.sheets[0];
    expect(quote.cells.get('2:5')?.formula).toBe('D3*E3');
    expect(quote.cells.get('2:5')?.text).toBe('136,000');
    expect(quote.cells.get('7:5')?.formula).toBe('SUM(F3:F7)');
    expect(quote.cells.get('7:5')?.text).toBe('235,000');
  });

  test('compares sheets, cells and formulas across the demo pair', async () => {
    const oldDoc = await parseXlsx(bufferOf('报价单_原版.xlsx'));
    const newDoc = await parseXlsx(bufferOf('报价单_修订版.xlsx'));
    const result = compareWorkbooks(oldDoc, newDoc);
    expect(result.sheets.map((sheet) => [sheet.name, sheet.status])).toEqual([
      ['报价明细', 'modified'],
      ['交付计划', 'modified'],
      ['验收标准', 'added'],
      ['旧版备注', 'removed'],
    ]);
    expect(result.sheets[0].counts).toMatchObject({ modified: 6, added: 7, removed: 0 });
    expect(result.sheets[0].counts.equal).toBeGreaterThan(10);
    expect(result.stats).toMatchObject({ modified: 8, added: 27, removed: 4 });
    const formulaCell = result.sheets[0].cells.find((cell) => cell.ref === 'F4');
    expect(formulaCell?.oldCell?.text).toBe('36,000');
    expect(formulaCell?.newCell?.text).toBe('48,000');
    const noteChange = result.sheets[0].cells.find((cell) => cell.ref === 'A10');
    expect(noteChange?.kind).toBe('modified');
    const items = sheetChangeItems(result.sheets[0]);
    const noteItem = items.find((item) => item.title === 'A10');
    expect(noteItem?.snippet).toContain('30 天');
    expect(noteItem?.snippet).toContain('15 天');
    expect(noteItem?.snippet).not.toBe('备注：以上报价含 13% 增值税，报价有效期 … → 备注：以上报价含 13% 增值税，报价有效期 …');
  });
});

describe('PowerPoint parsing and comparison', () => {
  test('extracts titles, bullets, tables and speaker notes', async () => {
    const doc = await parsePptx(bufferOf('仓储服务方案_原版.pptx'));
    expect(doc.slides).toHaveLength(6);
    expect(doc.slides[0].title).toContain('仓储服务方案');
    expect(doc.slides[1].notes).toContain('请与客户确认');
    expect(doc.slides[2].blocks.some((block) => block.type === 'table')).toBe(true);
    const table = doc.slides[2].blocks.find((block) => block.type === 'table');
    expect(table?.rows?.length).toBe(4);
    expect(table?.rows?.[2][2].text).toBe('4 小时');
  });

  test('aligns slides and pairs modified slides', async () => {
    const oldDoc = await parsePptx(bufferOf('仓储服务方案_原版.pptx'));
    const newDoc = await parsePptx(bufferOf('仓储服务方案_修订版.pptx'));
    const result = comparePresentations(oldDoc, newDoc);
    expect(result.stats).toMatchObject({ modified: 4, added: 1, removed: 1, equal: 1 });
    expect(result.changes).toHaveLength(6);
    expect(result.changes.map((change) => change.kind)).toEqual([
      'modified',
      'modified',
      'modified',
      'modified',
      'removed',
      'added',
    ]);
    const tableSlide = result.slides[2];
    expect(tableSlide.kind).toBe('modified');
    expect(tableSlide.oldSlide?.blocks[0].rows?.[2][2].text).toBe('4 小时');
    expect(tableSlide.newSlide?.blocks[0].rows?.[2][2].text).toBe('3 小时');
    expect(result.stats.similarity).toBeGreaterThan(0.6);
  });
});

describe('plain text / Markdown parsing', () => {
  test('understands Markdown headings and lists', () => {
    const text = '# 标题\n\n正文一\n- 条目 A\n  - 子条目\n';
    const buffer = new TextEncoder().encode(text).buffer as ArrayBuffer;
    const doc = parsePlainText(buffer, 'note.md');
    expect(doc.kind).toBe('text');
    expect(doc.blocks.map((block) => block.type)).toEqual(['heading', 'paragraph', 'list', 'list']);
    expect(doc.blocks[0].level).toBe(1);
    expect(doc.blocks[2].text).toBe('条目 A');
    expect(doc.blocks[3].level).toBe(1);
  });

  test('compares plain text and ignores blank lines', () => {
    const oldDoc = parsePlainText(new TextEncoder().encode('A\n\nB\n').buffer as ArrayBuffer, 'a.txt');
    const newDoc = parsePlainText(new TextEncoder().encode('A\nB\nC\n').buffer as ArrayBuffer, 'b.txt');
    const result = compareWords(oldDoc, newDoc);
    expect(result.stats).toMatchObject({ equal: 2, added: 1, modified: 0, removed: 0 });
  });
});

describe('editable report', () => {
  test('builds a standalone HTML report for each Office type', async () => {
    const wordOld = await parseDocx(bufferOf('设备采购合同_原版.docx'));
    const wordNew = await parseDocx(bufferOf('设备采购合同_修订版.docx'));
    const wordReport = buildReportHtml(compareWords(wordOld, wordNew), {
      oldName: '设备采购合同_原版.docx',
      newName: '设备采购合同_修订版.docx',
      oldSize: 100,
      newSize: 110,
      category: 'word',
      createdAt: new Date('2026-03-18T10:00:00+08:00'),
    });
    expect(wordReport).toContain('<!doctype html>');
    expect(wordReport).toContain('设备采购合同_修订版.docx');
    expect(wordReport).toContain('tok-del');
    expect(wordReport).toContain('tok-ins');
    expect(wordReport).toContain('对比报告');

    const excelOld = await parseXlsx(bufferOf('报价单_原版.xlsx'));
    const excelNew = await parseXlsx(bufferOf('报价单_修订版.xlsx'));
    const excelReport = buildReportHtml(compareWorkbooks(excelOld, excelNew), {
      oldName: '报价单_原版.xlsx',
      newName: '报价单_修订版.xlsx',
      oldSize: 100,
      newSize: 110,
      category: 'excel',
      createdAt: new Date('2026-03-18T10:00:00+08:00'),
    });
    expect(excelReport).toContain('rpt-excel-table');
    expect(excelReport).toContain('验收标准');
    expect(excelReport).toContain('235,000');
    expect(excelReport).toContain('257,000');

    const pptOld = await parsePptx(bufferOf('仓储服务方案_原版.pptx'));
    const pptNew = await parsePptx(bufferOf('仓储服务方案_修订版.pptx'));
    const pptReport = buildReportHtml(comparePresentations(pptOld, pptNew), {
      oldName: '仓储服务方案_原版.pptx',
      newName: '仓储服务方案_修订版.pptx',
      oldSize: 100,
      newSize: 110,
      category: 'ppt',
      createdAt: new Date('2026-03-18T10:00:00+08:00'),
    });
    expect(pptReport).toContain('rpt-slide');
    expect(pptReport).toContain('风险与应对');
    expect(pptReport).toContain('演讲者备注');
  });
});
