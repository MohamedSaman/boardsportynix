import { useState } from 'react';
import { Search } from 'lucide-react';
import type { Player, Team } from '../types';
import { StatusPill } from '../components/StatusPill';
import { getInitials } from '../utils/format';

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

  const q = search.trim().toLowerCase();
  const filtered = players.filter((p) => {
    const team = teams.find((t) => t.id === p.teamId);
    const matchesQ =
      !q ||
      p.name.toLowerCase().includes(q) ||
      p.id.toLowerCase().includes(q) ||
      p.area.toLowerCase().includes(q) ||
      (team && team.name.toLowerCase().includes(q));
    const matchesTeam = teamFilter === 'All' || p.teamId === teamFilter;
    const matchesStatus = statusFilter === 'All' || p.status === statusFilter;
    return matchesQ && matchesTeam && matchesStatus;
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
          <span className="px-3.5 py-1.5 rounded-full bg-brand-50 text-brand-700 text-xs font-extrabold border border-brand-100 self-start sm:self-center">
            Showing {filtered.length} of {players.length} Players
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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
            <option value="Injured">Injured</option>
            <option value="Inactive">Inactive</option>
            <option value="Free Agent">Free Agent</option>
          </select>
        </div>
      </div>

      <div className="bg-white rounded-[22px] shadow-card border border-slate-200/60 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-100">
                <th className="py-3 px-5">Player</th>
                <th className="py-3 px-4">Registered Club</th>
                <th className="py-3 px-4">Role</th>
                <th className="py-3 px-4">Area</th>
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
                        <div className="w-9 h-9 rounded-full bg-brand-50 text-brand-700 font-extrabold text-xs flex items-center justify-center shrink-0">
                          {getInitials(p.name)}
                        </div>
                        <div>
                          <div className="font-extrabold text-slate-900 group-hover:text-brand-700">{p.name}</div>
                          <div className="text-[11px] text-slate-400 font-medium">{p.id}</div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-bold text-slate-800">{team ? team.name : 'Unassigned'}</td>
                    <td className="py-3.5 px-4 font-semibold text-slate-600">{p.role}</td>
                    <td className="py-3.5 px-4 font-medium text-slate-500">{p.area}</td>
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
