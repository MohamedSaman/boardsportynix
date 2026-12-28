import { motion } from 'framer-motion';
import {
  LayoutGrid,
  Shield,
  Trophy,
  Users,
  Link2,
  UserPlus,
  Mail,
  PlusCircle,
  Settings,
  LogOut,
  ShieldCheck
} from 'lucide-react';
import type { BoardUser, ViewKey } from '../types';
import { SportynixLogo } from './StatusPill';

interface NavbarProps {
  activeView: ViewKey;
  currentUser: BoardUser;
  onNavigate: (view: ViewKey) => void;
  onQuickCreateLink: () => void;
  onQuickHostTournament: () => void;
  onLogout: () => void;
  pendingRequestsCount: number;
  openEnquiriesCount: number;
  activeLinksCount: number;
  pendingVerificationsCount: number;
}

export function Navbar({
  activeView,
  currentUser,
  onNavigate,
  onQuickCreateLink,
  onQuickHostTournament,
  onLogout,
  pendingRequestsCount,
  openEnquiriesCount,
  activeLinksCount,
  pendingVerificationsCount
}: NavbarProps) {
  const perms = currentUser.permissions;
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
    ...(perms.verifyPlayers
      ? [{ id: 'verifications' as const, label: 'Verify', icon: ShieldCheck, badge: pendingVerificationsCount }]
      : []),
    { id: 'links', label: 'Invite Links', icon: Link2, badge: activeLinksCount },
    { id: 'requests', label: 'Requests', icon: UserPlus, badge: pendingRequestsCount },
    { id: 'enquiries', label: 'Enquiries', icon: Mail, badge: openEnquiriesCount }
  ];

  return (
    <header className="bg-white/95 backdrop-blur-md rounded-[22px] px-3 sm:px-5 py-2 md:py-0 md:h-[70px] shadow-card border border-slate-200/70 sticky top-3 z-40">
      <div className="flex items-center justify-between gap-2 md:h-full">
        {/* Left: Sportynix Emblem */}
        <button
          type="button"
          onClick={() => onNavigate('dashboard')}
          className="flex flex-col items-start justify-center group shrink-0 text-left leading-none"
        >
          <div className="flex items-center gap-2">
            <SportynixLogo className="w-7 h-7 sm:w-8 sm:h-8 shrink-0 transition-transform duration-300 group-hover:scale-105 group-hover:rotate-3" />
            <span className="font-extrabold text-[17px] tracking-tight text-slate-900">
              Sporty<span className="text-brand-500">nix</span>
            </span>
          </div>
          <span className="mt-1 inline-flex items-center px-2 py-0.5 rounded-full text-[9px] font-bold bg-brand-50 text-brand-700 border border-brand-100 tracking-wide">
            Vavuniya Board
          </span>
        </button>

        {/* Center Desktop: Smooth Animated Pill Navigation */}
        <nav className="hidden md:flex items-center gap-1 overflow-x-auto no-scrollbar px-1" aria-label="Main Navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = item.match ? item.match.includes(activeView) : activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                title={item.label}
                className={`relative px-2.5 lg:px-3 h-10 rounded-full flex items-center gap-1.5 text-xs font-bold transition-colors whitespace-nowrap ${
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
                  <span className="hidden lg:inline">{item.label}</span>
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

        {/* Right: Quick Action Buttons + Active Role */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {perms.manageLinks && (
            <button
              type="button"
              onClick={onQuickCreateLink}
              title="Create Shareable Registration Link with Expiry"
              className="hidden sm:inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full bg-slate-900 hover:bg-brand-600 text-white text-xs font-bold shadow-sm transition-colors"
            >
              <Link2 className="w-3.5 h-3.5" />
              <span className="hidden 2xl:inline">New Invite Link</span>
            </button>
          )}
          {perms.editTournaments && (
            <button
              type="button"
              onClick={onQuickHostTournament}
              title="Host Tournament"
              className="w-9 h-9 rounded-full border border-slate-200/80 bg-white hover:bg-brand-50 hover:text-brand-600 flex items-center justify-center text-slate-600 transition-colors"
            >
              <PlusCircle className="w-[18px] h-[18px]" />
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className={`inline-flex items-center gap-1.5 h-8 sm:h-9 px-2.5 sm:px-3.5 rounded-full text-[10px] sm:text-[11px] font-extrabold transition-colors ${
              activeView === 'settings'
                ? 'bg-brand-500 text-white shadow-sm shadow-brand-500/25'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-800'
            }`}
            title={`${currentUser.fullName} (${currentUser.role}) — Open Settings`}
          >
            <Settings className={`w-3.5 h-3.5 shrink-0 ${activeView === 'settings' ? 'text-white' : 'text-brand-600'}`} />
            <span>{currentUser.role}</span>
          </button>
          <button
            type="button"
            onClick={onLogout}
            title="Switch Account / Sign Out"
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-full border border-slate-200/80 bg-white hover:bg-rose-50 hover:text-rose-600 flex items-center justify-center text-slate-500 transition-colors"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Dedicated Mobile Scrollable Navigation Row */}
      <nav
        className="flex md:hidden items-center gap-1.5 overflow-x-auto no-scrollbar pt-2 mt-2 border-t border-slate-100"
        aria-label="Mobile Navigation"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = item.match ? item.match.includes(activeView) : activeView === item.id;
          return (
            <button
              key={`mob-${item.id}`}
              type="button"
              onClick={() => onNavigate(item.id)}
              className={`px-3 h-9 rounded-full flex items-center gap-1.5 text-[11px] font-bold transition-colors whitespace-nowrap shrink-0 ${
                isActive ? 'bg-brand-500 text-white shadow-sm' : 'bg-slate-100/80 text-slate-600'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{item.label}</span>
              {item.badge !== undefined && item.badge > 0 && (
                <span
                  className={`min-w-[16px] h-[16px] px-1 rounded-full text-[9px] font-extrabold flex items-center justify-center ${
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
    </header>
  );
}
