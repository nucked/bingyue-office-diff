import { useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeftRight,
  ArrowRight,
  Download,
  FilePlus2,
  LoaderCircle,
  ScanText,
  ShieldCheck,
  UploadCloud,
  X,
} from 'lucide-react';
import type { FileCategory, SelectedFile } from '../types';
import { FILE_ACCEPT, categoryLabels, categoryShortLabels, formatBytes } from '../lib/files';
import { FileTypeIcon, categoryTone } from './FileTypeIcon';

interface DropZoneProps {
  side: 'old' | 'new';
  selected: SelectedFile | null;
  onChoose: (file: File) => void;
  onClear: () => void;
  disabled: boolean;
}

function DropZone({ side, selected, onChoose, onClear, disabled }: DropZoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const isOld = side === 'old';
  const title = isOld ? '原始版本' : '对比版本';
  const overline = isOld ? 'BEFORE' : 'AFTER';

  const openPicker = () => {
    if (!disabled) inputRef.current?.click();
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setDragging(false);
    if (disabled) return;
    const file = event.dataTransfer.files?.[0];
    if (file) onChoose(file);
  };

  return (
    <div
      className={[
        'dropzone',
        selected ? 'is-filled' : '',
        dragging ? 'is-dragging' : '',
        disabled ? 'is-disabled' : '',
      ].filter(Boolean).join(' ')}
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-label={`${title}：${selected ? selected.file.name : '点击选择或拖入文件'}`}
      data-side={side}
      onClick={openPicker}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          openPicker();
        }
      }}
      onDragOver={(event) => {
        event.preventDefault();
        if (!disabled) setDragging(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={handleDrop}
    >
      <input
        ref={inputRef}
        id={`file-input-${side}`}
        className="visually-hidden"
        type="file"
        accept={FILE_ACCEPT}
        tabIndex={-1}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) onChoose(file);
          event.target.value = '';
        }}
      />

      <div className="dz-topline">
        <span className="dz-side-label">{title}</span>
        <span className="dz-overline">{overline}</span>
      </div>

      {selected ? (
        <div className="dz-file">
          <div className={`file-tile ${categoryTone(selected.category)}`}>
            <FileTypeIcon category={selected.category} size={26} />
          </div>
          <div className="dz-file-copy">
            <div className="dz-file-name" title={selected.file.name}>{selected.file.name}</div>
            <div className="dz-file-meta">
              {categoryLabels[selected.category]} <span className="dot-sep" /> {formatBytes(selected.file.size)}
            </div>
            <div className="dz-file-hint">点击更换文件</div>
          </div>
          <button
            type="button"
            className="dz-remove"
            aria-label={`移除${title}文件`}
            title="移除"
            onClick={(event) => {
              event.stopPropagation();
              onClear();
            }}
          >
            <X size={15} />
          </button>
        </div>
      ) : (
        <div className="dz-empty">
          <div className="dz-upload-icon">
            <UploadCloud size={23} strokeWidth={1.7} />
          </div>
          <div className="dz-empty-copy">
            <div className="dz-empty-title">拖入文件，或点击选择</div>
            <div className="dz-empty-hint">DOCX · XLSX · PPTX · PAGES / NUMBERS / KEY · TXT</div>
          </div>
        </div>
      )}

      {dragging && (
        <div className="dz-drop-overlay">
          <FilePlus2 size={20} />
          松开即可放入
        </div>
      )}
    </div>
  );
}

interface StartScreenProps {
  oldFile: SelectedFile | null;
  newFile: SelectedFile | null;
  onChoose: (side: 'old' | 'new', file: File) => void;
  onClear: (side: 'old' | 'new') => void;
  onSwap: () => void;
  onCompare: () => void;
  busy: boolean;
  busyLabel: string;
  error: string | null;
  onDismissError: () => void;
  ready: boolean;
  mismatch: string | null;
}

export function StartScreen({
  oldFile,
  newFile,
  onChoose,
  onClear,
  onSwap,
  onCompare,
  busy,
  busyLabel,
  error,
  onDismissError,
  ready,
  mismatch,
}: StartScreenProps) {
  return (
    <main className="start-screen">
      <section className="hero">
        <div className="hero-copy">
          <div className="eyebrow">
            <span className="eyebrow-rule" />
            OFFICE & IWORK DOCUMENT DIFF
          </div>
          <h1>
            两份文件，
            <br />
            每一处改动<span className="hero-accent">都清楚。</span>
          </h1>
          <p className="hero-lead">
            把原始版本和修订版本放在一起，像翻书一样查看 Word、Excel、PowerPoint、iWork
            与文本文件的内容变化。不用安装插件，也不必把文件交给云端。
          </p>
          <div className="hero-formats" aria-label="支持的文件格式">
            <span className="format-badge"><i className="tone-dot tone-word" />Word</span>
            <span className="format-badge"><i className="tone-dot tone-excel" />Excel</span>
            <span className="format-badge"><i className="tone-dot tone-ppt" />PowerPoint</span>
            <span className="format-badge"><i className="tone-dot tone-pages" />Pages</span>
            <span className="format-badge"><i className="tone-dot tone-numbers" />Numbers</span>
            <span className="format-badge"><i className="tone-dot tone-keynote" />Keynote</span>
            <span className="format-badge"><i className="tone-dot tone-text" />TXT / MD</span>
          </div>
        </div>

        <div className="hero-art" aria-hidden="true">
          <div className="art-glow" />
          <div className="art-paper art-paper-old">
            <div className="art-paper-head">
              <span className="art-mini-dot art-mini-dot-red" />
              原始版本
            </div>
            <div className="art-paper-title">服务合作协议</div>
            <div className="art-line" style={{ width: '92%' }} />
            <div className="art-line" style={{ width: '74%' }} />
            <div className="art-line art-line-removed" style={{ width: '86%' }}>
              <span>付款周期：30 个工作日</span>
            </div>
            <div className="art-line" style={{ width: '62%' }} />
            <div className="art-line" style={{ width: '88%' }} />
            <div className="art-line" style={{ width: '45%' }} />
          </div>
          <div className="art-paper art-paper-new">
            <div className="art-paper-head">
              <span className="art-mini-dot art-mini-dot-green" />
              对比版本
            </div>
            <div className="art-paper-title">服务合作协议</div>
            <div className="art-line" style={{ width: '92%' }} />
            <div className="art-line" style={{ width: '74%' }} />
            <div className="art-line art-line-added" style={{ width: '90%' }}>
              <span>付款周期：20 个工作日</span>
            </div>
            <div className="art-line art-line-added-soft" style={{ width: '80%' }} />
            <div className="art-line" style={{ width: '88%' }} />
            <div className="art-line" style={{ width: '52%' }} />
          </div>
          <div className="art-chip">
            <span className="art-chip-dot" />
            2 处修改 · 1 处新增
          </div>
          <div className="art-cursor">
            <svg width="22" height="26" viewBox="0 0 22 26" fill="none">
              <path d="M2 2L9.4 23L12.4 14.2L21 11.4L2 2Z" fill="#FFFDF7" stroke="#214938" strokeWidth="1.7" strokeLinejoin="round" />
            </svg>
            <span>逐行对齐</span>
          </div>
        </div>
      </section>

      <section className={`compare-card ${busy ? 'is-busy' : ''}`} aria-busy={busy}>
        <div className="compare-card-top">
          <div className="compare-card-heading">
            <span className="step-badge">01</span>
            <span>放入需要对比的两份文件</span>
          </div>
          <span className="compare-card-hint">左右顺序：原始版本 → 对比版本</span>
        </div>

        {error && (
          <div className="error-banner" role="alert">
            <AlertCircle size={17} />
            <span>{error}</span>
            <button type="button" aria-label="关闭提示" onClick={onDismissError} className="error-close"><X size={15} /></button>
          </div>
        )}

        <div className="drop-pair">
          <DropZone side="old" selected={oldFile} onChoose={(file) => onChoose('old', file)} onClear={() => onClear('old')} disabled={busy} />
          <div className="swap-wrap">
            <button
              type="button"
              className="swap-button"
              onClick={onSwap}
              disabled={busy || (!oldFile && !newFile)}
              aria-label="交换左右两侧文件"
              title="交换左右两侧文件"
            >
              <ArrowLeftRight size={18} />
            </button>
          </div>
          <DropZone side="new" selected={newFile} onChoose={(file) => onChoose('new', file)} onClear={() => onClear('new')} disabled={busy} />
        </div>

        <div className="compare-card-footer">
          <div className="compare-card-left">
            <div className="supported-line">
              <span className="supported-label">支持格式</span>
              {(['word', 'excel', 'ppt', 'pages', 'numbers', 'keynote', 'text'] as FileCategory[]).map((category) => (
                <span key={category} className="supported-chip">
                  <i className={`tone-dot ${categoryTone(category)}`} />
                  {categoryShortLabels[category]}
                </span>
              ))}
            </div>
            {mismatch ? (
              <div className="inline-warning">
                <AlertCircle size={14} />
                {mismatch}
              </div>
            ) : (
              <div className="local-note">
                <ShieldCheck size={14} />
                所有解析均在当前设备完成，文件不会上传
              </div>
            )}
          </div>
          <div className="compare-card-right">
            {ready && !busy && (
              <span className="ready-cue">
                <span className="ready-dot" />
                文件已就绪
              </span>
            )}
            <button type="button" className="primary-button compare-button" onClick={onCompare} disabled={!ready || busy}>
              {busy ? <LoaderCircle size={18} className="spin" /> : null}
              {busy ? busyLabel || '正在逐行比对…' : '开始比对'}
              {!busy && <ArrowRight size={18} />}
            </button>
          </div>
        </div>
      </section>

      <section className="feature-row" aria-label="产品特点">
        <div className="feature-item">
          <span className="feature-icon"><ShieldCheck size={19} /></span>
          <div>
            <div className="feature-title">文件留在本机</div>
            <div className="feature-desc">离线解析文档，不上传服务器</div>
          </div>
        </div>
        <div className="feature-item">
          <span className="feature-icon"><ScanText size={19} /></span>
          <div>
            <div className="feature-title">对齐后再对比</div>
            <div className="feature-desc">按段落、单元格、幻灯片逐项高亮</div>
          </div>
        </div>
        <div className="feature-item">
          <span className="feature-icon"><Download size={19} /></span>
          <div>
            <div className="feature-title">一键导出报告</div>
            <div className="feature-desc">生成可分享、可打印的独立 HTML 报告</div>
          </div>
        </div>
      </section>
    </main>
  );
}
