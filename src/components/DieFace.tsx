const PIP_LAYOUT: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

interface DieFaceProps {
  value: number | null;
  rolling?: boolean;
  highlight?: 'win' | 'loss' | 'neutral';
  size?: 'sm' | 'md';
}

export function DieFace({
  value,
  rolling,
  highlight = 'neutral',
  size = 'md',
}: DieFaceProps) {
  const boxSize = size === 'sm' ? 'h-16 w-16 p-2' : 'h-20 w-20 p-2.5';
  const pipSize = size === 'sm' ? 'h-2.5 w-2.5' : 'h-3 w-3';

  if (value === null) {
    return (
      <div
        className={`flex ${boxSize} items-center justify-center rounded-2xl border-2 border-dashed border-white/20 bg-black/30 text-lg font-extrabold text-emerald-200/40`}
      >
        ?
      </div>
    );
  }

  const pips = PIP_LAYOUT[value] ?? [];
  const ringStyle =
    highlight === 'win'
      ? 'border-amber-400 bg-amber-50 text-emerald-950 shadow-lg shadow-amber-500/25'
      : highlight === 'loss'
        ? 'border-rose-400/60 bg-slate-100 text-slate-900'
        : 'border-amber-300/70 bg-white text-emerald-950 shadow-md';

  return (
    <div
      className={`grid ${boxSize} grid-cols-3 grid-rows-3 gap-1.5 rounded-2xl border-2 transition-transform duration-150 ${ringStyle} ${
        rolling ? 'scale-105 animate-pulse' : ''
      }`}
      aria-label={`Die showing ${value}`}
    >
      {Array.from({ length: 9 }, (_, idx) => (
        <span key={idx} className="flex items-center justify-center">
          {pips.includes(idx) && (
            <span className={`${pipSize} rounded-full bg-current`} />
          )}
        </span>
      ))}
    </div>
  );
}
