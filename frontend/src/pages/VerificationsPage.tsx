import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, RefreshCw } from 'lucide-react';
import type { Player, VerificationRequest } from '../types';
import { api } from '../api/client';
import { ModalShell } from '../components/Modals';
import { formatDateTime } from '../utils/format';
import { WARNING_LABELS } from '../utils/verification';

type Tab = 'Pending' | 'Approved' | 'Rejected';
const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'Pending', label: 'Waiting' },
  { id: 'Approved', label: 'Accepted' },
  { id: 'Rejected', label: 'Rejected' }
];

const ID_LABEL = { nic: 'NIC', board_id: 'Board ID' };

function DetailRow({ label, board, app, warn }: { label: string; board?: string | null; app?: string | null; warn?: boolean }) {
  return (
    <tr className={warn ? 'bg-amber-50' : ''}>
      <th scope="row" className="py-2 px-2 sm:px-3 text-left font-semibold text-slate-500">{label}</th>
      <td className="py-2 px-2 sm:px-3 font-bold text-slate-900 [overflow-wrap:anywhere]">{board || 'Not given'}</td>
      <td className="py-2 px-2 sm:px-3 font-bold text-slate-900 [overflow-wrap:anywhere]">{app || 'Not given'}</td>
    </tr>
  );
}

export function VerificationsPage({
  onPlayerChanged,
  onChecked,
  onOpenPlayer,
  onToast
}: {
  onPlayerChanged: (player: Player) => Promise<void>;
  onChecked: () => Promise<void>;
  onOpenPlayer: (playerId: string) => void;
  onToast: (msg: string, isError?: boolean) => void;
}) {
  const [tab, setTab] = useState<Tab>('Pending');
  const [requests, setRequests] = useState<VerificationRequest[] | null>(null);
  const [checking, setChecking] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<VerificationRequest | null>(null);
  const [reason, setReason] = useState('');

  const load = useCallback(async () => {
    try {
      setRequests(await api.getVerifications(tab));
    } catch (err) {
      setRequests([]);
      onToast(err instanceof Error ? err.message : 'Could not load verifications', true);
    }
  }, [tab, onToast]);

  useEffect(() => {
    setRequests(null);
    load();
  }, [load]);

  const checkNow = async () => {
    setChecking(true);
    try {
      const res = await api.checkVerifications();
      onToast(`Checked ${res.checked} players. ${res.pending} waiting for approval.`);
      await Promise.all([load(), onChecked()]);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Check failed', true);
    } finally {
      setChecking(false);
    }
  };

  const decide = async (request: VerificationRequest, action: () => Promise<Player>, done: string) => {
    setBusyId(request.id);
    try {
      await onPlayerChanged(await action());
      onToast(done);
      setRejecting(null);
      setReason('');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not save the decision', true);
    } finally {
      setBusyId(null);
      await load(); // After an error too: the details may have changed
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-[22px] p-5 sm:p-6 shadow-card border border-slate-200/60 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">Player Verification</h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              These players match a Sportynix app account by phone and NIC or Board ID. Accept only if it is the same person.
            </p>
          </div>
          <button
            type="button"
            disabled={checking}
            onClick={checkNow}
            className="h-10 px-4 rounded-full bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
            {checking ? 'Checking...' : 'Check all now'}
          </button>
        </div>
        <div className="flex gap-1.5">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              aria-pressed={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`h-9 px-4 rounded-full text-xs font-bold ${
                tab === t.id ? 'bg-brand-500 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {requests === null && <p className="text-center text-sm font-semibold text-slate-500 py-10">Loading...</p>}
      {requests?.length === 0 && (
        <div className="bg-white rounded-[22px] p-10 text-center shadow-card border border-slate-200/60">
          <CheckCircle2 className="w-8 h-8 text-brand-500 mx-auto" />
          <p className="mt-3 text-sm font-bold text-slate-800">
            {tab === 'Pending' ? 'No players are waiting for approval' : 'Nothing here yet'}
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {requests?.map((r) => {
          const has = (w: string) => r.warnings.includes(w);
          return (
            <article key={r.id} className="bg-white rounded-[22px] p-5 shadow-card border border-slate-200/60 space-y-4">
              <div className="flex items-start gap-3">
                <div className="flex gap-1.5 shrink-0">
                  {r.boardPlayer.photoUrl && (
                    <img src={r.boardPlayer.photoUrl} alt="Board photo" className="w-14 h-14 rounded-xl object-cover bg-slate-100" />
                  )}
                  {r.appUser.photoUrl && (
                    <img src={r.appUser.photoUrl} alt="App photo" className="w-14 h-14 rounded-xl object-cover bg-slate-100" />
                  )}
                </div>
                <div className="min-w-0">
                  <button
                    type="button"
                    onClick={() => onOpenPlayer(r.playerId)}
                    className="text-left text-base font-extrabold text-slate-900 hover:text-brand-600"
                  >
                    {r.boardPlayer.name}
                  </button>
                  <div className="text-xs font-semibold text-slate-500">
                    {r.boardPlayer.id} • {r.boardPlayer.teamName || 'No club'}
                  </div>
                  {r.kind === 'nic_change' && (
                    <div className="mt-1 text-xs font-bold text-sky-700">Already verified. Adding a NIC in place of the Board ID.</div>
                  )}
                </div>
              </div>

              {r.warnings.length > 0 && (
                <div className="flex items-start gap-2 p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs font-bold text-amber-900">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>{r.warnings.map((w) => WARNING_LABELS[w] || w).join(' • ')}</span>
                </div>
              )}

              <div className="overflow-x-auto rounded-xl border border-slate-100">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-slate-500">
                    <tr>
                      <td />
                      <th scope="col" className="py-2 px-3 text-left font-bold">Board</th>
                      <th scope="col" className="py-2 px-3 text-left font-bold">Sportynix app</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    <DetailRow label="Name" board={r.boardPlayer.name} app={r.appUser.fullName} warn={has('name_differs')} />
                    <DetailRow label="Date of birth" board={r.boardPlayer.dob} app={r.appUser.dateOfBirth} warn={has('dob_differs')} />
                    <DetailRow label={ID_LABEL[r.boardPlayer.idType]} board={r.boardPlayer.idValue} app={r.appUser.idValue} />
                    <DetailRow label="Phone" board={r.boardPlayer.phone} app={r.appUser.phone} />
                    <DetailRow
                      label="Email"
                      board={r.boardPlayer.email}
                      app={r.appUser.email}
                      warn={r.warnings.some((w) => w.startsWith('email_'))}
                    />
                  </tbody>
                </table>
              </div>

              {r.status === 'Pending' ? (
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={busyId !== null}
                    onClick={() => setRejecting(r)}
                    className="h-10 rounded-full border border-slate-200 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-60 text-xs font-bold text-slate-700"
                  >
                    Reject
                  </button>
                  <button
                    type="button"
                    disabled={busyId !== null}
                    onClick={() =>
                      decide(r, () => api.approveVerification(r.id, r.fingerprint), `${r.boardPlayer.name} is now verified`)
                    }
                    className="h-10 rounded-full bg-brand-500 hover:bg-brand-600 disabled:opacity-60 text-white text-xs font-bold"
                  >
                    {busyId === r.id ? 'Saving...' : 'Accept'}
                  </button>
                </div>
              ) : (
                <p className="text-xs font-semibold text-slate-500">
                  {r.status === 'Approved' ? 'Accepted' : 'Rejected'} by {r.decidedBy || 'the board'}
                  {r.decidedAt ? ` on ${formatDateTime(r.decidedAt)}` : ''}
                  {r.note ? `: ${r.note}` : ''}
                </p>
              )}
            </article>
          );
        })}
      </div>

      <ModalShell open={Boolean(rejecting)} title={`Reject ${rejecting?.boardPlayer.name || ''}`} onClose={() => setRejecting(null)}>
        <form
          className="space-y-3 text-xs"
          onSubmit={(e) => {
            e.preventDefault();
            if (rejecting) {
              decide(rejecting, () => api.rejectVerification(rejecting.id, reason), `${rejecting.boardPlayer.name} was rejected`);
            }
          }}
        >
          <label className="block font-bold text-slate-700">
            Reason *
            <textarea
              required
              rows={3}
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. The app account belongs to the player's brother"
              className="mt-1 w-full p-3 rounded-xl border border-slate-200 font-semibold"
            />
          </label>
          <p className="text-slate-500">The player comes back here only if their details change or you check them again.</p>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setRejecting(null)} className="h-10 px-4 rounded-full border border-slate-200 font-bold text-slate-600">
              Cancel
            </button>
            <button type="submit" disabled={busyId !== null} className="h-10 px-5 rounded-full bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white font-bold">
              Reject player
            </button>
          </div>
        </form>
      </ModalShell>
    </div>
  );
}
