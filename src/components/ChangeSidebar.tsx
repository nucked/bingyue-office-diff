import { ChevronDown, ChevronUp, FileSpreadsheet, Info, ListFilter, Table2 } from 'lucide-react';
import type { ChangeItem, CompareResult, SheetDiff } from '../types';
import { sheetChangeItems } from '../lib/compare';

interface ChangeSidebarProps {
  result: CompareResult;
  activeChangeId: string | null;
  activeSheetIndex: number;
  onSelectChange: (item: ChangeItem) => void;
  onSelectSheet: (index: number) => void;
  onStep: (direction: -1 | 1) => void;
}

function SheetStatusTag({ sheet }: { sheet: SheetDiff }) {
  if (sheet.status === 'equal') return <span className="sheet-badge badge-equal">一致</span>;
  if (sheet.status === 'added') return <span className="sheet-badge badge-added">新增</span>;
  if (sheet.status === 'removed') return <span className="sheet-badge badge-removed">删除</span>;
  return (
    <span className="sheet-badge badge-modified">
      {sheet.counts.modified + sheet.counts.added + sheet.counts.removed}
    </span>
  );
}

function ChangeList({
  items,
  activeChangeId,
  onSelect,
  limit = 200,
}: {
  items: ChangeItem[];
  activeChangeId: string | null;
  onSelect: (item: ChangeItem) => void;
  limit?: number;
}) {
  const shown = items.slice(0, limit);
  return (
    <>
      <div className="change-list">
        {shown.map((item, index) => (
          <button
            key={item.id}
            type="button"
            className={[
              'change-item',
              `change-item-${item.kind}`,
              activeChangeId === item.id ? 'is-active' : '',
            ].filter(Boolean).join(' ')}
            onClick={() => onSelect(item)}
            title={`${item.title} · ${item.snippet}`}
          >
            <span className={`change-index change-index-${item.kind}`}>{index + 1}</span>
            <span className="change-item-body">
              <span className="change-item-top">
                <span className={`kind-chip kind-chip-${item.kind}`}>{item.label}</span>
                <span className="change-item-title">{item.title}</span>
              </span>
              <span className="change-item-snippet">{item.snippet}</span>
            </span>
          </button>
        ))}
      </div>
      {items.length > limit && (
        <div className="sidebar-more-note">
          还有 {items.length - limit} 处变更，请在右侧表格中查看。
        </div>
      )}
    </>
  );
}

export function ChangeSidebar({
  result,
  activeChangeId,
  activeSheetIndex,
  onSelectChange,
  onSelectSheet,
  onStep,
}: ChangeSidebarProps) {
  const isExcel = result.kind === 'excel';
  const activeSheet = isExcel ? result.sheets[activeSheetIndex] : undefined;
  const sheetItems = activeSheet ? sheetChangeItems(activeSheet) : [];
  const generalChanges = !isExcel ? result.changes : [];
  const totalChanges = isExcel
    ? result.sheets.reduce((sum, sheet) => sum + sheet.counts.modified + sheet.counts.added + sheet.counts.removed, 0)
    : generalChanges.length;
  const stepItems = isExcel ? sheetItems : generalChanges;

  return (
    <aside className="sidebar" aria-label="变更导航">
      <div className="sidebar-inner">
        <div className="sidebar-head">
          <div className="sidebar-head-title">
            <span className="sidebar-eyebrow">{isExcel ? '工作簿导航' : '变更导航'}</span>
            <span className="sidebar-count">{totalChanges > 0 ? `${totalChanges} 处差异` : '无差异'}</span>
          </div>
          <div className="sidebar-step-buttons">
            <button
              type="button"
              className="icon-button"
              onClick={() => onStep(-1)}
              disabled={stepItems.length === 0}
              aria-label="上一处变更"
              title="上一处变更"
            >
              <ChevronUp size={17} />
            </button>
            <button
              type="button"
              className="icon-button"
              onClick={() => onStep(1)}
              disabled={stepItems.length === 0}
              aria-label="下一处变更"
              title="下一处变更"
            >
              <ChevronDown size={17} />
            </button>
          </div>
        </div>

        <div className="sidebar-scroll">
          {isExcel ? (
            <>
              <div className="sidebar-section-label">
                <span><FileSpreadsheet size={13} /> 工作表</span>
                <span>{result.sheets.length}</span>
              </div>
              <div className="sheet-list">
                {result.sheets.map((sheet, index) => (
                  <button
                    key={`${sheet.name}-${index}`}
                    type="button"
                    className={`sheet-item ${activeSheetIndex === index ? 'is-active' : ''}`}
                    onClick={() => onSelectSheet(index)}
                    title={sheet.name}
                  >
                    <span className={`sheet-item-icon status-icon-${sheet.status}`}><Table2 size={15} /></span>
                    <span className="sheet-item-name">{sheet.name}</span>
                    <SheetStatusTag sheet={sheet} />
                  </button>
                ))}
              </div>

              <div className="sidebar-section-label sidebar-section-gap">
                <span><ListFilter size={13} /> 本表变更</span>
                <span>{sheetItems.length}</span>
              </div>
              {sheetItems.length > 0 ? (
                <ChangeList
                  items={sheetItems}
                  activeChangeId={activeChangeId}
                  onSelect={onSelectChange}
                />
              ) : (
                <div className="sidebar-empty-note">
                  {activeSheet?.status === 'equal'
                    ? '这个工作表没有内容差异。'
                    : activeSheet?.status === 'added'
                      ? '整个工作表为新增内容。'
                      : activeSheet?.status === 'removed'
                        ? '整个工作表已被删除。'
                        : '没有可列出的单元格变更。'}
                </div>
              )}
            </>
          ) : generalChanges.length > 0 ? (
            <>
              <div className="sidebar-section-label">
                <span><ListFilter size={13} /> 按文档顺序</span>
                <span>{kindSummary(result)}</span>
              </div>
              <ChangeList items={generalChanges} activeChangeId={activeChangeId} onSelect={onSelectChange} />
            </>
          ) : (
            <div className="sidebar-equal-state">
              <div className="sidebar-equal-icon">✓</div>
              <div className="sidebar-equal-title">内容完全一致</div>
              <div className="sidebar-equal-desc">没有发现需要处理的变更。</div>
            </div>
          )}
        </div>

        <div className="sidebar-foot">
          <Info size={13} />
          <span>{result.scopeNote}</span>
        </div>
      </div>
    </aside>
  );
}

function kindSummary(result: CompareResult): string {
  if (result.kind === 'excel') return '';
  const parts: string[] = [];
  if (result.stats.modified) parts.push(`${result.stats.modified} 修改`);
  if (result.stats.added) parts.push(`${result.stats.added} 新增`);
  if (result.stats.removed) parts.push(`${result.stats.removed} 删除`);
  return parts.join(' · ');
}
