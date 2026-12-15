import { createElement, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { MascotMood, MascotStage } from '@/core/gamification/mascot';
import { mascotTree, type SvgNode } from '@/core/mascot/svg-tree';
import { cn } from '@/ui/lib/cn';

/** React attribute names for the SVG attributes the tree uses. */
const REACT_NAMES: Record<string, string> = {
  'stroke-width': 'strokeWidth',
  'stroke-linecap': 'strokeLinecap',
  'font-size': 'fontSize',
  'font-weight': 'fontWeight',
  'font-family': 'fontFamily',
};

function render(node: SvgNode, key?: number): ReactNode {
  const props: Record<string, unknown> = { key };
  for (const [name, value] of Object.entries(node.attrs)) {
    props[REACT_NAMES[name] ?? name] = value;
  }
  // The plant sways (off with reduced motion, globals.css).
  if (node.attrs['data-part'] === 'plant') {
    props.className = 'origin-[32px_40px] motion-safe:animate-[sway_5s_ease-in-out_infinite]';
  }
  return createElement(node.tag, props, node.text ?? node.children?.map((child, index) => render(child, index)));
}

/**
 * Sprout, the desk plant: it grows with the level and shows today's mood. Never sad: at worst
 * sleepy. The same tree is drawn on share cards (core/mascot/svg-tree.ts).
 */
export function Mascot({
  stage,
  mood,
  size = 72,
  className,
}: {
  stage: MascotStage;
  mood: MascotMood;
  size?: number;
  className?: string;
}) {
  const { t } = useTranslation();
  const { children = [] } = mascotTree(stage, mood);
  return (
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      role="img"
      aria-label={t('gamification.mascot', {
        stage: t(`gamification.stages.${stage}`),
        mood: t(`gamification.moods.${mood}`),
      })}
      className={cn('shrink-0', className)}
      data-stage={stage}
      data-mood={mood}
    >
      {children.map((child, index) => render(child, index))}
    </svg>
  );
}
