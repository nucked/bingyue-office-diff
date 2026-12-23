import * as XLSX from 'xlsx';
import type { ParsedExcel, SheetCell, SheetData } from '../../types';
import { FileParseError } from './ooxml';

function formattedCellText(cell: XLSX.CellObject): string {
  if (cell.w !== undefined && cell.w !== null) return String(cell.w);
  if (cell.v === undefined || cell.v === null) return '';
  if (cell.t === 'b') return cell.v ? 'TRUE' : 'FALSE';
  if (cell.t === 'd' && cell.v instanceof Date) {
    const year = cell.v.getFullYear();
    const month = String(cell.v.getMonth() + 1).padStart(2, '0');
    const day = String(cell.v.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
  return String(cell.v);
}

export async function parseXlsx(buffer: ArrayBuffer): Promise<ParsedExcel> {
  let workbook: XLSX.WorkBook;
  try {
    workbook = XLSX.read(new Uint8Array(buffer), {
      type: 'array',
      cellDates: true,
      cellNF: true,
      cellFormula: true,
      cellText: true,
      cellHTML: false,
      cellStyles: false,
    });
  } catch {
    throw new FileParseError('无法打开这个 Excel 文件。它可能已损坏、受密码保护，或格式不受支持。');
  }

  const sheets: SheetData[] = [];
  for (const name of workbook.SheetNames) {
    const worksheet = workbook.Sheets[name];
    if (!worksheet) continue;
    const cells = new Map<string, SheetCell>();
    let rowCount = 0;
    let colCount = 0;

    for (const key of Object.keys(worksheet)) {
      if (key.startsWith('!')) continue;
      const cell = worksheet[key] as XLSX.CellObject | undefined;
      if (!cell) continue;
      const decoded = XLSX.utils.decode_cell(key);
      const formula = cell.f ? String(cell.f).replace(/^=/, '') : undefined;
      const text = formattedCellText(cell);
      if (text === '' && !formula) continue;

      const sheetCell: SheetCell = {
        row: decoded.r,
        col: decoded.c,
        text,
        ...(formula ? { formula } : {}),
        cellType: cell.t,
      };
      cells.set(`${decoded.r}:${decoded.c}`, sheetCell);
      if (decoded.r + 1 > rowCount) rowCount = decoded.r + 1;
      if (decoded.c + 1 > colCount) colCount = decoded.c + 1;
    }

    sheets.push({ name, cells, rowCount, colCount });
  }

  const warnings: string[] = [];
  if (sheets.length === 0) warnings.push('工作簿中没有找到工作表。');

  return { kind: 'excel', sheets, warnings };
}
