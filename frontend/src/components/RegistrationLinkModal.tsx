import { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Link2, Clock, Shield, Users, Copy, ExternalLink, CheckCircle2, Calendar } from 'lucide-react';
import type { RegistrationLink, Team } from '../types';
import { api } from '../api/client';
import { formatDateTime, getPublicLinkUrl, toLocalDateTimeInputValue } from '../utils/format';

interface RegistrationLinkModalProps {
  open: boolean;
  teams: Team[];
  defaultType?: 'team' | 'member';
  defaultTeamId?: string | null;
  onClose: () => void;
  onCreated: (link: RegistrationLink) => void;
  onToast: (msg: string, isError?: boolean) => void;
}

const PRESETS = [
  { label: '24 Hours', hours: 24 },
  { label: '3 Days', hours: 72 },
  { label: '7 Days', hours: 168 },
  { label: '30 Days', hours: 720 }
];

export function RegistrationLinkModal({
  open,
  teams,
  defaultType = 'team',
  defaultTeamId = null,
  onClose,
  onCreated,
  onToast
}: RegistrationLinkModalProps) {
  const [type, setType] = useState<'team' | 'member'>(defaultType);
  const [title, setTitle] = useState('');
  const [teamId, setTeamId] = useState<string>(defaultTeamId || '');
  const [maxUses, setMaxUses] = useState<string>('25');
  const [notes, setNotes] = useState('');
  const [selectedPresetHours, setSelectedPresetHours] = useState<number | 'custom'>(168);
  const [customExpiry, setCustomExpiry] = useState<string>(() =>
    toLocalDateTimeInputValue(new Date(Date.now() + 7 * 24 * 3600 * 1000))
  );
  const [submitting, setSubmitting] = useState(false);
  const [createdLink, setCreatedLink] = useState<RegistrationLink | null>(null);

  useEffect(() => {
    if (open) {
      setType(defaultType);
      setTeamId(defaultTeamId || '');
      setCreatedLink(null);
    }
  }, [open, defaultType, defaultTeamId]);

  const computedExpiryIso = useMemo(() => {
    if (selectedPresetHours === 'custom') {
      const parsed = new Date(customExpiry);
      return Number.isNaN(parsed.getTime()) ? new Date(Date.now() + 24 * 3600 * 1000).toISOString() : parsed.toISOString();
    }
    return new Date(Date.now() + selectedPresetHours * 3600 * 1000).toISOString();
  }, [selectedPresetHours, customExpiry]);

  const handlePresetClick = (hours: number) => {
    setSelectedPresetHours(hours);
    setCustomExpiry(toLocalDateTimeInputValue(new Date(Date.now() + hours * 3600 * 1000)));
  };

  const resetAndClose = () => {
    setCreatedLink(null);
    setTitle('');
    setNotes('');
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const defaultTitle =
        type === 'team'
          ? 'Vavuniya Cricket Board — Club Registration'
          : `${teams.find((t) => t.id === teamId)?.name || 'Club'} — Team Member Registration`;

      const created = await api.createLink({
        type,
        title: title.trim() || defaultTitle,
        teamId: type === 'member' ? teamId || null : null,
        expiresAt: computedExpiryIso,
        maxUses: maxUses ? Number(maxUses) : null,
        notes: notes.trim()
      });
      setCreatedLink(created);
      onCreated(created);
      onToast(`Registration link created! Expires ${formatDateTime(created.expiresAt)}`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to create link', true);
    } finally {
      setSubmitting(false);
    }
  };

  const copyUrl = (url: string) => {
    navigator.clipboard?.writeText(url);
    onToast('Shareable registration link copied to clipboard!');
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={resetAndClose}
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[3px] flex items-center justify-center p-4"
        >
          <motion.div
            initial={{ scale: 0.94, opacity: 0, y: 12 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.95, opacity: 0, y: 8 }}
            transition={{ type: 'spring', stiffness: 380, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-[28px] shadow-2xl border border-slate-200 w-full max-w-xl max-h-[92vh] overflow-y-auto"
          >
            <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-2xl bg-brand-50 text-brand-600 flex items-center justify-center">
                  <Link2 className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
                    Create Registration Link
                  </h2>
                  <p className="text-[11px] font-medium text-slate-400">
                    Generate a timed invite link with automatic expiry date enforcement
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={resetAndClose}
                className="w-8 h-8 rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {createdLink ? (
              <div className="p-6 space-y-5">
                <div className="p-5 rounded-3xl bg-brand-50/70 border border-brand-200/70 text-center space-y-2">
                  <div className="w-12 h-12 rounded-full bg-brand-500 text-white flex items-center justify-center mx-auto shadow-md shadow-brand-500/30">
                    <CheckCircle2 className="w-6 h-6" />
                  </div>
                  <h3 className="text-base font-extrabold text-slate-900">{createdLink.title}</h3>
                  <p className="text-xs font-semibold text-brand-700">
                    Active until <span className="underline">{formatDateTime(createdLink.expiresAt)}</span>
                  </p>
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-extrabold text-slate-700">Shareable Registration URL</label>
                  <div className="flex items-center gap-2 p-2 pl-4 rounded-2xl bg-slate-100 border border-slate-200">
                    <code className="text-xs font-semibold text-slate-800 truncate flex-1">
                      {getPublicLinkUrl(createdLink.type, createdLink.token)}
                    </code>
                    <button
                      type="button"
                      onClick={() => copyUrl(getPublicLinkUrl(createdLink.type, createdLink.token))}
                      className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-brand-600 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors shrink-0"
                    >
                      <Copy className="w-3.5 h-3.5" /> Copy
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100">
                    <div className="text-slate-400 font-medium">Created At</div>
                    <div className="font-extrabold text-slate-900 mt-0.5">{formatDateTime(createdLink.createdAt)}</div>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-amber-50/70 border border-amber-200/70">
                    <div className="text-amber-700 font-semibold flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" /> Expires At
                    </div>
                    <div className="font-extrabold text-slate-900 mt-0.5">{formatDateTime(createdLink.expiresAt)}</div>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2">
                  <a
                    href={getPublicLinkUrl(createdLink.type, createdLink.token)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-700"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-brand-500" />
                    Open Public Form
                  </a>
                  <button
                    type="button"
                    onClick={resetAndClose}
                    className="px-5 py-2.5 rounded-full bg-brand-500 hover:bg-brand-600 text-white text-xs font-bold"
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs">
                {/* Link Type Selector (Team Register or Team Member only) */}
                <div>
                  <label className="font-bold text-slate-700 block mb-2">Registration Form Type</label>
                  <div className="grid grid-cols-2 gap-3">
                    {[
                      { id: 'team', label: 'Team Register', sub: 'New Cricket Club under Board', icon: Shield },
                      { id: 'member', label: 'Team Member', sub: 'Player Join Club Squad (with NIC)', icon: Users }
                    ].map((opt) => {
                      const Icon = opt.icon;
                      const active = type === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setType(opt.id as 'team' | 'member')}
                          className={`p-3.5 rounded-2xl border text-left transition-all ${
                            active
                              ? 'bg-brand-50 border-brand-500 ring-2 ring-brand-500/20'
                              : 'bg-white border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          <Icon className={`w-4 h-4 mb-1.5 ${active ? 'text-brand-600' : 'text-slate-400'}`} />
                          <div className="font-extrabold text-slate-900">{opt.label}</div>
                          <div className="text-[10px] text-slate-400 font-medium">{opt.sub}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">Link Title / Campaign Name</label>
                  <input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder={
                      type === 'team'
                        ? 'e.g. Vavuniya Cricket Board — New Club Registration'
                        : 'e.g. Rafa CC — Team Member Registration'
                    }
                    className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold focus:outline-none focus:border-brand-500"
                  />
                </div>

                {type === 'member' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">Assign to Cricket Club</label>
                      <select
                        value={teamId}
                        onChange={(e) => setTeamId(e.target.value)}
                        className="w-full h-10 px-3 rounded-xl border border-slate-200 font-semibold bg-white focus:outline-none focus:border-brand-500"
                      >
                        <option value="">Player selects club (or creates new team)</option>
                        {teams.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">Max Submissions</label>
                      <input
                        type="number"
                        min="1"
                        value={maxUses}
                        onChange={(e) => setMaxUses(e.target.value)}
                        placeholder="e.g. 20"
                        className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold focus:outline-none focus:border-brand-500"
                      />
                    </div>
                  </div>
                ) : (
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Max Submissions Limit (Optional)</label>
                    <input
                      type="number"
                      min="1"
                      value={maxUses}
                      onChange={(e) => setMaxUses(e.target.value)}
                      placeholder="Leave empty for unlimited"
                      className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold focus:outline-none focus:border-brand-500"
                    />
                  </div>
                )}

                {/* Expiry Duration & Exact Date Picker */}
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="font-extrabold text-slate-800 flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-brand-500" />
                      <span>Link Expiry Date & Time</span>
                    </label>
                    <span className="text-[11px] font-bold text-brand-700 bg-brand-50 px-2 py-0.5 rounded-full border border-brand-100">
                      Auto-expires
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {PRESETS.map((p) => (
                      <button
                        key={p.hours}
                        type="button"
                        onClick={() => handlePresetClick(p.hours)}
                        className={`px-3 py-1.5 rounded-full text-[11px] font-bold transition-all ${
                          selectedPresetHours === p.hours
                            ? 'bg-slate-900 text-white shadow-sm'
                            : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setSelectedPresetHours('custom')}
                      className={`px-3 py-1.5 rounded-full text-[11px] font-bold transition-all ${
                        selectedPresetHours === 'custom'
                          ? 'bg-slate-900 text-white shadow-sm'
                          : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      Custom Date
                    </button>
                  </div>

                  <div>
                    <input
                      type="datetime-local"
                      value={customExpiry}
                      onChange={(e) => {
                        setSelectedPresetHours('custom');
                        setCustomExpiry(e.target.value);
                      }}
                      className="w-full h-10 px-3.5 rounded-xl border border-slate-200 bg-white font-bold text-slate-800 focus:outline-none focus:border-brand-500"
                    />
                  </div>

                  <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-200/80 text-amber-900">
                    <span className="text-[11px] font-semibold flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-amber-600" />
                      Will expire on:
                    </span>
                    <strong className="text-xs font-extrabold">{formatDateTime(computedExpiryIso)}</strong>
                  </div>
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">Instructions / Notes for Applicants</label>
                  <textarea
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Optional note shown on the registration form..."
                    className="w-full rounded-xl border border-slate-200 p-3 font-medium focus:outline-none focus:border-brand-500"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={resetAndClose}
                    className="h-10 px-4 rounded-full border border-slate-200 font-bold text-slate-600 hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="h-10 px-5 rounded-full bg-brand-500 hover:bg-brand-600 disabled:opacity-60 text-white font-bold shadow-sm transition-colors"
                  >
                    {submitting ? 'Generating...' : 'Generate Invite Link'}
                  </button>
                </div>
              </form>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
