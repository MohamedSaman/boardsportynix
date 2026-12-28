import { useState } from 'react';
import type { ScorecardShot } from '../types';

/** Eight zones clockwise from the bowler's end (top of the wheel), for a right-handed batter. */
const ZONES = ['Long off', 'Cover', 'Point', 'Third man', 'Fine leg', 'Square leg', 'Mid wicket', 'Long on'];

const COLOUR: Record<number, string> = { 1: '#e2e8f0', 2: '#5eead4', 3: '#c4b5fd', 4: '#60a5fa', 6: '#fbbf24' };
const colourOf = (runs: number) => COLOUR[runs] ?? '#e2e8f0';

const point = (angle: number, reach: number, radius: number, centre: number) => {
  const rad = (angle * Math.PI) / 180;
  return { x: centre + Math.sin(rad) * radius * reach, y: centre - Math.cos(rad) * radius * reach };
};

/** Where an innings' scoring shots went: one line per shot, with runs per zone and per side. */
export function WagonWheel({ shots }: { shots: ScorecardShot[] }) {
  const [batter, setBatter] = useState<string>('');
  const batters = Array.from(new Set(shots.map((s) => s.batter)));
  const shown = batter ? shots.filter((s) => s.batter === batter) : shots;

  const size = 240;
  const centre = size / 2;
  const radius = centre - 6;
  const zoneRuns = ZONES.map((_, index) =>
    shown.filter((s) => Math.floor((s.angle % 360) / 45) === index).reduce((sum, s) => sum + s.runs, 0),
  );
  const runs = shown.reduce((sum, s) => sum + s.runs, 0);
  const off = shown.filter((s) => s.angle % 360 < 180).reduce((sum, s) => sum + s.runs, 0);
  const tile = (label: string, value: number | string) => (
    <div className="rounded-lg bg-slate-50 px-2 py-1.5 text-center">
      <div className="text-sm font-extrabold text-slate-900 tabular-nums">{value}</div>
      <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{label}</div>
    </div>
  );

  return (
    <div className="border-t border-slate-100 px-3 py-3">
      <div className="flex flex-wrap items-center gap-1.5 mb-2">
        <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 mr-1">Wagon wheel</span>
        {['', ...batters].map((name) => (
          <button
            key={name || 'all'}
            type="button"
            onClick={() => setBatter(name)}
            className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
              batter === name ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            {name || 'All batters'}
          </button>
        ))}
      </div>

      <div className="flex flex-col sm:flex-row items-center gap-3">
        <svg viewBox={`0 0 ${size} ${size}`} className="w-56 h-56 shrink-0" role="img" aria-label="Wagon wheel of scoring shots">
          <circle cx={centre} cy={centre} r={radius} fill="#15803d" />
          <circle cx={centre} cy={centre} r={radius - 3} fill="none" stroke="#ffffff" strokeOpacity="0.85" strokeWidth="1.5" />
          <circle cx={centre} cy={centre} r={radius * 0.5} fill="none" stroke="#ffffff" strokeOpacity="0.35" strokeDasharray="4 4" />
          {ZONES.map((_, index) => {
            const end = point(index * 45, 1, radius, centre);
            return <line key={index} x1={centre} y1={centre} x2={end.x} y2={end.y} stroke="#ffffff" strokeOpacity="0.2" />;
          })}
          <rect x={centre - 5} y={centre - 18} width="10" height="36" rx="2" fill="#e7d3a8" />
          {shown.map((shot, index) => {
            const end = point(shot.angle, Math.max(0.15, Math.min(1, shot.distance)), radius - 4, centre);
            return (
              <g key={index}>
                <line x1={centre} y1={centre} x2={end.x} y2={end.y} stroke={colourOf(shot.runs)} strokeWidth="2" strokeLinecap="round" />
                <circle cx={end.x} cy={end.y} r="2.5" fill={colourOf(shot.runs)} />
              </g>
            );
          })}
          {ZONES.map((name, index) => {
            const at = point(index * 45 + 22.5, 0.78, radius, centre);
            return (
              <text key={name} x={at.x} y={at.y} textAnchor="middle" fill="#ffffff" fontSize="8" fontWeight="700">
                <tspan x={at.x} dy="-2" fillOpacity="0.8">{name}</tspan>
                <tspan x={at.x} dy="11" fontSize="11">{zoneRuns[index]}</tspan>
              </text>
            );
          })}
        </svg>

        <div className="flex-1 w-full">
          <div className="grid grid-cols-4 gap-1.5">
            {tile('Runs', runs)}
            {tile('Shots', shown.length)}
            {tile('Off side', off)}
            {tile('Leg side', runs - off)}
          </div>
          <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-500">
            {[1, 2, 3, 4, 6].map((n) => (
              <span key={n} className="inline-flex items-center gap-1">
                <span className="inline-block w-3 h-1.5 rounded-full border border-slate-300" style={{ background: colourOf(n) }} />
                {n}s <b className="text-slate-800 tabular-nums">{shown.filter((s) => s.runs === n).length}</b>
              </span>
            ))}
          </div>
          <p className="mt-2 text-[10px] text-slate-400">
            Bowler&rsquo;s end at the top. Off and leg side are shown for a right-handed batter. Only shots the scorer
            placed on the field are drawn.
          </p>
        </div>
      </div>
    </div>
  );
}
