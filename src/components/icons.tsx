// Small hand-drawn style SVG icons (currentColor), so the interface carries its own identity.
interface P { size?: number; className?: string }
const base = (size: number) => ({ width: size, height: size, fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const });

export const SendIcon = ({ size = 20, className }: P) => (
  <svg viewBox="0 0 24 24" className={className} {...base(size)}><path d="M3.5 11.5 20 4l-6.5 16-2.7-6.8z" /><path d="m10.8 13.2 4-4" /></svg>
);
export const MicIcon = ({ size = 20, className }: P) => (
  <svg viewBox="0 0 24 24" className={className} {...base(size)}><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" /></svg>
);
export const CartIcon = ({ size = 20, className }: P) => (
  <svg viewBox="0 0 24 24" className={className} {...base(size)}><path d="M3 4h2.5l2 11h10.2l1.8-8H6.6" /><circle cx="9" cy="19" r="1.4" /><circle cx="17" cy="19" r="1.4" /></svg>
);
export const ShieldIcon = ({ size = 18, className }: P) => (
  <svg viewBox="0 0 24 24" className={className} {...base(size)}><path d="M12 3 5 6v5.5c0 4.3 2.9 7.6 7 9.5 4.1-1.9 7-5.2 7-9.5V6z" /><path d="m9 12 2.2 2.2L15.5 10" /></svg>
);
export const ClockIcon = ({ size = 16, className }: P) => (
  <svg viewBox="0 0 24 24" className={className} {...base(size)}><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></svg>
);
export const XIcon = ({ size = 18, className }: P) => (
  <svg viewBox="0 0 24 24" className={className} {...base(size)}><path d="M6 6l12 12M18 6 6 18" /></svg>
);

/** The Indian packaging convention: square with a dot (veg), triangle (non-veg), amber for egg. */
export function DietMark({ diet, size = 16 }: { diet: string; size?: number }) {
  const color = diet === "veg" || diet === "jain" ? "#2e7d32" : diet === "eggetarian" ? "#c98a12" : "#b3261e";
  return (
    <svg viewBox="0 0 20 20" width={size} height={size} role="img" aria-label={diet} className="tg-dietmark">
      <rect x="1.5" y="1.5" width="17" height="17" rx="2.5" fill="#fffaf0" stroke={color} strokeWidth="2" />
      {diet === "nonveg" ? <polygon points="10,5.2 15,14 5,14" fill={color} /> : <circle cx="10" cy="10" r="4.6" fill={color} />}
    </svg>
  );
}

export function Scooter({ size = 44 }: { size?: number }) {
  return (
    <svg viewBox="0 0 56 40" width={size} height={size * 0.72} aria-hidden="true">
      <g className="tg-wheel"><circle cx="12" cy="31" r="6" fill="#241c17" /><circle cx="12" cy="31" r="2.2" fill="#f6efe3" /></g>
      <g className="tg-wheel"><circle cx="45" cy="31" r="6" fill="#241c17" /><circle cx="45" cy="31" r="2.2" fill="#f6efe3" /></g>
      <path d="M12 31h10l5-13h10l8 13" fill="none" stroke="#d6452d" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M36 18l-3-7h-4" fill="none" stroke="#241c17" strokeWidth="2.6" strokeLinecap="round" />
      <rect x="13" y="6" width="17" height="13" rx="2.5" fill="#f2a93b" stroke="#241c17" strokeWidth="1.6" />
      <path d="M17 12h9" stroke="#241c17" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="35" cy="9.5" r="3.2" fill="#241c17" />
    </svg>
  );
}

export function PotIcon({ size = 30 }: { size?: number }) {
  return (
    <svg viewBox="0 0 40 36" width={size} height={size * 0.9} aria-hidden="true">
      <path d="M6 16h28v8a9 9 0 0 1-9 9H15a9 9 0 0 1-9-9z" fill="#d6452d" stroke="#241c17" strokeWidth="2" strokeLinejoin="round" />
      <path d="M3 16h34M13 12h14" stroke="#241c17" strokeWidth="2" strokeLinecap="round" />
      <path d="M16 8c-2-2 2-3 0-5M24 8c-2-2 2-3 0-5" stroke="#7a6a5a" strokeWidth="1.6" strokeLinecap="round" fill="none" className="tg-steam-mini" />
    </svg>
  );
}

export function HouseIcon({ size = 30 }: { size?: number }) {
  return (
    <svg viewBox="0 0 40 36" width={size} height={size * 0.9} aria-hidden="true">
      <path d="M5 17 20 5l15 12v14H5z" fill="#fffaf0" stroke="#241c17" strokeWidth="2" strokeLinejoin="round" />
      <path d="M16 31v-9h8v9" fill="#4f7d3a" stroke="#241c17" strokeWidth="2" strokeLinejoin="round" />
    </svg>
  );
}
