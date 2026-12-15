import { useState } from 'react';
import { motion } from 'framer-motion';
import { Plus, Trophy } from 'lucide-react';
import type { Team, Tournament } from '../types';
import { StatusPill } from '../components/StatusPill';

export function TournamentsPage({
  tournaments,
  teams,
  canEditTournaments,
  onOpenTeam,
  onOpenCreateTournament,
  onUpdateTournament
}: {
  tournaments: Tournament[];
  teams: Team[];
  canEditTournaments: boolean;
  onOpenTeam: (teamId: string) => void;
  onOpenCreateTournament: () => void;
  onUpdateTournament: (id: string, payload: Partial<Tournament>) => Promise<void>;
}) {
  const [tab, setTab] = useState<'Ongoing' | 'Completed'>('Ongoing');
  const list = tournaments.filter((t) => t.status === tab);

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-[22px] p-5 sm:p-6 shadow-card border border-slate-200/60 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">Vavuniya District Tournaments</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Track host clubs, live tournament progress, participating teams, and past champions.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <div className="inline-flex bg-slate-100 p-1 rounded-full text-xs font-bold">
            <button
              type="button"
              onClick={() => setTab('Ongoing')}
              className={`px-4 py-1.5 rounded-full transition-all ${
                tab === 'Ongoing' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
              }`}
            >
              Ongoing ({tournaments.filter((t) => t.status === 'Ongoing').length})
            </button>
            <button
              type="button"
              onClick={() => setTab('Completed')}
              className={`px-4 py-1.5 rounded-full transition-all ${
                tab === 'Completed' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
              }`}
            >
              History ({tournaments.filter((t) => t.status === 'Completed').length})
            </button>
          </div>
          {canEditTournaments && (
            <button
              type="button"
              onClick={onOpenCreateTournament}
              className="h-10 px-4 rounded-full bg-brand-500 hover:bg-brand-600 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm"
            >
              <Plus className="w-4 h-4" />
              <span>Host New</span>
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {list.map((trn, idx) => (
          <motion.div
            key={trn.id}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: idx * 0.04 }}
            className="bg-white rounded-[22px] p-5 shadow-card border border-slate-200/60 flex flex-col justify-between space-y-4"
          >
            <div>
              <div className="flex items-start justify-between gap-2 mb-2">
                <span className="text-xs font-extrabold text-brand-600">{trn.code}</span>
                <StatusPill status={trn.status} />
              </div>
              <h3 className="text-base font-extrabold text-slate-900">{trn.name}</h3>
              <div className="text-xs font-semibold text-slate-500 mt-1">
                {trn.format} • {trn.dates}
              </div>

              <div className="mt-4 space-y-2 text-xs">
                <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                  <span className="text-slate-400 font-medium">Hosted By</span>
                  {trn.organizerTeamId ? (
                    <button
                      type="button"
                      onClick={() => onOpenTeam(trn.organizerTeamId!)}
                      className="font-extrabold text-brand-600 hover:underline"
                    >
                      {trn.organizerName}
                    </button>
                  ) : (
                    <span className="font-extrabold text-slate-800">{trn.organizerName}</span>
                  )}
                </div>
                <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                  <span className="text-slate-400 font-medium">Venue</span>
                  <span className="font-bold text-slate-800">{trn.venue}</span>
                </div>
                <div className="flex items-center justify-between py-1.5">
                  <span className="text-slate-400 font-medium">Teams Entered</span>
                  <span className="font-bold text-slate-800">{trn.teamsCount} Clubs</span>
                </div>
              </div>
            </div>

            <div>
              <div className="text-[11px] font-bold text-slate-400 mb-2">Featured Clubs</div>
              <div className="flex flex-wrap gap-1.5 mb-3">
                {trn.participatingIds.map((tid) => {
                  const club = teams.find((t) => t.id === tid);
                  return club ? (
                    <button
                      key={tid}
                      type="button"
                      onClick={() => onOpenTeam(club.id)}
                      className="px-2.5 py-1 rounded-full bg-slate-100 hover:bg-brand-50 hover:text-brand-700 text-[11px] font-bold text-slate-700"
                    >
                      {club.name}
                    </button>
                  ) : null;
                })}
              </div>

              {trn.champion ? (
                <div className="p-3 rounded-2xl bg-amber-50 border border-amber-100 flex items-center gap-2 text-xs font-extrabold text-amber-800">
                  <Trophy className="w-4 h-4 text-amber-600" />
                  <span>Champion: {trn.champion}</span>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex justify-between text-[11px] font-bold text-slate-600">
                    <span>{trn.stage}</span>
                    <span>{trn.progress}%</span>
                  </div>
                  <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                    <div className="h-full bg-brand-500 rounded-full transition-all" style={{ width: `${trn.progress}%` }} />
                  </div>
                  {canEditTournaments && (
                    <div className="flex items-center justify-between pt-2">
                      <select
                        value={trn.stage}
                        onChange={(e) => {
                          const stage = e.target.value;
                          const progress =
                            stage === 'Opening Round'
                              ? 20
                              : stage === 'Group Stage'
                                ? 45
                                : stage === 'Quarter-Finals'
                                  ? 68
                                  : stage === 'Semi-Finals'
                                    ? 85
                                    : 95;
                          onUpdateTournament(trn.id, { stage, progress });
                        }}
                        className="h-8 px-2.5 rounded-full border border-slate-200 text-[11px] font-bold text-slate-700 bg-slate-50"
                      >
                        <option>Opening Round</option>
                        <option>Group Stage</option>
                        <option>Quarter-Finals</option>
                        <option>Semi-Finals</option>
                        <option>Final Match</option>
                      </select>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateTournament(trn.id, {
                            status: 'Completed',
                            progress: 100,
                            stage: 'Completed',
                            champion: trn.organizerName
                          })
                        }
                        className="h-8 px-3 rounded-full bg-slate-900 hover:bg-brand-600 text-white text-[11px] font-bold transition-colors"
                      >
                        Mark Completed
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </motion.div>
        ))}
      </div>
    </div>
  );
}
