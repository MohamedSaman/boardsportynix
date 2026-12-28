import { useState } from 'react';
import { Search, FileSpreadsheet, AlertTriangle } from 'lucide-react';
import type { Player, Team } from '../types';
import { StatusPill, AppVerifiedBadge, CaptainBadge, isTeamCaptain } from '../components/StatusPill';

const SEVERE_FLAGS = new Set([
  'invalid_nic',
  'invalid_email',
  'invalid_phone',
  'suspect_dob',
  'duplicate_cross_club',
  'missing_release_letter'
]);

function getOpenFlags(p: Player): string[] {
  return (p.dataQualityFlags || []).filter((f) => SEVERE_FLAGS.has(f));
}

export function PlayersPage({
  players,
  teams,
  canEditTeams = false,
  onOpenExcelImport,
  onOpenPlayer
}: {
  players: Player[];
  teams: Team[];
  canEditTeams?: boolean;
  onOpenExcelImport?: () => void;
  onOpenPlayer: (playerId: string) => void;
}) {
  const [search, setSearch] = useState('');
  const [teamFilter, setTeamFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [verifyFilter, setVerifyFilter] = useState('All');
  const [visibleCount, setVisibleCount] = useState(80);

  const q = search.trim().toLowerCase();
  const verifiedTotal = players.filter((p) => p.appVerified).length;
  const flaggedTotal = players.filter((p) => getOpenFlags(p).length > 0).length;

  const filtered = players.filter((p) => {
    const team = teams.find((t) => t.id === p.teamId);
    const matchesQ =
      !q ||
      p.name.toLowerCase().includes(q) ||
      p.id.toLowerCase().includes(q) ||
      (p.nic || '').toLowerCase().includes(q) ||
      (p.nicNormalized || '').toLowerCase().includes(q) ||
      p.area.toLowerCase().includes(q) ||
      (p.email || '').toLowerCase().includes(q) ||
      (p.phone || '').toLowerCase().includes(q) ||
      (p.whatsapp || '').toLowerCase().includes(q) ||
      (team && team.name.toLowerCase().includes(q));
    const matchesTeam = teamFilter === 'All' || p.teamId === teamFilter;
    const matchesStatus = statusFilter === 'All' || p.status === statusFilter;
    const matchesVerify =
      verifyFilter === 'All' ||
      (verifyFilter === 'Verified' && Boolean(p.appVerified)) ||
      (verifyFilter === 'Pending' && p.verificationStatus === 'Pending Approval') ||
      (verifyFilter === 'Rejected' && p.verificationStatus === 'Rejected') ||
      (verifyFilter === 'Unverified' && !p.appVerified && !['Pending Approval', 'Rejected'].includes(p.verificationStatus || '')) ||
      (verifyFilter === 'AccountMissing' && Boolean(p.appAccountMissing)) ||
      (verifyFilter === 'Flagged' && getOpenFlags(p).length > 0);
    return matchesQ && matchesTeam && matchesStatus && matchesVerify;
  });

  const shown = filtered.slice(0, visibleCount);

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-[22px] p-5 sm:p-6 shadow-card border border-slate-200/60 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">Player Registry &amp; Verification</h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              Verify which Vavuniya club any player belongs to, inspect NIC/phone quality flags, or transfer squads.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
            {canEditTeams && onOpenExcelImport && (
              <button
                type="button"
                onClick={onOpenExcelImport}
                className="h-9 px-3.5 rounded-full border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold inline-flex items-center gap-1.5"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                <span>Import Excel (.xlsx)</span>
              </button>
            )}
            <span className="px-3 py-1.5 rounded-full bg-emerald-50 text-emerald-700 text-xs font-extrabold border border-emerald-200">
              {verifiedTotal} App Verified
            </span>
            {flaggedTotal > 0 && (
              <button
                type="button"
                onClick={() => setVerifyFilter(verifyFilter === 'Flagged' ? 'All' : 'Flagged')}
                className={`px-3 py-1.5 rounded-full text-xs font-extrabold border inline-flex items-center gap-1 transition-colors ${
                  verifyFilter === 'Flagged'
                    ? 'bg-amber-500 text-white border-amber-500'
                    : 'bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100'
                }`}
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>{flaggedTotal} Needs Review</span>
              </button>
            )}
            <span className="px-3.5 py-1.5 rounded-full bg-brand-50 text-brand-700 text-xs font-extrabold border border-brand-100">
              Showing {shown.length} of {filtered.length} Players
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="flex items-center gap-2 bg-slate-100 rounded-full px-4 h-10">
            <Search className="w-4 h-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setVisibleCount(80);
              }}
              placeholder="Search name, VAV ID, NIC, phone..."
              className="bg-transparent text-xs font-semibold text-slate-800 placeholder-slate-400 focus:outline-none w-full"
            />
          </div>
          <select
            value={teamFilter}
            onChange={(e) => {
              setTeamFilter(e.target.value);
              setVisibleCount(80);
            }}
            className="h-10 px-4 rounded-full bg-slate-100 text-xs font-bold text-slate-800 focus:outline-none"
          >
            <option value="All">All Clubs ({teams.length})</option>
            {teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setVisibleCount(80);
            }}
            className="h-10 px-4 rounded-full bg-slate-100 text-xs font-bold text-slate-800 focus:outline-none"
          >
            <option value="All">All Statuses</option>
            <option value="Active - Playing">Active - Playing</option>
            <option value="On Hold">On Hold</option>
            <option value="Suspended">Suspended</option>
            <option value="Injured">Injured</option>
            <option value="Inactive">Inactive</option>
            <option value="Free Agent">Free Agent</option>
          </select>
          <select
            value={verifyFilter}
            onChange={(e) => {
              setVerifyFilter(e.target.value);
              setVisibleCount(80);
            }}
            className="h-10 px-4 rounded-full bg-slate-100 text-xs font-bold text-slate-800 focus:outline-none"
          >
            <option value="All">Verification &amp; Quality: All</option>
            <option value="Verified">Sportynix App Verified</option>
            <option value="Pending">Pending Approval</option>
            <option value="Unverified">Unverified</option>
            <option value="Rejected">Rejected</option>
            <option value="AccountMissing">App Account Deleted</option>
            <option value="Flagged">Needs Admin Review ({flaggedTotal})</option>
          </select>
        </div>
      </div>

      <div className="bg-white rounded-[22px] shadow-card border border-slate-200/60 overflow-hidden">
        {/* Mobile Card View */}
        <div className="md:hidden divide-y divide-slate-100">
          {shown.map((p) => {
            const team = teams.find((t) => t.id === p.teamId);
            const openFlags = getOpenFlags(p);
            return (
              <div
                key={`mob-${p.id}`}
                onClick={() => onOpenPlayer(p.id)}
                className="p-4 flex items-center justify-between gap-3 active:bg-brand-50/60 cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={p.avatarUrl || '/avatars/player-1.svg'}
                    alt={p.name}
                    onError={(e) => {
                      e.currentTarget.src = '/avatars/player-1.svg';
                    }}
                    className="w-11 h-11 rounded-2xl object-cover bg-slate-100 border border-slate-200 shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="font-extrabold text-sm text-slate-900 flex items-center gap-1.5 min-w-0">
                      <span className="truncate">{p.name}</span>
                      {isTeamCaptain(p, team) && <CaptainBadge size="xs" />}
                    </div>
                    <div className="text-[11px] font-bold text-brand-700 font-mono">{p.id}</div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {team ? team.name : 'Unassigned'} • {p.role}
                    </div>
                    {openFlags.length > 0 && (
                      <div className="text-[10px] font-bold text-amber-700 mt-0.5">
                        ⚠ {openFlags.join(', ').replace(/_/g, ' ')}
                      </div>
                    )}
                  </div>
                </div>
                <div className="flex flex-col items-end gap-1 shrink-0">
                  <AppVerifiedBadge verified={p.appVerified} statusLabel={p.verificationStatus} compact />
                  <span className="text-[11px] font-bold text-brand-600">ID Card →</span>
                </div>
              </div>
            );
          })}
        </div>

        {/* Desktop Table View */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-100">
                <th className="py-3 px-5">Player</th>
                <th className="py-3 px-4">Registered Club</th>
                <th className="py-3 px-4">Role / NIC</th>
                <th className="py-3 px-4">Area</th>
                <th className="py-3 px-4">App Verification</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {shown.map((p) => {
                const team = teams.find((t) => t.id === p.teamId);
                const openFlags = getOpenFlags(p);
                return (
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
                          <div className="text-[11px] text-brand-700 font-mono font-bold flex items-center gap-2">
                            <span>{p.id}</span>
                            {openFlags.length > 0 && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-700 text-[9.5px] font-sans font-bold">
                                ⚠ {openFlags.length} flag{openFlags.length === 1 ? '' : 's'}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-bold text-slate-800">{team ? team.name : 'Unassigned'}</td>
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-slate-700">{p.role}</div>
                      <div className="text-[10.5px] font-mono text-slate-400">{p.nic || 'No NIC'}</div>
                    </td>
                    <td className="py-3.5 px-4 font-medium text-slate-500">{p.area}</td>
                    <td className="py-3.5 px-4">
                      <div className="flex flex-col items-start gap-1">
                        <AppVerifiedBadge verified={p.appVerified} statusLabel={p.verificationStatus} compact />
                        {(p.sportRate ?? 0) > 0 && (
                          <span className="text-[10px] font-bold text-emerald-700 tabular-nums">
                            Sport Rate: {p.sportRate}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <StatusPill status={p.status} />
                    </td>
                    <td className="py-3.5 px-5 text-right text-brand-600 font-bold">Inspect</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {filtered.length > visibleCount && (
          <div className="p-4 border-t border-slate-100 flex justify-center bg-slate-50/60">
            <button
              type="button"
              onClick={() => setVisibleCount((prev) => prev + 100)}
              className="h-9 px-5 rounded-full bg-white hover:bg-slate-100 border border-slate-200 text-xs font-extrabold text-slate-700"
            >
              Load More ({filtered.length - visibleCount} remaining)
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
