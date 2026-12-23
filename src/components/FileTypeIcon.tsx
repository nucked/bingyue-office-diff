import { FileSpreadsheet, FileText, FileType, Presentation } from 'lucide-react';
import type { FileCategory } from '../types';

export function FileTypeIcon({ category, size = 22, strokeWidth = 1.8 }: { category: FileCategory; size?: number; strokeWidth?: number }) {
  if (category === 'word') return <FileText size={size} strokeWidth={strokeWidth} />;
  if (category === 'excel') return <FileSpreadsheet size={size} strokeWidth={strokeWidth} />;
  if (category === 'ppt') return <Presentation size={size} strokeWidth={strokeWidth} />;
  if (category === 'pages') return <FileText size={size} strokeWidth={strokeWidth} />;
  if (category === 'numbers') return <FileSpreadsheet size={size} strokeWidth={strokeWidth} />;
  if (category === 'keynote') return <Presentation size={size} strokeWidth={strokeWidth} />;
  return <FileType size={size} strokeWidth={strokeWidth} />;
}

export function categoryTone(category: FileCategory): string {
  return `tone-${category}`;
}
