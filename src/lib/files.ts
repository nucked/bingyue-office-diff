import type { FileCategory, ParsedDoc } from '../types';
import { compareWorkbooks, comparePresentations, compareWords } from './compare';
import { parseDocx } from './parsers/parseWord';
import { parseXlsx } from './parsers/parseExcel';
import { parsePptx } from './parsers/parsePpt';
import { parsePlainText } from './parsers/parseText';
import { FileParseError } from './parsers/ooxml';
import type { CompareResult } from '../types';

export const FILE_ACCEPT = '.docx,.docm,.xlsx,.xls,.xlsm,.pptx,.pptm,.pages,.numbers,.key,.doc,.ppt,.txt,.md,.markdown,.csv';
export const MAX_FILE_BYTES = 60 * 1024 * 1024;

export const categoryLabels: Record<FileCategory, string> = {
  word: 'Word 文档',
  excel: 'Excel 工作簿',
  ppt: 'PowerPoint 演示文稿',
  pages: 'Pages 文稿',
  numbers: 'Numbers 表格',
  keynote: 'Keynote 演示文稿',
  text: '文本文件',
};

export const categoryShortLabels: Record<FileCategory, string> = {
  word: 'Word',
  excel: 'Excel',
  ppt: 'PowerPoint',
  pages: 'Pages',
  numbers: 'Numbers',
  keynote: 'Keynote',
  text: '文本',
};

export type ClassifyResult = { ok: true; category: FileCategory } | { ok: false; message: string };

export function classifyFile(file: Pick<File, 'name' | 'size'>): ClassifyResult {
  const lower = file.name.toLowerCase();
  const dot = lower.lastIndexOf('.');
  const ext = dot >= 0 ? lower.slice(dot) : '';

  let category: FileCategory | null = null;
  if (ext === '.docx' || ext === '.docm') category = 'word';
  else if (ext === '.xlsx' || ext === '.xls' || ext === '.xlsm') category = 'excel';
  else if (ext === '.pptx' || ext === '.pptm') category = 'ppt';
  else if (ext === '.pages') category = 'pages';
  else if (ext === '.numbers') category = 'numbers';
  else if (ext === '.key') category = 'keynote';
  else if (ext === '.txt' || ext === '.md' || ext === '.markdown' || ext === '.csv') category = 'text';

  if (!category) {
    if (ext === '.doc') {
      return { ok: false, message: '旧版 .doc 文件暂不支持，请在 Word 中另存为 .docx 后再对比。' };
    }
    if (ext === '.ppt') {
      return { ok: false, message: '旧版 .ppt 文件暂不支持，请在 PowerPoint 中另存为 .pptx 后再对比。' };
    }
    return {
      ok: false,
      message: ext
        ? `暂不支持 ${ext} 文件。请选择 Word、Excel、PowerPoint、iWork 或文本文件。`
        : '无法识别文件类型。请选择带有 .docx、.xlsx、.pptx、.pages 等扩展名的文件。',
    };
  }
  if (file.size > MAX_FILE_BYTES) {
    return { ok: false, message: '文件超过 60 MB，可能造成卡顿。请精简文件后再试。' };
  }
  return { ok: true, category };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatPercent(value: number): string {
  if (value >= 0.99995) return '100%';
  if (value >= 0.99) return `${(value * 100).toFixed(2)}%`;
  return `${(value * 100).toFixed(1)}%`;
}

export async function parseFile(file: File, category: FileCategory): Promise<ParsedDoc> {
  const isIwork = category === 'pages' || category === 'numbers' || category === 'keynote';
  let buffer: ArrayBuffer;
  try {
    buffer = await file.arrayBuffer();
  } catch {
    throw new FileParseError(
      isIwork
        ? '这个 iWork 文件可能是文件夹形式的“包”，或文件无法读取。请在 iWork 应用中把文稿另存为单文件后再试。'
        : '无法读取这个文件，请确认文件仍然存在并且有读取权限。',
    );
  }
  if (buffer.byteLength === 0) {
    throw new FileParseError(
      isIwork
        ? '这个 iWork 文件是空的，或是文件夹形式的“包”。请在 iWork 应用中把文稿另存为单文件后再试。'
        : '文件是空的，无法读取内容。',
    );
  }

  if (category === 'word') {
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.docm')) {
      // Macro-enabled docx containers share the same WordprocessingML body.
    }
    return parseDocx(buffer);
  }
  if (category === 'excel') return parseXlsx(buffer);
  if (category === 'ppt') return parsePptx(buffer);
  if (isIwork) {
    // The iWork parser is loaded only when an iWork document is selected.
    const { parseIwork } = await import('./parsers/parseIwork');
    return parseIwork(buffer, category);
  }
  return parsePlainText(buffer, file.name);
}

export function compareParsed(oldDoc: ParsedDoc, newDoc: ParsedDoc): CompareResult {
  if (oldDoc.kind !== newDoc.kind) {
    throw new FileParseError('两份文件类型不同，请选择同一类型的文件进行对比。');
  }
  if (oldDoc.kind === 'excel' && newDoc.kind === 'excel') {
    return compareWorkbooks(oldDoc, newDoc);
  }
  if ((oldDoc.kind === 'ppt' || oldDoc.kind === 'keynote') && oldDoc.kind === newDoc.kind) {
    return comparePresentations(oldDoc, newDoc);
  }
  if (
    (oldDoc.kind === 'word' || oldDoc.kind === 'text' || oldDoc.kind === 'pages' || oldDoc.kind === 'numbers') &&
    oldDoc.kind === newDoc.kind
  ) {
    return compareWords(oldDoc, newDoc);
  }
  throw new FileParseError('这两份文件无法互相比较。');
}

export function friendlyError(error: unknown): string {
  if (error instanceof FileParseError) return error.message;
  if (error instanceof Error) {
    if (/password|encrypt|unsupported zip/i.test(error.message)) {
      return '文件可能受密码保护或已经损坏，无法读取。';
    }
    return `处理文件时出现错误：${error.message}`;
  }
  return '处理文件时出现未知错误，请重试。';
}
