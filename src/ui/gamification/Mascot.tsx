import { useTranslation } from 'react-i18next';
import type { MascotMood, MascotStage } from '@/core/gamification/mascot';
import { cn } from '@/ui/lib/cn';

interface Leaf {
  x: number;
  y: number;
  side: -1 | 1;
  size: number;
}

/** How tall the stem is and how many leaves and flowers each stage has. */
const SHAPES: Record<MascotStage, { stem: number; leaves: number; flowers: number; bush: boolean }> = {
  seed: { stem: 0, leaves: 0, flowers: 0, bush: false },
  sprout: { stem: 8, leaves: 2, flowers: 0, bush: false },
  seedling: { stem: 14, leaves: 4, flowers: 0, bush: false },
  young: { stem: 20, leaves: 6, flowers: 0, bush: false },
  bushy: { stem: 18, leaves: 6, flowers: 0, bush: true },
  blooming: { stem: 20, leaves: 6, flowers: 3, bush: true },
  grand: { stem: 22, leaves: 8, flowers: 5, bush: true },
};

const SOIL_Y = 40;

function leavesFor(stage: MascotStage): Leaf[] {
  const { stem, leaves } = SHAPES[stage];
  return Array.from({ length: leaves }, (_, index) => ({
    x: 32,
    y: SOIL_Y - 4 - (index * (stem - 4)) / Math.max(1, leaves - 1),
    side: index % 2 === 0 ? -1 : 1,
    size: 5 + (leaves - index) * 0.4,
  }));
}

/**
 * Sprout, the desk plant: it grows with the level and shows today's mood. Never sad: at worst
 * sleepy. Gentle sway, off with reduced motion (globals.css).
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
  const shape = SHAPES[stage];
  // Leaves point up when radiant, relax when sleepy.
  const tilt = mood === 'radiant' ? 25 : mood === 'sleepy' ? 65 : 45;
  const stemTop = SOIL_Y - shape.stem;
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
      <g className="origin-[32px_40px] motion-safe:animate-[sway_5s_ease-in-out_infinite]">
        {shape.stem > 0 && (
          <path
            d={`M32 ${SOIL_Y} Q ${shape.stem > 12 ? 30 : 32} ${SOIL_Y - shape.stem / 2} 32 ${stemTop}`}
            className="fill-none stroke-green-700 dark:stroke-green-500"
            strokeWidth="2"
            strokeLinecap="round"
          />
        )}
        {shape.bush && (
          <ellipse cx="32" cy={stemTop + 2} rx="13" ry="9" className="fill-green-600 dark:fill-green-500" />
        )}
        {leavesFor(stage).map((leaf) => (
          <ellipse
            key={`${leaf.y}-${leaf.side}`}
            cx={leaf.x + leaf.side * leaf.size * 0.8}
            cy={leaf.y}
            rx={leaf.size}
            ry={leaf.size * 0.45}
            transform={`rotate(${leaf.side * -tilt} ${leaf.x} ${leaf.y})`}
            className="fill-green-500 dark:fill-green-400"
          />
        ))}
        {stage === 'seed' && (
          <>
            <ellipse cx="32" cy={SOIL_Y - 4} rx="3.2" ry="2.2" className="fill-amber-700" />
            <path
              d={`M32 ${SOIL_Y - 6} q1.5 -3 4 -3`}
              className="fill-none stroke-green-600"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </>
        )}
        {Array.from({ length: shape.flowers }, (_, index) => {
          const angle = (index / shape.flowers) * Math.PI * 2;
          return (
            <circle
              // biome-ignore lint/suspicious/noArrayIndexKey: flowers are fixed decorations.
              key={index}
              cx={32 + Math.cos(angle) * 9}
              cy={stemTop + 2 + Math.sin(angle) * 5}
              r="2.4"
              className="fill-pink-400 stroke-yellow-300"
              strokeWidth="1"
            />
          );
        })}
      </g>
      {/* Pot with a face. */}
      <path d="M17 40 H47 L43 60 H21 Z" className="fill-orange-700 dark:fill-orange-600" />
      <rect x="15" y="38" width="34" height="5" rx="1.5" className="fill-orange-800 dark:fill-orange-700" />
      {mood === 'sleepy' ? (
        <g className="fill-none stroke-orange-950" strokeWidth="1.3" strokeLinecap="round">
          <path d="M24.5 49 q2 1.6 4 0" />
          <path d="M35.5 49 q2 1.6 4 0" />
        </g>
      ) : (
        <g className="fill-orange-950">
          <circle cx="26.5" cy="49" r="1.6" />
          <circle cx="37.5" cy="49" r="1.6" />
        </g>
      )}
      <path
        d={mood === 'radiant' ? 'M27 53 q5 4.5 10 0' : mood === 'sleepy' ? 'M30 54 h4' : 'M28 53.5 q4 3 8 0'}
        className="fill-none stroke-orange-950"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
      {mood === 'sleepy' && (
        <text x="48" y="30" className="fill-muted-foreground font-semibold" fontSize="7">
          z z
        </text>
      )}
      {mood === 'radiant' && (
        <g className="fill-amber-400">
          <path d="M12 22 l1.2 2.8 2.8 1.2 -2.8 1.2 -1.2 2.8 -1.2 -2.8 -2.8 -1.2 2.8 -1.2 z" />
          <path d="M52 14 l1 2.2 2.2 1 -2.2 1 -1 2.2 -1 -2.2 -2.2 -1 2.2 -1 z" />
        </g>
      )}
    </svg>
  );
}
