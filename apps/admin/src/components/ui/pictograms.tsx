/**
 * Metallic champagne-gold pictograms: each fill class is a gold gradient (light catches the top-left, shade falls
 * bottom-right), a deep bronze outline and a soft drop shadow give an embossed, slightly 3D finish.
 * Drawn on a 48-unit grid; same artwork in both themes, so it reads on white and on navy.
 * Each one takes the same props as a Lucide icon (className, aria-*), so it drops into the same places.
 */
import { useId, type CSSProperties, type FC, type ReactNode, type SVGProps } from 'react';
import { cn } from '@/lib/cn';

type Props = SVGProps<SVGSVGElement>;

/** Gold finishes, lightest to deepest: [id suffix, stops]. */
const FINISH: [string, string[]][] = [
  ['w', ['#fff6dc', '#f0d9a4', '#d2ad6a']], // main surface: bright champagne
  ['g', ['#f3dfae', '#d7b273', '#ad8445']], // secondary parts
  ['s', ['#b48a4b', '#8a6530']],            // shaded side
  ['a', ['#fbe7a8', '#dcad52', '#a8782c']], // rich accent gold
];

function make(name: string, body: ReactNode, floor = true) {
  const Pictogram: FC<Props> = ({ className, style, ...rest }) => {
    const id = useId().replace(/:/g, '');
    const vars = Object.fromEntries(FINISH.map(([k]) => [`--pg-${k}`, `url(#${id}${k})`])) as CSSProperties;
    return (
      <svg viewBox="0 0 48 48" fill="none" stroke="var(--fms-picto-ink)" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round"
        aria-hidden className={cn('fms-picto shrink-0', className)} style={{ ...vars, ...style }} {...rest}>
        <defs>
          {FINISH.map(([k, stops]) => (
            <linearGradient key={k} id={`${id}${k}`} x1="0" y1="0" x2="0.9" y2="1">
              {stops.map((c, i) => <stop key={c} offset={i / (stops.length - 1)} stopColor={c} />)}
            </linearGradient>
          ))}
        </defs>
        {floor && <ellipse cx="24" cy="44" rx="14" ry="2" className="floor ns" />}
        {body}
      </svg>
    );
  };
  Pictogram.displayName = name;
  return Pictogram;
}

/** Gear outline with square-ish teeth. */
function gear(cx: number, cy: number, r: number, teeth: number, depth = 3.2) {
  const pts: string[] = [];
  const step = (Math.PI * 2) / teeth;
  for (let i = 0; i < teeth; i++) {
    const a = i * step;
    const at = (rad: number, ang: number) => `${(cx + rad * Math.cos(ang)).toFixed(2)},${(cy + rad * Math.sin(ang)).toFixed(2)}`;
    pts.push(at(r, a - step * 0.5), at(r, a - step * 0.22), at(r + depth, a - step * 0.16), at(r + depth, a + step * 0.16), at(r, a + step * 0.22));
  }
  return `M${pts.join('L')}Z`;
}

/** A shade band across the bottom of a rounded rectangle, drawn under its outline for depth. */
const band = (x: number, y: number, w: number, h: number, r: number, bandH: number) =>
  <path d={`M${x} ${y + h - bandH}h${w}v${bandH - r}a${r} ${r} 0 0 1-${r} ${r}h-${w - 2 * r}a${r} ${r} 0 0 1-${r}-${r}z`} className="s ns" />;
/** A filled rounded rectangle with a shade band and the outline on top. */
const box = (x: number, y: number, w: number, h: number, r: number, fill: string, bandH = 0) => (
  <>
    <rect x={x} y={y} width={w} height={h} rx={r} className={`${fill} ns`} />
    {bandH > 0 && band(x, y, w, h, r, bandH)}
    <rect x={x} y={y} width={w} height={h} rx={r} />
  </>
);
/** A line with an ink edge and an accent core. */
const inked = (d: string, core = 'sa') => <><path d={d} strokeWidth={5} /><path d={d} strokeWidth={2.2} className={core} /></>;

export const DashboardPicto = make('DashboardPicto', <>
  <path d="M20 34l-1.5 6h11L28 34" className="g" />
  <path d="M15 40.5h18" />
  {box(5, 7, 38, 28, 3, 'w', 5)}
  <rect x="9" y="11" width="30" height="16" rx="1.5" className="g" />
  <rect x="12" y="14" width="9" height="6" rx="1" className="a" />
  <path d="M24 15h11M24 19h7" strokeWidth={2} />
  <path d="M13 25v-1.5M17 25v-3M27 25l3-3 3 1.5 3-3.5" strokeWidth={2} />
</>);

export const LeadPicto = make('LeadPicto', <>
  <rect x="6" y="11" width="30" height="23" rx="3" className="w ns" />
  {band(6, 11, 30, 23, 3, 4)}
  <path d="M6 18v-4a3 3 0 0 1 3-3h24a3 3 0 0 1 3 3v4z" className="a" />
  <rect x="6" y="11" width="30" height="23" rx="3" />
  <rect x="10" y="21" width="9" height="9" rx="1.5" className="g" />
  <circle cx="14.5" cy="24.2" r="1.8" className="w" strokeWidth={1.8} />
  <path d="M11.5 30c.4-2 1.5-3 3-3s2.6 1 3 3" strokeWidth={1.8} />
  <path d="M22.5 23h9M22.5 27.5h6" strokeWidth={2} />
  <circle cx="37" cy="33" r="7" className="a" />
  <path d="M37 29.5v7M33.5 33h7" />
</>);

export const TeamPicto = make('TeamPicto', <>
  <circle cx="12" cy="16" r="5" className="g" />
  <path d="M3 34c0-6 4-10 9-10 3 0 5.5 1.2 7 3.4V34z" className="g" />
  <circle cx="36" cy="16" r="5" className="g" />
  <path d="M45 34c0-6-4-10-9-10-3 0-5.5 1.2-7 3.4V34z" className="g" />
  <path d="M12 39c0-7.5 5.4-12.5 12-12.5S36 31.5 36 39z" className="a" />
  <path d="M20.5 27.2l3.5 4.3 3.5-4.3" className="w" />
  <circle cx="24" cy="18" r="6.5" className="w" />
  <path d="M20 16.5c1.5-2.5 5-3 8 0" strokeWidth={1.8} />
</>);

export const PipelinePicto = make('PipelinePicto', <>
  <rect x="5" y="7" width="38" height="31" rx="3" className="w ns" />
  {band(5, 7, 38, 31, 3, 4)}
  <path d="M5 14v-4a3 3 0 0 1 3-3h32a3 3 0 0 1 3 3v4z" className="g" />
  <rect x="5" y="7" width="38" height="31" rx="3" />
  <circle cx="10" cy="10.5" r="1" fill="var(--fms-picto-ink)" stroke="none" />
  <circle cx="14" cy="10.5" r="1" fill="var(--fms-picto-ink)" stroke="none" />
  <rect x="9" y="17" width="8" height="6" rx="1" className="a" strokeWidth={2} />
  <rect x="9" y="25" width="8" height="5" rx="1" className="g" strokeWidth={2} />
  <rect x="20" y="17" width="8" height="9" rx="1" className="g" strokeWidth={2} />
  <rect x="31" y="17" width="8" height="5" rx="1" className="g" strokeWidth={2} />
</>);

export const CalendarPicto = make('CalendarPicto', <>
  <rect x="6" y="10" width="36" height="30" rx="3" className="w ns" />
  {band(6, 10, 36, 30, 3, 4)}
  <path d="M6 18v-5a3 3 0 0 1 3-3h30a3 3 0 0 1 3 3v5z" className="a" />
  <rect x="6" y="10" width="36" height="30" rx="3" />
  <rect x="13" y="6" width="3.5" height="8" rx="1.75" className="g" />
  <rect x="31.5" y="6" width="3.5" height="8" rx="1.75" className="g" />
  {[[11, 22], [17, 22], [23, 22], [11, 28], [17, 28]].map(([x, y]) => <rect key={`${x}${y}`} x={x} y={y} width="4" height="3.5" rx="0.8" className="g ns" />)}
  {inked('M27 29l3.5 3.5 7-7.5')}
</>);

export const InboxPicto = make('InboxPicto', <>
  <rect x="12" y="6" width="24" height="19" rx="2" className="w" />
  <path d="M12.5 8l11.5 8.5L35.5 8" strokeWidth={2} />
  <path d="M5 26l5-10h3M43 26l-5-10h-3" />
  <path d="M5 26h11l2 4h12l2-4h11v11a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3z" className="g ns" />
  <path d="M5 34h38v3a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3z" className="s ns" />
  <path d="M16 26h16l-2 4H18z" className="a ns" />
  <path d="M5 26h11l2 4h12l2-4h11v11a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3z" />
</>);

export const RobotPicto = make('RobotPicto', <>
  <path d="M24 14V9" />
  <circle cx="24" cy="7" r="2.6" className="a" />
  <rect x="4.5" y="20" width="5" height="10" rx="2" className="g" />
  <rect x="38.5" y="20" width="5" height="10" rx="2" className="g" />
  <rect x="9" y="14" width="30" height="23" rx="7" className="w ns" />
  <path d="M9 30h30a7 7 0 0 1-7 7H16a7 7 0 0 1-7-7z" className="s ns" />
  <rect x="9" y="14" width="30" height="23" rx="7" />
  <rect x="13" y="19" width="22" height="10" rx="5" className="g" strokeWidth={2} />
  <circle cx="19" cy="24" r="2.4" className="a" strokeWidth={1.8} />
  <circle cx="29" cy="24" r="2.4" className="a" strokeWidth={1.8} />
  <path d="M20.5 33h7" strokeWidth={2} />
</>);

export const HousePicto = make('HousePicto', <>
  <rect x="30" y="9" width="5" height="10" className="g" />
  <path d="M10 21v19h28V21" className="w ns" />
  <path d="M32 21h6v19h-6z" className="s ns" />
  <path d="M10 21v19h28V21" />
  <path d="M4.5 24L24 7.5 43.5 24l-3.5 2.5L24 13 8 26.5z" className="a" />
  <rect x="20" y="28" width="8" height="12" rx="1" className="g" />
  <circle cx="26" cy="34.5" r="0.9" fill="var(--fms-picto-ink)" stroke="none" />
  <rect x="12.5" y="27.5" width="5.5" height="5.5" rx="0.8" className="g" strokeWidth={2} />
  <path d="M15.25 27.5v5.5M12.5 30.25H18" strokeWidth={1.4} />
  <path d="M5 40h38" />
</>);

export const BuildingPicto = make('BuildingPicto', <>
  <rect x="30" y="16" width="11" height="24" rx="1" className="g" />
  {[20, 26, 32].map((y) => <rect key={y} x="33.5" y={y} width="4" height="3" rx="0.6" className="w" strokeWidth={1.6} />)}
  <rect x="9" y="6" width="21" height="34" rx="1.5" className="w ns" />
  <path d="M25 6h3.5A1.5 1.5 0 0 1 30 7.5V40h-5z" className="s ns" />
  <rect x="9" y="6" width="21" height="34" rx="1.5" />
  {[10, 16, 22, 28].flatMap((y) => [13, 20].map((x) => <rect key={`${x}${y}`} x={x} y={y} width="4" height="3.2" rx="0.6" className={x === 20 && y === 16 ? 'a' : 'g'} strokeWidth={1.6} />))}
  <rect x="16" y="33" width="7" height="7" className="a" strokeWidth={2} />
  <path d="M5 40h38" />
</>);

export const ChartPicto = make('ChartPicto', <>
  <rect x="5" y="9" width="34" height="31" rx="3" className="w ns" />
  {band(5, 9, 34, 31, 3, 4)}
  <rect x="5" y="9" width="34" height="31" rx="3" />
  <path d="M10 33h24" />
  <rect x="11" y="24" width="5" height="9" rx="0.8" className="g" strokeWidth={2} />
  <rect x="19" y="18" width="5" height="15" rx="0.8" className="a" strokeWidth={2} />
  <rect x="27" y="21" width="5" height="12" rx="0.8" className="g" strokeWidth={2} />
  <circle cx="37" cy="12" r="7" className="w" />
  <path d="M37 12V5a7 7 0 0 1 7 7z" className="a" strokeWidth={2} />
</>);

export const GrowthPicto = make('GrowthPicto', <>
  <rect x="12" y="29" width="6" height="11" rx="0.8" className="g" strokeWidth={2} />
  <rect x="21" y="24" width="6" height="16" rx="0.8" className="g" strokeWidth={2} />
  <rect x="30" y="19" width="6" height="21" rx="0.8" className="w" strokeWidth={2} />
  <path d="M7 6v34h36" strokeWidth={3} />
  {inked('M10 28l8-8 6 4 14-14')}
  {inked('M31 9.5h7.5V17')}
</>);

export const ChatPhonePicto = make('ChatPhonePicto', <>
  <path d="M8 6h24a3 3 0 0 1 3 3v13a3 3 0 0 1-3 3H18l-6 5v-5H8a3 3 0 0 1-3-3V9a3 3 0 0 1 3-3z" className="w" />
  {[13, 20, 27].map((x) => <circle key={x} cx={x} cy="15.5" r="1.7" fill="var(--fms-picto-ink)" stroke="none" />)}
  <rect x="27" y="19" width="15" height="23" rx="2.5" className="g ns" />
  <path d="M27 37h15v2.5a2.5 2.5 0 0 1-2.5 2.5h-10a2.5 2.5 0 0 1-2.5-2.5z" className="s ns" />
  <rect x="27" y="19" width="15" height="23" rx="2.5" />
  <rect x="30" y="23" width="9" height="12" rx="1" className="a" strokeWidth={1.8} />
  <path d="M32.5 21h4" strokeWidth={1.6} />
</>);

export const GearsPicto = make('GearsPicto', <>
  <path d={gear(33, 15, 6.5, 8, 2.6)} className="a" />
  <circle cx="33" cy="15" r="2.4" className="w" strokeWidth={2} />
  <path d={gear(18, 29, 10, 10)} className="w" />
  <circle cx="18" cy="29" r="5.2" className="g" />
  <circle cx="18" cy="29" r="2" className="w" strokeWidth={1.8} />
  <path d="M30 31a8 8 0 0 0 9-6" strokeWidth={2} strokeDasharray="0.1 4" />
</>);

export const GearPicto = make('GearPicto', <>
  <path d={gear(24, 24, 14, 9, 4)} className="w ns" />
  <path d="M12 31a14 14 0 0 0 24 0l2.5 4.5-6 4.5-6-1-5 1-6-4z" className="s ns" />
  <path d={gear(24, 24, 14, 9, 4)} />
  <circle cx="24" cy="24" r="7.5" className="a" />
  <circle cx="24" cy="24" r="3" className="w" />
</>);

export const NetworkPicto = make('NetworkPicto', <>
  <path d="M10 10L24 24M38 10L24 24M10 38L24 24M38 38L24 24" strokeWidth={2.6} />
  <path d="M10 10h28M10 38h28" strokeWidth={1.6} strokeDasharray="0.1 4" />
  {[[10, 10], [38, 10], [10, 38], [38, 38]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="5" className={i % 3 ? 'g' : 'w'} />)}
  <circle cx="24" cy="24" r="8" className="a" />
  <circle cx="24" cy="24" r="3.2" className="w" strokeWidth={2} />
</>, false);

export const FunnelPicto = make('FunnelPicto', <>
  {[[17, 4.5], [24, 3], [31, 4.5]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="1.8" className="a" strokeWidth={1.6} />)}
  <path d="M5 9h38L29 25v11l-10 5V25z" className="w ns" />
  <path d="M11.3 16h25.4L31 22.5H17z" className="a ns" />
  <path d="M24 9h19L29 25v11l-5 2.5z" className="s ns" opacity={0.55} />
  <path d="M5 9h38L29 25v11l-10 5V25z" />
  <path d="M11.3 16h25.4" strokeWidth={2} />
</>);

export const MonitorPulsePicto = make('MonitorPulsePicto', <>
  <path d="M20 34l-1.5 6h11L28 34" className="g" />
  <path d="M15 40.5h18" />
  {box(5, 7, 38, 28, 3, 'w', 5)}
  <rect x="9" y="11" width="30" height="16" rx="1.5" className="g" />
  {inked('M11 20h6l3-6 4 11 3-7 2 2h8')}
</>);

export const ClipboardPicto = make('ClipboardPicto', <>
  <rect x="8" y="8" width="30" height="34" rx="3" className="g ns" />
  {band(8, 8, 30, 34, 3, 4)}
  <rect x="8" y="8" width="30" height="34" rx="3" />
  <rect x="12" y="12" width="22" height="25" rx="1" className="w" />
  <rect x="17" y="5" width="12" height="7" rx="2" className="a" />
  <path d="M16 19h14M16 24.5h14M16 30h8" strokeWidth={2} />
  <circle cx="36" cy="35" r="7" className="a" />
  {inked('M32.6 35l2.4 2.4 4.2-4.6', 'sw')}
</>);

export const BellPicto = make('BellPicto', <>
  <circle cx="24" cy="9.5" r="2.6" className="g" />
  <path d="M20 37h8a4 4 0 0 1-8 0z" className="a" />
  <path d="M14 31V22a10 10 0 0 1 20 0v9l3.5 5h-27z" className="w ns" />
  <path d="M13 32.5h22l2.5 3.5h-27z" className="s ns" />
  <path d="M14 31V22a10 10 0 0 1 20 0v9l3.5 5h-27z" />
  <path d="M18.5 20.5a6 6 0 0 1 3.5-4.5" strokeWidth={2} />
  <circle cx="35" cy="12" r="4.5" className="a" />
</>);

export const KeyPicto = make('KeyPicto', <>
  <path d="M26.8 30.4l2.8 2.8-2.8 2.8-2.8-2.8z" className="g" strokeWidth={2} />
  <path d="M31.8 35.4l2.8 2.8-2.8 2.8-2.8-2.8z" className="g" strokeWidth={2} />
  <path d="M19.2 22.8l3.6-3.6 19 19-3.6 3.6z" className="w" />
  <circle cx="16" cy="16" r="10" className="a" />
  <path d="M10 17a6.5 6.5 0 0 0 6 5.5" strokeWidth={2} className="sw" />
  <circle cx="13.5" cy="13.5" r="3" className="w" />
</>);

export const WalletPicto = make('WalletPicto', <>
  <circle cx="33" cy="11" r="7.5" className="a" />
  <path d="M30 8h6M30 10.5h6M32 8c3 0 3 5 0 5h-2l4 3.5" strokeWidth={1.7} />
  {box(5, 16, 34, 25, 4, 'w', 5)}
  <path d="M27 23.5h15v11H27a5.5 5.5 0 0 1 0-11z" className="g" />
  <circle cx="28.5" cy="29" r="1.7" fill="var(--fms-picto-ink)" stroke="none" />
  <path d="M10 21.5h12" strokeWidth={2} />
</>);

export const PhonePicto = make('PhonePicto', <>
  <g transform="translate(5 7) scale(1.45)" strokeWidth={1.65}>
    <path className="a" d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
  </g>
  <path d="M30 5a13 13 0 0 1 13 13M30 11a7 7 0 0 1 7 7" strokeWidth={2.6} />
</>);

export const ClockPicto = make('ClockPicto', <>
  <circle cx="11.5" cy="11.5" r="5.5" className="a" />
  <circle cx="36.5" cy="11.5" r="5.5" className="a" />
  <path d="M14 38l-3.5 4M34 38l3.5 4" />
  <circle cx="24" cy="26" r="15" className="w ns" />
  <path d="M13.4 36.6a15 15 0 0 0 21.2 0L33 34.6a12.4 12.4 0 0 1-18 0z" className="s ns" />
  <circle cx="24" cy="26" r="15" />
  <path d="M24 14.5v2M24 35.5v2M12.5 26h2M33.5 26h2" strokeWidth={2} />
  <path d="M24 26v-7.5M24 26l5.5 3.5" strokeWidth={2.8} />
  <circle cx="24" cy="26" r="1.6" fill="var(--fms-picto-ink)" stroke="none" />
</>);

export const TrophyPicto = make('TrophyPicto', <>
  <path d="M14 11H9.5a5 5 0 0 0 5 9M34 11h4.5a5 5 0 0 1-5 9" strokeWidth={2.6} />
  <rect x="21.5" y="25" width="5" height="7" className="g" />
  <path d="M14 7h20v9a10 10 0 0 1-20 0z" className="a" />
  <path d="M18.5 10.5v5" className="sw" strokeWidth={2.2} />
  {box(15, 32, 18, 7, 1.5, 'w', 2.5)}
  <path d="M12 40.5h24" />
</>);

export const MegaphonePicto = make('MegaphonePicto', <>
  <path d="M15 29l3 10h5l-2.5-9.5" className="g" />
  <path d="M11 19L33 9v30L11 29z" className="w" />
  <rect x="5" y="18.5" width="7" height="11" rx="2" className="a" />
  <ellipse cx="33" cy="24" rx="3.5" ry="15" className="g" />
  <path d="M40 17l3-2M41 24h3.5M40 31l3 2" strokeWidth={2.6} />
</>);

export const ShieldPicto = make('ShieldPicto', <>
  <path d="M24 4.5l16 5.5v11.5c0 9.8-6.6 17.4-16 21.5-9.4-4.1-16-11.7-16-21.5V10z" className="w ns" />
  <path d="M24 4.5l16 5.5v11.5c0 9.8-6.6 17.4-16 21.5z" className="s ns" opacity={0.6} />
  <path d="M24 4.5l16 5.5v11.5c0 9.8-6.6 17.4-16 21.5-9.4-4.1-16-11.7-16-21.5V10z" />
  <path d="M24 10l10.5 3.6v7.9c0 6.6-4.3 11.8-10.5 14.8-6.2-3-10.5-8.2-10.5-14.8v-7.9z" className="a" strokeWidth={2} />
  {inked('M19 22.5l3.5 3.5 7-7', 'sw')}
</>);

export const BoxPicto = make('BoxPicto', <>
  <path d="M8 22l16-6 16 6-16 6z" className="s" />
  <path d="M8 22L2.5 16.5 18.5 10.5 24 16z" className="g" />
  <path d="M40 22l5.5-5.5-16-6L24 16z" className="g" />
  <path d="M8 22l16 6v14L8 36z" className="w" />
  <path d="M40 22l-16 6v14l16-6z" className="a" />
  <path d="M12 31l5 2" strokeWidth={2} />
</>);

export const GlobePicto = make('GlobePicto', <>
  <circle cx="24" cy="23" r="17" className="w ns" />
  <path d="M14 13c3.5-2.5 8-1.5 9 1.5s-2 4.5-1 7.5-3 4.5-5.5 2.5-4.5-1-4.5-4.5 0-5 2-7z" className="a ns" />
  <path d="M30 26c3.5 0 6.5 2 5.5 5.5s-4.5 5-6.5 3-2.5-8.5 1-8.5z" className="a ns" />
  <path d="M35.5 33a17 17 0 0 1-23 0 17 17 0 0 0 23 0z" className="s ns" />
  <ellipse cx="24" cy="23" rx="7.5" ry="17" strokeWidth={1.8} />
  <path d="M7 23h34M9.5 14h29M9.5 32h29" strokeWidth={1.8} />
  <circle cx="24" cy="23" r="17" />
</>);

export const PinPicto = make('PinPicto', <>
  <path d="M24 41s-13-11.8-13-21.5a13 13 0 0 1 26 0C37 29.2 24 41 24 41z" className="a" />
  <circle cx="24" cy="19.5" r="5" className="w" />
</>);

export const PlanePicto = make('PlanePicto', <>
  <path d="M5 22.5L43 7 22 28z" className="w" />
  <path d="M43 7L32 41 22 28z" className="g" />
  <path d="M22 28l-2 10 6-5.5z" className="a" />
</>);
