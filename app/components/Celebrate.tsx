/**
 * A one-shot confetti burst for meaningful milestones (a request sent,
 * a profile completed). Pure CSS: it plays once on mount, is hidden from
 * assistive technology, and is switched off under prefers-reduced-motion.
 * The accompanying text always states the outcome on its own.
 */
const COLORS = ["var(--red)", "var(--marigold)", "var(--coral)", "var(--tone-teal)", "var(--tone-violet)"];

export default function Celebrate({ x = "24px", y = "50%", pieces = 14 }: { x?: string; y?: string; pieces?: number }) {
  return (
    <span className="celebrate-burst" aria-hidden="true" style={{ ["--burst-x" as string]: x, ["--burst-y" as string]: y }}>
      {Array.from({ length: pieces }, (_, i) => {
        const angle = (i / pieces) * Math.PI * 2 + (i % 2 ? 0.2 : -0.1);
        const dist = 46 + ((i * 37) % 40);
        return (
          <i
            key={i}
            style={{
              ["--dx" as string]: `${Math.round(Math.cos(angle) * dist)}px`,
              ["--dy" as string]: `${Math.round(Math.sin(angle) * dist - 10)}px`,
              ["--r" as string]: `${(i * 67) % 360}deg`,
              ["--c" as string]: COLORS[i % COLORS.length],
              animationDelay: `${(i % 4) * 25}ms`,
            }}
          />
        );
      })}
    </span>
  );
}

/** The tick at the top of a success screen, with a burst behind it. */
export function SuccessMark() {
  return (
    <div className="form-success-icon celebrate" aria-hidden="true">
      <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
        <path className="draw-check" d="M5 12.5l4.5 4.5L19 7.5" />
      </svg>
      <Celebrate x="50%" y="50%" pieces={18} />
    </div>
  );
}
