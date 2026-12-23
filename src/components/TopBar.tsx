import { ShieldCheck } from 'lucide-react';
import { BrandMark } from './BrandMark';

interface TopBarProps {
  onHome: () => void;
  hasResult: boolean;
}

export function TopBar({ onHome, hasResult }: TopBarProps) {
  return (
    <header className="topbar">
      <button type="button" className="brand" onClick={onHome} aria-label="并阅 · 返回文件选择">
        <BrandMark />
        <span className="brand-copy">
          <span className="brand-name">并阅</span>
          <span className="brand-tag">OFFICE + IWORK</span>
        </span>
      </button>

      <div className="topbar-right">
        {hasResult && <span className="topbar-context">Office / iWork 文件对比工作台</span>}
        <span className="privacy-pill" title="所有文件仅在当前设备中解析，不会通过网络上传">
          <ShieldCheck size={14} strokeWidth={2} />
          本地处理 · 文件不上传
        </span>
      </div>
    </header>
  );
}
