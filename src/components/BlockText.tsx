import type { Block, ChangeKind } from '../types';
import { DiffText } from './DiffText';

interface BlockTextProps {
  block: Block;
  counterpart?: Block;
  side: 'old' | 'new';
  kind: ChangeKind;
  context?: 'doc' | 'slide';
}

/**
 * Renders a heading, paragraph or list item. For paired changes, tokens that
 * differ are wrapped in <del>/<ins>; unpaired blocks are highlighted as a whole.
 */
export function BlockText({ block, counterpart, side, kind, context = 'doc' }: BlockTextProps) {
  if (block.type === 'table') return null;

  let content: React.ReactNode;
  if (kind === 'equal') {
    content = block.text;
  } else if (counterpart && kind === 'modified') {
    content = (
      <DiffText
        oldText={side === 'old' ? block.text : counterpart.text}
        newText={side === 'new' ? block.text : counterpart.text}
        side={side}
      />
    );
  } else if (kind === 'removed' && side === 'old') {
    content = (
      <DiffText oldText={block.text} newText="" side="old" />
    );
  } else if (kind === 'added' && side === 'new') {
    content = (
      <DiffText oldText="" newText={block.text} side="new" />
    );
  } else {
    content = null;
  }

  const level = Math.max(0, Math.min(8, block.level ?? 0));
  const isList = block.type === 'list';

  return (
    <div
      className={[
        'text-block',
        `block-${block.type}`,
        `block-side-${side}`,
        `block-kind-${kind}`,
        context === 'slide' ? 'block-in-slide' : '',
      ].filter(Boolean).join(' ')}
      data-level={block.type === 'heading' ? Math.min(6, Math.max(1, level)) : level}
      style={isList ? { paddingLeft: level * 20 } : undefined}
    >
      {isList && <span className="block-bullet" aria-hidden="true">{level % 2 === 0 ? '•' : '–'}</span>}
      <span className="block-text-content">{content}</span>
    </div>
  );
}
