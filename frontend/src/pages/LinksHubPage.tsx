import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Link2,
  Plus,
  Copy,
  ExternalLink,
  Clock,
  Shield,
  Users,
  Trash2,
  Power,
  CalendarPlus
} from 'lucide-react';
import type { RegistrationLink, Team } from '../types';
import { StatusPill } from '../components/StatusPill';
import { formatCountdown, formatDateTime, getPublicLinkUrl } from '../utils/format';

export function LinksHubPage({
  links,
  teams,
  canManageLinks,
  onCreateLink,
  onExtendLink,
  onToggleLink,
  onDeleteLink,
  onToast
}: {
  links: RegistrationLink[];
  teams: Team[];
  canManageLinks: boolean;
  onCreateLink: (type?: 'team' | 'member') => void;
  onExtendLink: (id: string, hours: number) => Promise<void>;
  onToggleLink: (id: string, isActive: boolean) => Promise<void>;
  onDeleteLink: (id: string) => Promise<void>;
  onToast: (msg: string) => void;
}) {
  const [filterType, setFilterType] = useState<'all' | 'team' | 'member'>('all');
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const visibleLinks = links.filter((l) => l.type === 'team' || l.type === 'member');
  const filtered = visibleLinks.filter((l) => filterType === 'all' || l.type === filterType);

  const typeMeta = {
    team: { label: 'Team Registration Form', icon: Shield, badge: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
    member: { label: 'Team Member Registration', icon: Users, badge: 'bg-sky-50 text-sky-700 border-sky-200' }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-[22px] p-5 sm:p-6 shadow-card border border-slate-200/60 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 flex items-center gap-2.5">
            <Link2 className="w-6 h-6 text-brand-500" />
            <span>Registration Links & Expiry Control</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Generate shareable registration links for clubs and squad members (with NIC), each with a live expiry countdown.
          </p>
        </div>
        {canManageLinks && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onCreateLink('team')}
              className="h-10 px-4 rounded-full bg-brand-500 hover:bg-brand-600 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm"
            >
              <Plus className="w-4 h-4" /> Team Register Link
            </button>
            <button
              type="button"
              onClick={() => onCreateLink('member')}
              className="h-10 px-4 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm"
            >
              <Users className="w-3.5 h-3.5 text-brand-400" /> Member Register Link
            </button>
          </div>
        )}
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {[
          { id: 'all', label: `All Links (${visibleLinks.length})` },
          { id: 'team', label: `Team Forms (${visibleLinks.filter((l) => l.type === 'team').length})` },
          { id: 'member', label: `Team Member (${visibleLinks.filter((l) => l.type === 'member').length})` }
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setFilterType(t.id as 'all' | 'team' | 'member')}
            className={`px-4 py-2 rounded-full text-xs font-bold whitespace-nowrap transition-all ${
              filterType === t.id
                ? 'bg-slate-900 text-white shadow-sm'
                : 'bg-white text-slate-600 border border-slate-200/70 hover:bg-slate-50'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Links Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {filtered.map((link, idx) => {
          const meta = typeMeta[link.type];
          const Icon = meta.icon;
          const team = link.teamId ? teams.find((t) => t.id === link.teamId) : null;
          const url = getPublicLinkUrl(link.type, link.token);
          const countdown = formatCountdown(link.expiresAt, nowMs);

          return (
            <motion.div
              key={link.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: idx * 0.04 }}
              className="bg-white rounded-[22px] p-5 shadow-card border border-slate-200/60 flex flex-col justify-between space-y-4"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border ${meta.badge}`}>
                    <Icon className="w-3.5 h-3.5" />
                    {meta.label}
                  </span>
                  <StatusPill status={link.effectiveStatus} />
                </div>

                <div>
                  <h3 className="text-base font-extrabold text-slate-900">{link.title}</h3>
                  {team && <div className="text-xs font-bold text-brand-600 mt-0.5">Club: {team.name}</div>}
                  {link.notes && <p className="text-xs text-slate-500 mt-1.5 line-clamp-2">{link.notes}</p>}
                </div>

                {/* Live Expiry Box */}
                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400 font-medium">Created:</span>
                    <span className="font-bold text-slate-700">{formatDateTime(link.createdAt)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400 font-medium">Expires At:</span>
                    <span className="font-extrabold text-slate-900">{formatDateTime(link.expiresAt)}</span>
                  </div>
                  <div className="flex items-center justify-between pt-1 border-t border-slate-200/70">
                    <span className="text-slate-500 font-semibold inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 text-brand-500" />
                      Time Left:
                    </span>
                    <span
                      className={`font-extrabold tabular-nums ${
                        countdown === 'Expired' ? 'text-rose-600' : 'text-brand-600'
                      }`}
                    >
                      {countdown}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400 font-medium">Submissions:</span>
                    <span className="font-extrabold text-slate-800 tabular-nums">
                      {link.usedCount} {link.maxUses ? `/ ${link.maxUses}` : '(Unlimited)'}
                    </span>
                  </div>
                </div>

                {/* Copyable URL */}
                <div className="flex items-center gap-1.5 p-1.5 pl-3 rounded-xl bg-slate-100 border border-slate-200/80">
                  <code className="text-[11px] font-semibold text-slate-700 truncate flex-1">{url}</code>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(url);
                      onToast('Invite link copied!');
                    }}
                    title="Copy URL"
                    className="p-1.5 rounded-lg bg-white hover:bg-brand-500 hover:text-white text-slate-700 shadow-sm transition-colors"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <a
                    href={url}
                    target="_blank"
                    rel="noreferrer"
                    title="Open Public Form"
                    className="p-1.5 rounded-lg bg-white hover:bg-slate-900 hover:text-white text-slate-700 shadow-sm transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>

              {/* Actions */}
              {canManageLinks && (
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 text-[11px]">
                  <button
                    type="button"
                    onClick={() => onExtendLink(link.id, 48)}
                    className="px-3 py-1.5 rounded-full bg-brand-50 hover:bg-brand-100 text-brand-700 font-bold inline-flex items-center gap-1"
                  >
                    <CalendarPlus className="w-3.5 h-3.5" /> +48h Expiry
                  </button>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onToggleLink(link.id, !link.isActive)}
                      className={`px-3 py-1.5 rounded-full font-bold inline-flex items-center gap-1 border ${
                        link.isActive
                          ? 'border-slate-200 text-slate-600 hover:bg-amber-50 hover:text-amber-700'
                          : 'border-brand-200 bg-brand-50 text-brand-700'
                      }`}
                    >
                      <Power className="w-3 h-3" /> {link.isActive ? 'Pause' : 'Enable'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteLink(link.id)}
                      title="Delete Link"
                      className="p-1.5 rounded-full border border-slate-200 text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}
