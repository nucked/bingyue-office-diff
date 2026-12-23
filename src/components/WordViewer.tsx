import { useMemo } from 'react';
import { AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import type { BlockRow, FileCategory, ViewMode, WordResult } from '../types';
import { PaneHeader } from './PaneHeader';
import { BlockText } from './BlockText';
import { TablePairView, TableSideView } from './TableDiff';

interface WordViewerProps {
  result: WordResult;
  fileNameA: string;
  fileNameB: string;
  category: FileCategory;
  viewMode: ViewMode;
  activeChangeId: string | null;
  onSelectChange: (id: string | null) => void;
}

function EmptySide({ kind }: { kind: 'removed' | 'added' }) {
  return (
    <div className={`doc-empty-side doc-empty-${kind}`}>
      <span>{kind === 'removed' ? '已删除' : '新增'}</span>
    </div>
  );
}

function WordRow({
  row,
  active,
  onSelect,
}: {
  row: BlockRow;
  active: boolean;
  onSelect: () => void;
}) {
  const isTablePair =
    row.oldBlock?.type === 'table' &&
    row.newBlock?.type === 'table' &&
    row.kind !== 'added' &&
    row.kind !== 'removed';

  const commonProps = {
    id: row.changeId,
    'data-change-id': row.changeId ?? undefined,
    className: [
      'doc-row',
      `doc-row-${row.kind}`,
      active ? 'is-active' : '',
      row.changeId ? 'is-change' : '',
    ].filter(Boolean).join(' '),
    onClick: row.changeId ? onSelect : undefined,
  };

  if (isTablePair) {
    return (
      <div {...commonProps}>
        <div className="doc-gutter">
          {row.changeNo && <span className={`gutter-no gutter-${row.kind}`}>{row.changeNo}</span>}
        </div>
        <div className="doc-table-span">
          <TablePairView oldBlock={row.oldBlock!} newBlock={row.newBlock!} />
        </div>
      </div>
    );
  }

  const renderSide = (side: 'old' | 'new') => {
    const block = side === 'old' ? row.oldBlock : row.newBlock;
    const counterpart = side === 'old' ? row.newBlock : row.oldBlock;
    if (!block) {
      if (row.kind === 'added' || row.kind === 'removed') return <EmptySide kind={row.kind} />;
      return <div className="doc-empty-side" />;
    }
    if (block.type === 'table') {
      return (
        <TableSideView
          oldBlock={row.oldBlock}
          newBlock={row.newBlock}
          side={side}
          kind={row.kind}
        />
      );
    }
    return (
      <BlockText
        block={block}
        counterpart={kindIsModified(row.kind) ? counterpart : undefined}
        side={side}
        kind={row.kind}
      />
    );
  };

  return (
    <div {...commonProps}>
      <div className="doc-gutter">
        {row.changeNo && <span className={`gutter-no gutter-${row.kind}`}>{row.changeNo}</span>}
      </div>
      <div className={`doc-side doc-side-old ${row.oldBlock ? '' : 'is-blank'}`}>
        {renderSide('old')}
      </div>
      <div className={`doc-side doc-side-new ${row.newBlock ? '' : 'is-blank'}`}>
        {renderSide('new')}
      </div>
    </div>
  );
}

function kindIsModified(kind: BlockRow['kind']): boolean {
  return kind === 'modified';
}

export function WordViewer({
  result,
  fileNameA,
  fileNameB,
  category,
  viewMode,
  activeChangeId,
  onSelectChange,
}: WordViewerProps) {
  const visibleRows = useMemo(
    () => (viewMode === 'diff' ? result.rows.filter((row) => row.kind !== 'equal') : result.rows),
    [result.rows, viewMode],
  );

  const hasChanges = result.stats.modified + result.stats.added + result.stats.removed > 0;

  return (
    <div className="viewer-scroll word-viewer" id="viewer-scroll">
      <PaneHeader fileNameA={fileNameA} fileNameB={fileNameB} category={category} />

      {result.warnings && result.warnings.length > 0 && (
        <div className="viewer-warning-list">
          {result.warnings.map((warning) => (
            <div className="viewer-warning" key={warning}>
              <AlertTriangle size={15} />
              <span>{warning}</span>
            </div>
          ))}
        </div>
      )}

      {result.rows.length === 0 ? (
        <div className="viewer-empty">
          <div className="viewer-empty-icon"><Info size={24} /></div>
          <h3>没有找到可比较的内容</h3>
          <p>这两份文件的主体中没有可识别的文字或表格。请确认文件包含正文内容。</p>
        </div>
      ) : visibleRows.length === 0 ? (
        <div className="viewer-empty viewer-equal">
          <div className="viewer-empty-icon is-success"><CheckCircle2 size={27} /></div>
          <h3>两份文件内容完全一致</h3>
          <p>没有发现文字或表格的变化。切换到「全部内容」可以查看完整原文。</p>
        </div>
      ) : (
        <div className="doc-rows">
          {visibleRows.map((row, index) => (
            <WordRow
              key={row.changeId ?? `equal-${row.oldIndex ?? index}-${row.newIndex ?? index}`}
              row={row}
              active={Boolean(row.changeId && activeChangeId === row.changeId)}
              onSelect={() => row.changeId && onSelectChange(row.changeId)}
            />
          ))}
        </div>
      )}

      {result.rows.length > 0 && (
        <div className="viewer-footnote">
          <Info size={14} />
          <span>{result.scopeNote}</span>
          {!hasChanges && <span className="footnote-strong">未发现内容差异</span>}
        </div>
      )}
    </div>
  );
}
