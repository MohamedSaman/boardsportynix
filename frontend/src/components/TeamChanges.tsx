import { useCallback, useEffect, useState } from 'react';
import { ArrowRightLeft, LogOut, RefreshCw, UserMinus, UserPlus } from 'lucide-react';
import { api } from '../api/client';
import type { TeamChange, TeamChangeList } from '../types';
import { getInitials } from '../utils/format';

const KIND = {
  leave: { label: 'Wants to leave', icon: LogOut, tone: 'bg-amber-50 text-amber-700 border-amber-100' },
  remove: { label: 'Captain asks to remove', icon: UserMinus, tone: 'bg-rose-50 text-rose-700 border-rose-100' },
  join: { label: 'Wants to join', icon: UserPlus, tone: 'bg-emerald-50 text-emerald-700 border-emerald-100' }
} as const;

function day(value?: string | null) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function summary(row: TeamChange) {
  if (row.kind === 'leave') return `${row.playerName} asked to leave ${row.teamName}. Captain ${row.captain || '—'} approved.`;
  if (row.kind === 'remove') return `Captain ${row.requestedBy || row.captain || '—'} asked to remove ${row.playerName} from ${row.teamName}.`;
  if (row.fromTeams.length) return `${row.playerName} asked to move from ${row.fromTeams.join(', ')} to ${row.teamName}. Captain ${row.captain || '—'} approved.`;
  return `${row.playerName} asked to join ${row.teamName}. Captain ${row.captain || '—'} approved.`;
}

/** Leave, remove and join requests from the app. Nothing changes in a club's team until the board approves. */
export function TeamChanges({
  canDecide,
  onToast,
  onCount,
  onChanged
}: {
  canDecide: boolean;
  onToast: (message: string, isError?: boolean) => void;
  onCount: (count: number) => void;
  onChanged: () => void;
}) {
  const [data, setData] = useState<TeamChangeList | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [note, setNote] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const next = await api.getTeamChanges();
      setData(next);
      onCount(next.pending.length);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not read team requests from the app', true);
    } finally {
      setLoading(false);
    }
  }, [onCount, onToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const decide = async (row: TeamChange, decision: 'approve' | 'reject') => {
    if (decision === 'reject' && !note.trim()) {
      onToast('Give the reason for rejecting', true);
      return;
    }
    setBusyId(row.id);
    try {
      await api.decideTeamChange(row.id, decision, decision === 'reject' ? note.trim() : '');
      onToast(decision === 'approve' ? `Approved: ${row.playerName} • ${row.teamName}` : `Rejected: ${row.playerName} • ${row.teamName}`, decision === 'reject');
      setRejecting(null);
      setNote('');
      await load();
      onChanged();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'The decision could not be saved', true);
    } finally {
      setBusyId(null);
    }
  };

  const pending = data?.pending ?? [];
  const decided = data?.decided ?? [];

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-[22px] p-5 sm:p-6 shadow-card border border-slate-200/60 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">Player Team Requests</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            A player cannot leave, be removed from, or join a club in the Sportynix app until you approve here.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {!!data?.waitingForCaptain && (
            <span className="px-3 py-1.5 rounded-full bg-slate-100 text-slate-600 text-xs font-bold">
              {data.waitingForCaptain} still with captains
            </span>
          )}
          <button
            type="button"
            onClick={() => void load()}
            className="h-9 px-4 rounded-full border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-700 inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-brand-500 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
          <span className="px-3.5 py-1.5 rounded-full bg-brand-500 text-white text-xs font-bold">{pending.length} Pending</span>
        </div>
      </div>

      {data && !data.connected && (
        <div className="bg-amber-50 border border-amber-100 text-amber-800 rounded-2xl px-4 py-3 text-xs font-semibold">
          The Sportynix app connection is not set up, so requests cannot be read. Set it in Settings.
        </div>
      )}

      {data && data.connected && pending.length === 0 && (
        <div className="bg-white rounded-[22px] p-8 text-center shadow-card border border-slate-200/60 text-sm font-semibold text-slate-500">
          No player request is waiting for the board.
        </div>
      )}

      {pending.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {pending.map((row) => {
            const kind = KIND[row.kind] ?? KIND.join;
            const Icon = row.kind === 'join' && row.fromTeams.length ? ArrowRightLeft : kind.icon;
            return (
              <div key={row.id} className="bg-white rounded-[22px] p-5 shadow-card border border-slate-200/60 flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <span className={`px-2.5 py-0.5 rounded-full border text-[11px] font-bold inline-flex items-center gap-1 ${kind.tone}`}>
                      <Icon className="w-3 h-3" />
                      {row.kind === 'join' && row.fromTeams.length ? 'Transfer request' : kind.label}
                    </span>
                    <span className="text-[11px] font-semibold text-slate-400">{day(row.createdAt)}</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="relative w-11 h-11 shrink-0 rounded-full bg-brand-50 text-brand-700 flex items-center justify-center text-sm font-extrabold overflow-hidden">
                      {getInitials(row.playerName || '?')}
                      {row.playerPhoto && (
                        <img
                          src={row.playerPhoto}
                          alt=""
                          className="absolute inset-0 w-full h-full object-cover"
                          onError={(event) => {
                            event.currentTarget.style.display = 'none'; // A photo that no longer loads: keep the initials
                          }}
                        />
                      )}
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-base font-extrabold text-slate-900 truncate">{row.playerName}</h3>
                      <div className="text-xs font-semibold text-brand-600 truncate">
                        {row.playerId ? `${row.playerId}${row.playerRole ? ` • ${row.playerRole}` : ''}` : 'App account'}
                      </div>
                    </div>
                  </div>
                  <p className="text-xs text-slate-600 mt-3 leading-relaxed">{summary(row)}</p>
                  {row.reason && (
                    <div className="mt-3 p-3 rounded-2xl bg-slate-50 border border-slate-100 text-xs">
                      <div className="text-slate-400 font-semibold mb-0.5">Reason</div>
                      <div className="text-slate-800 font-semibold leading-relaxed">{row.reason}</div>
                    </div>
                  )}
                  {!row.registered && (
                    <div className="mt-3 px-3 py-2 rounded-2xl bg-amber-50 border border-amber-100 text-[11px] font-semibold text-amber-800">
                      This app account is not a verified player of the board. Approving adds it to the club's app team only.
                    </div>
                  )}
                </div>

                {canDecide &&
                  (rejecting === row.id ? (
                    <div className="space-y-2">
                      <textarea
                        value={note}
                        onChange={(event) => setNote(event.target.value)}
                        placeholder="Reason for rejecting (sent to the player and captain)"
                        rows={2}
                        className="w-full rounded-2xl border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:border-brand-500"
                      />
                      <div className="grid grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          onClick={() => {
                            setRejecting(null);
                            setNote('');
                          }}
                          className="h-10 rounded-full border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-600"
                        >
                          Back
                        </button>
                        <button
                          type="button"
                          disabled={busyId === row.id}
                          onClick={() => void decide(row, 'reject')}
                          className="h-10 rounded-full bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-xs font-bold"
                        >
                          Confirm Reject
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        disabled={busyId === row.id}
                        onClick={() => {
                          setRejecting(row.id);
                          setNote('');
                        }}
                        className="h-10 rounded-full border border-slate-200 hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 text-xs font-bold text-slate-600 transition-colors"
                      >
                        Reject
                      </button>
                      <button
                        type="button"
                        disabled={busyId === row.id}
                        onClick={() => void decide(row, 'approve')}
                        className="h-10 rounded-full bg-brand-500 hover:bg-brand-600 disabled:opacity-60 text-white text-xs font-bold shadow-sm transition-colors"
                      >
                        {busyId === row.id ? 'Saving…' : 'Approve'}
                      </button>
                    </div>
                  ))}
              </div>
            );
          })}
        </div>
      )}

      {decided.length > 0 && (
        <div className="bg-white rounded-[22px] shadow-card border border-slate-200/60 overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-100 text-sm font-extrabold text-slate-900">Recently decided</div>
          <div className="divide-y divide-slate-100">
            {decided.slice(0, 15).map((row) => (
              <div key={row.id} className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <div className="font-bold text-slate-800 truncate">
                    {row.playerName} • {row.kind === 'join' ? 'join' : row.kind === 'leave' ? 'leave' : 'remove'} • {row.teamName}
                  </div>
                  <div className="text-slate-500 truncate">
                    {row.note || row.reason || '—'}
                    {row.decidedBy ? ` — ${row.decidedBy}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-slate-400 font-semibold">{day(row.decidedAt)}</span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full border text-[11px] font-bold ${
                      row.status === 'approved'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-100'
                        : 'bg-rose-50 text-rose-700 border-rose-100'
                    }`}
                  >
                    {row.status === 'approved' ? 'Approved' : 'Rejected'}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
