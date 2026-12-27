// The Twiggy mark: a bowl with three curls of steam that keep rising.
export function Logo({ size = 44, wordmark = true }: { size?: number; wordmark?: boolean }) {
  return (
    <span className="tg-logo">
      <svg viewBox="0 0 64 56" width={size} height={size * 0.875} aria-hidden="true">
        <g className="tg-steam">
          <path d="M22 20c-4-4 3-6-1-11" /><path d="M32 18c-4-5 3-7-1-13" /><path d="M42 20c-4-4 3-6-1-11" />
        </g>
        <path d="M6 26h52c0 14-10 24-26 24S6 40 6 26z" fill="#d6452d" stroke="#241c17" strokeWidth="3" strokeLinejoin="round" />
        <path d="M13 31c2 7 8 12 19 12" stroke="#f6efe3" strokeWidth="2.6" strokeLinecap="round" fill="none" opacity=".8" />
        <path d="M4 26h56" stroke="#241c17" strokeWidth="3" strokeLinecap="round" />
        <circle cx="46" cy="22" r="2.2" fill="#f2a93b" /><circle cx="38" cy="23" r="1.8" fill="#4f7d3a" />
      </svg>
      {wordmark && <span className="tg-wordmark">twiggy<em>genie</em></span>}
    </span>
  );
}
