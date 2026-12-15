import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ShieldCheck,
  Award,
  ChevronLeft,
  ChevronRight,
  ArrowRight,
  MapPin,
  Phone,
  Users,
  Trophy,
  BarChart3,
  Link2,
  Clock
} from 'lucide-react';
import type { Team, Player, Tournament, TeamRequest, Enquiry, RegistrationLink, ViewKey } from '../types';
import { VavuniyaMap } from '../components/VavuniyaMap';
import { AnimatedNumber } from '../components/StatusPill';
import { formatCountdown, getInitials } from '../utils/format';

interface DashboardPageProps {
  teams: Team[];
  players: Player[];
  tournaments: Tournament[];
  requests: TeamRequest[];
  enquiries: Enquiry[];
  links: RegistrationLink[];
  canManageLinks?: boolean;
  onNavigate: (view: ViewKey) => void;
  onOpenTeam: (teamId: string) => void;
  onOpenPlayer: (playerId: string) => void;
  onQuickCreateLink: () => void;
  onToast: (msg: string) => void;
}

const monthlyBars = [
  { h: 38, active: false, label: 'Jul W1' },
  { h: 48, active: false, label: 'Jul W2' },
  { h: 30, active: false, label: 'Jul W3' },
  { h: 52, active: false, label: 'Jul W4' },
  { h: 64, active: false, label: 'Aug W1' },
  { h: 44, active: false, label: 'Aug W2' },
  { h: 58, active: false, label: 'Aug W3' },
  { h: 41, active: false, label: 'Aug W4' },
  { h: 68, active: false, label: 'Sep W1' },
  { h: 50, active: false, label: 'Sep W2' },
  { h: 62, active: true, label: 'Oct W1' },
  { h: 78, active: true, label: 'Oct W2' },
  { h: 66, active: true, label: 'Oct W3' },
  { h: 86, active: true, label: 'Oct W4' },
  { h: 72, active: true, label: 'Nov W1' },
  { h: 94, active: true, label: 'Nov W2' },
  { h: 81, active: true, label: 'Nov W3' },
  { h: 100, active: true, label: 'Dec W1' },
  { h: 88, active: true, label: 'Dec W2' },
  { h: 76, active: true, label: 'Dec W3' }
];

export function DashboardPage({
  teams,
  players,
  tournaments,
  requests,
  enquiries,
  links,
  canManageLinks = true,
  onNavigate,
  onOpenTeam,
  onOpenPlayer,
  onQuickCreateLink,
  onToast
}: DashboardPageProps) {
  const [featuredIndex, setFeaturedIndex] = useState(0);
  const [selectedPinId, setSelectedPinId] = useState(teams[0]?.id || 'team-rafa');
  const [rightChartMode, setRightChartMode] = useState<'stats' | 'players'>('stats');
  const [hoveredBar, setHoveredBar] = useState<number | null>(null);

  const safeIndex = teams.length ? featuredIndex % teams.length : 0;
  const featuredTeam = teams[safeIndex] || teams[0];
  const prevTeam = teams[(safeIndex - 1 + teams.length) % Math.max(1, teams.length)];
  const nextTeam = teams[(safeIndex + 1) % Math.max(1, teams.length)];
  const featuredSquad = featuredTeam ? players.filter((p) => p.teamId === featuredTeam.id) : [];

  const ongoingTournaments = tournaments.filter((t) => t.status === 'Ongoing');
  const spotlightTournament = ongoingTournaments[0] || tournaments[0];
  const activePlayersCount = players.filter((p) => p.status === 'Active - Playing').length;
  const appVerifiedPlayersCount = players.filter((p) => p.appVerified).length;
  const activeRate = Math.round((activePlayersCount / Math.max(1, players.length)) * 100);
  const openEnquiriesCount = enquiries.filter((e) => e.status !== 'Resolved').length;
  const activeLinks = links.filter((l) => l.effectiveStatus === 'Active');
  const totalDistrictRuns = players.reduce((s, p) => s + p.runs, 0);

  const topPlayers = [...players]
    .sort((a, b) => b.runs + b.wickets * 18 - (a.runs + a.wickets * 18))
    .slice(0, 5);

  const cycleTeam = (delta: number) => {
    if (!teams.length) return;
    const nextIdx = (safeIndex + delta + teams.length) % teams.length;
    setFeaturedIndex(nextIdx);
    setSelectedPinId(teams[nextIdx].id);
  };

  return (
    <div className="space-y-5">
      {/* Interactive Vavuniya District Map */}
      <VavuniyaMap
        teams={teams}
        players={players}
        tournaments={tournaments}
        selectedPinId={selectedPinId}
        onSelectPin={(id) => {
          setSelectedPinId(id);
          const idx = teams.findIndex((t) => t.id === id);
          if (idx !== -1) setFeaturedIndex(idx);
        }}
        onOpenTeam={onOpenTeam}
      />

      {/* Active Registration Links Quick Strip */}
      <motion.section
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.05 }}
        className="bg-white rounded-[22px] px-5 py-3.5 shadow-card border border-slate-200/60 flex flex-wrap items-center justify-between gap-3"
      >
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-2xl bg-brand-50 text-brand-600 flex items-center justify-center shrink-0">
            <Link2 className="w-4 h-4" />
          </div>
          <div>
            <div className="text-xs font-extrabold text-slate-900 flex items-center gap-2">
              <span>Live Registration Invite Links</span>
              <span className="px-2 py-0.5 rounded-full bg-brand-500 text-white text-[10px] font-bold">
                {activeLinks.length} Active
              </span>
              <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                {appVerifiedPlayersCount}/{players.length} App Verified
              </span>
            </div>
            <div className="text-[11px] font-medium text-slate-400">
              {activeLinks[0]
                ? `Next expiring: "${activeLinks[0].title}" (${formatCountdown(activeLinks[0].expiresAt, Date.now())})`
                : 'Create timed registration links for clubs, squad members, or users'}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('links')}
            className="h-9 px-3.5 rounded-full border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-700 inline-flex items-center gap-1.5"
          >
            <Clock className="w-3.5 h-3.5 text-brand-500" /> Manage All Links
          </button>
          {canManageLinks && (
            <button
              type="button"
              onClick={onQuickCreateLink}
              className="h-9 px-4 rounded-full bg-brand-500 hover:bg-brand-600 text-white text-xs font-bold shadow-sm transition-colors"
            >
              + Create Link with Expiry
            </button>
          )}
        </div>
      </motion.section>

      {/* 3-Column Bento Grid */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left Column */}
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
          className="lg:col-span-4 flex flex-col gap-4"
        >
          {/* Registered Teams Sparkline Card */}
          <motion.div
            whileHover={{ y: -2 }}
            onClick={() => onNavigate('teams')}
            className="bg-white rounded-[22px] p-5 shadow-card hover:shadow-card-hover border border-slate-200/60 cursor-pointer transition-shadow"
          >
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2 text-slate-800 font-bold text-sm">
                <ShieldCheck className="w-4 h-4 text-brand-500" />
                <span>Registered Teams</span>
              </div>
              <span className="text-[11px] font-bold text-brand-600">View Directory →</span>
            </div>

            <div className="h-14 w-full mb-3">
              <svg className="w-full h-full" viewBox="0 0 320 60" preserveAspectRatio="none" fill="none">
                <defs>
                  <linearGradient id="sparkGradReact" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#0A8442" stopOpacity="0.24" />
                    <stop offset="100%" stopColor="#0A8442" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <path
                  d="M0 44 L25 41 L50 45 L75 33 L100 36 L125 27 L150 31 L175 22 L200 25 L225 14 L250 18 L275 10 L300 15 L320 8 L320 60 L0 60 Z"
                  fill="url(#sparkGradReact)"
                />
                <motion.path
                  pathLength={1}
                  strokeDasharray="1"
                  initial={{ strokeDashoffset: 1 }}
                  animate={{ strokeDashoffset: 0 }}
                  transition={{ duration: 1.1, ease: 'easeOut' }}
                  d="M0 44 L25 41 L50 45 L75 33 L100 36 L125 27 L150 31 L175 22 L200 25 L225 14 L250 18 L275 10 L300 15 L320 8"
                  stroke="#0A8442"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <div>
                <div className="text-3xl font-extrabold text-slate-900">
                  <AnimatedNumber value={teams.length} />
                </div>
                <div className="text-xs font-medium text-slate-400 mt-0.5">Active Vavuniya clubs</div>
              </div>
              <div>
                <div className="text-3xl font-extrabold text-slate-900">
                  <AnimatedNumber value={activeRate} suffix="%" />
                </div>
                <div className="text-xs font-medium text-slate-400 mt-0.5">Verified active squad</div>
              </div>
            </div>
          </motion.div>

          {/* 2x2 Mini KPI Grid */}
          <div className="grid grid-cols-2 gap-4 flex-1">
            <motion.div
              whileHover={{ y: -2 }}
              onClick={() => onNavigate('tournaments')}
              className="bg-white rounded-[22px] p-4 shadow-card hover:shadow-card-hover border border-slate-200/60 cursor-pointer flex flex-col justify-between"
            >
              <div className="text-xs font-bold text-slate-700">Ongoing Tournaments</div>
              <div className="flex items-end justify-between mt-4">
                <span className="text-2xl sm:text-[28px] font-extrabold text-slate-900 leading-none">
                  <AnimatedNumber value={ongoingTournaments.length} />
                </span>
                <div className="flex items-end gap-[3px] h-7">
                  {[16, 24, 12, 28, 20, 24].map((px, i) => (
                    <motion.span
                      key={i}
                      initial={{ height: 4 }}
                      animate={{ height: px }}
                      transition={{ delay: 0.2 + i * 0.05 }}
                      className={`w-1 rounded-full ${i % 2 === 0 ? 'bg-brand-500' : 'bg-brand-400'}`}
                    />
                  ))}
                </div>
              </div>
            </motion.div>

            <motion.div
              whileHover={{ y: -2 }}
              onClick={() => onNavigate('requests')}
              className="bg-white rounded-[22px] p-4 shadow-card hover:shadow-card-hover border border-slate-200/60 cursor-pointer flex flex-col justify-between"
            >
              <div className="text-xs font-bold text-slate-700">New Team Requests</div>
              <div className="flex items-center justify-between gap-2 mt-4">
                <span className="text-2xl sm:text-[28px] font-extrabold text-slate-900 leading-none">
                  <AnimatedNumber value={requests.length} />
                </span>
                <span className="px-2.5 py-1 rounded-full bg-brand-500 text-white text-[10px] font-bold whitespace-nowrap">
                  {requests.length > 0 ? 'Pending review' : 'All clear'}
                </span>
              </div>
            </motion.div>

            <motion.div
              whileHover={{ y: -2 }}
              onClick={() => onNavigate('players')}
              className="bg-white rounded-[22px] p-4 shadow-card hover:shadow-card-hover border border-slate-200/60 cursor-pointer flex flex-col justify-between"
            >
              <div className="text-xs font-bold text-slate-700">Total Players</div>
              <div className="flex items-end justify-between mt-4">
                <span className="text-2xl sm:text-[28px] font-extrabold text-slate-900 leading-none">
                  <AnimatedNumber value={players.length} />
                </span>
                <svg className="w-12 h-7" viewBox="0 0 50 28" fill="none">
                  <path
                    d="M2 24 L14 16 L24 20 L36 8 L48 4"
                    stroke="#0A8442"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
            </motion.div>

            <motion.div
              whileHover={{ y: -2 }}
              onClick={() => onNavigate('enquiries')}
              className="bg-white rounded-[22px] p-4 shadow-card hover:shadow-card-hover border border-slate-200/60 cursor-pointer flex flex-col justify-between"
            >
              <div className="text-xs font-bold text-slate-700">New Enquiries</div>
              <div className="flex items-end justify-between mt-4">
                <span className="text-2xl sm:text-[28px] font-extrabold text-slate-900 leading-none">
                  <AnimatedNumber value={openEnquiriesCount} />
                </span>
                <span className={`text-[11px] font-bold ${openEnquiriesCount > 0 ? 'text-amber-600' : 'text-brand-600'}`}>
                  {openEnquiriesCount > 0 ? 'Open tickets' : 'Resolved'}
                </span>
              </div>
            </motion.div>
          </div>
        </motion.div>

        {/* Center Column: Top Teams Animated Carousel */}
        {featuredTeam && (
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.16 }}
            className="lg:col-span-4 bg-white rounded-[22px] p-5 shadow-card border border-slate-200/60 flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2 text-slate-900 font-bold text-sm">
                  <Award className="w-4 h-4 text-brand-500" />
                  <span>Top Teams</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-slate-400">{teams.length} Total</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => cycleTeam(-1)}
                      className="w-7 h-7 rounded-full border border-slate-200 hover:bg-slate-100 flex items-center justify-center text-slate-600"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => cycleTeam(1)}
                      className="w-7 h-7 rounded-full border border-slate-200 hover:bg-slate-100 flex items-center justify-center text-slate-600"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5 mb-5">
                <div className="rounded-2xl border border-slate-100 bg-slate-50/70 p-3 text-center">
                  <div className="text-xl font-extrabold text-slate-900 tabular-nums">{featuredSquad.length}</div>
                  <div className="text-[11px] font-medium text-slate-400 mt-0.5">Squad</div>
                </div>
                <div className="rounded-2xl border border-slate-100 bg-slate-50/70 p-3 text-center">
                  <div className="text-xl font-extrabold text-slate-900 tabular-nums">{featuredTeam.winRate}%</div>
                  <div className="text-[11px] font-medium text-slate-400 mt-0.5">Win Rate</div>
                </div>
                <div className="rounded-2xl border border-slate-100 bg-slate-50/70 p-3 text-center">
                  <div className="text-xl font-extrabold text-slate-900 tabular-nums">{featuredTeam.tournamentsCount}</div>
                  <div className="text-[11px] font-medium text-slate-400 mt-0.5">Tournaments</div>
                </div>
              </div>

              {/* Animated Carousel Stage */}
              <div className="relative flex items-center justify-center py-3 overflow-hidden">
                {prevTeam && (
                  <button
                    type="button"
                    onClick={() => cycleTeam(-1)}
                    className="hidden sm:flex -ml-10 w-24 h-28 rounded-2xl bg-slate-100/80 border border-slate-200/70 opacity-45 scale-90 flex-col items-center justify-center hover:opacity-75 transition-all shrink-0"
                  >
                    <span className="text-sm font-extrabold text-slate-500">{prevTeam.shortCode}</span>
                    <span className="text-[10px] font-semibold text-slate-400 mt-1 truncate max-w-[76px]">
                      {prevTeam.name}
                    </span>
                  </button>
                )}

                <AnimatePresence mode="wait">
                  <motion.div
                    key={featuredTeam.id}
                    initial={{ opacity: 0, scale: 0.94, x: 14 }}
                    animate={{ opacity: 1, scale: 1, x: 0 }}
                    exit={{ opacity: 0, scale: 0.94, x: -14 }}
                    transition={{ type: 'spring', stiffness: 320, damping: 26 }}
                    onClick={() => onOpenTeam(featuredTeam.id)}
                    className="mx-3 flex-1 max-w-[240px] rounded-3xl bg-gradient-to-b from-slate-50 to-white border border-slate-200/80 shadow-md p-4 flex flex-col items-center text-center cursor-pointer group hover:border-brand-500/50"
                  >
                    {featuredTeam.logoUrl ? (
                      <img
                        src={featuredTeam.logoUrl}
                        alt={featuredTeam.name}
                        className="w-16 h-16 rounded-2xl object-cover shadow-lg mb-3 border border-slate-200 bg-white transition-transform group-hover:scale-105"
                      />
                    ) : (
                      <div
                        className="w-16 h-16 rounded-2xl flex items-center justify-center text-white text-xl font-extrabold shadow-lg mb-3 transition-transform group-hover:scale-105"
                        style={{ backgroundColor: featuredTeam.accent }}
                      >
                        {featuredTeam.shortCode}
                      </div>
                    )}
                    <div className="text-base font-extrabold text-slate-900 group-hover:text-brand-600 transition-colors">
                      {featuredTeam.name}
                    </div>
                    <div className="text-[11px] font-semibold text-slate-400 mt-0.5">{featuredTeam.area}</div>
                    <div className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-500">
                      <span>{featuredTeam.code}</span>
                      <span>•</span>
                      <span className="text-brand-600">Active</span>
                    </div>
                    <div className="mt-3 inline-flex items-center gap-1 text-[11px] font-bold text-brand-600 bg-brand-50 px-3 py-1 rounded-full group-hover:bg-brand-500 group-hover:text-white transition-colors">
                      <span>Inspect {featuredSquad.length} Players</span>
                      <ArrowRight className="w-3 h-3" />
                    </div>
                  </motion.div>
                </AnimatePresence>

                {nextTeam && (
                  <button
                    type="button"
                    onClick={() => cycleTeam(1)}
                    className="hidden sm:flex -mr-10 w-24 h-28 rounded-2xl bg-slate-100/80 border border-slate-200/70 opacity-45 scale-90 flex-col items-center justify-center hover:opacity-75 transition-all shrink-0"
                  >
                    <span className="text-sm font-extrabold text-slate-500">{nextTeam.shortCode}</span>
                    <span className="text-[10px] font-semibold text-slate-400 mt-1 truncate max-w-[76px]">
                      {nextTeam.name}
                    </span>
                  </button>
                )}
              </div>
            </div>

            <div className="pt-4 mt-2 border-t border-slate-100 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-10 h-10 rounded-full bg-slate-900 text-white text-xs font-extrabold flex items-center justify-center shrink-0">
                  {getInitials(featuredTeam.captain)}
                </div>
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-extrabold text-slate-900 truncate">{featuredTeam.captain}</div>
                  <div className="text-[11px] font-medium text-slate-400 truncate">{featuredTeam.captainRole}</div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedPinId(featuredTeam.id);
                    onToast(`Centered map pin on ${featuredTeam.name}`);
                  }}
                  title="Locate on Map"
                  className="w-9 h-9 rounded-full border border-slate-200 hover:bg-brand-50 hover:text-brand-600 flex items-center justify-center text-slate-600"
                >
                  <MapPin className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(featuredTeam.phone);
                    onToast(`Captain phone copied: ${featuredTeam.phone}`);
                  }}
                  title="Copy Captain Phone"
                  className="w-9 h-9 rounded-full border border-slate-200 hover:bg-brand-50 hover:text-brand-600 flex items-center justify-center text-slate-600"
                >
                  <Phone className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onOpenTeam(featuredTeam.id)}
                  title="Open Club Profile"
                  className="w-9 h-9 rounded-full border border-slate-200 hover:bg-brand-50 hover:text-brand-600 flex items-center justify-center text-slate-600"
                >
                  <Users className="w-4 h-4" />
                </button>
              </div>
            </div>
          </motion.div>
        )}

        {/* Right Column: Ongoing Tournament + Interactive Season Stats */}
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.22 }}
          className="lg:col-span-4 flex flex-col gap-4"
        >
          {spotlightTournament && (
            <motion.div
              whileHover={{ y: -2 }}
              onClick={() => onNavigate('tournaments')}
              className="bg-white rounded-[22px] p-5 shadow-card hover:shadow-card-hover border border-slate-200/60 cursor-pointer"
            >
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2 text-slate-900 font-bold text-sm">
                  <Trophy className="w-4 h-4 text-brand-500" />
                  <span>Ongoing Tournament</span>
                </div>
                <span className="text-xs font-bold text-slate-400 hover:text-brand-600">See all</span>
              </div>

              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-extrabold text-slate-900">{spotlightTournament.code}</span>
                    <span className="px-2 py-0.5 rounded-full bg-brand-500 text-white text-[10px] font-bold">
                      {spotlightTournament.stage}
                    </span>
                  </div>
                  <div className="text-xs font-bold text-slate-700 mt-1 truncate">{spotlightTournament.name}</div>
                  <div className="text-[11px] font-medium text-slate-400 truncate">
                    {spotlightTournament.venue} • Host: {spotlightTournament.organizerName}
                  </div>
                  <div className="mt-3.5 relative h-1.5 bg-slate-100 rounded-full">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${spotlightTournament.progress}%` }}
                      transition={{ duration: 0.8 }}
                      className="h-full bg-brand-500 rounded-full"
                    />
                  </div>
                </div>

                <div className="w-20 h-20 rounded-2xl bg-mapDark relative overflow-hidden shrink-0 border border-slate-800/40 flex items-center justify-center">
                  <svg className="absolute inset-0 w-full h-full opacity-45" viewBox="0 0 80 80" fill="none">
                    <path d="M0 24 L80 34 M28 0 L42 80 M0 60 L80 48" stroke="#475569" strokeWidth="2" />
                    <path d="M0 68 C25 60, 50 74, 80 62" stroke="#38BDF8" strokeWidth="4" />
                  </svg>
                  <div className="relative z-10 w-7 h-7 rounded-full bg-brand-500 text-white flex items-center justify-center shadow-lg shadow-brand-500/40">
                    <MapPin className="w-3.5 h-3.5" />
                  </div>
                </div>
              </div>
            </motion.div>
          )}

          {/* Season Performance / Top Players */}
          <div className="bg-white rounded-[22px] p-5 shadow-card border border-slate-200/60 flex-1 flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2 text-slate-900 font-bold text-sm">
                <BarChart3 className="w-4 h-4 text-brand-500" />
                <span>{rightChartMode === 'stats' ? 'Season Performance' : 'Top Players'}</span>
              </div>
              <div className="inline-flex items-center bg-slate-100 rounded-full p-0.5 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setRightChartMode('stats')}
                  className={`px-2.5 py-1 rounded-full transition-all ${
                    rightChartMode === 'stats' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
                  }`}
                >
                  Stats
                </button>
                <button
                  type="button"
                  onClick={() => setRightChartMode('players')}
                  className={`px-2.5 py-1 rounded-full transition-all ${
                    rightChartMode === 'players' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
                  }`}
                >
                  Top Players
                </button>
              </div>
            </div>

            {rightChartMode === 'stats' ? (
              <div>
                <div className="flex items-center gap-2.5 mb-4">
                  <span className="text-2xl sm:text-[28px] font-extrabold text-slate-900 tracking-tight">
                    <AnimatedNumber value={totalDistrictRuns} />
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-brand-500 text-white text-[11px] font-bold">
                    +32.2% runs
                  </span>
                  {hoveredBar !== null && (
                    <span className="ml-auto text-[11px] font-bold text-slate-500">
                      {monthlyBars[hoveredBar].label}: {monthlyBars[hoveredBar].h * 12} runs
                    </span>
                  )}
                </div>

                <div className="h-28 flex items-end justify-between gap-1 pt-2">
                  {monthlyBars.map((bar, idx) => (
                    <motion.div
                      key={idx}
                      initial={{ height: 0 }}
                      animate={{ height: `${bar.h}%` }}
                      transition={{ delay: 0.1 + idx * 0.02, type: 'spring', stiffness: 220, damping: 20 }}
                      onMouseEnter={() => setHoveredBar(idx)}
                      onMouseLeave={() => setHoveredBar(null)}
                      className={`flex-1 rounded-full cursor-pointer transition-colors ${
                        hoveredBar === idx
                          ? 'bg-slate-900'
                          : bar.active
                            ? 'bg-brand-500'
                            : 'bg-slate-200'
                      }`}
                    />
                  ))}
                </div>
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-400 mt-2.5 px-1">
                  <span>Jul</span>
                  <span>Aug</span>
                  <span>Sep</span>
                  <span>Oct</span>
                  <span>Nov</span>
                  <span>Dec</span>
                </div>
              </div>
            ) : (
              <div className="space-y-2 mt-1">
                {topPlayers.map((p, idx) => {
                  const club = teams.find((t) => t.id === p.teamId);
                  return (
                    <div
                      key={p.id}
                      onClick={() => onOpenPlayer(p.id)}
                      className="flex items-center justify-between p-2 rounded-xl hover:bg-slate-50 cursor-pointer transition-colors group"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-5 text-[11px] font-extrabold text-slate-400">#{idx + 1}</span>
                        <img
                          src={p.avatarUrl || '/avatars/player-1.svg'}
                          alt={p.name}
                          className="w-9 h-9 rounded-xl object-cover bg-slate-100 border border-slate-200 shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-extrabold text-slate-900 group-hover:text-brand-600 truncate">
                            {p.name}
                          </div>
                          <div className="text-[10px] font-semibold text-slate-400 truncate">
                            <span className="font-mono text-brand-700">{p.id}</span> • {club ? club.name : 'Free Agent'}
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-xs font-extrabold text-slate-900 tabular-nums">{p.runs} runs</div>
                        <div className="text-[10px] font-semibold text-brand-600 tabular-nums">{p.wickets} wkts</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </motion.div>
      </section>
    </div>
  );
}
