import { useEffect, useState } from 'react';

const COLORS = ['#16a34a', '#f59e0b', '#ec4899', '#3b82f6', '#a855f7'];
const PIECES = 36;

/** True when the system or the Deskercise setting asks for reduced motion. */
function prefersReducedMotion(): boolean {
  return (
    document.documentElement.classList.contains('reduce-motion') ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * A short burst of confetti for a goal or a level-up. With reduced motion, nothing moves: the
 * celebration stays in the words on screen.
 */
export function Confetti() {
  const [pieces] = useState(() =>
    prefersReducedMotion()
      ? []
      : Array.from({ length: PIECES }, (_, index) => ({
          id: index,
          left: Math.random() * 100,
          delay: Math.random() * 0.4,
          duration: 1.6 + Math.random() * 1.2,
          color: COLORS[index % COLORS.length],
          rotate: Math.random() * 360,
        })),
  );
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const timer = window.setTimeout(() => setVisible(false), 3200);
    return () => window.clearTimeout(timer);
  }, []);
  if (!visible || pieces.length === 0) {
    return null;
  }
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 overflow-hidden">
      {pieces.map((piece) => (
        <span
          key={piece.id}
          className="absolute top-0 block h-2.5 w-1.5 animate-[confetti-fall_var(--duration)_ease-in_var(--delay)_forwards] rounded-[1px] opacity-0"
          style={
            {
              left: `${piece.left}%`,
              backgroundColor: piece.color,
              transform: `rotate(${piece.rotate}deg)`,
              '--duration': `${piece.duration}s`,
              '--delay': `${piece.delay}s`,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}
