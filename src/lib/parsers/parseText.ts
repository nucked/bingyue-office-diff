import type { Block, ParsedWord } from '../../types';
import { FileParseError } from './ooxml';

export function decodeTextBuffer(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(bytes.subarray(2)).replace(/^\uFEFF/, '');
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder('utf-16be').decode(bytes.subarray(2)).replace(/^\uFEFF/, '');
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^\uFEFF/, '');
  } catch {
    try {
      return new TextDecoder('gb18030').decode(bytes).replace(/^\uFEFF/, '');
    } catch {
      return new TextDecoder('utf-8').decode(bytes).replace(/^\uFEFF/, '');
    }
  }
}

export function parsePlainText(buffer: ArrayBuffer, fileName: string): ParsedWord {
  const text = decodeTextBuffer(buffer);
  if (text.includes('\u0000')) {
    throw new FileParseError('这个文件看起来不是纯文本，无法读取其内容。');
  }
  const isMarkdown = /\.(md|markdown|mdown)$/i.test(fileName);
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const blocks: Block[] = [];
  let inCodeBlock = false;

  for (const rawLine of lines) {
    const line = rawLine.replace(/\s+$/g, '');
    if (isMarkdown && /^\s*```/.test(line)) {
      inCodeBlock = !inCodeBlock;
      continue;
    }
    if (!line.trim()) continue;

    if (isMarkdown && !inCodeBlock) {
      const heading = line.match(/^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/);
      if (heading) {
        blocks.push({
          type: 'heading',
          text: heading[2].trim(),
          level: Math.min(6, heading[1].length),
        });
        continue;
      }
      const list = line.match(/^(\s*)(?:[-*+]|\d+[.)])\s+(.*)$/);
      if (list) {
        const level = Math.min(8, Math.floor(list[1].replace(/\t/g, '  ').length / 2));
        blocks.push({ type: 'list', text: list[2].trim(), level });
        continue;
      }
    }

    blocks.push({ type: 'paragraph', text: line.trim() });
  }

  const warnings: string[] = [];
  if (blocks.length === 0) warnings.push('文件中没有可比较的文字内容。');
  return { kind: 'text', blocks, warnings };
}
