/** Original axonometric elevations, shared by the sign-in panel and lead summary. */
function Tower({ x, y, scale }: { x: number; y: number; scale: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`} stroke="#d9c296" strokeWidth=".9">
      <path d="M-140 540V56L0 0L96 39V540" fill="#22426b" />
      <path d="M0 540V0L96 39V540" fill="#142b49" />
      <path d="M-124 530V75L-12 30V530" fill="#1a3557" />
      <path d="M12 530V27L84 56V530" fill="#2b4e7c" />
      {Array.from({ length: 9 }, (_, i) => (
        <path key={i} d={`M${-124 + i * 14} ${75 - i * 5.6}V540 M${12 + i * 9} ${27 + i * 3.6}V540`} opacity=".55" />
      ))}
      {Array.from({ length: 16 }, (_, i) => (
        <g key={i} transform={`translate(0 ${i * 32})`}>
          <path d="M-140 70L0 14L96 53v6L0 20L-140 76Z" fill="#c5a46d" />
          <path d="M-140 56L0 0L96 39" fill="none" />
          <path d="M-140 56v14M0 0v14M96 39v14" />
        </g>
      ))}
    </g>
  );
}

export function Architecture({ className }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 640 430" className={className} fill="none">
      <circle cx="258" cy="184" r="129" fill="#e8cf97" />
      <path d="M0 300L640 44M0 94L640 354M427 0V430M128 0V430M0 138H640M0 250H640" stroke="#d9c296" opacity=".35" strokeDasharray="5 5" />
      <Tower x={76} y={215} scale={0.88} />
      <Tower x={427} y={34} scale={1.34} />
      <Tower x={228} y={170} scale={1.15} />
      <Tower x={612} y={202} scale={1.38} />
      <Tower x={38} y={325} scale={1.6} />
    </svg>
  );
}

export function BrandMark() {
  return (
    <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" className="size-7" aria-hidden>
      <path d="M4 27V10L16 4v23M10 27V14l6-3M22 27V9l6 3v15" />
    </svg>
  );
}

/** A thin line drawing of a skyline, for quiet section backgrounds. Takes the current text colour. */
export function Skyline({ className }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 320 60" preserveAspectRatio="xMidYMax meet" className={className} fill="none" stroke="currentColor" strokeWidth="1" strokeLinejoin="round">
      <path d="M0 59.5H320" />
      <path d="M14 59V34h18v25M40 59V20l12-6 12 6v39M72 59V28h14v31M94 59V8h20v51M104 8V2M122 59V24l10-8 10 8v35M150 59V36h22v23M180 59V14h16v45M204 59V30h12v29M224 59V18l14-8 14 8v41M260 59V26h18v33M286 59V38h20v21" />
      <path d="M98 14h12M98 22h12M98 30h12M98 38h12M98 46h12M184 20h8M184 28h8M184 36h8M184 44h8M44 28h16M44 36h16M44 44h16M228 26h20M228 34h20M228 42h20" opacity=".55" />
    </svg>
  );
}
