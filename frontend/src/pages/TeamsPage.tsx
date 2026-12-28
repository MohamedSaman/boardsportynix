import { useState } from 'react';
import { motion } from 'framer-motion';
import { Search, Plus, MapPin, ArrowRight, ArrowLeft, UserPlus, User, Phone, Trophy, Link2, Upload, Camera, Ban, PauseCircle, CheckCircle2, FileSpreadsheet, AlertTriangle } from 'lucide-react';
import type { Team, Player, Tournament } from '../types';
import { StatusPill, AppVerifiedBadge, CaptainBadge, isTeamCaptain } from '../components/StatusPill';

export function TeamsDirectoryPage({
  teams,
  players,
  canEditTeams,
  canManageLinks,
  onOpenTeam,
  onOpenRegisterTeam,
  onOpenExcelImport,
  onCreateTeamFormLink
}: {
  teams: Team[];
  players: Player[];
  canEditTeams: boolean;
  canManageLinks: boolean;
  onOpenTeam: (teamId: string) => void;
  onOpenRegisterTeam: () => void;
  onOpenExcelImport?: () => void;
  onCreateTeamFormLink: () => void;
}) {
  const [search, setSearch] = useState('');
  const q = search.trim().toLowerCase();
  const filtered = teams.filter(
    (t) => !q || t.name.toLowerCase().includes(q) || t.area.toLowerCase().includes(q) || t.captain.toLowerCase().includes(q)
  );

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-[22px] p-5 sm:p-6 shadow-card border border-slate-200/60 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">Vavuniya Registered Cricket Clubs</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Inspect any club squad, ongoing tournaments, or share a timed Team Registration Form link.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2 bg-slate-100 rounded-full px-4 h-10 w-full sm:w-56">
            <Search className="w-4 h-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search club or area..."
              className="bg-transparent text-xs font-semibold text-slate-800 placeholder-slate-400 focus:outline-none w-full"
            />
          </div>
          {canManageLinks && (
            <button
              type="button"
              onClick={onCreateTeamFormLink}
              className="h-10 px-4 rounded-full border border-slate-200 hover:bg-slate-50 text-slate-800 text-xs font-bold flex items-center gap-1.5"
            >
              <Link2 className="w-3.5 h-3.5 text-brand-500" />
              <span>Team Register Link</span>
            </button>
          )}
          {canEditTeams && onOpenExcelImport && (
            <button
              type="button"
              onClick={onOpenExcelImport}
              className="h-10 px-4 rounded-full border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold flex items-center gap-1.5"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
              <span>Import Excel (.xlsx)</span>
            </button>
          )}
          {canEditTeams && (
            <button
              type="button"
              onClick={onOpenRegisterTeam}
              className="h-10 px-4 rounded-full bg-brand-500 hover:bg-brand-600 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm"
            >
              <Plus className="w-4 h-4" />
              <span>Add Club</span>
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {filtered.map((team, idx) => {
          const squad = players.filter((p) => p.teamId === team.id);
          const activeCount = squad.filter((p) => p.status === 'Active - Playing').length;
          return (
            <motion.div
              key={team.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: idx * 0.03 }}
              whileHover={{ y: -3 }}
              onClick={() => onOpenTeam(team.id)}
              className="bg-white rounded-[22px] overflow-hidden shadow-card hover:shadow-card-hover border border-slate-200/60 cursor-pointer group flex flex-col justify-between"
            >
              <div>
                <div className="h-24 w-full relative overflow-hidden bg-slate-900">
                  <img
                    src={team.coverUrl || '/grounds/ground-1.svg'}
                    alt={team.ground}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-900/75 via-transparent to-transparent" />
                  <div className="absolute top-2.5 right-2.5 flex flex-col items-end gap-1">
                    <StatusPill status={team.status} />
                  </div>
                  {team.logoUrl ? (
                    <img
                      src={team.logoUrl}
                      alt={team.name}
                      className="absolute bottom-2.5 left-4 w-11 h-11 rounded-xl object-cover shadow-lg border-2 border-white bg-white"
                    />
                  ) : (
                    <div
                      className="absolute bottom-2.5 left-4 w-10 h-10 rounded-xl text-white font-extrabold text-sm flex items-center justify-center shadow-lg border-2 border-white"
                      style={{ backgroundColor: team.accent }}
                    >
                      {team.shortCode}
                    </div>
                  )}
                  <div className="absolute bottom-2.5 right-2.5">
                    <AppVerifiedBadge verified={team.appVerified} statusLabel={team.verificationStatus} compact />
                  </div>
                </div>
                <div className="p-5 pt-3.5">
                <h3 className="text-base font-extrabold text-slate-900 group-hover:text-brand-600 transition-colors">
                  {team.name}
                </h3>
                <div className="text-xs font-medium text-slate-400 mt-0.5 flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-brand-500" />
                  <span>{team.area}</span>
                </div>
                {(team.flaggedPlayersCount ?? 0) > 0 && (
                  <div className="mt-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-700 text-[10px] font-bold">
                    <AlertTriangle className="w-3 h-3" />
                    <span>{team.flaggedPlayersCount} review flag{team.flaggedPlayersCount === 1 ? '' : 's'}</span>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2 mt-4">
                  <div className="rounded-xl bg-slate-50 p-2.5 border border-slate-100">
                    <div className="text-lg font-extrabold text-slate-900 tabular-nums">{squad.length}</div>
                    <div className="text-[10px] font-semibold text-slate-400">
                      {team.verifiedPlayersCount || 0} App Verified • {activeCount} Active
                    </div>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-2.5 border border-slate-100">
                    <div className="text-lg font-extrabold text-slate-900 tabular-nums">{team.winRate}%</div>
                    <div className="text-[10px] font-semibold text-slate-400">{team.tournamentsCount} Tournaments</div>
                  </div>
                </div>
                </div>
              </div>

              <div className="px-5 pb-5 pt-3.5 border-t border-slate-100 flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-500">
                  Capt: <strong className="text-slate-800">{team.captain}</strong>
                </span>
                <span className="font-bold text-brand-600 group-hover:translate-x-0.5 transition-transform inline-flex items-center gap-1">
                  Squad <ArrowRight className="w-3.5 h-3.5" />
                </span>
              </div>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}

export function TeamDetailPage({
  team,
  players,
  tournaments,
  canEditTeams,
  canEditPlayers,
  canManageLinks,
  onBack,
  onOpenPlayer,
  onOpenAddPlayer,
  onOpenBulkImport,
  onCreateMemberInviteLink,
  onUpdateTeamLogo,
  onUpdateTeamStatus
}: {
  team: Team;
  players: Player[];
  tournaments: Tournament[];
  canEditTeams: boolean;
  canEditPlayers: boolean;
  canManageLinks: boolean;
  onBack: () => void;
  onOpenPlayer: (playerId: string) => void;
  onOpenAddPlayer: (teamId: string) => void;
  onOpenBulkImport: (teamId: string) => void;
  onCreateMemberInviteLink: (teamId: string) => void;
  onUpdateTeamLogo: (teamId: string, logoUrl: string) => Promise<void>;
  onUpdateTeamStatus: (teamId: string, status: string, cascadePlayers: boolean) => Promise<void>;
}) {
  const [tab, setTab] = useState<'squad' | 'ongoing' | 'history'>('squad');
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const squad = players.filter((p) => p.teamId === team.id);
  const ongoing = tournaments.filter(
    (t) => t.status === 'Ongoing' && (t.organizerTeamId === team.id || t.participatingIds.includes(team.id))
  );
  const history = tournaments.filter(
    (t) => t.status === 'Completed' && (t.organizerTeamId === team.id || t.participatingIds.includes(team.id))
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 shadow-card border border-slate-200/60"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to All Clubs
        </button>
        <div className="flex flex-wrap items-center gap-2">
          {canManageLinks && (
            <button
              type="button"
              onClick={() => onCreateMemberInviteLink(team.id)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold shadow-sm"
            >
              <Link2 className="w-3.5 h-3.5 text-brand-400" />
              Member Register Link
            </button>
          )}
          {canEditPlayers && (
            <>
              <button
                type="button"
                onClick={() => onOpenBulkImport(team.id)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold shadow-sm"
              >
                <Upload className="w-3.5 h-3.5 text-brand-500" />
                Bulk Import (Excel)
              </button>
              <button
                type="button"
                onClick={() => onOpenAddPlayer(team.id)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-brand-500 hover:bg-brand-600 text-white text-xs font-bold shadow-sm"
              >
                <UserPlus className="w-4 h-4" />
                Add Player
              </button>
            </>
          )}
        </div>
      </div>

      <div className="bg-white rounded-[24px] p-5 sm:p-6 shadow-card border border-slate-200/60 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="flex items-center gap-4">
          <div className="relative shrink-0">
            {team.logoUrl ? (
              <img
                src={team.logoUrl}
                alt={team.name}
                className="w-16 h-16 sm:w-20 sm:h-20 rounded-3xl object-cover shadow-lg border-2 border-slate-200 bg-white"
              />
            ) : (
              <div
                className="w-16 h-16 sm:w-20 sm:h-20 rounded-3xl text-white font-extrabold text-2xl flex items-center justify-center shadow-lg"
                style={{ backgroundColor: team.accent }}
              >
                {team.shortCode}
              </div>
            )}
            {canEditTeams && (
              <label
                title="Upload Team Logo"
                className="cursor-pointer absolute -bottom-1.5 -right-1.5 w-7 h-7 rounded-full bg-slate-900 hover:bg-brand-600 text-white flex items-center justify-center shadow-md border-2 border-white transition-colors"
              >
                <Camera className={`w-3.5 h-3.5 ${uploadingLogo ? 'animate-pulse' : ''}`} />
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(ev) => {
                    const file = ev.target.files?.[0];
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onload = async () => {
                      if (typeof reader.result === 'string') {
                        setUploadingLogo(true);
                        try {
                          await onUpdateTeamLogo(team.id, reader.result);
                        } finally {
                          setUploadingLogo(false);
                        }
                      }
                    };
                    reader.readAsDataURL(file);
                  }}
                />
              </label>
            )}
          </div>
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">{team.name}</h1>
              <StatusPill status={team.status} />
              <AppVerifiedBadge verified={team.appVerified} statusLabel={team.verificationStatus} compact />
              {team.mobileTeamId && (
                <span
                  title="Created when the captain was verified. Verified players join it automatically."
                  className="inline-flex items-center px-2 py-0.5 rounded-full bg-brand-50 text-brand-700 border border-brand-200 text-[10px] font-extrabold"
                >
                  Team in Sportynix app
                </span>
              )}
              <span className="text-xs font-bold text-slate-400">{team.code}</span>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-semibold text-slate-500 mt-1.5">
              <span className="inline-flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-brand-500" /> {team.ground} ({team.area})
              </span>
              <span className="inline-flex items-center gap-1">
                <User className="w-3.5 h-3.5 text-brand-500" /> Captain: {team.captain}
              </span>
              <span className="inline-flex items-center gap-1">
                <Phone className="w-3.5 h-3.5 text-brand-500" /> {team.phone}
              </span>
            </div>
            {canEditTeams && (
              <div className="flex flex-wrap items-center gap-2 mt-3 pt-2.5 border-t border-slate-100">
                <span className="text-[11px] font-bold text-slate-400">Club &amp; Squad Action:</span>
                <button
                  type="button"
                  disabled={updatingStatus || team.status === 'Active'}
                  onClick={async () => {
                    setUpdatingStatus(true);
                    try {
                      await onUpdateTeamStatus(team.id, 'Active', true);
                    } finally {
                      setUpdatingStatus(false);
                    }
                  }}
                  className="px-3 py-1 rounded-full bg-emerald-50 hover:bg-emerald-100 disabled:opacity-40 text-emerald-700 border border-emerald-200 text-[11px] font-bold inline-flex items-center gap-1"
                >
                  <CheckCircle2 className="w-3 h-3" /> Activate All
                </button>
                <button
                  type="button"
                  disabled={updatingStatus || team.status === 'On Hold'}
                  onClick={async () => {
                    setUpdatingStatus(true);
                    try {
                      await onUpdateTeamStatus(team.id, 'On Hold', true);
                    } finally {
                      setUpdatingStatus(false);
                    }
                  }}
                  className="px-3 py-1 rounded-full bg-amber-50 hover:bg-amber-100 disabled:opacity-40 text-amber-800 border border-amber-200 text-[11px] font-bold inline-flex items-center gap-1"
                >
                  <PauseCircle className="w-3 h-3" /> Hold Team &amp; Squad
                </button>
                <button
                  type="button"
                  disabled={updatingStatus || team.status === 'Suspended'}
                  onClick={async () => {
                    setUpdatingStatus(true);
                    try {
                      await onUpdateTeamStatus(team.id, 'Suspended', true);
                    } finally {
                      setUpdatingStatus(false);
                    }
                  }}
                  className="px-3 py-1 rounded-full bg-rose-50 hover:bg-rose-600 hover:text-white disabled:opacity-40 text-rose-700 border border-rose-200 text-[11px] font-bold inline-flex items-center gap-1 transition-colors"
                >
                  <Ban className="w-3 h-3" /> Suspend Team &amp; Players
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3 shrink-0">
          <div className="rounded-2xl bg-slate-50 border border-slate-100 px-4 py-3 text-center">
            <div className="text-xl font-extrabold text-slate-900 tabular-nums">{squad.length}</div>
            <div className="text-[11px] font-semibold text-slate-400">Squad Size</div>
          </div>
          <div className="rounded-2xl bg-slate-50 border border-slate-100 px-4 py-3 text-center">
            <div className="text-xl font-extrabold text-brand-600 tabular-nums">{ongoing.length}</div>
            <div className="text-[11px] font-semibold text-slate-400">Ongoing</div>
          </div>
          <div className="rounded-2xl bg-slate-50 border border-slate-100 px-4 py-3 text-center">
            <div className="text-xl font-extrabold text-slate-900 tabular-nums">{history.length}</div>
            <div className="text-[11px] font-semibold text-slate-400">History</div>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {[
          { id: 'squad', label: `Squad Roster (${squad.length} Players)` },
          { id: 'ongoing', label: `Ongoing Tournaments (${ongoing.length})` },
          { id: 'history', label: `Tournament History (${history.length})` }
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as 'squad' | 'ongoing' | 'history')}
            className={`px-4 py-2.5 rounded-full text-xs font-bold transition-all whitespace-nowrap ${
              tab === t.id ? 'bg-slate-900 text-white shadow-sm' : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200/70'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'squad' ? (
        <div className="bg-white rounded-[22px] shadow-card border border-slate-200/60 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <span className="text-sm font-extrabold text-slate-900">
              Registered Players — Tap any player for ID Card
            </span>
            <span className="text-xs font-bold text-brand-600">
              {squad.filter((p) => p.status === 'Active - Playing').length} Active
            </span>
          </div>
          {/* Mobile Squad Cards */}
          <div className="md:hidden divide-y divide-slate-100">
            {squad.map((p) => (
              <div
                key={`sq-mob-${p.id}`}
                onClick={() => onOpenPlayer(p.id)}
                className="p-4 flex items-center justify-between gap-3 active:bg-brand-50/50 cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={p.avatarUrl || '/avatars/player-1.svg'}
                    alt={p.name}
                    onError={(e) => {
                      e.currentTarget.src = '/avatars/player-1.svg';
                    }}
                    className="w-10 h-10 rounded-2xl object-cover bg-slate-100 border border-slate-200 shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="font-extrabold text-xs text-slate-900 flex items-center gap-1.5 min-w-0">
                      <span className="truncate">{p.name}</span>
                      {isTeamCaptain(p, team) && <CaptainBadge size="xs" />}
                    </div>
                    <div className="text-[10px] font-mono font-bold text-brand-700">{p.id} • #{p.jersey}</div>
                    <div className="text-[11px] text-slate-500">{p.role}</div>
                  </div>
                </div>
                <AppVerifiedBadge verified={p.appVerified} statusLabel={p.verificationStatus} compact />
              </div>
            ))}
          </div>
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-100">
                  <th className="py-3 px-5">Player</th>
                  <th className="py-3 px-4">Role</th>
                  <th className="py-3 px-4">Area</th>
                  <th className="py-3 px-4 text-right">Matches</th>
                  <th className="py-3 px-4 text-right">Runs / Wkts</th>
                  <th className="py-3 px-4">App Verification</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-5 text-right">Profile</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {squad.map((p) => (
                  <tr
                    key={p.id}
                    onClick={() => onOpenPlayer(p.id)}
                    className="hover:bg-brand-50/40 cursor-pointer transition-colors group"
                  >
                    <td className="py-3.5 px-5">
                      <div className="flex items-center gap-3">
                        <img
                          src={p.avatarUrl || '/avatars/player-1.svg'}
                          alt={p.name}
                          onError={(e) => {
                            e.currentTarget.src = '/avatars/player-1.svg';
                          }}
                          className="w-10 h-10 rounded-2xl object-cover bg-slate-100 border border-slate-200 shrink-0"
                        />
                        <div>
                          <div className="font-extrabold text-slate-900 group-hover:text-brand-700 flex items-center gap-1.5">
                            <span>{p.name}</span>
                            {isTeamCaptain(p, team) && <CaptainBadge size="sm" />}
                          </div>
                          <div className="text-[11px] text-brand-700 font-mono font-bold">{p.id} • #{p.jersey}</div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-bold text-slate-700">{p.role}</td>
                    <td className="py-3.5 px-4 font-medium text-slate-500">{p.area}</td>
                    <td className="py-3.5 px-4 text-right font-bold text-slate-800 tabular-nums">{p.matches}</td>
                    <td className="py-3.5 px-4 text-right font-bold text-slate-800 tabular-nums">
                      {p.runs} / <span className="text-brand-600">{p.wickets}</span>
                    </td>
                    <td className="py-3.5 px-4">
                      <AppVerifiedBadge verified={p.appVerified} statusLabel={p.verificationStatus} compact />
                    </td>
                    <td className="py-3.5 px-4">
                      <StatusPill status={p.status} />
                    </td>
                    <td className="py-3.5 px-5 text-right text-brand-600 font-bold">Verify →</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {(tab === 'ongoing' ? ongoing : history).map((trn) => (
            <div key={trn.id} className="bg-white rounded-[22px] p-5 shadow-card border border-slate-200/60 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[11px] font-bold text-slate-400">
                    {trn.code} • {trn.format}
                  </span>
                  <h3 className="text-base font-extrabold text-slate-900 mt-0.5">{trn.name}</h3>
                </div>
                <StatusPill status={trn.status} />
              </div>
              <div className="flex flex-wrap gap-3 text-xs font-semibold text-slate-500">
                <span>
                  Organizer: <strong className="text-slate-800">{trn.organizerName}</strong>
                </span>
                <span>
                  Venue: <strong className="text-slate-800">{trn.venue}</strong>
                </span>
              </div>
              <div className="text-xs font-medium text-slate-400">
                {trn.dates} • {trn.teamsCount} Teams
              </div>
              {trn.champion ? (
                <div className="pt-2 border-t border-slate-100 text-xs font-bold text-amber-700 flex items-center gap-1.5">
                  <Trophy className="w-4 h-4" /> Champion: {trn.champion}
                </div>
              ) : (
                <div className="pt-2">
                  <div className="flex justify-between text-[11px] font-bold text-slate-500 mb-1">
                    <span>Stage: {trn.stage}</span>
                    <span>{trn.progress}%</span>
                  </div>
                  <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                    <div className="h-full bg-brand-500 rounded-full" style={{ width: `${trn.progress}%` }} />
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
