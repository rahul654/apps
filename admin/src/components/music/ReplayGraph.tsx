const W = 1000;
const H = 80;

/** YouTube's "Most replayed" curve with the clips shaded (rank 1 darker). */
export function ReplayGraph({ heatmap, duration, clips }: { heatmap: readonly number[]; duration: number; clips: readonly { start: number; end: number }[] }) {
  const n = heatmap.length;
  if (n === 0 || duration <= 0) return null;
  const pts = heatmap.map((v, i) => `${(n === 1 ? W / 2 : (i / (n - 1)) * W).toFixed(1)},${(H - Math.min(1, Math.max(0, v)) * (H - 4)).toFixed(1)}`);
  return (
    <svg className="graph" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="Replay graph with the clips shaded">
      {clips.map((c, i) => (
        <rect key={i} className={i === 0 ? 'graph-seg top' : 'graph-seg'} x={(c.start / duration) * W} y={0} width={(Math.max(0, c.end - c.start) / duration) * W} height={H} />
      ))}
      <path className="graph-area" d={`M0,${H}L${pts.join('L')}L${W},${H}Z`} />
      <path className="graph-line" d={`M${pts.join('L')}`} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
