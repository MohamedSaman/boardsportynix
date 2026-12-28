import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Clock,
  CheckCircle2,
  AlertTriangle,
  Shield,
  Users,
  ArrowLeft,
  Copy,
  ExternalLink,
  Share2,
  Smartphone
} from 'lucide-react';
import type { RegistrationLink, Team } from '../types';
import { api } from '../api/client';
import { SportynixLogo } from '../components/StatusPill';
import { formatCountdown, formatDateTime, getPublicLinkUrl } from '../utils/format';

export function PublicRegisterPage({ token }: { token: string }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [link, setLink] = useState<RegistrationLink | null>(null);
  const [lockedTeam, setLockedTeam] = useState<Partial<Team> | null>(null);
  const [teams, setTeams] = useState<Array<Partial<Team>>>([]);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [submittedMsg, setSubmittedMsg] = useState<string | null>(null);
  const [createdTeamInfo, setCreatedTeamInfo] = useState<{ id: string; name: string; code: string; status: string } | null>(null);
  const [generatedMemberLink, setGeneratedMemberLink] = useState<RegistrationLink | null>(null);
  const [copiedMemberLink, setCopiedMemberLink] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Team Form fields
  const [teamName, setTeamName] = useState('');
  const [area, setArea] = useState('');
  const [ground, setGround] = useState('');
  const [captain, setCaptain] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [playersCount, setPlayersCount] = useState('15');
  const [notes, setNotes] = useState('');

  // Member Form fields
  const [selectedTeamId, setSelectedTeamId] = useState('');
  const [newTeamName, setNewTeamName] = useState('');
  const [newTeamArea, setNewTeamArea] = useState('');
  const [newTeamGround, setNewTeamGround] = useState('');
  const [newTeamCaptain, setNewTeamCaptain] = useState('');
  const [newTeamPhone, setNewTeamPhone] = useState('');
  const [playerName, setPlayerName] = useState('');
  const [playerRole, setPlayerRole] = useState('All-Rounder');
  const [jersey, setJersey] = useState('18');
  const [nic, setNic] = useState('');
  const [noNic, setNoNic] = useState(false);
  const [dob, setDob] = useState('');
  const [address, setAddress] = useState('');
  const [emergencyContact, setEmergencyContact] = useState('');
  const [batting, setBatting] = useState('Right-hand bat');
  const [bowling, setBowling] = useState('Right-arm medium');

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    setLoading(true);
    api
      .getPublicLink(token)
      .then((res) => {
        setLink(res.link);
        setLockedTeam(res.team);
        setTeams(res.teams);
        if (res.team?.id) setSelectedTeamId(res.team.id);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Invalid registration link');
      })
      .finally(() => setLoading(false));
  }, [token]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!link) return;
    setSubmitting(true);
    setError(null);
    try {
      let payload: Record<string, unknown> = {};
      if (link.type === 'team') {
        payload = {
          teamName,
          area,
          ground,
          captain,
          phone,
          email,
          playersCount: Number(playersCount) || 15,
          notes
        };
      } else {
        const isCreatingTeam = !lockedTeam && selectedTeamId === '__create_new__';
        payload = {
          teamId: lockedTeam?.id || selectedTeamId,
          createNewTeam: isCreatingTeam,
          ...(isCreatingTeam
            ? {
                newTeamName,
                newTeamArea,
                newTeamGround,
                newTeamCaptain,
                newTeamPhone
              }
            : {}),
          name: playerName,
          role: playerRole,
          jersey: Number(jersey) || 18,
          area,
          nic: noNic ? '' : nic.trim().toUpperCase(),
          noNic,
          phone,
          email,
          dob,
          address,
          emergencyContact,
          batting,
          bowling
        };
      }
      const res = await api.submitPublicLink(token, payload);
      setSubmittedMsg(res.message);
      setCreatedTeamInfo(res.team || null);
      setGeneratedMemberLink(res.memberInviteLink || null);
      setCopiedMemberLink(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Submission failed');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="bg-white rounded-3xl p-8 shadow-card border border-slate-200 text-sm font-bold text-slate-500">
          Verifying Sportynix registration link...
        </div>
      </div>
    );
  }

  if (!link || link.effectiveStatus !== 'Active') {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          className="bg-white rounded-[28px] p-8 shadow-xl border border-slate-200 max-w-md w-full text-center space-y-4"
        >
          <div className="w-14 h-14 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
            <AlertTriangle className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-extrabold text-slate-900">
            {link ? `Registration Link ${link.effectiveStatus}` : 'Invalid Registration Link'}
          </h1>
          <p className="text-xs text-slate-500 leading-relaxed">
            {error ||
              (link
                ? `This invite link (${link.title}) expired on ${formatDateTime(link.expiresAt)} or is no longer accepting submissions.`
                : 'This link does not exist or has been removed.')}
          </p>
          <a
            href="/"
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-slate-900 text-white text-xs font-bold"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Return to Board Dashboard
          </a>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen py-8 px-4 flex flex-col items-center justify-center">
      <motion.div
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-xl bg-white rounded-[28px] shadow-2xl border border-slate-200/80 overflow-hidden"
      >
        {/* Brand Header + Live Expiry Countdown */}
        <div className="bg-mapDark text-white p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <SportynixLogo className="w-8 h-8" />
              <div>
                <div className="font-extrabold text-base tracking-tight">
                  Sporty<span className="text-brand-400">nix</span> Vavuniya
                </div>
                <div className="text-[11px] text-slate-400 font-medium">Official District Cricket Registration</div>
              </div>
            </div>
            <a href="/" className="text-[11px] font-bold text-slate-300 hover:text-white underline">
              Board Portal
            </a>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10">
            <div className="flex items-center gap-2">
              {link.type === 'team' ? (
                <Shield className="w-4 h-4 text-brand-400" />
              ) : (
                <Users className="w-4 h-4 text-brand-400" />
              )}
              <span className="text-sm font-extrabold">{link.title}</span>
            </div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-brand-500/20 border border-brand-400/30 text-brand-300 text-[11px] font-bold tabular-nums">
              <Clock className="w-3.5 h-3.5" />
              <span>{formatCountdown(link.expiresAt, nowMs)}</span>
            </div>
          </div>
          <div className="text-[11px] text-slate-400">
            Form expires on <strong className="text-white">{formatDateTime(link.expiresAt)}</strong>
            {link.notes ? ` • ${link.notes}` : ''}
          </div>
        </div>

        {submittedMsg ? (
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="p-7 sm:p-8 text-center space-y-5"
          >
            <div className="w-16 h-16 rounded-full bg-brand-50 text-brand-600 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-9 h-9" />
            </div>
            <div>
              <h2 className="text-xl font-extrabold text-slate-900">
                {createdTeamInfo ? `${createdTeamInfo.name} Registered!` : 'Registration Submitted!'}
              </h2>
              {createdTeamInfo && (
                <div className="mt-1 inline-flex items-center gap-2 px-3 py-1 rounded-full bg-slate-100 text-[11px] font-bold text-slate-700">
                  <span>Club Code: {createdTeamInfo.code}</span>
                  <span>•</span>
                  <span className="text-amber-700">{createdTeamInfo.status}</span>
                </div>
              )}
              <p className="text-xs sm:text-sm text-slate-600 mt-2">{submittedMsg}</p>
            </div>

            <div className="text-left p-4 rounded-2xl bg-amber-50/80 border border-amber-200 space-y-2">
              <div className="flex items-center gap-2 text-amber-900 font-extrabold text-xs sm:text-sm">
                <Smartphone className="w-4 h-4 text-amber-600 shrink-0" />
                <span>Next Step: Verify Your Account in the Sportynix Mobile App</span>
              </div>
              <p className="text-[11px] text-amber-800/90 leading-relaxed">
                Your Board profile starts as <strong>Unverified</strong>. Download the <strong>Sportynix Mobile App</strong>, sign in with the <strong>same email</strong>, verify the <strong>same phone number</strong>, then open <strong>Profile → Cricket Board ID</strong> and enter your <strong>NIC, or your Board ID if you have no NIC</strong>. The board will then review and approve you.
              </p>
            </div>

            {generatedMemberLink && (
              <div className="text-left p-5 rounded-3xl bg-brand-50/70 border border-brand-200 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-brand-800 font-extrabold text-xs sm:text-sm">
                    <Users className="w-4 h-4 text-brand-600" />
                    <span>Share Member Registration Link Under Your Team</span>
                  </div>
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  Send this single link to all players of <strong>{createdTeamInfo?.name || 'your club'}</strong>. They can open it and register their details + NIC number directly under your team.
                </p>

                <div className="flex items-center gap-2 p-2 pl-3.5 rounded-2xl bg-white border border-brand-200">
                  <code className="text-xs font-bold text-slate-800 truncate flex-1">
                    {getPublicLinkUrl('member', generatedMemberLink.token)}
                  </code>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(getPublicLinkUrl('member', generatedMemberLink.token));
                      setCopiedMemberLink(true);
                      setTimeout(() => setCopiedMemberLink(false), 2500);
                    }}
                    className="px-3.5 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0 transition-colors"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    {copiedMemberLink ? 'Copied!' : 'Copy Link'}
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 pt-1">
                  <span className="inline-flex items-center gap-1 font-semibold text-amber-800">
                    <Clock className="w-3.5 h-3.5 text-amber-600" />
                    Expires: {formatDateTime(generatedMemberLink.expiresAt)}
                  </span>
                  <span>Max {generatedMemberLink.maxUses || 25} players</span>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <a
                    href={`https://wa.me/?text=${encodeURIComponent(
                      `Register as a team member under ${createdTeamInfo?.name || 'our cricket club'} (Vavuniya Cricket Board): ${getPublicLinkUrl('member', generatedMemberLink.token)}`
                    )}`}
                    target="_blank"
                    rel="noreferrer"
                    className="px-4 py-2 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <Share2 className="w-3.5 h-3.5" /> Share on WhatsApp
                  </a>
                  <a
                    href={getPublicLinkUrl('member', generatedMemberLink.token)}
                    className="px-4 py-2 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5" /> Open Member Form Now
                  </a>
                </div>
              </div>
            )}

            <div className="pt-2 flex justify-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setSubmittedMsg(null);
                  setCreatedTeamInfo(null);
                  setGeneratedMemberLink(null);
                }}
                className="px-5 py-2.5 rounded-full border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                Submit Another
              </button>
              <a
                href="/"
                className="px-5 py-2.5 rounded-full bg-brand-500 hover:bg-brand-600 text-white text-xs font-bold"
              >
                Open Board System
              </a>
            </div>
          </motion.div>
        ) : (
          <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs">
            {error && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-bold">{error}</div>
            )}

            {link.type === 'team' && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Cricket Club / Team Name *</label>
                    <input
                      required
                      value={teamName}
                      onChange={(e) => setTeamName(e.target.value)}
                      placeholder="e.g. Vavuniya Eagles CC"
                      className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Area / Village (Vavuniya) *</label>
                    <input
                      required
                      list="vavuniyaPublicAreas"
                      value={area}
                      onChange={(e) => setArea(e.target.value)}
                      placeholder="e.g. Arafa Nagar or Sooduvanthapilavu"
                      className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold"
                    />
                    <datalist id="vavuniyaPublicAreas">
                      <option value="Arafa Nagar" />
                      <option value="Sooduvanthapilavu" />
                      <option value="Vavuniya Town" />
                      <option value="Kudiyiruppu" />
                      <option value="Kurumankadu" />
                      <option value="Nelukkulam" />
                      <option value="Thandikulam" />
                      <option value="Cheddikulam" />
                      <option value="Omanthai" />
                      <option value="Poovarasankulam" />
                      <option value="Pampaimadu" />
                      <option value="Kovilkulam" />
                      <option value="Rambaikulam" />
                      <option value="Nedunkerny" />
                    </datalist>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Home Ground *</label>
                    <input
                      required
                      value={ground}
                      onChange={(e) => setGround(e.target.value)}
                      placeholder="e.g. Vavuniya Town Ground"
                      className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Squad Size (11–25)</label>
                    <input
                      type="number"
                      min="11"
                      max="25"
                      value={playersCount}
                      onChange={(e) => setPlayersCount(e.target.value)}
                      className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Captain Name *</label>
                    <input
                      required
                      value={captain}
                      onChange={(e) => setCaptain(e.target.value)}
                      placeholder="e.g. R. Karthik"
                      className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Phone Number *</label>
                    <input
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+94 77 000 0000"
                      className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold"
                    />
                  </div>
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Club Notes</label>
                  <textarea
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Additional club details..."
                    className="w-full rounded-xl border border-slate-200 p-3 font-medium"
                  />
                </div>
              </>
            )}

            {link.type === 'member' && (
              <>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Select Your Cricket Club / Team *</label>
                  {lockedTeam ? (
                    <div className="h-10 px-3.5 rounded-xl bg-brand-50 border border-brand-200 flex items-center font-extrabold text-brand-700">
                      {lockedTeam.name} ({lockedTeam.area})
                    </div>
                  ) : (
                    <select
                      required
                      value={selectedTeamId}
                      onChange={(e) => setSelectedTeamId(e.target.value)}
                      className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold bg-white focus:outline-none focus:border-brand-500"
                    >
                      <option value="">Choose your club / team...</option>
                      {teams.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name} ({t.area})
                        </option>
                      ))}
                      <option value="__create_new__">+ Not listed? Create New Team / Club</option>
                    </select>
                  )}
                </div>

                <AnimatePresence>
                  {!lockedTeam && selectedTeamId === '__create_new__' && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      className="overflow-hidden"
                    >
                      <div className="p-4 rounded-2xl bg-brand-50/70 border border-brand-200 space-y-3">
                        <div className="flex items-center gap-2 text-brand-800 font-extrabold text-xs">
                          <Shield className="w-4 h-4 text-brand-600" />
                          <span>Create New Club Under Vavuniya Cricket Board</span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="font-bold text-slate-700 block mb-1">New Club / Team Name *</label>
                            <input
                              required
                              value={newTeamName}
                              onChange={(e) => setNewTeamName(e.target.value)}
                              placeholder="e.g. Vavuniya Eagles CC"
                              className="w-full h-10 px-3.5 rounded-xl border border-slate-200 bg-white font-semibold"
                            />
                          </div>
                          <div>
                            <label className="font-bold text-slate-700 block mb-1">Club Area / Village *</label>
                            <input
                              required
                              list="vavuniyaPublicAreas"
                              value={newTeamArea}
                              onChange={(e) => setNewTeamArea(e.target.value)}
                              placeholder="e.g. Arafa Nagar or Sooduvanthapilavu"
                              className="w-full h-10 px-3.5 rounded-xl border border-slate-200 bg-white font-semibold"
                            />
                            <datalist id="vavuniyaPublicAreas">
                              <option value="Arafa Nagar" />
                              <option value="Sooduvanthapilavu" />
                              <option value="Vavuniya Town" />
                              <option value="Kudiyiruppu" />
                              <option value="Kurumankadu" />
                              <option value="Nelukkulam" />
                              <option value="Thandikulam" />
                              <option value="Cheddikulam" />
                              <option value="Omanthai" />
                              <option value="Poovarasankulam" />
                              <option value="Pampaimadu" />
                              <option value="Kovilkulam" />
                              <option value="Rambaikulam" />
                              <option value="Nedunkerny" />
                            </datalist>
                          </div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label className="font-bold text-slate-700 block mb-1">Home Ground *</label>
                            <input
                              required
                              value={newTeamGround}
                              onChange={(e) => setNewTeamGround(e.target.value)}
                              placeholder="e.g. Town Ground"
                              className="w-full h-10 px-3.5 rounded-xl border border-slate-200 bg-white font-semibold"
                            />
                          </div>
                          <div>
                            <label className="font-bold text-slate-700 block mb-1">Club Captain</label>
                            <input
                              value={newTeamCaptain}
                              onChange={(e) => setNewTeamCaptain(e.target.value)}
                              placeholder="Defaults to you"
                              className="w-full h-10 px-3.5 rounded-xl border border-slate-200 bg-white font-semibold"
                            />
                          </div>
                          <div>
                            <label className="font-bold text-slate-700 block mb-1">Club Phone</label>
                            <input
                              value={newTeamPhone}
                              onChange={(e) => setNewTeamPhone(e.target.value)}
                              placeholder="Defaults to yours"
                              className="w-full h-10 px-3.5 rounded-xl border border-slate-200 bg-white font-semibold"
                            />
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
                <div className="grid grid-cols-3 gap-3">
                  <div className="col-span-2">
                    <label className="font-bold text-slate-700 block mb-1">Player Full Name *</label>
                    <input
                      required
                      value={playerName}
                      onChange={(e) => setPlayerName(e.target.value)}
                      placeholder="e.g. S. Kavishan"
                      className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Jersey # *</label>
                    <input
                      type="number"
                      min="1"
                      max="99"
                      required
                      value={jersey}
                      onChange={(e) => setJersey(e.target.value)}
                      className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Playing Role *</label>
                    <select
                      value={playerRole}
                      onChange={(e) => setPlayerRole(e.target.value)}
                      className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold bg-white"
                    >
                      <option>Batsman</option>
                      <option>Bowler</option>
                      <option>All-Rounder</option>
                      <option>Wicket-Keeper</option>
                    </select>
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Home Area *</label>
                    <input
                      required
                      value={area}
                      onChange={(e) => setArea(e.target.value)}
                      placeholder="Vavuniya Town"
                      className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">
                      Sri Lankan NIC Number {noNic ? '' : '*'} <span className="text-[10px] text-slate-400">(9-digit + V/X or 12-digit)</span>
                    </label>
                    <input
                      required={!noNic}
                      disabled={noNic}
                      pattern="^(\d{9}[VvXx]|\d{12})$"
                      title="Enter valid Sri Lankan NIC (e.g. 981451234V or 200112345678)"
                      value={noNic ? '' : nic}
                      onChange={(e) => setNic(e.target.value)}
                      placeholder={noNic ? 'You will get a Board ID' : '200112345678 or 981451234V'}
                      className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold uppercase disabled:bg-slate-100"
                    />
                    <label className="mt-1.5 flex items-center gap-2 font-semibold text-slate-600">
                      <input type="checkbox" checked={noNic} onChange={(e) => setNoNic(e.target.checked)} className="accent-brand-500" />
                      I do not have a NIC yet
                    </label>
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Phone Number *</label>
                    <input
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+94 77 000 0000"
                      className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Date of Birth *</label>
                    <input
                      type="date"
                      required
                      value={dob}
                      onChange={(e) => setDob(e.target.value)}
                      className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">
                      Email Address * <span className="text-[10px] text-slate-400">(Used for Sportynix App Verification)</span>
                    </label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="player@sportynix.lk"
                      className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Home Address *</label>
                    <input
                      required
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="No. 14, Station Road, Vavuniya"
                      className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Emergency Contact Phone</label>
                    <input
                      value={emergencyContact}
                      onChange={(e) => setEmergencyContact(e.target.value)}
                      placeholder="+94 77 111 2222"
                      className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Batting Style</label>
                    <input
                      value={batting}
                      onChange={(e) => setBatting(e.target.value)}
                      className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Bowling Style</label>
                    <input
                      value={bowling}
                      onChange={(e) => setBowling(e.target.value)}
                      className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold"
                    />
                  </div>
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full h-11 rounded-full bg-brand-500 hover:bg-brand-600 disabled:opacity-60 text-white font-extrabold text-xs shadow-lg shadow-brand-500/25 transition-colors"
            >
              {submitting ? 'Submitting...' : 'Submit Registration'}
            </button>
          </form>
        )}
      </motion.div>
    </div>
  );
}
