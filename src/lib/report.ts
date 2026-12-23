import type {
  Block,
  CellDiff,
  ChangeKind,
  CompareResult,
  ExcelResult,
  PptResult,
  SheetCell,
  SlideRow,
  TableCell,
  WordResult,
} from '../types';
import { alignBlocks, alignTableRows, tableColumnCount } from './align';
import { diffText, sideSegments, snippetOf } from './diff';
import { categoryShortLabels, formatBytes, formatPercent } from './files';
import { kindLabels } from './compare';

export interface ReportMeta {
  oldName: string;
  newName: string;
  oldSize: number;
  newSize: number;
  category: string;
  createdAt?: Date;
}

function esc(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escAttr(value: string): string {
  return esc(value).replace(/\n/g, ' ');
}

function inlineHtml(oldText: string, newText: string, side: 'old' | 'new'): string {
  const segments = sideSegments(diffText(oldText, newText), side);
  if (segments.length === 0) return '';
  return segments
    .map((segment) => {
      if (segment.kind === 'equal') return esc(segment.value);
      if (segment.kind === 'removed') return `<del class="tok-del">${esc(segment.value)}</del>`;
      return `<ins class="tok-ins">${esc(segment.value)}</ins>`;
    })
    .join('');
}

function renderBlockHtml(block: Block | undefined, counterpart: Block | undefined, side: 'old' | 'new', kind: ChangeKind): string {
  if (!block) return '<div class="rpt-missing">（这一侧没有对应内容）</div>';
  if (block.type === 'table') {
    const oldBlock = side === 'old' ? block : counterpart;
    const newBlock = side === 'new' ? block : counterpart;
    return renderTableHtml(oldBlock, newBlock, side, kind);
  }

  let content = '';
  if (kind === 'equal') {
    content = esc(block.text);
  } else if (kind === 'modified' && counterpart) {
    content = inlineHtml(
      side === 'old' ? block.text : counterpart.text,
      side === 'new' ? block.text : counterpart.text,
      side,
    );
  } else if (kind === 'removed' && side === 'old') {
    content = inlineHtml(block.text, '', 'old');
  } else if (kind === 'added' && side === 'new') {
    content = inlineHtml('', block.text, 'new');
  }
  if (!content) content = '<span class="rpt-muted">（空）</span>';
  return `<div class="rpt-text block-${block.type}" data-level="${block.level ?? 0}">${content}</div>`;
}

function renderCellsHtml(
  cells: TableCell[] | undefined,
  otherCells: TableCell[] | undefined,
  side: 'old' | 'new',
  rowKind: ChangeKind,
): string {
  if (!cells) return '';
  return cells
    .map((cell, index) => {
      const other = otherCells?.[index];
      const span = Math.max(1, Math.min(cell.span ?? 1, 64));
      const changed =
        rowKind !== 'equal' &&
        (rowKind === 'added' || rowKind === 'removed' || !other || other.text !== cell.text);
      let content: string;
      if (changed) {
        if (rowKind === 'added' || rowKind === 'removed') {
          content = inlineHtml(side === 'old' ? cell.text : '', side === 'new' ? cell.text : '', side);
        } else {
          content = inlineHtml(side === 'old' ? cell.text : other?.text ?? '', side === 'new' ? cell.text : other?.text ?? '', side);
        }
      } else {
        content = esc(cell.text || '—');
      }
      const cls = ['rpt-td', changed ? `rpt-cell-changed rpt-cell-${side}-changed` : ''].filter(Boolean).join(' ');
      return `<td class="${cls}"${span > 1 ? ` colspan="${span}"` : ''}>${content || '—'}</td>`;
    })
    .join('');
}

function renderTableHtml(oldBlock: Block | undefined, newBlock: Block | undefined, side: 'old' | 'new', kind: ChangeKind): string {
  const hasOld = oldBlock?.type === 'table' && Boolean(oldBlock.rows);
  const hasNew = newBlock?.type === 'table' && Boolean(newBlock.rows);
  const columns = Math.max(1, tableColumnCount(oldBlock ?? { type: 'table', text: '', rows: [] }), tableColumnCount(newBlock ?? { type: 'table', text: '', rows: [] }));
  type ReportTableRow = { cells: TableCell[]; other?: TableCell[]; rowKind: ChangeKind };
  let rows: ReportTableRow[] = [];

  if (kind === 'modified' && hasOld && hasNew) {
    const aligned = alignTableRows(oldBlock!.rows ?? [], newBlock!.rows ?? []);
    for (const row of aligned) {
      const cells = side === 'old' ? row.oldCells : row.newCells;
      const other = side === 'old' ? row.newCells : row.oldCells;
      if (cells) rows.push({ cells, other, rowKind: row.kind });
    }
  } else {
    const block = side === 'old' ? oldBlock : newBlock;
    rows = (block?.rows ?? []).map((cells) => ({ cells, rowKind: kind }));
  }

  if (rows.length === 0) return '<div class="rpt-missing">（空表格）</div>';
  const body = rows
    .map((row) => `<tr class="rpt-row-${row.rowKind}">${renderCellsHtml(row.cells, row.other, side, row.rowKind)}</tr>`)
    .join('');
  return `<table class="rpt-table" style="--cols:${columns}"><tbody>${body}</tbody></table>`;
}

function statsCardsHtml(result: CompareResult): string {
  const cards: Array<{ kind: string; label: string; value: number }> = [
    { kind: 'modified', label: '修改', value: result.stats.modified },
    { kind: 'added', label: '新增', value: result.stats.added },
    { kind: 'removed', label: '删除', value: result.stats.removed },
  ];
  return cards
    .map((card) => `<div class="rpt-stat rpt-stat-${card.kind}"><span class="rpt-stat-dot"></span><div><strong>${card.value}</strong><span>${card.label}</span></div></div>`)
    .join('');
}

function reportHeaderHtml(result: CompareResult, meta: ReportMeta): string {
  const createdAt = meta.createdAt ?? new Date();
  const dateLabel = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'long', timeStyle: 'short' }).format(createdAt);
  return `
  <header class="rpt-hero">
    <div class="rpt-brand">
      <span class="rpt-logo">阅</span>
      <div><strong>并阅</strong><span>OFFICE · IWORK DIFF · 对比报告</span></div>
    </div>
    <div class="rpt-hero-meta">生成于 ${esc(dateLabel)}</div>
    <h1>文件对比报告</h1>
    <div class="rpt-file-line">
      <span class="rpt-file"><i class="rpt-file-dot old"></i>${esc(meta.oldName)}<small>${esc(formatBytes(meta.oldSize))}</small></span>
      <span class="rpt-arrow">→</span>
      <span class="rpt-file"><i class="rpt-file-dot new"></i>${esc(meta.newName)}<small>${esc(formatBytes(meta.newSize))}</small></span>
      <span class="rpt-type-chip">${esc(categoryShortLabels[meta.category as keyof typeof categoryShortLabels] ?? meta.category)}</span>
    </div>
    <div class="rpt-summary">
      <div class="rpt-stats">${statsCardsHtml(result)}</div>
      <div class="rpt-similarity">
        <div><span>内容相似度</span><strong>${esc(formatPercent(result.stats.similarity))}</strong></div>
        <div class="rpt-bar"><span style="width:${Math.max(0, Math.min(100, result.stats.similarity * 100)).toFixed(1)}%"></span></div>
      </div>
    </div>
    <p class="rpt-lede">${esc(result.scopeNote)}。本报告仅列出发生变化的项目，未显示的内容视为一致。</p>
  </header>`;
}

function changeMetaHtml(no: number, kind: ChangeKind, typeLabel: string, extra?: string): string {
  return `<div class="rpt-change-head">
    <span class="rpt-change-no">${String(no).padStart(2, '0')}</span>
    <span class="rpt-kind rpt-kind-${kind}">${kindLabels[kind]}</span>
    <span class="rpt-change-type">${esc(typeLabel)}</span>
    ${extra ? `<span class="rpt-change-extra">${esc(extra)}</span>` : ''}
  </div>`;
}

function wordReportBody(result: WordResult): string {
  const changes = result.rows.filter((row) => row.kind !== 'equal');
  if (changes.length === 0) return equalReportBlock();
  let no = 0;
  const sections = changes
    .map((row) => {
      no += 1;
      const main = (row.newBlock ?? row.oldBlock) as Block;
      const typeLabel =
        main.type === 'table' ? '表格' : main.type === 'heading' ? '标题' : main.type === 'list' ? '列表' : '段落';
      const extra = row.oldIndex !== undefined && row.newIndex !== undefined && row.oldIndex !== row.newIndex
        ? `原第 ${row.oldIndex + 1} 项 → 新第 ${row.newIndex + 1} 项`
        : `第 ${(row.newIndex ?? row.oldIndex ?? 0) + 1} 项`;
      return `<section class="rpt-change rpt-change-${row.kind}">
        ${changeMetaHtml(no, row.kind, typeLabel, extra)}
        <div class="rpt-two-col">
          <div class="rpt-side rpt-side-old"><div class="rpt-side-label">原始版本</div>${renderBlockHtml(row.oldBlock, row.kind === 'modified' ? row.newBlock : undefined, 'old', row.kind)}</div>
          <div class="rpt-side rpt-side-new"><div class="rpt-side-label">对比版本</div>${renderBlockHtml(row.newBlock, row.kind === 'modified' ? row.oldBlock : undefined, 'new', row.kind)}</div>
        </div>
      </section>`;
    })
    .join('\n');
  return sections;
}

function slideHtmlForSide(row: SlideRow, side: 'old' | 'new'): string {
  const slide = side === 'old' ? row.oldSlide : row.newSlide;
  if (!slide) return '<div class="rpt-empty-slide">这一侧没有对应幻灯片</div>';
  const oldTitle = row.oldSlide?.title ?? '';
  const newTitle = row.newSlide?.title ?? '';
  const titleHtml = inlineHtml(oldTitle, newTitle, side) || '（无标题）';
  const aligned = row.kind === 'modified' && row.oldSlide && row.newSlide
    ? alignBlocks(row.oldSlide.blocks, row.newSlide.blocks)
    : null;

  let blocksHtml = '';
  if (aligned) {
    blocksHtml = aligned
      .map((alignedBlock) => {
        const block = side === 'old' ? alignedBlock.oldBlock : alignedBlock.newBlock;
        if (!block) return '';
        const counterpart = side === 'old' ? alignedBlock.newBlock : alignedBlock.oldBlock;
        return renderBlockHtml(block, alignedBlock.kind === 'modified' ? counterpart : undefined, side, alignedBlock.kind);
      })
      .join('');
  } else {
    blocksHtml = slide.blocks.map((block) => renderBlockHtml(block, undefined, side, row.kind)).join('');
  }

  const notes = slide.notes ?? '';
  const oldNotes = row.oldSlide?.notes ?? '';
  const newNotes = row.newSlide?.notes ?? '';
  const notesHtml = notes
    ? `<div class="rpt-notes"><b>演讲者备注</b><div>${row.kind === 'modified' ? inlineHtml(oldNotes, newNotes, side) : esc(notes)}</div></div>`
    : '';
  return `<div class="rpt-slide">
    <div class="rpt-slide-page">${side === 'old' ? '原始' : '对比'} · 第 ${((side === 'old' ? row.oldIndex : row.newIndex) ?? 0) + 1} 页</div>
    <h3 class="rpt-slide-title">${titleHtml}</h3>
    <div class="rpt-slide-body">${blocksHtml || '<div class="rpt-muted">（无正文）</div>'}</div>
    ${notesHtml}
  </div>`;
}

function pptReportBody(result: PptResult): string {
  const changes = result.slides.filter((row) => row.kind !== 'equal');
  if (changes.length === 0) return equalReportBlock();
  let no = 0;
  return changes
    .map((row) => {
      no += 1;
      const page = (row.newIndex ?? row.oldIndex ?? 0) + 1;
      const oldPage = row.oldIndex !== undefined ? row.oldIndex + 1 : undefined;
      const newPage = row.newIndex !== undefined ? row.newIndex + 1 : undefined;
      const extra = oldPage !== undefined && newPage !== undefined && oldPage !== newPage
        ? `原第 ${oldPage} 页 → 新第 ${newPage} 页`
        : `第 ${page} 页`;
      return `<section class="rpt-change rpt-change-${row.kind}">
        ${changeMetaHtml(no, row.kind, '幻灯片', extra)}
        <div class="rpt-two-col">
          <div class="rpt-side rpt-side-old"><div class="rpt-side-label">原始版本</div>${slideHtmlForSide(row, 'old')}</div>
          <div class="rpt-side rpt-side-new"><div class="rpt-side-label">对比版本</div>${slideHtmlForSide(row, 'new')}</div>
        </div>
      </section>`;
    })
    .join('\n');
}

function cellValueHtml(cell: SheetCell | undefined, maxLength = 240): string {
  if (!cell) return '<span class="rpt-muted">（空）</span>';
  const main = cell.text || (cell.formula ? `=${cell.formula}` : '');
  if (!main) return '<span class="rpt-muted">（空）</span>';
  const clipped = main.length > maxLength ? main.slice(0, maxLength) + '…' : main;
  const formula = cell.formula && cell.text ? `<div class="rpt-formula">=${esc(cell.formula)}</div>` : '';
  return `<span>${esc(clipped)}</span>${formula}`;
}

function excelReportBody(result: ExcelResult): string {
  const changedSheets = result.sheets.filter((sheet) => sheet.cells.length > 0 || sheet.status === 'added' || sheet.status === 'removed');
  if (changedSheets.length === 0) return equalReportBlock();
  return changedSheets
    .map((sheet, index) => {
      const statusText =
        sheet.status === 'added' ? '新增工作表'
          : sheet.status === 'removed' ? '删除工作表'
            : sheet.status === 'modified' ? '有修改的工作表'
              : '一致的工作表';
      const cells = sheet.cells.slice(0, 600);
      const rowsHtml = cells
        .map((cell: CellDiff) => `<tr>
          <td class="rpt-coord">${esc(cell.ref)}</td>
          <td><span class="rpt-kind rpt-kind-${cell.kind}">${kindLabels[cell.kind]}</span></td>
          <td class="rpt-value rpt-value-old">${cellValueHtml(cell.oldCell)}</td>
          <td class="rpt-value rpt-value-new">${cellValueHtml(cell.newCell)}</td>
        </tr>`)
        .join('');
      const more = sheet.cells.length > 600 ? `<p class="rpt-note">此工作表还有 ${sheet.cells.length - 600} 个变更单元格未在报告中列出，请在并阅应用中查看。</p>` : '';
      return `<section class="rpt-change rpt-sheet-section">
        ${changeMetaHtml(index + 1, sheet.status === 'equal' ? 'equal' : 'modified', `工作表「${sheet.name}」`, `${statusText} · ${sheet.cells.length} 个单元格变更`)}
        ${cells.length > 0 ? `<table class="rpt-excel-table">
          <thead><tr><th>单元格</th><th>变更</th><th>原始版本</th><th>对比版本</th></tr></thead>
          <tbody>${rowsHtml}</tbody>
        </table>` : '<p class="rpt-note">这个工作表没有非空单元格记录。</p>'}
        ${more}
      </section>`;
    })
    .join('\n');
}

function equalReportBlock(): string {
  return `<section class="rpt-equal"><div class="rpt-equal-mark">✓</div><h2>两份文件内容完全一致</h2><p>没有发现需要列出的内容差异。</p></section>`;
}

const REPORT_CSS = `
:root{--ink:#1f2a24;--muted:#6e766f;--line:#e5e1d8;--paper:#f6f3ed;--green:#1f4c3a;--green-soft:#e5f1e9;--red:#9d3b2d;--red-soft:#fbeae5;--amber:#8a5a18;--amber-soft:#fbf1d9;}
*{box-sizing:border-box}html{background:var(--paper)}body{margin:0;color:var(--ink);font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif;font-size:14px;line-height:1.75;background:var(--paper)}
.rpt-page{max-width:1120px;margin:0 auto;padding:46px 40px 64px}
.rpt-hero{background:#fff;border:1px solid var(--line);border-radius:22px;padding:30px 34px 26px;box-shadow:0 20px 50px rgba(34,48,38,.07)}
.rpt-brand{display:flex;align-items:center;justify-content:space-between;gap:20px}
.rpt-brand>div{display:flex;align-items:baseline;gap:10px;flex:1}
.rpt-logo{display:inline-flex;align-items:center;justify-content:center;width:34px;height:34px;border-radius:10px;background:var(--green);color:#fff7e8;font-weight:700;font-size:17px}
.rpt-brand strong{font-size:18px;letter-spacing:.04em}
.rpt-brand span{color:var(--muted);font-size:11px;letter-spacing:.12em}
.rpt-hero-meta{color:var(--muted);font-size:12px}
.rpt-hero h1{font-family:"Songti SC","STSong",serif;font-size:38px;line-height:1.28;margin:26px 0 10px;letter-spacing:.01em}
.rpt-file-line{display:flex;align-items:center;flex-wrap:wrap;gap:8px 12px;color:var(--muted);font-size:13px}
.rpt-file{display:inline-flex;align-items:center;gap:7px;max-width:100%;overflow-wrap:anywhere;color:var(--ink);font-weight:500}
.rpt-file small{font-weight:400;color:var(--muted);font-size:11px}
.rpt-file-dot{width:7px;height:7px;border-radius:50%;display:inline-block;flex:0 0 auto}.rpt-file-dot.old{background:#c8a16b}.rpt-file-dot.new{background:#3a8a65}
.rpt-arrow{color:#b2b6af}.rpt-type-chip{border:1px solid var(--line);border-radius:99px;padding:2px 9px;font-size:11px;color:var(--muted)}
.rpt-summary{display:flex;align-items:center;justify-content:space-between;gap:28px;margin-top:26px;padding-top:22px;border-top:1px solid var(--line);flex-wrap:wrap}
.rpt-stats{display:flex;gap:8px;flex-wrap:wrap}
.rpt-stat{display:flex;align-items:center;gap:9px;border-radius:12px;padding:8px 14px;min-width:94px;border:1px solid transparent}
.rpt-stat strong{display:block;font-size:21px;line-height:1.15;font-variant-numeric:tabular-nums}
.rpt-stat span:not(.rpt-stat-dot){display:block;font-size:12px;color:var(--muted)}
.rpt-stat-dot{width:7px;height:7px;border-radius:50%;flex:0 0 auto}
.rpt-stat-modified{background:var(--amber-soft);border-color:#eedfb9}.rpt-stat-modified .rpt-stat-dot{background:#c28b31}.rpt-stat-modified strong{color:var(--amber)}
.rpt-stat-added{background:var(--green-soft);border-color:#cfe4d6}.rpt-stat-added .rpt-stat-dot{background:#3a8a65}.rpt-stat-added strong{color:#236243}
.rpt-stat-removed{background:var(--red-soft);border-color:#f0d3cc}.rpt-stat-removed .rpt-stat-dot{background:#c1614f}.rpt-stat-removed strong{color:var(--red)}
.rpt-similarity{min-width:220px;flex:0 1 280px}.rpt-similarity>div:first-child{display:flex;justify-content:space-between;align-items:baseline;font-size:12px;color:var(--muted)}.rpt-similarity strong{font-size:20px;color:var(--ink);font-weight:600;font-variant-numeric:tabular-nums}.rpt-bar{height:5px;background:#ece9e1;border-radius:99px;margin-top:7px;overflow:hidden}.rpt-bar span{display:block;height:100%;background:linear-gradient(90deg,#2a7256,#71a488);border-radius:inherit}
.rpt-lede{color:var(--muted);font-size:12.5px;margin:20px 0 0;padding-top:14px;border-top:1px dashed var(--line)}
.rpt-section-title{display:flex;align-items:center;gap:10px;margin:34px 2px 14px;color:var(--muted);font-size:12px;letter-spacing:.14em;font-weight:600;text-transform:uppercase}.rpt-section-title:after{content:"";height:1px;background:var(--line);flex:1}
.rpt-change{background:#fff;border:1px solid var(--line);border-radius:16px;margin:0 0 14px;overflow:hidden;break-inside:avoid}
.rpt-change-head{display:flex;align-items:center;gap:9px;padding:10px 16px;border-bottom:1px solid var(--line);background:#fcfbf8;flex-wrap:wrap}
.rpt-change-no{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--muted);font-size:11px}
.rpt-kind{display:inline-flex;align-items:center;border-radius:5px;padding:1px 7px;font-size:11px;font-weight:600;line-height:1.7}
.rpt-kind-modified{background:var(--amber-soft);color:var(--amber)}.rpt-kind-added{background:var(--green-soft);color:#236243}.rpt-kind-removed{background:var(--red-soft);color:var(--red)}.rpt-kind-equal{background:#eef0ed;color:var(--muted)}
.rpt-change-type{font-weight:600;font-size:13px}.rpt-change-extra{font-size:11.5px;color:var(--muted);margin-left:auto}
.rpt-two-col{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr)}
.rpt-side{min-width:0;padding:16px 18px 18px}.rpt-side+.rpt-side{border-left:1px solid var(--line)}
.rpt-side-old{background:#fffdf9}.rpt-side-new{background:#fcfefb}
.rpt-side-label{font-size:10.5px;color:var(--muted);letter-spacing:.1em;margin-bottom:9px;font-weight:600}
.rpt-text{white-space:pre-wrap;overflow-wrap:anywhere}.rpt-text.block-heading{font-family:"Songti SC","STSong",serif;font-weight:700;font-size:18px;line-height:1.45}.rpt-text.block-list{padding-left:12px;position:relative}.rpt-text.block-list:before{content:"•";position:absolute;left:0;color:var(--muted)}.rpt-text.block-heading[data-level="2"]{font-size:16px}
.tok-del{background:var(--red-soft);color:var(--red);text-decoration:line-through;border-radius:2px;padding:0 1px}.tok-ins{background:var(--green-soft);color:#1d5f3e;text-decoration:none;border-radius:2px;padding:0 1px;font-weight:500}
.rpt-missing{color:var(--muted);font-size:12px;padding:8px 0;font-style:italic}.rpt-muted{color:#abb0aa;font-style:italic}
.rpt-table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:12.5px;line-height:1.65}.rpt-td{border:1px solid var(--line);padding:6px 8px;vertical-align:top;white-space:pre-wrap;overflow-wrap:anywhere;background:#fff}.rpt-cell-old-changed{background:var(--red-soft)}.rpt-cell-new-changed{background:var(--green-soft)}
.rpt-slide{border:1px solid var(--line);border-radius:11px;padding:15px 16px 14px;background:#fff;min-height:140px}.rpt-slide-page{font-size:10.5px;color:var(--muted);letter-spacing:.04em;margin-bottom:6px}.rpt-slide-title{font-family:"Songti SC","STSong",serif;font-size:20px;line-height:1.4;margin:0 0 10px;white-space:pre-wrap}.rpt-slide-body{font-size:13px}.rpt-slide-body .rpt-text{margin:0 0 4px}.rpt-notes{margin-top:12px;border-top:1px dashed var(--line);padding-top:8px;font-size:12px;color:var(--muted)}.rpt-notes b{display:block;font-size:10.5px;letter-spacing:.08em;margin-bottom:2px}.rpt-empty-slide{min-height:140px;display:flex;align-items:center;justify-content:center;border:1px dashed var(--line);border-radius:10px;color:var(--muted);font-size:12px;background:repeating-linear-gradient(135deg,#faf9f6,#faf9f6 8px,#f3f0e9 8px,#f3f0e9 9px)}
.rpt-sheet-section .rpt-change-head{margin-bottom:0}.rpt-excel-table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:12.5px}.rpt-excel-table th{background:#f8f6f1;color:var(--muted);font-weight:600;font-size:11px;text-align:left;padding:8px 12px;border-bottom:1px solid var(--line)}.rpt-excel-table th:nth-child(1){width:84px}.rpt-excel-table th:nth-child(2){width:70px}.rpt-excel-table td{padding:9px 12px;border-bottom:1px solid #efede7;vertical-align:top;overflow-wrap:anywhere;white-space:pre-wrap}.rpt-excel-table tr:last-child td{border-bottom:0}.rpt-coord{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-weight:600;color:var(--green)}.rpt-value-old{background:#fffdf9}.rpt-value-new{background:#fcfefb}.rpt-formula{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;color:var(--muted);margin-top:3px;white-space:pre-wrap}
.rpt-note{color:var(--muted);font-size:12px;margin:0;padding:10px 16px}.rpt-equal{background:#fff;border:1px solid var(--line);border-radius:16px;padding:42px 28px;text-align:center}.rpt-equal-mark{width:44px;height:44px;border-radius:50%;background:var(--green-soft);color:var(--green);display:flex;align-items:center;justify-content:center;margin:0 auto 12px;font-weight:700;font-size:20px}.rpt-equal h2{font-family:"Songti SC","STSong",serif;font-size:24px;margin:0 0 6px}.rpt-equal p{color:var(--muted);margin:0}
.rpt-footer{margin:26px 2px 0;color:var(--muted);font-size:11.5px;display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap}
@media (max-width:760px){.rpt-page{padding:20px 14px 40px}.rpt-hero{padding:22px 18px}.rpt-hero h1{font-size:30px}.rpt-two-col{grid-template-columns:1fr}.rpt-side+.rpt-side{border-left:0;border-top:1px solid var(--line)}.rpt-change-extra{margin-left:0;width:100%}}
@media print{html,body{background:#fff}.rpt-page{max-width:none;padding:0}.rpt-hero{box-shadow:none}.rpt-change{break-inside:avoid}.rpt-excel-table tr{break-inside:avoid}}
`;

export function buildReportHtml(result: CompareResult, meta: ReportMeta): string {
  const body =
    result.kind === 'excel'
      ? excelReportBody(result)
      : 'slides' in result
        ? pptReportBody(result)
        : wordReportBody(result);
  const generated = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'long', timeStyle: 'short' }).format(meta.createdAt ?? new Date());
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>对比报告 · ${esc(snippetOf(meta.oldName, 40))} vs ${esc(snippetOf(meta.newName, 40))}</title>
<style>${REPORT_CSS}</style>
</head>
<body>
<main class="rpt-page">
${reportHeaderHtml(result, meta)}
<h2 class="rpt-section-title">变更明细</h2>
${body}
<footer class="rpt-footer"><span>并阅 · Office 与 iWork 文件对比 · 所有文件均在本地解析</span><span>生成于 ${esc(generated)} · 仅列出差异内容</span></footer>
</main>
</body>
</html>`;
}

export function reportFileName(oldName: string, newName: string): string {
  const clean = (name: string) => name.replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]/g, '_').slice(0, 48);
  return `${clean(oldName)}-对比-${clean(newName)}.html`;
}
