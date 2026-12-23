export type FileCategory = 'word' | 'excel' | 'ppt' | 'pages' | 'numbers' | 'keynote' | 'text';

export type ChangeKind = 'equal' | 'modified' | 'added' | 'removed';

export interface TableCell {
  text: string;
  span?: number;
}

export interface Block {
  type: 'paragraph' | 'heading' | 'list' | 'table';
  text: string;
  level?: number;
  rows?: TableCell[][];
  hasImage?: boolean;
}

export interface Slide {
  /** Slide title as written in the file. May be empty. */
  title: string;
  blocks: Block[];
  notes?: string;
}

export interface SheetCell {
  row: number;
  col: number;
  text: string;
  formula?: string;
  cellType?: string;
}

export interface SheetData {
  name: string;
  cells: Map<string, SheetCell>;
  rowCount: number;
  colCount: number;
}

export interface BlockRow {
  kind: ChangeKind;
  oldBlock?: Block;
  newBlock?: Block;
  oldIndex?: number;
  newIndex?: number;
  changeId?: string;
  changeNo?: number;
}

export interface SlideRow {
  kind: ChangeKind;
  oldSlide?: Slide;
  newSlide?: Slide;
  oldIndex?: number;
  newIndex?: number;
  changeId?: string;
  changeNo?: number;
}

export interface CellDiff {
  row: number;
  col: number;
  ref: string;
  kind: Exclude<ChangeKind, 'equal'>;
  oldCell?: SheetCell;
  newCell?: SheetCell;
  changeId: string;
}

export interface SheetDiff {
  name: string;
  index: number;
  status: 'equal' | 'modified' | 'added' | 'removed';
  oldSheet?: SheetData;
  newSheet?: SheetData;
  cells: CellDiff[];
  rowCount: number;
  colCount: number;
  counts: { modified: number; added: number; removed: number; equal: number };
}

export interface Stats {
  modified: number;
  added: number;
  removed: number;
  equal: number;
  total: number;
  similarity: number;
  unitLabel: string;
}

export interface ChangeItem {
  id: string;
  kind: Exclude<ChangeKind, 'equal'>;
  label: string;
  title: string;
  snippet: string;
  sheetIndex?: number;
  cellRow?: number;
  cellCol?: number;
}

export interface WordResult {
  id: string;
  kind: 'word' | 'text' | 'pages' | 'numbers';
  rows: BlockRow[];
  stats: Stats;
  changes: ChangeItem[];
  scopeNote: string;
  warnings?: string[];
}

export interface PptResult {
  id: string;
  kind: 'ppt' | 'keynote';
  slides: SlideRow[];
  stats: Stats;
  changes: ChangeItem[];
  scopeNote: string;
  warnings?: string[];
}

export interface ExcelResult {
  id: string;
  kind: 'excel';
  sheets: SheetDiff[];
  stats: Stats;
  scopeNote: string;
}

export type CompareResult = WordResult | PptResult | ExcelResult;

export interface ParsedWord {
  kind: 'word' | 'text' | 'pages' | 'numbers';
  blocks: Block[];
  warnings: string[];
}

export interface ParsedExcel {
  kind: 'excel';
  sheets: SheetData[];
  warnings: string[];
}

export interface ParsedPpt {
  kind: 'ppt' | 'keynote';
  slides: Slide[];
  warnings: string[];
}

export type ParsedDoc = ParsedWord | ParsedExcel | ParsedPpt;

export interface SelectedFile {
  file: File;
  category: FileCategory;
}

export interface CompareInput {
  oldFile: File;
  newFile: File;
  oldDoc: ParsedDoc;
  newDoc: ParsedDoc;
  result: CompareResult;
}

export type ViewMode = 'all' | 'diff';
