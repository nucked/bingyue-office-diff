import { useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronLeft,
  Download,
  Info,
} from 'lucide-react';
import type { ChangeItem, SelectedFile, ViewMode } from '../types';
import type { CompareResult } from '../types';
import { buildReportHtml, reportFileName } from '../lib/report';
import { formatPercent } from '../lib/files';
import { sheetChangeItems } from '../lib/compare';
import { FileTypeIcon } from './FileTypeIcon';
import { ChangeSidebar } from './ChangeSidebar';
import { WordViewer } from './WordViewer';
import { ExcelViewer } from './ExcelViewer';
import { PptViewer } from './PptViewer';

interface CompareWorkspaceProps {
  result: CompareResult;
  oldFile: SelectedFile;
  newFile: SelectedFile;
  onReset: () => void;
}

function defaultViewMode(result: CompareResult): ViewMode {
  return result.kind === 'excel' || result.kind === 'ppt' || result.kind === 'keynote' ? 'diff' : 'all';
}

function initialSheetIndex(result: CompareResult): number {
  if (result.kind !== 'excel') return 0;
  const index = result.sheets.findIndex(
    (sheet) => sheet.counts.modified + sheet.counts.added + sheet.counts.removed > 0,
  );
  return index >= 0 ? index : 0;
}

export function CompareWorkspace({ result, oldFile, newFile, onReset }: CompareWorkspaceProps) {
  const [viewMode, setViewMode] = useState<ViewMode>(() => defaultViewMode(result));
  const [activeSheetIndex, setActiveSheetIndex] = useState<number>(() => initialSheetIndex(result));
  const [activeChangeId, setActiveChangeId] = useState<string | null>(null);
  const [showFormulas, setShowFormulas] = useState(false);
  const [exportState, setExportState] = useState<'idle' | 'done' | 'error'>('idle');
  const exportTimer = useRef<number | null>(null);

  const scrollToDomId = (id: string) => {
    setActiveChangeId(id);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        const element = document.getElementById(id);
        element?.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
      });
    });
  };

  const scrollToSheetRow = (sheetIndex: number, row: number | undefined) => {
    if (row === undefined) return;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        const element = document.getElementById(`xlsx-row-${sheetIndex}-${row}`);
        element?.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
      });
    });
  };

  const handleSelectChange = (item: ChangeItem) => {
    if (result.kind === 'excel') {
      const targetSheet = item.sheetIndex ?? activeSheetIndex;
      setActiveChangeId(item.id);
      if (targetSheet !== activeSheetIndex) {
        setActiveSheetIndex(targetSheet);
      }
      scrollToSheetRow(targetSheet, item.cellRow);
      return;
    }
    scrollToDomId(item.id);
  };

  const handleSelectSheet = (index: number) => {
    setActiveSheetIndex(index);
    setActiveChangeId(null);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        const scroller = document.getElementById('viewer-scroll');
        scroller?.scrollTo({ top: 0 });
      });
    });
  };

  const handleStep = (direction: -1 | 1) => {
    let list: ChangeItem[];
    if (result.kind === 'excel') {
      const sheet = result.sheets[activeSheetIndex];
      list = sheet ? sheetChangeItems(sheet) : [];
    } else {
      list = result.changes;
    }
    if (list.length === 0) return;
    let index = activeChangeId ? list.findIndex((item) => item.id === activeChangeId) : -1;
    if (index === -1) {
      index = direction === 1 ? -1 : 0;
    }
    const nextIndex = (index + direction + list.length) % list.length;
    handleSelectChange(list[nextIndex]);
  };

  const flashExportState = (next: 'done' | 'error') => {
    if (exportTimer.current !== null) window.clearTimeout(exportTimer.current);
    setExportState(next);
    exportTimer.current = window.setTimeout(() => setExportState('idle'), 2800);
  };

  const handleExport = () => {
    try {
      const html = buildReportHtml(result, {
        oldName: oldFile.file.name,
        newName: newFile.file.name,
        oldSize: oldFile.file.size,
        newSize: newFile.file.size,
        category: oldFile.category,
        createdAt: new Date(),
      });
      const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = reportFileName(oldFile.file.name, newFile.file.name);
      anchor.style.display = 'none';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30000);
      flashExportState('done');
    } catch {
      flashExportState('error');
    }
  };

  const stats = result.stats;
  const statUnit = stats.unitLabel;
  const category = oldFile.category;

  return (
    <main className="workspace">
      <div className="result-header">
        <div className="result-header-left">
          <button type="button" className="ghost-button back-button" onClick={onReset}>
            <ChevronLeft size={16} />
            更换文件
          </button>
          <div className="result-separator" />
          <div className="result-pair">
            <div className="result-file">
              <span className={`result-file-icon tone-${category}`}>
                <FileTypeIcon category={category} size={16} />
              </span>
              <span className="result-file-role">原始</span>
              <span className="result-file-name" title={oldFile.file.name}>{oldFile.file.name}</span>
            </div>
            <ArrowRight size={15} className="result-pair-arrow" />
            <div className="result-file">
              <span className={`result-file-icon tone-${category}`}>
                <FileTypeIcon category={category} size={16} />
              </span>
              <span className="result-file-role">对比</span>
              <span className="result-file-name" title={newFile.file.name}>{newFile.file.name}</span>
            </div>
          </div>
        </div>
        <div className="result-header-right">
          <div className="inline-legend" aria-label="颜色图例">
            <span className="legend-item"><i className="legend-dot dot-removed" />删除</span>
            <span className="legend-item"><i className="legend-dot dot-modified" />修改</span>
            <span className="legend-item"><i className="legend-dot dot-added" />新增</span>
          </div>
          <button
            type="button"
            className={`secondary-button export-button ${exportState === 'done' ? 'is-done' : ''}`}
            onClick={handleExport}
          >
            {exportState === 'done' ? <Check size={16} /> : exportState === 'error' ? <Info size={16} /> : <Download size={16} />}
            {exportState === 'done' ? '已生成报告' : exportState === 'error' ? '导出失败' : '导出报告'}
          </button>
        </div>
      </div>

      <div className="summary-strip">
        <div className="summary-inner">
          <div className="summary-stats">
            <div className="summary-stat stat-modified">
              <strong>{stats.modified}</strong>
              <div><span>修改</span><small>{statUnit}</small></div>
            </div>
            <div className="summary-stat stat-added">
              <strong>{stats.added}</strong>
              <div><span>新增</span><small>{statUnit}</small></div>
            </div>
            <div className="summary-stat stat-removed">
              <strong>{stats.removed}</strong>
              <div><span>删除</span><small>{statUnit}</small></div>
            </div>
          </div>

          <div className="summary-similarity" title="基于全文内容的相似度（字符二元组 Dice 系数）">
            <div className="similarity-top">
              <span>内容相似度</span>
              <strong>{formatPercent(stats.similarity)}</strong>
            </div>
            <div className="similarity-bar">
              <span style={{ width: `${Math.max(1.5, Math.min(100, stats.similarity * 100))}%` }} />
            </div>
          </div>

          <div className="summary-tools">
            <div className="segmented" role="group" aria-label="显示范围">
              <button
                type="button"
                className={viewMode === 'all' ? 'is-active' : ''}
                aria-pressed={viewMode === 'all'}
                onClick={() => setViewMode('all')}
              >
                全部内容
              </button>
              <button
                type="button"
                className={viewMode === 'diff' ? 'is-active' : ''}
                aria-pressed={viewMode === 'diff'}
                onClick={() => setViewMode('diff')}
              >
                仅看差异
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="workspace-body">
        <ChangeSidebar
          result={result}
          activeChangeId={activeChangeId}
          activeSheetIndex={activeSheetIndex}
          onSelectChange={handleSelectChange}
          onSelectSheet={handleSelectSheet}
          onStep={handleStep}
        />

        <section className="viewer-pane" aria-label="文件对比内容">
          {result.kind === 'excel' ? (
            <ExcelViewer
              result={result}
              fileNameA={oldFile.file.name}
              fileNameB={newFile.file.name}
              activeSheetIndex={activeSheetIndex}
              viewMode={viewMode}
              showFormulas={showFormulas}
              onToggleFormulas={() => setShowFormulas((value) => !value)}
              activeChangeId={activeChangeId}
              onSelectChange={(id) => setActiveChangeId(id)}
            />
          ) : 'slides' in result ? (
            <PptViewer
              result={result}
              fileNameA={oldFile.file.name}
              fileNameB={newFile.file.name}
              category={category}
              viewMode={viewMode}
              activeChangeId={activeChangeId}
              onSelectChange={setActiveChangeId}
            />
          ) : (
            <WordViewer
              result={result}
              fileNameA={oldFile.file.name}
              fileNameB={newFile.file.name}
              category={category}
              viewMode={viewMode}
              activeChangeId={activeChangeId}
              onSelectChange={setActiveChangeId}
            />
          )}
        </section>
      </div>

      {exportState !== 'idle' && (
        <div className={`export-toast ${exportState === 'error' ? 'is-error' : ''}`} role="status">
          {exportState === 'done' ? <Check size={15} /> : <Info size={15} />}
          {exportState === 'done' ? '对比报告已生成，请查看浏览器下载' : '导出时出现问题，请重试'}
        </div>
      )}
    </main>
  );
}
