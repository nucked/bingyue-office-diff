import { useMemo } from 'react';
import { CheckCircle2, Info, Table2 } from 'lucide-react';
import type {
  CellDiff,
  ChangeKind,
  ExcelResult,
  SheetCell,
  SheetData,
  SheetDiff,
  ViewMode,
} from '../types';
import { columnName } from '../lib/compare';
import { DiffText } from './DiffText';
import { FileTypeIcon } from './FileTypeIcon';

interface ExcelViewerProps {
  result: ExcelResult;
  fileNameA: string;
  fileNameB: string;
  activeSheetIndex: number;
  viewMode: ViewMode;
  showFormulas: boolean;
  onToggleFormulas: () => void;
  activeChangeId: string | null;
  onSelectChange: (id: string | null) => void;
}

const MAX_ROWS = 1500;
const MAX_COLS = 80;

function displayMain(cell: SheetCell | undefined, showFormulas: boolean): string {
  if (!cell) return '';
  if (showFormulas) return cell.formula ? `=${cell.formula}` : cell.text;
  if (cell.text !== '') return cell.text;
  if (cell.formula) return `=${cell.formula}`;
  return '';
}

function verdictLabel(sheet: SheetDiff): string {
  if (sheet.status === 'added') return '新增工作表';
  if (sheet.status === 'removed') return '删除工作表';
  if (sheet.status === 'equal') return '内容一致';
  return '有修改';
}

function SheetCellContent({
  side,
  oldCell,
  newCell,
  kind,
  showFormulas,
}: {
  side: 'old' | 'new';
  oldCell?: SheetCell;
  newCell?: SheetCell;
  kind: ChangeKind;
  showFormulas: boolean;
}) {
  const own = side === 'old' ? oldCell : newCell;
  if (kind === 'equal') {
    if (!own) return null;
    const main = displayMain(own, showFormulas);
    return (
      <>
        {main !== '' ? <span className="xlsx-cell-main">{main}</span> : null}
        {!showFormulas && own.text !== '' && own.formula ? (
          <span className="xlsx-formula">={own.formula}</span>
        ) : null}
      </>
    );
  }

  const oldMain = displayMain(oldCell, showFormulas);
  const newMain = displayMain(newCell, showFormulas);
  const oldFormula = oldCell?.formula ? `=${oldCell.formula}` : '';
  const newFormula = newCell?.formula ? `=${newCell.formula}` : '';
  const showFormulaLine =
    !showFormulas && Boolean((oldCell?.text && oldCell.formula) || (newCell?.text && newCell.formula));

  return (
    <>
      {oldMain !== '' || newMain !== '' ? (
        <span className="xlsx-cell-main">
          <DiffText oldText={oldMain} newText={newMain} side={side} />
        </span>
      ) : null}
      {showFormulaLine && (oldFormula || newFormula) ? (
        <span className="xlsx-formula">
          <DiffText oldText={oldFormula} newText={newFormula} side={side} />
        </span>
      ) : null}
    </>
  );
}

interface GridLayout {
  rows: number[];
  cols: number[];
  rowsTruncated: boolean;
  colsTruncated: boolean;
}

function buildLayout(sheet: SheetDiff, viewMode: ViewMode): GridLayout {
  const diffRowSet = new Set(sheet.cells.map((cell) => cell.row));
  const diffColSet = new Set(sheet.cells.map((cell) => cell.col));
  const rowCount = sheet.rowCount;
  const colCount = sheet.colCount;
  const onlyDiffRows = viewMode === 'diff' && sheet.status === 'modified' && diffRowSet.size > 0;
  const onlyDiffCols = viewMode === 'diff' && sheet.status === 'modified' && diffColSet.size > 0;

  let allRows: number[];
  if (onlyDiffRows) {
    const set = new Set<number>();
    for (const row of diffRowSet) {
      for (let r = Math.max(0, row - 2); r <= Math.min(rowCount - 1, row + 2); r += 1) set.add(r);
    }
    allRows = Array.from(set).sort((a, b) => a - b);
  } else {
    allRows = Array.from({ length: Math.min(rowCount, MAX_ROWS) }, (_, index) => index);
  }

  let allCols: number[];
  if (onlyDiffCols) {
    const set = new Set<number>();
    for (const col of diffColSet) {
      for (let c = Math.max(0, col - 1); c <= Math.min(colCount - 1, col + 1); c += 1) set.add(c);
    }
    allCols = Array.from(set).sort((a, b) => a - b);
  } else {
    allCols = Array.from({ length: Math.min(colCount, MAX_COLS) }, (_, index) => index);
  }

  return {
    rows: allRows.slice(0, MAX_ROWS),
    cols: allCols.slice(0, MAX_COLS),
    rowsTruncated: allRows.length > MAX_ROWS || (!onlyDiffRows && rowCount > MAX_ROWS),
    colsTruncated: allCols.length > MAX_COLS || (!onlyDiffCols && colCount > MAX_COLS),
  };
}

function cellMapFor(sheet: SheetData | undefined): Map<string, SheetCell> {
  if (!sheet) return new Map();
  const map = new Map<string, SheetCell>();
  for (const cell of sheet.cells.values()) map.set(`${cell.row}:${cell.col}`, cell);
  return map;
}

function buildDiffMap(sheet: SheetDiff): Map<string, CellDiff> {
  return new Map(sheet.cells.map((cell) => [`${cell.row}:${cell.col}`, cell]));
}

function SheetGrid({
  sheet,
  fileNameA,
  fileNameB,
  layout,
  showFormulas,
  activeChangeId,
  onSelectChange,
}: {
  sheet: SheetDiff;
  fileNameA: string;
  fileNameB: string;
  layout: GridLayout;
  showFormulas: boolean;
  activeChangeId: string | null;
  onSelectChange: (id: string | null) => void;
}) {
  const twoSided = sheet.status !== 'added' && sheet.status !== 'removed';
  const singleSide: 'old' | 'new' = sheet.status === 'added' ? 'new' : 'old';
  const oldMap = useMemo(() => cellMapFor(sheet.oldSheet), [sheet.oldSheet]);
  const newMap = useMemo(() => cellMapFor(sheet.newSheet), [sheet.newSheet]);
  const diffMap = useMemo(() => buildDiffMap(sheet), [sheet]);
  const rowHeadWidth = 46;
  // Columns are fluid so that both panes stay visible on a laptop screen. A
  // sensible minimum width only triggers a horizontal scrollbar for very wide
  // sheets or very narrow windows.
  const minWidth = twoSided
    ? 2 * (rowHeadWidth + layout.cols.length * 56)
    : rowHeadWidth + layout.cols.length * 84;

  if (layout.rows.length === 0 || layout.cols.length === 0) {
    return (
      <div className="viewer-empty xlsx-empty">
        <div className="viewer-empty-icon"><Table2 size={24} /></div>
        <h3>这个工作表是空的</h3>
        <p>没有找到单元格内容。{sheet.status === 'added' ? '它只存在于对比版本中。' : sheet.status === 'removed' ? '它只存在于原始版本中。' : ''}</p>
      </div>
    );
  }

  const renderCell = (side: 'old' | 'new', row: number, col: number) => {
    const key = `${row}:${col}`;
    const before = oldMap.get(key);
    const after = newMap.get(key);
    const own = side === 'old' ? before : after;
    const diff = diffMap.get(key);
    const active = Boolean(diff && activeChangeId === diff.changeId);

    if (!diff) {
      return (
        <td key={`${side}-${col}`} className={`xlsx-cell ${side === 'old' ? 'xlsx-old-cell' : 'xlsx-new-cell'} ${own ? '' : 'xlsx-blank'}`}>
          <SheetCellContent side={side} oldCell={before} newCell={after} kind="equal" showFormulas={showFormulas} />
        </td>
      );
    }

    const kindClass =
      side === 'old'
        ? diff.kind === 'added'
          ? 'xlsx-ghost-added'
          : 'xlsx-old-changed'
        : diff.kind === 'removed'
          ? 'xlsx-ghost-removed'
          : 'xlsx-new-changed';

    return (
      <td
        key={`${side}-${col}`}
        data-change-id={diff.changeId}
        className={[
          'xlsx-cell',
          side === 'old' ? 'xlsx-old-cell' : 'xlsx-new-cell',
          'xlsx-changed-cell',
          kindClass,
          active ? 'is-active' : '',
        ].filter(Boolean).join(' ')}
        onClick={(event) => {
          event.stopPropagation();
          onSelectChange(diff.changeId);
        }}
      >
        <SheetCellContent
          side={side}
          oldCell={diff.kind === 'added' ? undefined : before}
          newCell={diff.kind === 'removed' ? undefined : after}
          kind={diff.kind}
          showFormulas={showFormulas}
        />
      </td>
    );
  };

  return (
    <div className="xlsx-table-wrap">
      <table className={`xlsx-table ${twoSided ? 'is-two-sided' : 'is-single-sided'}`} style={{ minWidth: Math.max(minWidth, 480) }}>
        <colgroup>
          <col style={{ width: rowHeadWidth }} />
          {layout.cols.map((col) => <col key={`old-${col}`} />)}
          {twoSided && <col style={{ width: rowHeadWidth }} />}
          {twoSided && layout.cols.map((col) => <col key={`new-${col}`} />)}
        </colgroup>
        <thead>
          {twoSided && (
            <tr className="xlsx-pane-row">
              <th className="xlsx-pane-th xlsx-pane-old" colSpan={layout.cols.length + 1}>
                <span className="pane-side-tag">原始版本</span>
                <span className="pane-file">
                  <span className="pane-file-icon tone-excel"><FileTypeIcon category="excel" size={14} /></span>
                  <span className="pane-file-name">{fileNameA}</span>
                </span>
              </th>
              <th className="xlsx-pane-th xlsx-pane-new" colSpan={layout.cols.length + 1}>
                <span className="pane-side-tag">对比版本</span>
                <span className="pane-file">
                  <span className="pane-file-icon tone-excel"><FileTypeIcon category="excel" size={14} /></span>
                  <span className="pane-file-name">{fileNameB}</span>
                </span>
              </th>
            </tr>
          )}
          <tr className="xlsx-col-row">
            <th className="xlsx-rowhead xlsx-corner">行</th>
            {layout.cols.map((col) => (
              <th key={`old-head-${col}`} className="xlsx-colhead">{columnName(col)}</th>
            ))}
            {twoSided && <th className="xlsx-rowhead xlsx-new-rowhead xlsx-corner">行</th>}
            {twoSided && layout.cols.map((col) => (
              <th key={`new-head-${col}`} className="xlsx-colhead xlsx-new-colhead">{columnName(col)}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {layout.rows.map((row) => {
            const rowActive = sheet.cells.some((cell) => cell.row === row && cell.changeId === activeChangeId);
            return (
              <tr key={row} id={`xlsx-row-${sheet.index}-${row}`} className={`xlsx-row ${rowActive ? 'has-active' : ''}`}>
                <td className="xlsx-rowhead">{row + 1}</td>
                {layout.cols.map((col) => renderCell(twoSided ? 'old' : singleSide, row, col))}
                {twoSided && <td className="xlsx-rowhead xlsx-new-rowhead">{row + 1}</td>}
                {twoSided && layout.cols.map((col) => renderCell('new', row, col))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function ExcelViewer({
  result,
  fileNameA,
  fileNameB,
  activeSheetIndex,
  viewMode,
  showFormulas,
  onToggleFormulas,
  activeChangeId,
  onSelectChange,
}: ExcelViewerProps) {
  const sheet = result.sheets[activeSheetIndex];
  const layout = useMemo(() => (sheet ? buildLayout(sheet, viewMode) : null), [sheet, viewMode]);

  if (!sheet || !layout) {
    return (
      <div className="viewer-scroll xlsx-viewer" id="viewer-scroll">
        <div className="viewer-empty">
          <div className="viewer-empty-icon"><Info size={24} /></div>
          <h3>没有可显示的工作表</h3>
          <p>这个工作簿中似乎没有工作表。</p>
        </div>
      </div>
    );
  }

  const totalChanges = sheet.counts.modified + sheet.counts.added + sheet.counts.removed;
  const hasSheetWarning = sheet.status === 'added' || sheet.status === 'removed';
  const bannerText =
    sheet.status === 'added'
      ? '这个工作表是新增的，左侧原始版本中不存在。'
      : sheet.status === 'removed'
        ? '这个工作表已删除，右侧对比版本中不存在。'
        : '';

  return (
    <div className="viewer-scroll xlsx-viewer" id="viewer-scroll">
      <div className="xlsx-sheet-head">
        <div className="xlsx-sheet-title-wrap">
          <span className="xlsx-sheet-icon"><FileTypeIcon category="excel" size={21} /></span>
          <div>
            <div className="xlsx-sheet-title-line">
              <h2>{sheet.name}</h2>
              <span className={`sheet-status-pill status-${sheet.status}`}>{verdictLabel(sheet)}</span>
            </div>
            <div className="xlsx-sheet-meta">
              {sheet.status === 'modified' ? (
                <>
                  <span className="meta-modified">修改 {sheet.counts.modified}</span>
                  <span className="meta-added">新增 {sheet.counts.added}</span>
                  <span className="meta-removed">删除 {sheet.counts.removed}</span>
                  <span className="meta-sep">·</span>
                  <span>共 {sheet.rowCount} 行 × {sheet.colCount} 列</span>
                </>
              ) : sheet.status === 'equal' ? (
                <span><CheckCircle2 size={13} /> 此工作表没有内容差异</span>
              ) : (
                <span>{sheet.oldSheet?.cells.size ?? sheet.newSheet?.cells.size ?? 0} 个非空单元格</span>
              )}
            </div>
          </div>
        </div>
        <div className="xlsx-head-actions">
          {totalChanges > 0 && viewMode === 'diff' && sheet.status === 'modified' && (
            <span className="rows-context-note">显示差异行及相邻 2 行</span>
          )}
          <button
            type="button"
            className={`formula-toggle ${showFormulas ? 'is-on' : ''}`}
            aria-pressed={showFormulas}
            onClick={onToggleFormulas}
            title="在单元格值与公式之间切换"
          >
            <span className="fx-mark">ƒx</span>
            显示公式
          </button>
        </div>
      </div>

      {hasSheetWarning && (
        <div className={`sheet-banner sheet-banner-${sheet.status}`}>
          <Info size={15} />
          <span>{bannerText}</span>
        </div>
      )}

      <div className="xlsx-grid-area">
        <div className="xlsx-grid-label">
          {sheet.status === 'modified' && viewMode === 'diff' && (
            <span className="grid-view-note">仅显示有差异的行与列</span>
          )}
          {(layout.rowsTruncated || layout.colsTruncated) && (
            <span className="grid-truncate-note">
              <Info size={13} /> 工作表较大，当前仅展示前 {MAX_ROWS} 行、{MAX_COLS} 列。
            </span>
          )}
        </div>
        <SheetGrid
          sheet={sheet}
          fileNameA={fileNameA}
          fileNameB={fileNameB}
          layout={layout}
          showFormulas={showFormulas}
          activeChangeId={activeChangeId}
          onSelectChange={onSelectChange}
        />
        {sheet.status === 'equal' && viewMode === 'diff' && (
          <div className="xlsx-equal-note">
            <CheckCircle2 size={15} />
            此工作表内容一致，以上已显示全部数据。
          </div>
        )}
      </div>

      <div className="viewer-footnote">
        <Info size={14} />
        <span>{result.scopeNote}</span>
        <span className="footnote-strong">点击高亮单元格可定位变更</span>
      </div>
    </div>
  );
}
