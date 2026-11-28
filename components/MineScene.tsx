/**
 * A small looping open-pit mine: an excavator digs, a dump truck drives past, a conveyor carries ore
 * up the benches. Flat shapes, animated with CSS (see .mine-* in globals.css). Decorative only.
 * Colours, sun/moon and lights follow the time of day set on the parent (data-time="morning" etc.).
 */
export default function MineScene() {
  return (
    <svg className="mine" viewBox="0 0 640 400" preserveAspectRatio="xMidYMax slice" role="img" aria-label="Excavator, dump truck and conveyor at an open-pit mine">
      {/* sky: stars and moon at night, sun by day (positions per time of day in CSS) */}
      <g className="mine-stars">
        {[[60, 40], [150, 90], [230, 30], [300, 76], [380, 24], [460, 58], [560, 30], [610, 96], [110, 140], [350, 120]].map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r={i % 3 === 0 ? 2.2 : 1.6} style={{ animationDelay: `${(i * 0.7) % 3}s` }} />
        ))}
      </g>
      <g className="mine-sun">
        <circle r="26" />
      </g>
      <g className="mine-moon">
        <circle r="20" className="disc" />
        <circle r="20" cx="9" cy="-6" className="cut" />
      </g>

      {/* clouds */}
      <g className="mine-cloud c1">
        <rect x="60" y="48" width="92" height="22" rx="11" />
        <rect x="84" y="36" width="44" height="22" rx="11" />
      </g>
      <g className="mine-cloud c2">
        <rect x="420" y="70" width="70" height="18" rx="9" />
        <rect x="438" y="60" width="34" height="18" rx="9" />
      </g>

      {/* pit benches, back to front */}
      <polygon className="mine-bench b1" points="0,212 92,212 92,184 204,184 204,156 336,156 336,128 640,128 640,400 0,400" />
      <polygon className="mine-bench b2" points="0,262 146,262 146,238 286,238 286,214 424,214 424,190 640,190 640,400 0,400" />
      {/* bench edges */}
      <path className="mine-edge" d="M0 212H92V184H204V156H336V128H640" />
      <path className="mine-edge" d="M0 262H146V238H286V214H424V190H640" />

      {/* conveyor up to the stockpile */}
      <g className="mine-conveyor">
        <line className="leg" x1="430" y1="296" x2="430" y2="262" />
        <line className="leg" x1="510" y1="296" x2="510" y2="226" />
        <line className="belt" x1="392" y1="282" x2="604" y2="186" />
        <line className="ore" x1="392" y1="276" x2="604" y2="180" />
        <circle className="drum" cx="392" cy="282" r="7" />
        <circle className="drum" cx="604" cy="186" r="7" />
      </g>
      <polygon className="mine-pile" points="584,190 612,150 640,190" />

      {/* ground */}
      <rect className="mine-ground" x="0" y="300" width="640" height="100" />
      <line className="mine-edge" x1="0" y1="300" x2="640" y2="300" />
      <g className="mine-strata">
        <line x1="40" y1="330" x2="130" y2="330" />
        <line x1="250" y1="346" x2="380" y2="346" />
        <line x1="470" y1="326" x2="560" y2="326" />
        <line x1="150" y1="372" x2="230" y2="372" />
        <line x1="420" y1="370" x2="520" y2="370" />
      </g>

      {/* dirt pile the excavator digs into */}
      <polygon className="mine-dirt" points="0,300 0,280 26,272 58,286 82,300" />

      {/* dump truck, drives across on a loop */}
      <g className="mine-truck">
        <g className="mine-truck-body">
          <polygon className="bed" points="0,248 78,248 72,282 6,282" />
          <polygon className="load" points="8,250 22,234 44,230 64,238 72,250" />
          <rect className="chassis" x="0" y="280" width="112" height="8" rx="2" />
          <rect className="cab" x="80" y="254" width="30" height="28" rx="3" />
          <rect className="glass" x="88" y="259" width="16" height="12" rx="1" />
          <rect className="lamp" x="108" y="272" width="4" height="5" rx="1" />
          <polygon className="beam" points="112,272 170,262 170,292 112,278" />
        </g>
        <g className="mine-wheel" style={{ transformOrigin: "24px 290px" }}>
          <circle cx="24" cy="290" r="11" />
          <line x1="24" y1="282" x2="24" y2="298" />
        </g>
        <g className="mine-wheel" style={{ transformOrigin: "92px 290px" }}>
          <circle cx="92" cy="290" r="11" />
          <line x1="92" y1="282" x2="92" y2="298" />
        </g>
      </g>

      {/* excavator */}
      <g className="mine-excavator">
        <rect className="track" x="96" y="282" width="122" height="18" rx="9" />
        <circle className="roller" cx="108" cy="291" r="5" />
        <circle className="roller" cx="157" cy="291" r="5" />
        <circle className="roller" cx="206" cy="291" r="5" />
        <rect className="body" x="110" y="246" width="92" height="38" rx="4" />
        <rect className="dark" x="198" y="252" width="12" height="26" rx="2" />
        <rect className="body" x="112" y="220" width="38" height="30" rx="3" />
        <rect className="glass" x="117" y="226" width="26" height="16" rx="1" />
        {/* arm: boom swings, stick and bucket follow */}
        <g className="mine-arm">
          <line className="boom" x1="128" y1="252" x2="70" y2="188" />
          <g className="mine-stick">
            <line className="stick" x1="70" y1="188" x2="44" y2="256" />
            <g className="mine-bucket">
              <polygon className="bucket" points="32,252 56,254 52,276 30,272" />
              <line className="teeth" x1="30" y1="274" x2="50" y2="278" />
            </g>
          </g>
          <circle className="pin" cx="128" cy="252" r="5" />
          <circle className="pin" cx="70" cy="188" r="4" />
        </g>
      </g>

      {/* dust when the bucket bites */}
      <g className="mine-dust">
        <circle cx="30" cy="282" r="9" />
        <circle cx="48" cy="288" r="7" />
        <circle cx="16" cy="290" r="6" />
      </g>
    </svg>
  );
}
