import { Fragment, useMemo } from 'react';
import { diffText, sideSegments } from '../lib/diff';

interface DiffTextProps {
  oldText: string;
  newText: string;
  side: 'old' | 'new';
  className?: string;
}

export function DiffText({ oldText, newText, side, className }: DiffTextProps) {
  const segments = useMemo(() => sideSegments(diffText(oldText, newText), side), [oldText, newText, side]);
  return (
    <span className={className}>
      {segments.map((segment, index) => {
        if (segment.kind === 'equal') return <Fragment key={index}>{segment.value}</Fragment>;
        if (segment.kind === 'removed') {
          return <del key={index} className="token token-removed">{segment.value}</del>;
        }
        return <ins key={index} className="token token-added">{segment.value}</ins>;
      })}
    </span>
  );
}
