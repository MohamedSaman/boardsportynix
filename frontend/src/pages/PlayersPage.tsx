import { useState } from 'react';
import { Search } from 'lucide-react';
import type { Player, Team } from '../types';
import { StatusPill, AppVerifiedBadge, CaptainBadge, isTeamCaptain } from '../components/StatusPill';

export function PlayersPage({
  players,
  teams,
  onOpenPlayer
}: {
  players: Player[];
  teams: Team[];
  onOpenPlayer: (playerId: string) => void;
}) {
  const [search, setSearch] = useState('');
  const [teamFilter, setTeamFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [verifyFilter, setVerifyFilter] = useState('All');

  const q = search.trim().toLowerCase();
  const verifiedTotal = players.filter((p) => p.appVerified).length;
  const filtered = players.filter((p) => {
    const team = teams.find((t) => t.id === p.teamId);
    const matchesQ =
      !q ||
      p.name.toLowerCase().includes(q) ||
      p.id.toLowerCase().includes(q) ||
      p.area.toLowerCase().includes(q) ||
      (p.email || '').toLowerCase().includes(q) ||
      (p.phone || '').toLowerCase().includes(q) ||
      (team && team.name.toLowerCase().includes(q));
    const matchesTeam = teamFilter === 'All' || p.teamId === teamFilter;
    const matchesStatus = statusFilter === 'All' || p.status === statusFilter;
    const matchesVerify =
      verifyFilter === 'All' ||
      (verifyFilter === 'Verified' && Boolean(p.appVerified)) ||
      (verifyFilter === 'Unverified' && !p.appVerified);
    return matchesQ && matchesTeam && matchesStatus && matchesVerify;
  });

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-[22px] p-5 sm:p-6 shadow-card border border-slate-200/60 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">Player Registry & Verification</h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              Verify which Vavuniya club any player belongs to, check eligibility, or transfer squads.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
            <span className="px-3 py-1.5 rounded-full bg-emerald-50 text-emerald-700 text-xs font-extrabold border border-emerald-200">
              {verifiedTotal} App Verified
            </span>
            <span className="px-3.5 py-1.5 rounded-full bg-brand-50 text-brand-700 text-xs font-extrabold border border-brand-100">
              Showing {filtered.length} of {players.length} Players
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="flex items-center gap-2 bg-slate-100 rounded-full px-4 h-10">
            <Search className="w-4 h-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search player name, ID, area..."
              className="bg-transparent text-xs font-semibold text-slate-800 placeholder-slate-400 focus:outline-none w-full"
            />
          </div>
          <select
            value={teamFilter}
            onChange={(e) => setTeamFilter(e.target.value)}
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
            onChange={(e) => setStatusFilter(e.target.value)}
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
            onChange={(e) => setVerifyFilter(e.target.value)}
            className="h-10 px-4 rounded-full bg-slate-100 text-xs font-bold text-slate-800 focus:outline-none"
          >
            <option value="All">App Verification: All</option>
            <option value="Verified">Sportynix App Verified</option>
            <option value="Unverified">Unverified (Pending App Login)</option>
          </select>
        </div>
      </div>

      <div className="bg-white rounded-[22px] shadow-card border border-slate-200/60 overflow-hidden">
        {/* Mobile Card View */}
        <div className="md:hidden divide-y divide-slate-100">
          {filtered.slice(0, 80).map((p) => {
            const team = teams.find((t) => t.id === p.teamId);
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
                <th className="py-3 px-4">Role</th>
                <th className="py-3 px-4">Area</th>
                <th className="py-3 px-4">App Verification</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filtered.slice(0, 80).map((p) => {
                const team = teams.find((t) => t.id === p.teamId);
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
                          className="w-10 h-10 rounded-2xl object-cover bg-slate-100 border border-slate-200 shrink-0"
                        />
                        <div>
                          <div className="font-extrabold text-slate-900 group-hover:text-brand-700 flex items-center gap-1.5">
                            <span>{p.name}</span>
                            {isTeamCaptain(p, team) && <CaptainBadge size="sm" />}
                          </div>
                          <div className="text-[11px] text-brand-700 font-mono font-bold">{p.id}</div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-bold text-slate-800">{team ? team.name : 'Unassigned'}</td>
                    <td className="py-3.5 px-4 font-semibold text-slate-600">{p.role}</td>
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
      </div>
    </div>
  );
}
