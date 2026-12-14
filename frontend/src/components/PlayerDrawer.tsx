import { AnimatePresence, motion } from 'framer-motion';
import { X, ArrowRightLeft } from 'lucide-react';
import type { Player, Team } from '../types';
import { SportynixLogo, StatusPill } from './StatusPill';

interface PlayerDrawerProps {
  player: Player | null;
  teams: Team[];
  onClose: () => void;
  onOpenTeam: (teamId: string) => void;
  onUpdateStatus: (playerId: string, status: string) => Promise<void>;
  onTransferTeam: (playerId: string, teamId: string | null) => Promise<void>;
}

export function PlayerDrawer({
  player,
  teams,
  onClose,
  onOpenTeam,
  onUpdateStatus,
  onTransferTeam
}: PlayerDrawerProps) {
  const team = player?.teamId ? teams.find((t) => t.id === player.teamId) : null;

  return (
    <AnimatePresence>
      {player && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[2px]"
          />
          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 360, damping: 34 }}
            className="fixed inset-y-0 right-0 z-50 w-full max-w-[460px] bg-white shadow-2xl border-l border-slate-200 flex flex-col overflow-hidden"
          >
            <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
              <div className="flex items-center gap-2">
                <SportynixLogo className="w-6 h-6" />
                <span className="text-sm font-extrabold text-slate-900">Sportynix Player Verification</span>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-8 h-8 rounded-full hover:bg-slate-200/70 flex items-center justify-center text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              <div className="flex items-center gap-4">
                <div className="w-16 h-16 rounded-2xl bg-slate-900 text-white font-extrabold text-xl flex items-center justify-center shadow-md shrink-0">
                  #{player.jersey}
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-xl font-extrabold text-slate-900">{player.name}</h2>
                    {player.isCaptain && (
                      <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-extrabold">
                        Captain
                      </span>
                    )}
                  </div>
                  <div className="text-xs font-semibold text-slate-400 mt-0.5">
                    {player.id} • NIC: {player.nic}
                  </div>
                  <div className="mt-2">
                    <StatusPill status={player.status} />
                  </div>
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-brand-50/70 border border-brand-100 flex items-center justify-between gap-3">
                <div>
                  <div className="text-[11px] font-bold text-brand-700 uppercase tracking-wide">Registered Club</div>
                  <div className="text-base font-extrabold text-slate-900 mt-0.5">{team ? team.name : 'Free Agent'}</div>
                  <div className="text-xs font-medium text-slate-500">
                    {player.area} • {player.role}
                  </div>
                </div>
                {team && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenTeam(team.id);
                    }}
                    className="px-3.5 py-2 rounded-full bg-white text-brand-700 text-xs font-bold shadow-sm border border-brand-100 hover:bg-brand-500 hover:text-white transition-colors"
                  >
                    View Club
                  </button>
                )}
              </div>

              {/* Status Toggle */}
              <div className="space-y-2">
                <label className="text-xs font-extrabold text-slate-700">Live Playing Eligibility Status</label>
                <div className="grid grid-cols-2 gap-2">
                  {['Active - Playing', 'Inactive', 'Injured', 'Free Agent'].map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => onUpdateStatus(player.id, st)}
                      className={`px-3 py-2.5 rounded-xl text-xs font-bold border transition-all ${
                        player.status === st
                          ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>

              {/* Club Transfer Selector */}
              <div className="space-y-2">
                <label className="text-xs font-extrabold text-slate-700 flex items-center gap-1.5">
                  <ArrowRightLeft className="w-3.5 h-3.5 text-brand-500" />
                  <span>Transfer / Reassign Club</span>
                </label>
                <select
                  value={player.teamId || ''}
                  onChange={(e) => onTransferTeam(player.id, e.target.value || null)}
                  className="w-full h-10 px-3.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-800 bg-white focus:outline-none focus:border-brand-500"
                >
                  <option value="">Free Agent (Unassigned)</option>
                  {teams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.area})
                    </option>
                  ))}
                </select>
              </div>

              {/* Career Stats */}
              <div className="grid grid-cols-4 gap-2.5">
                <div className="rounded-2xl bg-slate-50 border border-slate-100 p-3 text-center">
                  <div className="text-lg font-extrabold text-slate-900 tabular-nums">{player.matches}</div>
                  <div className="text-[10px] font-semibold text-slate-400">Matches</div>
                </div>
                <div className="rounded-2xl bg-slate-50 border border-slate-100 p-3 text-center">
                  <div className="text-lg font-extrabold text-slate-900 tabular-nums">{player.runs}</div>
                  <div className="text-[10px] font-semibold text-slate-400">Runs</div>
                </div>
                <div className="rounded-2xl bg-slate-50 border border-slate-100 p-3 text-center">
                  <div className="text-lg font-extrabold text-brand-600 tabular-nums">{player.wickets}</div>
                  <div className="text-[10px] font-semibold text-slate-400">Wickets</div>
                </div>
                <div className="rounded-2xl bg-slate-50 border border-slate-100 p-3 text-center">
                  <div className="text-lg font-extrabold text-slate-900 tabular-nums">{player.sr}</div>
                  <div className="text-[10px] font-semibold text-slate-400">Strike Rate</div>
                </div>
              </div>

              {/* Playing Style & Contact Verification */}
              <div className="rounded-2xl border border-slate-100 p-4 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-400 font-medium">NIC Number</span>
                  <strong className="text-slate-900 font-mono">{player.nic || 'Pending'}</strong>
                </div>
                {player.phone && (
                  <div className="flex justify-between">
                    <span className="text-slate-400 font-medium">Phone</span>
                    <strong className="text-slate-800">{player.phone}</strong>
                  </div>
                )}
                {player.email && (
                  <div className="flex justify-between">
                    <span className="text-slate-400 font-medium">Email</span>
                    <strong className="text-slate-800">{player.email}</strong>
                  </div>
                )}
                {player.dob && (
                  <div className="flex justify-between">
                    <span className="text-slate-400 font-medium">Date of Birth</span>
                    <strong className="text-slate-800">{player.dob}</strong>
                  </div>
                )}
                {player.address && (
                  <div className="flex justify-between gap-4">
                    <span className="text-slate-400 font-medium shrink-0">Address</span>
                    <strong className="text-slate-800 text-right">{player.address}</strong>
                  </div>
                )}
                {player.emergencyContact && (
                  <div className="flex justify-between">
                    <span className="text-slate-400 font-medium">Emergency Contact</span>
                    <strong className="text-slate-800">{player.emergencyContact}</strong>
                  </div>
                )}
                <div className="pt-1 border-t border-slate-100 flex justify-between">
                  <span className="text-slate-400 font-medium">Batting Style</span>
                  <strong className="text-slate-800">{player.batting}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400 font-medium">Bowling Style</span>
                  <strong className="text-slate-800">{player.bowling}</strong>
                </div>
              </div>

              {/* Club Transfer History */}
              <div>
                <h3 className="text-xs font-extrabold text-slate-700 uppercase tracking-wider mb-3">
                  Club Registration History
                </h3>
                <div className="space-y-2.5">
                  {(player.history || []).map((h, i) => (
                    <div
                      key={`${h.club}-${i}`}
                      className="flex items-center justify-between p-3 rounded-2xl bg-slate-50 border border-slate-100 text-xs"
                    >
                      <div>
                        <div className="font-extrabold text-slate-900">{h.club}</div>
                        <div className="text-[11px] font-medium text-slate-400">{h.period}</div>
                      </div>
                      <StatusPill status={h.status} />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
