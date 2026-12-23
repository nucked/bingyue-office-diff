import type { FileCategory } from '../types';
import { FileTypeIcon } from './FileTypeIcon';

interface PaneHeaderProps {
  fileNameA: string;
  fileNameB: string;
  category: FileCategory;
  leftHint?: string;
  rightHint?: string;
}

export function PaneHeader({ fileNameA, fileNameB, category, leftHint = '原始版本', rightHint = '对比版本' }: PaneHeaderProps) {
  return (
    <div className="doc-pane-header">
      <div className="doc-pane-header-inner">
        <div className="doc-pane-gutter-head" />
        <div className="pane-head pane-head-old">
          <span className="pane-side-tag">{leftHint}</span>
          <span className="pane-file">
            <span className={`pane-file-icon tone-${category}`}>
              <FileTypeIcon category={category} size={15} />
            </span>
            <span className="pane-file-name" title={fileNameA}>{fileNameA}</span>
          </span>
        </div>
        <div className="pane-head pane-head-new">
          <span className="pane-side-tag">{rightHint}</span>
          <span className="pane-file">
            <span className={`pane-file-icon tone-${category}`}>
              <FileTypeIcon category={category} size={15} />
            </span>
            <span className="pane-file-name" title={fileNameB}>{fileNameB}</span>
          </span>
        </div>
      </div>
    </div>
  );
}
