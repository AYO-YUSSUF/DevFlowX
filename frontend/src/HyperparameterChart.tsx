import type { Run } from './contracts';

const W = 440;
const H = 230;
const PAD = { left: 44, right: 20, top: 16, bottom: 40 };
const GRID = [0, 0.25, 0.5, 0.75, 1];
const PREFERRED = ['learning_rate', 'C'];

function pickParameter(runs: Run[]): string | null {
  const counts: Record<string, number> = {};
  runs.forEach((run) => {
    Object.entries(run.parameters).forEach(([key, value]) => {
      if (typeof value === 'number' && value > 0) counts[key] = (counts[key] ?? 0) + 1;
    });
  });
  const preferred = PREFERRED.find((key) => key in counts);
  if (preferred) return preferred;
  const keys = Object.keys(counts).sort((a, b) => (counts[b] ?? 0) - (counts[a] ?? 0));
  return keys[0] ?? null;
}

export function HyperparameterChart({ runs }: { runs: Run[] }) {
  const key = pickParameter(runs);
  const points: { id: string; x: number; f1: number | undefined }[] = [];
  if (key !== null) {
    runs.forEach((run) => {
      const value = run.parameters[key];
      if (typeof value === 'number' && value > 0) {
        points.push({ id: run.id, x: value, f1: run.metrics['f1'] as number | undefined });
      }
    });
  }

  if (key === null || !points.length) {
    return (
      <p className="empty-state">
        No run has a numeric hyperparameter yet. Log a run with a setting such as learning_rate to see its effect on F1.
      </p>
    );
  }

  const label = key.replace(/_/g, ' ');
  const logs = points.map((p) => Math.log10(p.x));
  const lo = Math.min(...logs) - 0.2;
  const hi = Math.max(...logs) + 0.2;
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const px = (value: number) => PAD.left + ((Math.log10(value) - lo) / (hi - lo)) * plotW;
  const py = (f1: number) => PAD.top + (1 - f1) * plotH;
  const ticks = Array.from(new Set(points.map((p) => p.x))).sort((a, b) => a - b);

  return (
    <div className="hp-chart-wrap">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`F1 score for each run by ${label}`} className="hp-chart">
        {GRID.map((g) => (
          <g key={g}>
            <line x1={PAD.left} x2={W - PAD.right} y1={py(g)} y2={py(g)} stroke="currentColor" strokeOpacity="0.12" />
            <text x={PAD.left - 8} y={py(g) + 4} textAnchor="end" fontSize="10" fill="currentColor" fillOpacity="0.6">
              {g.toFixed(2)}
            </text>
          </g>
        ))}
        {ticks.map((tick) => (
          <text key={tick} x={px(tick)} y={H - PAD.bottom + 16} textAnchor="middle" fontSize="10" fill="currentColor" fillOpacity="0.6">
            {tick}
          </text>
        ))}
        <text x={PAD.left + plotW / 2} y={H - 6} textAnchor="middle" fontSize="10" fill="currentColor" fillOpacity="0.6">
          {label} (log scale)
        </text>
        {points.map((p) => {
          const cx = px(p.x);
          if (p.f1 === undefined) {
            const cy = py(0);
            return (
              <g key={p.id}>
                <title>{`Run failed at ${label} ${p.x}`}</title>
                <path
                  d={`M${cx - 5} ${cy - 5} L${cx + 5} ${cy + 5} M${cx + 5} ${cy - 5} L${cx - 5} ${cy + 5}`}
                  stroke="#ef6b6b"
                  strokeWidth="2"
                />
              </g>
            );
          }
          return (
            <g key={p.id}>
              <title>{`${label} ${p.x}: F1 ${p.f1.toFixed(2)}`}</title>
              <circle cx={cx} cy={py(p.f1)} r="5" fill="#b6f26b" />
              <text x={cx} y={py(p.f1) - 10} textAnchor="middle" fontSize="10" fill="currentColor">
                {p.f1.toFixed(2)}
              </text>
            </g>
          );
        })}
      </svg>
      <p className="hp-legend">● scored run &nbsp; ✕ failed run (no F1)</p>
    </div>
  );
}