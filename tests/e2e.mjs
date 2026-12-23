#!/usr/bin/env node
/**
 * End-to-end verification of the built single-file app in Chrome.
 * Usage: node tests/e2e.mjs   (run `vite build` first)
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';
import * as XLSX from 'xlsx';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const appUrl = pathToFileURL(path.resolve(root, 'dist/index.html')).href;
const samples = (name) => path.resolve(root, 'samples', name);
const artifacts = path.resolve(root, 'test-artifacts');
fs.mkdirSync(artifacts, { recursive: true });

const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const browser = await chromium.launch({ executablePath: CHROME, headless: true });
const pageErrors = [];

function makePage(viewport = { width: 1440, height: 900 }) {
  return browser.newContext({ viewport, deviceScaleFactor: 1, acceptDownloads: true }).then(async (context) => {
    const page = await context.newPage();
    page.on('pageerror', (error) => pageErrors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error') pageErrors.push(message.text());
    });
    return { context, page };
  });
}

async function openHome(page) {
  await page.goto(appUrl);
  await page.waitForSelector('.start-screen');
  await page.evaluate(() => document.fonts.ready);
}

async function pickPair(page, oldFile, newFile) {
  await page.setInputFiles('#file-input-old', samples(oldFile));
  await page.setInputFiles('#file-input-new', samples(newFile));
  await page.waitForFunction(() => {
    const button = document.querySelector('.compare-button');
    return button instanceof HTMLButtonElement && !button.disabled;
  });
}

async function compare(page, oldFile, newFile) {
  await openHome(page);
  await pickPair(page, oldFile, newFile);
  await page.locator('.compare-button').click();
  await page.waitForSelector('.workspace', { timeout: 25000 });
  await page.waitForTimeout(350);
}

async function stats(page) {
  return page.locator('.summary-stat strong').allTextContents();
}

async function comparePaths(page, oldPath, newPath) {
  await openHome(page);
  await page.setInputFiles('#file-input-old', oldPath);
  await page.setInputFiles('#file-input-new', newPath);
  await page.waitForFunction(() => {
    const button = document.querySelector('.compare-button');
    return button instanceof HTMLButtonElement && !button.disabled;
  });
  await page.locator('.compare-button').click();
  await page.waitForSelector('.workspace', { timeout: 25000 });
  await page.waitForTimeout(350);
}

async function exportReport(page, expectedFileNamePart, alias) {
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 15000 }),
    page.locator('.export-button').click(),
  ]);
  assert.equal(await download.failure(), null, 'download should start without browser errors');
  assert.ok(download.suggestedFilename().endsWith('.html'));
  const output = path.join(artifacts, download.suggestedFilename());
  await download.saveAs(output);
  const size = fs.statSync(output).size;
  assert.ok(size > 5000, 'report should contain substantial HTML');
  const html = fs.readFileSync(output, 'utf8');
  assert.ok(html.includes('对比报告'));
  assert.ok(html.includes(expectedFileNamePart));
  if (alias) fs.copyFileSync(output, path.join(artifacts, `report-${alias}.html`));
  return output;
}

async function checkNoHorizontalOverflow(page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(overflow <= 1, `page should not overflow horizontally, got ${overflow}px`);
}

console.log('1/8 Home screen');
{
  const { context, page } = await makePage();
  await openHome(page);
  assert.equal(await page.title(), '并阅 · Office 与 iWork 文件对比');
  assert.ok((await page.locator('h1').innerText()).includes('每一处改动'));
  await checkNoHorizontalOverflow(page);
  await page.screenshot({ path: path.join(artifacts, 'home.png') });
  await pickPair(page, '设备采购合同_原版.docx', '设备采购合同_修订版.docx');
  assert.equal(await page.locator('.ready-cue').innerText(), '文件已就绪');
  await page.screenshot({ path: path.join(artifacts, 'home-ready.png') });
  await context.close();
}

console.log('2/8 Word comparison');
{
  const { context, page } = await makePage();
  await compare(page, '设备采购合同_原版.docx', '设备采购合同_修订版.docx');
  assert.deepEqual(await stats(page), ['4', '2', '1']);
  assert.equal(await page.locator('.change-item').count(), 7);
  assert.equal(await page.locator('.doc-row').count(), 29);
  assert.ok((await page.locator('.similarity-top strong').innerText()).endsWith('%'));
  await checkNoHorizontalOverflow(page);
  await page.screenshot({ path: path.join(artifacts, 'word-original.png') });

  // Table change is the 7th sidebar item in document order.
  const tableItem = page.locator('.change-item').filter({ hasText: '表格' });
  assert.equal(await tableItem.count(), 1);
  assert.ok((await tableItem.innerText()).includes('10 个单元格'));
  await tableItem.click();
  await page.waitForTimeout(450);
  assert.equal(await page.locator('.doc-row.is-active').count(), 1);
  assert.equal(await page.locator('.doc-row.is-active .table-pair').count(), 1);
  assert.equal(await page.locator('.doc-row.is-active .table-cell-changed').count() > 0, true);
  await page.screenshot({ path: path.join(artifacts, 'word-table.png') });

  // Toggle to "仅看差异 / 全部内容".
  await page.getByRole('button', { name: '仅看差异', exact: true }).click();
  assert.equal(await page.locator('.doc-row').count(), 7);
  await page.locator('.doc-row.is-change').nth(1).click();
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(artifacts, 'word-diff-only.png') });
  await page.getByRole('button', { name: '全部内容', exact: true }).click();
  assert.equal(await page.locator('.doc-row').count(), 29);

  // Sidebar step buttons select the next change.
  await page.getByRole('button', { name: '下一处变更' }).click();
  await page.waitForTimeout(200);
  assert.equal(await page.locator('.change-item.is-active').count(), 1);
  await page.getByRole('button', { name: '上一处变更' }).click();
  await page.waitForTimeout(200);
  assert.equal(await page.locator('.change-item.is-active').count(), 1);

  const report = await exportReport(page, '设备采购合同_修订版.docx', 'word');
  assert.ok(fs.readFileSync(report, 'utf8').includes('tok-del'));
  await context.close();
  console.log('    report:', path.basename(report));
}

console.log('3/8 PowerPoint comparison');
{
  const { context, page } = await makePage();
  await compare(page, '仓储服务方案_原版.pptx', '仓储服务方案_修订版.pptx');
  assert.deepEqual(await stats(page), ['4', '1', '1']);
  assert.equal(await page.locator('.change-item').count(), 6);
  assert.ok((await page.locator('.summary-strip').innerText()).includes('仅看差异'));
  await checkNoHorizontalOverflow(page);
  await page.screenshot({ path: path.join(artifacts, 'ppt-original.png') });

  const tableItem = page.locator('.change-item').filter({ hasText: '表格内容有修改' });
  await tableItem.click();
  await page.waitForTimeout(450);
  assert.equal(await page.locator('.ppt-row.is-active').count(), 1);
  assert.equal(await page.locator('.ppt-row.is-active .table-side-view').count(), 2);
  assert.ok((await page.locator('.ppt-row.is-active').innerText()).includes('退货管理'));
  assert.ok((await page.locator('.ppt-row.is-active').innerText()).includes('3 小时'));
  await page.screenshot({ path: path.join(artifacts, 'ppt-table.png') });

  await page.getByRole('button', { name: '全部内容', exact: true }).click();
  assert.equal(await page.locator('.ppt-row').count(), 7);
  const report = await exportReport(page, '仓储服务方案_修订版.pptx', 'ppt');
  assert.ok(fs.readFileSync(report, 'utf8').includes('rpt-slide'));
  await context.close();
  console.log('    report:', path.basename(report));
}

console.log('4/8 Excel comparison');
{
  const { context, page } = await makePage();
  await compare(page, '报价单_原版.xlsx', '报价单_修订版.xlsx');
  assert.deepEqual(await stats(page), ['8', '27', '4']);
  assert.equal(await page.locator('.sheet-item').count(), 4);
  assert.equal(await page.locator('.change-item').count(), 13);
  assert.equal(await page.locator('.xlsx-table.is-two-sided').count(), 1);
  const panes = await page.locator('.xlsx-pane-row .xlsx-pane-th').allInnerTexts();
  assert.equal(panes.length, 2);
  assert.ok(panes[0].includes('原始版本'));
  assert.ok(panes[1].includes('对比版本'));
  await checkNoHorizontalOverflow(page);
  await page.screenshot({ path: path.join(artifacts, 'excel-original.png') });

  await page.locator('.formula-toggle').click();
  await page.waitForTimeout(120);
  assert.equal(await page.locator('.formula-toggle').getAttribute('aria-pressed'), 'true');
  const tableText = await page.locator('.xlsx-table').innerText();
  assert.ok(tableText.includes('=D3*E3'));
  assert.ok(tableText.includes('=SUM(F3:F7)'));
  await page.screenshot({ path: path.join(artifacts, 'excel-formulas.png') });
  await page.locator('.formula-toggle').click();

  // Jump to A10 through the sidebar; both panes should highlight their cell.
  await page.locator('.change-item').filter({ hasText: 'A10' }).click();
  await page.waitForTimeout(450);
  assert.equal(await page.locator('.xlsx-changed-cell.is-active').count(), 2);
  const activeTexts = await page.locator('.xlsx-changed-cell.is-active').allInnerTexts();
  assert.ok(activeTexts[0].includes('30 天'));
  assert.ok(activeTexts[1].includes('15 天'));
  await page.screenshot({ path: path.join(artifacts, 'excel-active.png') });

  // Added worksheet.
  await page.locator('.sheet-item').filter({ hasText: '验收标准' }).click();
  await page.waitForTimeout(250);
  assert.equal(await page.locator('.sheet-banner-added').count(), 1);
  assert.ok((await page.locator('.xlsx-table').innerText()).includes('不低于 12,000 单'));
  assert.equal(await page.locator('.xlsx-table.is-single-sided').count(), 1);
  await page.screenshot({ path: path.join(artifacts, 'excel-added-sheet.png') });

  // Removed worksheet.
  await page.locator('.sheet-item').filter({ hasText: '旧版备注' }).click();
  await page.waitForTimeout(250);
  assert.equal(await page.locator('.sheet-banner-removed').count(), 1);
  assert.ok((await page.locator('.xlsx-table').innerText()).includes('版本：2026-03-01'));

  // Sheet with ordinary edits.
  await page.locator('.sheet-item').filter({ hasText: '交付计划' }).click();
  await page.waitForTimeout(250);
  const planText = await page.locator('.xlsx-table').innerText();
  assert.ok(planText.includes('2026-04-20'));
  assert.ok(planText.includes('赵宁'));

  // Sidebar previous/next should walk the active sheet's cell changes.
  await page.getByRole('button', { name: '下一处变更' }).click();
  await page.waitForTimeout(250);
  assert.equal(await page.locator('.xlsx-changed-cell.is-active').count(), 2);
  await page.getByRole('button', { name: '全部内容', exact: true }).click();
  await page.getByRole('button', { name: '仅看差异', exact: true }).click();

  const report = await exportReport(page, '报价单_修订版.xlsx', 'excel');
  assert.ok(fs.readFileSync(report, 'utf8').includes('rpt-excel-table'));
  await context.close();
  console.log('    report:', path.basename(report));
}

console.log('4b/8 Large worksheet without row truncation');
{
  const { context, page } = await makePage();
  const rowCount = 1605;
  const makeRows = () =>
    Array.from({ length: rowCount }, (_, index) => [
      index + 1,
      `第 ${index + 1} 条记录`,
      index % 2 === 0 ? '正常' : '待复核',
      Math.round((120 + index * 0.01) * 100) / 100,
    ]);
  const oldRows = makeRows();
  const newRows = makeRows();
  for (let index = 100; index < 350; index += 1) newRows[index][2] = '已复核';
  const oldPath = path.join(artifacts, 'large-old.xlsx');
  const newPath = path.join(artifacts, 'large-new.xlsx');
  for (const [rows, filePath] of [[oldRows, oldPath], [newRows, newPath]]) {
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), '大表');
    XLSX.writeFile(workbook, filePath);
  }

  await comparePaths(page, oldPath, newPath);
  assert.deepEqual(await stats(page), ['250', '0', '0']);
  assert.equal(await page.locator('.change-item').count(), 250);
  assert.equal((await page.locator('.sidebar').innerText()).includes('还有'), false);
  await page.getByRole('button', { name: '全部内容', exact: true }).click();
  await page.waitForFunction((expected) => document.querySelectorAll('.xlsx-row').length === expected, rowCount, { timeout: 30000 });
  const lastRowText = await page.locator('.xlsx-row').last().innerText();
  assert.ok(lastRowText.includes('1605'));
  const bodyText = await page.locator('.viewer-pane').innerText();
  assert.equal(bodyText.includes('仅展示前'), false);
  assert.equal(await page.locator('.grid-truncate-note').count(), 0);
  await page.screenshot({ path: path.join(artifacts, 'excel-large.png') });
  await context.close();
}

console.log('5/8 Pages comparison');
{
  const { context, page } = await makePage();
  await compare(page, '页面文稿_原版.pages', '页面文稿_修订版.pages');
  assert.deepEqual(await stats(page), ['6', '2', '1']);
  assert.equal(await page.locator('.change-item').count(), 9);
  assert.equal(await page.locator('.doc-row').count(), 21);
  assert.ok((await page.locator('.sidebar-foot').innerText()).includes('Pages'));
  const changedRowsText = await page.locator('.doc-row.is-change').allInnerTexts();
  assert.ok(changedRowsText.join('\n').includes('12,000 单'));
  assert.ok(changedRowsText.join('\n').includes('旧版条款'));
  // Numbered clauses keep their original numbering; they must not get an extra bullet.
  assert.equal(await page.locator('.doc-row .block-list').count(), 0);
  await page.screenshot({ path: path.join(artifacts, 'pages-original.png') });

  await page.getByRole('button', { name: '仅看差异', exact: true }).click();
  assert.equal(await page.locator('.doc-row').count(), 9);
  await page.getByRole('button', { name: '全部内容', exact: true }).click();

  const report = await exportReport(page, '页面文稿_修订版.pages', 'pages');
  assert.ok(fs.readFileSync(report, 'utf8').includes('Pages'));
  await context.close();
  console.log('    report:', path.basename(report));
}

console.log('6/8 Identical documents + validation');
{
  const { context, page } = await makePage();
  await compare(page, '设备采购合同_原版.docx', '设备采购合同_原版.docx');
  assert.deepEqual(await stats(page), ['0', '0', '0']);
  assert.equal(await page.locator('.change-item').count(), 0);
  assert.ok((await page.locator('.sidebar-equal-state').innerText()).includes('内容完全一致'));
  await page.getByRole('button', { name: '仅看差异', exact: true }).click();
  assert.equal(await page.locator('.viewer-empty.viewer-equal').count(), 1);
  await page.screenshot({ path: path.join(artifacts, 'word-equal.png') });
  await context.close();
}
{
  const { context, page } = await makePage();
  await openHome(page);
  await page.setInputFiles('#file-input-old', {
    name: '旧版合同.doc',
    mimeType: 'application/msword',
    buffer: Buffer.from('legacy binary placeholder'),
  });
  await page.waitForSelector('.error-banner');
  assert.ok((await page.locator('.error-banner').innerText()).includes('另存为 .docx'));
  await page.screenshot({ path: path.join(artifacts, 'home-error.png') });
  await page.locator('.error-close').click();
  assert.equal(await page.locator('.error-banner').count(), 0);

  await page.setInputFiles('#file-input-old', samples('设备采购合同_原版.docx'));
  await page.setInputFiles('#file-input-new', samples('报价单_修订版.xlsx'));
  await page.waitForSelector('.inline-warning');
  assert.ok((await page.locator('.inline-warning').innerText()).includes('两侧文件类型不同'));
  assert.equal(await page.locator('.compare-button').isDisabled(), true);

  // Swap puts the Excel workbook on the left. Replacing the left file with the
  // revised Word document both clears the mismatch and reverses the comparison.
  await page.getByRole('button', { name: '交换左右两侧文件' }).click();
  await page.waitForTimeout(150);
  assert.ok((await page.locator('.dropzone[data-side="old"]').innerText()).includes('报价单_修订版.xlsx'));
  await page.setInputFiles('#file-input-old', samples('设备采购合同_修订版.docx'));
  await page.waitForFunction(() => {
    const button = document.querySelector('.compare-button');
    return button instanceof HTMLButtonElement && !button.disabled;
  });
  assert.equal(await page.locator('.inline-warning').count(), 0);
  await page.locator('.compare-button').click();
  await page.waitForSelector('.workspace');
  assert.deepEqual(await stats(page), ['4', '1', '2']);
  await context.close();
}

console.log('6b/8 Plain text / Markdown flow');
{
  const { context, page } = await makePage();
  await openHome(page);
  await page.setInputFiles('#file-input-old', {
    name: '发布说明_原版.md',
    mimeType: 'text/markdown',
    buffer: Buffer.from('# 版本说明\n\n本次更新优化了导入流程。\n- 支持批量导入\n- 修复已知问题\n'),
  });
  await page.setInputFiles('#file-input-new', {
    name: '发布说明_修订版.md',
    mimeType: 'text/markdown',
    buffer: Buffer.from('# 版本说明\n\n本次更新优化了导入与导出流程。\n- 支持批量导入\n- 修复已知问题\n- 新增离线模式\n'),
  });
  await page.locator('.compare-button').click();
  await page.waitForSelector('.workspace');
  assert.deepEqual(await stats(page), ['1', '1', '0']);
  assert.equal(await page.locator('.doc-row').count(), 5);
  assert.equal(await page.locator('.block-heading').count(), 2);
  assert.ok((await page.locator('.doc-row-modified').innerText()).includes('导出'));
  assert.equal(await page.locator('.block-list').count(), 5);
  await context.close();
}

console.log('7/8 Report pages');
for (const [file, name] of [
  ['report-word.html', 'report-word.png'],
  ['report-ppt.html', 'report-ppt.png'],
  ['report-excel.html', 'report-excel.png'],
  ['report-pages.html', 'report-pages.png'],
]) {
  const full = path.join(artifacts, file);
  if (!fs.existsSync(full)) continue;
  const { context, page } = await makePage({ width: 1220, height: 940 });
  await page.goto(pathToFileURL(full).href);
  await page.waitForTimeout(250);
  await checkNoHorizontalOverflow(page);
  await page.screenshot({ path: path.join(artifacts, name) });
  await context.close();
}

console.log('8/8 Narrow layout sanity');
{
  const { context, page } = await makePage({ width: 1180, height: 760 });
  await openHome(page);
  await checkNoHorizontalOverflow(page);
  await page.screenshot({ path: path.join(artifacts, 'home-1180.png') });
  await page.setInputFiles('#file-input-old', samples('报价单_原版.xlsx'));
  await page.setInputFiles('#file-input-new', samples('报价单_修订版.xlsx'));
  await page.locator('.compare-button').click();
  await page.waitForSelector('.workspace');
  await page.waitForTimeout(300);
  await checkNoHorizontalOverflow(page);
  await page.screenshot({ path: path.join(artifacts, 'excel-1180.png') });
  await context.close();
}

await browser.close();
assert.deepEqual(pageErrors, [], `browser reported errors:\n${pageErrors.join('\n')}`);
console.log('\nAll end-to-end checks passed.');
