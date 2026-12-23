import { useMemo } from 'react';
import type { Block, ChangeKind, TableCell } from '../types';
import { alignTableRows, tableColumnCount } from '../lib/align';
import { DiffText } from './DiffText';

function spanOf(cell: TableCell): number {
  return Math.max(1, Math.min(cell.span ?? 1, 64));
}

/** Map each column index to its starting cell, or null when covered by a span. */
function placeCells(cells: TableCell[] | undefined): Map<number, TableCell | null> {
  const map = new Map<number, TableCell | null>();
  let col = 0;
  for (const cell of cells ?? []) {
    const span = spanOf(cell);
    map.set(col, cell);
    for (let k = 1; k < span; k += 1) map.set(col + k, null);
    col += span;
  }
  return map;
}

function textAtStart(map: Map<number, TableCell | null>, col: number): string | undefined {
  if (!map.has(col)) return undefined;
  const entry = map.get(col);
  return entry ? entry.text : undefined;
}

interface GridRowProps {
  cells: TableCell[] | undefined;
  otherCells?: TableCell[];
  cols: number;
  side: 'old' | 'new';
  rowKind: ChangeKind;
}

function TableGridRow({ cells, otherCells, cols, side, rowKind }: GridRowProps) {
  const ownMap = placeCells(cells);
  const otherMap = placeCells(otherCells);
  const content: React.ReactNode[] = [];

  for (let col = 0; col < cols; col += 1) {
    if (!ownMap.has(col)) {
      if (rowKind !== 'modified') continue;
      content.push(
        <div key={col} className={`table-cell table-cell-placeholder cell-${side}-changed`}>
          <span className="cell-empty">—</span>
        </div>,
      );
      continue;
    }
    const entry = ownMap.get(col);
    if (!entry) continue; // covered by a spanning cell that has already been emitted
    const span = Math.min(spanOf(entry), cols - col);
    const otherText = textAtStart(otherMap, col);
    const changed =
      rowKind !== 'equal' &&
      (rowKind === 'added' || rowKind === 'removed' || otherText === undefined || otherText !== entry.text);

    let body: React.ReactNode;
    if (changed) {
      if (rowKind === 'added' || rowKind === 'removed') {
        body = (
          <DiffText
            oldText={side === 'old' ? entry.text : ''}
            newText={side === 'new' ? entry.text : ''}
            side={side}
          />
        );
      } else {
        body = (
          <DiffText
            oldText={side === 'old' ? entry.text : otherText ?? ''}
            newText={side === 'new' ? entry.text : otherText ?? ''}
            side={side}
          />
        );
      }
    } else {
      body = entry.text || <span className="cell-empty">—</span>;
    }

    content.push(
      <div
        key={col}
        className={[
          'table-cell',
          changed ? `table-cell-changed cell-${side}-changed` : '',
          entry.text ? '' : 'table-cell-empty',
        ].filter(Boolean).join(' ')}
        style={{ gridColumn: `span ${span}` }}
      >
        {body}
      </div>,
    );
  }

  return (
    <div className="table-row-grid" style={{ gridTemplateColumns: `repeat(${Math.max(1, cols)}, minmax(0, 1fr))` }}>
      {content}
    </div>
  );
}

interface TablePairViewProps {
  oldBlock: Block;
  newBlock: Block;
}

/** Side-by-side aligned table rows for a paired (equal or modified) Word table. */
export function TablePairView({ oldBlock, newBlock }: TablePairViewProps) {
  const aligned = useMemo(
    () => alignTableRows(oldBlock.rows ?? [], newBlock.rows ?? []),
    [oldBlock, newBlock],
  );
  const cols = Math.max(1, tableColumnCount(oldBlock), tableColumnCount(newBlock));

  return (
    <div className="table-pair curved-scroll">
      {aligned.map((row, index) => (
        <div key={index} className={`table-pair-row row-${row.kind}`}>
          <div className={`table-half table-half-old ${row.oldCells ? '' : 'is-empty'}`}>
            {row.oldCells ? (
              <TableGridRow
                cells={row.oldCells}
                otherCells={row.newCells}
                cols={cols}
                side="old"
                rowKind={row.kind}
              />
            ) : (
              <div className="table-empty-hatch" />
            )}
          </div>
          <div className={`table-half table-half-new ${row.newCells ? '' : 'is-empty'}`}>
            {row.newCells ? (
              <TableGridRow
                cells={row.newCells}
                otherCells={row.oldCells}
                cols={cols}
                side="new"
                rowKind={row.kind}
              />
            ) : (
              <div className="table-empty-hatch" />
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

interface TableSideViewProps {
  oldBlock?: Block;
  newBlock?: Block;
  side: 'old' | 'new';
  kind: ChangeKind;
}

/**
 * One-sided table rendering used inside PowerPoint slides. When both versions
 * are available, rows and cells are aligned so only genuinely altered cells
 * receive a highlight on the visible side.
 */
export function TableSideView({ oldBlock, newBlock, side, kind }: TableSideViewProps) {
  const rows = useMemo(() => {
    const hasOld = oldBlock?.type === 'table' && Boolean(oldBlock.rows);
    const hasNew = newBlock?.type === 'table' && Boolean(newBlock.rows);
    if (kind === 'modified' && hasOld && hasNew) {
      const aligned = alignTableRows(oldBlock!.rows ?? [], newBlock!.rows ?? []);
      const alignedRows: { cells: TableCell[]; other?: TableCell[]; rowKind: ChangeKind }[] = [];
      for (const row of aligned) {
        const cells = side === 'old' ? row.oldCells : row.newCells;
        const other = side === 'old' ? row.newCells : row.oldCells;
        if (cells) alignedRows.push({ cells, other, rowKind: row.kind });
      }
      return alignedRows;
    }
    const block = side === 'old' ? oldBlock : newBlock;
    if (!block?.rows) return [];
    return block.rows.map((cells) => ({
      cells,
      other: undefined as TableCell[] | undefined,
      rowKind: kind,
    }));
  }, [oldBlock, newBlock, side, kind]);

  const cols = Math.max(1, tableColumnCount(oldBlock ?? { type: 'table', text: '', rows: [] }), tableColumnCount(newBlock ?? { type: 'table', text: '', rows: [] }));
  if (rows.length === 0) return <div className="table-empty-note">（空表格）</div>;

  return (
    <div className="table-side-view">
      {rows.map((row, index) => (
        <div key={index} className={`table-side-row row-${row.rowKind}`}>
          <TableGridRow
            cells={row.cells}
            otherCells={row.other}
            cols={cols}
            side={side}
            rowKind={row.rowKind}
          />
        </div>
      ))}
    </div>
  );
}
