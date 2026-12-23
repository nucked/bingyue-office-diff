import { useMemo } from 'react';
import { AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import type { Block, ChangeKind, FileCategory, Slide, SlideRow, ViewMode, PptResult, BlockRow } from '../types';
import { alignBlocks } from '../lib/align';
import { diffText, sideSegments } from '../lib/diff';
import { PaneHeader } from './PaneHeader';
import { BlockText } from './BlockText';
import { DiffText } from './DiffText';
import { TableSideView } from './TableDiff';

interface PptViewerProps {
  result: PptResult;
  fileNameA: string;
  fileNameB: string;
  category: FileCategory;
  viewMode: ViewMode;
  activeChangeId: string | null;
  onSelectChange: (id: string | null) => void;
}

function SlideTitle({ oldTitle, newTitle, side, kind }: { oldTitle: string; newTitle: string; side: 'old' | 'new'; kind: ChangeKind }) {
  const hasAny = Boolean(oldTitle.trim() || newTitle.trim());
  if (!hasAny) {
    if (kind === 'equal') return null;
    return <div className="slide-title slide-title-empty">未命名幻灯片</div>;
  }
  const sideHasText = Boolean((side === 'old' ? oldTitle : newTitle).trim());
  if (!sideHasText) {
    return <div className="slide-title slide-title-empty">（无标题）</div>;
  }
  if (kind === 'equal') return <h3 className="slide-title">{oldTitle || newTitle}</h3>;
  return (
    <h3 className="slide-title">
      <DiffText oldText={oldTitle} newText={newTitle} side={side} />
    </h3>
  );
}

interface BlockEntry {
  kind: ChangeKind;
  block: Block;
  counterpart?: Block;
}

function entriesForSide(
  row: SlideRow,
  aligned: BlockRow[] | null,
  side: 'old' | 'new',
): BlockEntry[] {
  const slide = side === 'old' ? row.oldSlide : row.newSlide;
  if (!slide) return [];
  if (row.kind === 'modified' && aligned) {
    const entries: BlockEntry[] = [];
    for (const item of aligned) {
      const block = side === 'old' ? item.oldBlock : item.newBlock;
      if (!block) continue;
      const counterpart = side === 'old' ? item.newBlock : item.oldBlock;
      entries.push({ kind: item.kind, block, counterpart });
    }
    return entries;
  }
  return slide.blocks.map((block) => ({ kind: row.kind, block }));
}

function SlideCardPlaceholder({ side, kind }: { side: 'old' | 'new'; kind: ChangeKind }) {
  const text = kind === 'added'
    ? '对比版本中新增了这一页'
    : kind === 'removed'
      ? '这一页已从原始版本中删除'
      : '此页不存在于当前版本';
  return (
    <div className={`slide-card slide-card-placeholder placeholder-${side}`}>
      <div className="slide-placeholder-mark">{kind === 'added' ? '+' : '−'}</div>
      <span>{text}</span>
    </div>
  );
}

function SlideCard({
  row,
  side,
  aligned,
}: {
  row: SlideRow;
  side: 'old' | 'new';
  aligned: BlockRow[] | null;
}) {
  const slide = side === 'old' ? row.oldSlide : row.newSlide;
  if (!slide) return <SlideCardPlaceholder side={side} kind={row.kind} />;

  const entries = entriesForSide(row, aligned, side);
  const page = (side === 'old' ? row.oldIndex : row.newIndex);
  const pageLabel = page === undefined ? '' : `第 ${page + 1} 页`;
  const oldTitle = row.oldSlide?.title ?? '';
  const newTitle = row.newSlide?.title ?? '';
  const oldNotes = row.oldSlide?.notes ?? '';
  const newNotes = row.newSlide?.notes ?? '';
  const ownNotes = side === 'old' ? oldNotes : newNotes;
  const showNotes = row.kind === 'equal'
    ? Boolean(ownNotes)
    : row.kind === 'modified'
      ? Boolean(ownNotes)
      : row.kind === 'added'
        ? side === 'new' && Boolean(ownNotes)
        : side === 'old' && Boolean(ownNotes);

  const titleIsDifferent = row.kind === 'modified' && oldTitle !== newTitle;

  return (
    <div className={`slide-card slide-card-${side} slide-card-kind-${row.kind}`}>
      <div className="slide-card-topline">
        <span className="slide-page-pill">{side === 'old' ? '原始' : '对比'} · {pageLabel}</span>
        {row.kind === 'added' && side === 'new' && <span className="slide-state-tag is-added">新增页</span>}
        {row.kind === 'removed' && side === 'old' && <span className="slide-state-tag is-removed">已删除</span>}
        {row.kind === 'modified' && side === 'new' && <span className="slide-state-tag is-modified">已修改</span>}
        {row.kind === 'equal' && <span className="slide-state-tag is-equal">一致</span>}
      </div>

      <SlideTitle
        oldTitle={row.kind === 'equal' ? slide.title : oldTitle}
        newTitle={row.kind === 'equal' ? slide.title : newTitle}
        side={side}
        kind={row.kind}
      />

      <div className="slide-body">
        {entries.length === 0 ? (
          <div className="slide-empty-body">
            {slide.title || slide.blocks.length ? '这一页没有其他文字内容' : '（空白幻灯片）'}
          </div>
        ) : (
          entries.map((entry, index) =>
            entry.block.type === 'table' ? (
              <div className={`slide-table-wrap ${entry.kind !== 'equal' ? 'is-changed' : ''}`} key={index}>
                <div className="slide-table-label">
                  表格
                  {entry.kind === 'modified' && <span className="mini-tag">有修改</span>}
                  {entry.kind === 'added' && <span className="mini-tag mini-tag-added">新增</span>}
                  {entry.kind === 'removed' && <span className="mini-tag mini-tag-removed">删除</span>}
                </div>
                <TableSideView
                  oldBlock={side === 'old' ? entry.block : entry.counterpart}
                  newBlock={side === 'new' ? entry.block : entry.counterpart}
                  side={side}
                  kind={entry.kind}
                />
              </div>
            ) : (
              <BlockText
                key={index}
                block={entry.block}
                counterpart={entry.kind === 'modified' ? entry.counterpart : undefined}
                side={side}
                kind={entry.kind}
                context="slide"
              />
            ),
          )
        )}
      </div>

      {showNotes && (
        <div className={`slide-notes ${titleIsDifferent || row.kind !== 'equal' ? 'is-diff' : ''}`}>
          <div className="slide-notes-label">演讲者备注</div>
          <div className="slide-notes-text">
            <DiffText oldText={oldNotes} newText={newNotes} side={side} />
          </div>
        </div>
      )}

    </div>
  );
}

function SlidePair({
  row,
  active,
  onSelect,
}: {
  row: SlideRow;
  active: boolean;
  onSelect: () => void;
}) {
  const aligned = useMemo(
    () => (row.kind === 'modified' && row.oldSlide && row.newSlide ? alignBlocks(row.oldSlide.blocks, row.newSlide.blocks) : null),
    [row],
  );

  const page = (row.newIndex ?? row.oldIndex ?? 0) + 1;
  const oldPage = row.oldIndex !== undefined ? row.oldIndex + 1 : undefined;
  const newPage = row.newIndex !== undefined ? row.newIndex + 1 : undefined;
  const location = oldPage !== undefined && newPage !== undefined && oldPage !== newPage
    ? `原第 ${oldPage} 页 → 新第 ${newPage} 页`
    : `第 ${page} 页`;

  return (
    <div
      id={row.changeId}
      data-change-id={row.changeId ?? undefined}
      className={[
        'ppt-row',
        `ppt-row-${row.kind}`,
        active ? 'is-active' : '',
        row.changeId ? 'is-change' : '',
      ].filter(Boolean).join(' ')}
      onClick={row.changeId ? onSelect : undefined}
    >
      <div className="ppt-row-head">
        {row.changeNo ? <span className={`gutter-no gutter-${row.kind}`}>{row.changeNo}</span> : <span className="ppt-row-dot" />}
        <span className="ppt-row-location">{location}</span>
        <span className={`kind-label kind-${row.kind}`}>
          {row.kind === 'modified' ? '修改' : row.kind === 'added' ? '新增' : row.kind === 'removed' ? '删除' : '一致'}
        </span>
      </div>
      <div className="slide-pair">
        <SlideCard row={row} side="old" aligned={aligned} />
        <SlideCard row={row} side="new" aligned={aligned} />
      </div>
    </div>
  );
}

export function PptViewer({
  result,
  fileNameA,
  fileNameB,
  category,
  viewMode,
  activeChangeId,
  onSelectChange,
}: PptViewerProps) {
  const visibleSlides = useMemo(
    () => (viewMode === 'diff' ? result.slides.filter((row) => row.kind !== 'equal') : result.slides),
    [result.slides, viewMode],
  );
  const hasChanges = result.stats.modified + result.stats.added + result.stats.removed > 0;

  return (
    <div className="viewer-scroll ppt-viewer" id="viewer-scroll">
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

      {result.slides.length === 0 ? (
        <div className="viewer-empty">
          <div className="viewer-empty-icon"><Info size={24} /></div>
          <h3>没有找到可比较的幻灯片</h3>
          <p>这个演示文稿中似乎没有幻灯片内容，请换一个文件再试。</p>
        </div>
      ) : visibleSlides.length === 0 ? (
        <div className="viewer-empty viewer-equal">
          <div className="viewer-empty-icon is-success"><CheckCircle2 size={27} /></div>
          <h3>两份演示文稿内容完全一致</h3>
          <p>没有发现标题、正文、表格或备注的变化。切换到「全部内容」可以逐页查看。</p>
        </div>
      ) : (
        <div className="ppt-rows">
          {visibleSlides.map((row, index) => (
            <SlidePair
              key={row.changeId ?? `slide-equal-${row.oldIndex ?? index}-${row.newIndex ?? index}`}
              row={row}
              active={Boolean(row.changeId && activeChangeId === row.changeId)}
              onSelect={() => row.changeId && onSelectChange(row.changeId)}
            />
          ))}
        </div>
      )}

      {result.slides.length > 0 && (
        <div className="viewer-footnote">
          <Info size={14} />
          <span>{result.scopeNote}</span>
          {!hasChanges && <span className="footnote-strong">未发现内容差异</span>}
        </div>
      )}
    </div>
  );
}
