import { useEffect, useState } from 'react';
import { motion, useSpring } from 'framer-motion';
import { CheckCircle2, Smartphone, ShieldAlert } from 'lucide-react';

export function SportynixLogo({ className = 'w-9 h-9' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg" aria-label="Sportynix Logo">
      <path
        d="M84 16H46C34 16 26 22 24 31C23.2 34.5 20.5 37.5 16 39.5L10 42C7 43.3 5 46 5 49.5C5 54 8.5 57.5 13 57.5H46L39 49.5C35.5 45.5 38.2 39 43.5 39H68L84 16Z"
        fill="#0A8442"
      />
      <path
        d="M16 84H54C66 84 74 78 76 69C76.8 65.5 79.5 62.5 84 60.5L90 58C93 56.7 95 54 95 50.5C95 46 91.5 42.5 87 42.5H54L61 50.5C64.5 54.5 61.8 61 56.5 61H32L16 84Z"
        fill="#0A8442"
      />
    </svg>
  );
}

export function StatusPill({ status }: { status: string }) {
  const styles: Record<string, string> = {
    'Active - Playing': 'bg-brand-50 text-brand-700 border-brand-100',
    Active: 'bg-brand-50 text-brand-700 border-brand-100',
    Ongoing: 'bg-brand-50 text-brand-700 border-brand-100',
    Success: 'bg-brand-50 text-brand-700 border-brand-100',
    Injured: 'bg-amber-50 text-amber-700 border-amber-100',
    'In Review': 'bg-amber-50 text-amber-700 border-amber-100',
    Pending: 'bg-amber-50 text-amber-700 border-amber-100',
    'Pending Approval': 'bg-amber-50 text-amber-700 border-amber-100',
    Rejected: 'bg-rose-50 text-rose-700 border-rose-200',
    'On Hold': 'bg-amber-50 text-amber-800 border-amber-200',
    'Limit Reached': 'bg-amber-50 text-amber-700 border-amber-100',
    Inactive: 'bg-slate-100 text-slate-600 border-slate-200',
    Suspended: 'bg-rose-50 text-rose-700 border-rose-200',
    Completed: 'bg-slate-100 text-slate-600 border-slate-200',
    Revoked: 'bg-slate-100 text-slate-600 border-slate-200',
    Resolved: 'bg-brand-50 text-brand-700 border-brand-100',
    'Free Agent': 'bg-sky-50 text-sky-700 border-sky-100',
    Ready: 'bg-sky-50 text-sky-700 border-sky-100',
    New: 'bg-rose-50 text-rose-700 border-rose-100',
    Expired: 'bg-rose-50 text-rose-700 border-rose-100',
    Error: 'bg-rose-50 text-rose-700 border-rose-100'
  };

  const hasPulse = status === 'Active - Playing' || status === 'Active' || status === 'Ongoing';

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
        styles[status] || 'bg-slate-100 text-slate-600 border-slate-200'
      }`}
    >
      {hasPulse && <span className="w-1.5 h-1.5 rounded-full bg-brand-500 animate-pulse" />}
      {status}
    </span>
  );
}

export function AnimatedNumber({ value, suffix = '' }: { value: number; suffix?: string }) {
  const spring = useSpring(0, { stiffness: 90, damping: 18 });
  const [display, setDisplay] = useState(value);

  useEffect(() => {
    spring.set(value);
  }, [value, spring]);

  useEffect(() => {
    const unsub = spring.on('change', (latest) => {
      setDisplay(Math.round(latest));
    });
    return unsub;
  }, [spring]);

  return (
    <motion.span className="tabular-nums">
      {display.toLocaleString()}
      {suffix}
    </motion.span>
  );
}

export function AppVerifiedBadge({
  verified,
  statusLabel,
  compact = false
}: {
  verified?: boolean;
  statusLabel?: string;
  compact?: boolean;
}) {
  const label = statusLabel || (verified ? 'App Verified' : 'Unverified');
  if (verified || label === 'App Verified') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap">
        <CheckCircle2 className="w-3 h-3 text-emerald-600" />
        {compact ? 'App Verified' : 'Sportynix App Verified'}
      </span>
    );
  }
  if (label === 'Pending Approval') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-sky-50 text-sky-700 border border-sky-200 whitespace-nowrap">
        <Smartphone className="w-3 h-3 text-sky-600" />
        Pending Approval
      </span>
    );
  }
  if (label === 'Partially Verified') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-50 text-amber-700 border border-amber-200 whitespace-nowrap">
        <Smartphone className="w-3 h-3 text-amber-600" />
        Partially Verified
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-50 text-rose-700 border border-rose-200 whitespace-nowrap">
      <ShieldAlert className="w-3 h-3 text-rose-600" />
      {label === 'Rejected' ? 'Rejected' : compact ? 'Unverified' : 'Unverified • App Login Required'}
    </span>
  );
}

export function isTeamCaptain(
  player: { name: string; isCaptain?: boolean },
  team?: { captain?: string } | null
): boolean {
  if (player.isCaptain) return true;
  if (!team?.captain) return false;
  return player.name.trim().toLowerCase() === team.captain.trim().toLowerCase();
}

export function CaptainBadge({ size = 'sm' }: { size?: 'xs' | 'sm' }) {
  const cls = size === 'xs' ? 'w-4 h-4 text-[9px]' : 'w-5 h-5 text-[10px]';
  return (
    <span
      title="Team Captain"
      aria-label="Team Captain"
      className={`inline-flex items-center justify-center rounded-full bg-amber-400 text-slate-950 font-black border border-amber-500/60 shadow-sm shrink-0 leading-none ${cls}`}
    >
      C
    </span>
  );
}
