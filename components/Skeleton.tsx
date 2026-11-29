/** Grey placeholder shapes in the layout of the page that is loading (instead of the word "Loading…"). */
export function PageSkeleton({ kind = "list" }: { kind?: "list" | "dashboard" | "detail" | "portal" }) {
  const bar = (w: string | number, h = 12, extra?: React.CSSProperties) => <span className="sk" style={{ width: w, height: h, ...extra }} />;
  return (
    <div className="sk-page" aria-busy="true" aria-label="Loading">
      <div className="sk-head">
        <div>{bar(220, 22)}{bar(320, 12, { marginTop: 10 })}</div>
        {bar(130, 36, { borderRadius: 8 })}
      </div>
      {(kind === "dashboard" || kind === "detail" || kind === "portal") && (
        <div className="sk-cards">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="sk-card">{bar("45%", 11)}{bar("70%", 24, { marginTop: 12 })}{bar("55%", 10, { marginTop: 12 })}</div>
          ))}
        </div>
      )}
      {kind === "dashboard" ? (
        <div className="sk-grid">
          <div className="sk-card tall">{bar("30%", 13)}<div className="sk-bars">{[52, 70, 40, 85, 60, 95, 75, 66].map((h, i) => <span key={i} className="sk" style={{ height: `${h}%` }} />)}</div></div>
          <div className="sk-card tall">{bar("40%", 13)}<span className="sk sk-ring" /></div>
        </div>
      ) : (
        <div className="sk-table">
          <div className="sk-tools">{bar(260, 34, { borderRadius: 8 })}{bar(110, 34, { borderRadius: 8 })}{bar(96, 34, { borderRadius: 8 })}</div>
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="sk-row">
              {bar(16, 16, { borderRadius: 4 })}
              <span className="sk-col">{bar(`${60 + ((i * 17) % 30)}%`, 12)}{bar(`${35 + ((i * 11) % 25)}%`, 10, { marginTop: 7 })}</span>
              {bar("14%", 12)}{bar("10%", 12)}{bar("12%", 12)}{bar(64, 20, { borderRadius: 10 })}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
