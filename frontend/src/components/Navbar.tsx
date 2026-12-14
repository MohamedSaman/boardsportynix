import { motion } from 'framer-motion';
import {
  LayoutGrid,
  Shield,
  Trophy,
  Users,
  Link2,
  UserPlus,
  Mail,
  PlusCircle
} from 'lucide-react';
import type { ViewKey } from '../types';
import { SportynixLogo } from './StatusPill';

interface NavbarProps {
  activeView: ViewKey;
  onNavigate: (view: ViewKey) => void;
  onQuickCreateLink: () => void;
  onQuickHostTournament: () => void;
  pendingRequestsCount: number;
  openEnquiriesCount: number;
  activeLinksCount: number;
}

export function Navbar({
  activeView,
  onNavigate,
  onQuickCreateLink,
  onQuickHostTournament,
  pendingRequestsCount,
  openEnquiriesCount,
  activeLinksCount
}: NavbarProps) {
  const navItems: Array<{
    id: ViewKey;
    label: string;
    icon: typeof LayoutGrid;
    match?: ViewKey[];
    badge?: number;
  }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutGrid },
    { id: 'teams', label: 'Teams', icon: Shield, match: ['teams', 'team-detail'] },
    { id: 'tournaments', label: 'Tournaments', icon: Trophy },
    { id: 'players', label: 'Players', icon: Users },
    { id: 'links', label: 'Invite Links', icon: Link2, badge: activeLinksCount },
    { id: 'requests', label: 'Requests', icon: UserPlus, badge: pendingRequestsCount },
    { id: 'enquiries', label: 'Enquiries', icon: Mail, badge: openEnquiriesCount }
  ];

  return (
    <header className="bg-white/95 backdrop-blur-md rounded-[22px] px-3 sm:px-5 h-16 sm:h-[70px] flex items-center justify-between shadow-card border border-slate-200/70 sticky top-3 z-40">
      {/* Left: Sportynix Emblem */}
      <button
        type="button"
        onClick={() => onNavigate('dashboard')}
        className="flex items-center gap-2.5 group shrink-0 text-left"
      >
        <SportynixLogo className="w-9 h-9 shrink-0 transition-transform duration-300 group-hover:scale-105 group-hover:rotate-3" />
        <div className="flex items-center gap-2">
          <span className="font-extrabold text-[18px] tracking-tight text-slate-900">
            Sporty<span className="text-brand-500">nix</span>
          </span>
          <span className="hidden xl:inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-brand-50 text-brand-700 border border-brand-100 tracking-wide">
            Vavuniya Board
          </span>
        </div>
      </button>

      {/* Center: Smooth Animated Pill Navigation */}
      <nav className="flex items-center gap-1 sm:gap-1.5 overflow-x-auto no-scrollbar px-1" aria-label="Main Navigation">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = item.match ? item.match.includes(activeView) : activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              title={item.label}
              className={`relative px-2.5 sm:px-3 h-10 rounded-full flex items-center gap-1.5 text-xs font-bold transition-colors whitespace-nowrap ${
                isActive ? 'text-white' : 'text-slate-500 hover:text-slate-800 hover:bg-slate-100/80'
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId="activeNavPill"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className="absolute inset-0 rounded-full bg-brand-500 shadow-md shadow-brand-500/25"
                />
              )}
              <span className="relative z-10 flex items-center gap-1.5">
                <Icon className="w-[17px] h-[17px]" />
                <span className="hidden md:inline">{item.label}</span>
              </span>
              {item.badge !== undefined && item.badge > 0 && (
                <span
                  className={`relative z-10 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-extrabold flex items-center justify-center ${
                    isActive ? 'bg-slate-900 text-white' : 'bg-brand-500 text-white'
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Right: Quick Action Buttons */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onQuickCreateLink}
          title="Create Shareable Registration Link with Expiry"
          className="hidden sm:inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full bg-slate-900 hover:bg-brand-600 text-white text-xs font-bold shadow-sm transition-colors"
        >
          <Link2 className="w-3.5 h-3.5" />
          <span className="hidden lg:inline">New Invite Link</span>
        </button>
        <button
          type="button"
          onClick={onQuickHostTournament}
          title="Host Tournament"
          className="w-9 h-9 rounded-full border border-slate-200/80 bg-white hover:bg-brand-50 hover:text-brand-600 flex items-center justify-center text-slate-600 transition-colors"
        >
          <PlusCircle className="w-[18px] h-[18px]" />
        </button>
      </div>
    </header>
  );
}
