/**
 * The company logo with two arcs turning around it (lime green and black, like the logo's swoosh).
 * Used while the app starts and anywhere a short wait needs something calm to look at.
 */
export function LogoLoader({ size = 104, label }: { size?: number; label?: string }) {
  return (
    <div className="ll" style={{ width: size, height: size }} role="status" aria-label={label ?? "Loading"}>
      <svg viewBox="0 0 100 100" className="ll-ring" aria-hidden>
        <circle cx="50" cy="50" r="46" className="ll-track" />
        <circle cx="50" cy="50" r="46" className="ll-arc ll-green" pathLength="100" />
        <circle cx="50" cy="50" r="46" className="ll-arc ll-dark" pathLength="100" />
      </svg>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/mining360-mark.png" alt="" className="ll-logo" />
    </div>
  );
}

/** First screen while we check who is logged in. */
export function BootScreen() {
  return (
    <div className="boot" aria-busy="true">
      <LogoLoader />
      <span className="boot-text">Loading Biz Sales 360…</span>
    </div>
  );
}
