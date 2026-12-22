export function KpiGridSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="fp-kpi-grid" aria-busy="true" aria-label="Loading metrics">
      {Array.from({ length: count }).map((_, index) => (
        <div key={index} className="fp-card">
          <div className="fp-skeleton" style={{ height: 14, width: "55%", marginBottom: 12 }} />
          <div className="fp-skeleton" style={{ height: 28, width: "38%", marginBottom: 10 }} />
          <div className="fp-skeleton" style={{ height: 12, width: "70%" }} />
        </div>
      ))}
    </div>
  );
}

export function TableSkeleton({ rows = 6, columns = 5 }: { rows?: number; columns?: number }) {
  return (
    <div className="fp-table-shell" aria-busy="true" aria-label="Loading table rows">
      <div className="fp-table-toolbar">
        <div className="fp-skeleton" style={{ height: 32, width: 220 }} />
        <div className="fp-skeleton" style={{ height: 32, width: 120 }} />
      </div>
      <div style={{ padding: "16px 20px", display: "grid", gap: 12 }}>
        {Array.from({ length: rows }).map((_, rowIdx) => (
          <div
            key={rowIdx}
            style={{
              display: "grid",
              gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
              gap: 12,
            }}
          >
            {Array.from({ length: columns }).map((__, colIdx) => (
              <div key={colIdx} className="fp-skeleton" style={{ height: 18, width: "100%" }} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function ChartSkeleton({ height = 240 }: { height?: number }) {
  return (
    <div className="fp-card" aria-busy="true" aria-label="Loading chart">
      <div className="fp-skeleton" style={{ height: 16, width: "42%", marginBottom: 6 }} />
      <div className="fp-skeleton" style={{ height: 12, width: "62%", marginBottom: 18 }} />
      <div className="fp-skeleton" style={{ height, width: "100%" }} />
    </div>
  );
}
