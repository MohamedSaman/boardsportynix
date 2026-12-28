import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Check, Plus, RefreshCw, Smartphone, Trophy, X } from 'lucide-react';
import type { Player, Team, Tournament } from '../types';
import { StatusPill } from '../components/StatusPill';
import { TournamentDetails } from '../components/TournamentDetails';

type Tab = 'Pending Approval' | 'Ongoing' | 'Completed';

export function TournamentsPage({
  tournaments,
  teams,
  players,
  canEditTournaments,
  onOpenTeam,
  onOpenPlayer,
  onOpenCreateTournament,
  onRefresh,
  onDecide,
  onUpdateTournament
}: {
  tournaments: Tournament[];
  teams: Team[];
  players: Player[];
  canEditTournaments: boolean;
  onOpenTeam: (teamId: string) => void;
  onOpenPlayer: (playerId: string) => void;
  onOpenCreateTournament: () => void;
  onRefresh: () => Promise<void>;
  onDecide: (id: string, decision: 'approve' | 'reject', note: string) => Promise<boolean>;
  onUpdateTournament: (id: string, payload: Partial<Tournament>) => Promise<void>;
}) {
  const inTab = (t: Tournament, name: Tab) =>
    name === 'Completed' ? t.status === 'Completed' || t.status === 'Rejected' : t.status === name;
  const count = (name: Tab) => tournaments.filter((t) => inTab(t, name)).length;

  const [tab, setTab] = useState<Tab>(count('Pending Approval') ? 'Pending Approval' : 'Ongoing');
  const [refreshing, setRefreshing] = useState(false);
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const list = tournaments.filter((t) => inTab(t, tab));

  const refresh = async () => {
    setRefreshing(true);
    await onRefresh();
    setRefreshing(false);
  };
  // Clubs create tournaments in the app, so look for new ones whenever this page opens
  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Open on what needs a decision: once, when the first tournaments waiting for approval arrive
  const waiting = count('Pending Approval');
  const shownWaiting = useRef(waiting > 0);
  useEffect(() => {
    if (waiting > 0 && !shownWaiting.current) {
      shownWaiting.current = true;
      setTab('Pending Approval');
    }
  }, [waiting]);

  const decide = async (id: string, decision: 'approve' | 'reject') => {
    setSaving(id);
    const saved = await onDecide(id, decision, decision === 'reject' ? reason.trim() : '');
    setSaving(null);
    if (saved) {
      setRejecting(null);
      setReason('');
    }
  };

  if (openId) {
    return (
      <TournamentDetails
        tournamentId={openId}
        teams={teams}
        players={players}
        onOpenPlayer={onOpenPlayer}
        canEditTournaments={canEditTournaments}
        onBack={() => setOpenId(null)}
        onOpenTeam={onOpenTeam}
        onSavePrizes={onUpdateTournament}
      />
    );
  }

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-[22px] p-5 sm:p-6 shadow-card border border-slate-200/60 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">Vavuniya District Tournaments</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Approve tournaments that clubs create in the Sportynix app, then follow their teams and progress.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <div className="inline-flex bg-slate-100 p-1 rounded-full text-xs font-bold">
            <button
              type="button"
              onClick={() => setTab('Pending Approval')}
              className={`px-4 py-1.5 rounded-full transition-all ${
                tab === 'Pending Approval' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
              }`}
            >
              Waiting ({count('Pending Approval')})
            </button>
            <button
              type="button"
              onClick={() => setTab('Ongoing')}
              className={`px-4 py-1.5 rounded-full transition-all ${
                tab === 'Ongoing' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
              }`}
            >
              Ongoing ({count('Ongoing')})
            </button>
            <button
              type="button"
              onClick={() => setTab('Completed')}
              className={`px-4 py-1.5 rounded-full transition-all ${
                tab === 'Completed' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
              }`}
            >
              History ({count('Completed')})
            </button>
          </div>
          <button
            type="button"
            onClick={refresh}
            disabled={refreshing}
            title="Read tournaments from the Sportynix app again"
            aria-label="Refresh tournaments"
            className="h-10 w-10 rounded-full border border-slate-200 bg-white text-slate-600 hover:text-brand-600 flex items-center justify-center disabled:opacity-60"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
          </button>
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

      {list.length === 0 && (
        <div className="bg-white rounded-[22px] p-8 shadow-card border border-slate-200/60 text-center text-sm text-slate-500">
          {tab === 'Pending Approval'
            ? 'No tournament is waiting for approval. When a verified club captain creates one in the Sportynix app, it appears here.'
            : tab === 'Ongoing'
              ? 'No tournament is running. Approved tournaments appear here.'
              : 'No finished or rejected tournaments yet.'}
        </div>
      )}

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
              {trn.source === 'app' && (
                <div className="inline-flex items-center gap-1 mt-1.5 px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 text-[10px] font-bold">
                  <Smartphone className="w-3 h-3" />
                  <span>Created in the Sportynix app</span>
                </div>
              )}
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
                {trn.source === 'app' && trn.hostName && (
                  <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                    <span className="text-slate-400 font-medium">Created By</span>
                    <span className="font-bold text-slate-800">
                      {trn.hostName}
                      {trn.hostPhone ? ` • ${trn.hostPhone}` : ''}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between py-1.5">
                  <span className="text-slate-400 font-medium">{trn.source === 'app' ? 'Teams Accepted' : 'Teams Entered'}</span>
                  <span className="font-bold text-slate-800">
                    {trn.source === 'app' && trn.teamCapacity
                      ? `${trn.teamsCount} of ${trn.teamCapacity} Clubs`
                      : `${trn.teamsCount} Clubs`}
                    {trn.applicationsWaiting ? ` • ${trn.applicationsWaiting} waiting` : ''}
                  </span>
                </div>
              </div>
              {trn.description && <p className="mt-3 text-xs text-slate-500 line-clamp-3">{trn.description}</p>}
              <button
                type="button"
                onClick={() => setOpenId(trn.id)}
                className="mt-3 w-full h-9 rounded-full border border-slate-200 hover:border-brand-400 hover:text-brand-700 text-xs font-bold text-slate-700"
              >
                View full details
              </button>
            </div>

            {trn.status === 'Pending Approval' ? (
              canEditTournaments ? (
                rejecting === trn.id ? (
                  <div className="space-y-2">
                    <label className="block text-[11px] font-bold text-slate-500" htmlFor={`reason-${trn.id}`}>
                      Reason for rejecting (the captain sees this)
                    </label>
                    <textarea
                      id={`reason-${trn.id}`}
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      rows={3}
                      maxLength={1000}
                      className="w-full rounded-2xl border border-slate-200 p-3 text-xs text-slate-800 focus:outline-none focus:border-rose-400"
                      placeholder="e.g. The ground is already booked on those dates"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setRejecting(null);
                          setReason('');
                        }}
                        className="h-9 flex-1 rounded-full border border-slate-200 text-xs font-bold text-slate-600"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={!reason.trim() || saving === trn.id}
                        onClick={() => decide(trn.id, 'reject')}
                        className="h-9 flex-1 rounded-full bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold disabled:opacity-50"
                      >
                        Reject tournament
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <p className="text-[11px] text-slate-500">
                      Approving opens it in the app and tells every verified player of the board.
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={saving === trn.id}
                        onClick={() => {
                          setRejecting(trn.id);
                          setReason('');
                        }}
                        className="h-9 flex-1 rounded-full border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Reject</span>
                      </button>
                      <button
                        type="button"
                        disabled={saving === trn.id}
                        onClick={() => decide(trn.id, 'approve')}
                        className="h-9 flex-1 rounded-full bg-brand-500 hover:bg-brand-600 text-white text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>{saving === trn.id ? 'Saving…' : 'Approve'}</span>
                      </button>
                    </div>
                  </div>
                )
              ) : (
                <p className="text-[11px] font-semibold text-slate-500">Waiting for a board officer to approve or reject.</p>
              )
            ) : trn.status === 'Rejected' ? (
              <div className="p-3 rounded-2xl bg-rose-50 border border-rose-100 text-xs text-rose-800">
                <div className="font-extrabold">Rejected{trn.decidedBy ? ` by ${trn.decidedBy}` : ''}</div>
                {trn.approvalNote && <div className="mt-1">{trn.approvalNote}</div>}
              </div>
            ) : (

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
                  {canEditTournaments && trn.source !== 'app' && (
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
            )}
          </motion.div>
        ))}
      </div>
    </div>
  );
}
