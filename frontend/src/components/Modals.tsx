import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import type { Team } from '../types';

export function ModalShell({
  open,
  title,
  onClose,
  children
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4"
        >
          <motion.div
            initial={{ scale: 0.94, opacity: 0, y: 12 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.95, opacity: 0, y: 8 }}
            transition={{ type: 'spring', stiffness: 360, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-xl max-h-[90vh] overflow-y-auto p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-extrabold text-slate-900">{title}</h2>
              <button
                type="button"
                onClick={onClose}
                className="w-8 h-8 rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function RegisterTeamModal({
  open,
  onClose,
  onSubmit
}: {
  open: boolean;
  onClose: () => void;
  onSubmit: (data: { name: string; area: string; ground: string; captain: string; phone: string; logoUrl?: string }) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [area, setArea] = useState('');
  const [ground, setGround] = useState('');
  const [captain, setCaptain] = useState('');
  const [phone, setPhone] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      await onSubmit({ name, area, ground, captain, phone, ...(logoUrl ? { logoUrl } : {}) });
      setName('');
      setArea('');
      setGround('');
      setCaptain('');
      setPhone('');
      setLogoUrl('');
      onClose();
    } finally {
      setLoading(false);
    }
  };

  return (
    <ModalShell open={open} title="Register New Vavuniya Club" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
        <div>
          <label className="font-bold text-slate-700 block mb-1">Club Name</label>
          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Kovilkulam Lions CC"
            className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold focus:outline-none focus:border-brand-500"
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="font-bold text-slate-700 block mb-1">Area / Town (Vavuniya)</label>
            <input
              required
              list="vavuniyaAreaOptions"
              value={area}
              onChange={(e) => setArea(e.target.value)}
              placeholder="e.g. Arafa Nagar or Sooduvanthapilavu"
              className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold focus:outline-none focus:border-brand-500"
            />
            <datalist id="vavuniyaAreaOptions">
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
              <option value="Vairavapuliyankulam" />
              <option value="Nedunkerny" />
            </datalist>
          </div>
          <div>
            <label className="font-bold text-slate-700 block mb-1">Home Ground</label>
            <input
              required
              value={ground}
              onChange={(e) => setGround(e.target.value)}
              placeholder="e.g. Kovilkulam Ground"
              className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold focus:outline-none focus:border-brand-500"
            />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="font-bold text-slate-700 block mb-1">Captain Name</label>
            <input
              required
              value={captain}
              onChange={(e) => setCaptain(e.target.value)}
              placeholder="e.g. S. Kajan"
              className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold focus:outline-none focus:border-brand-500"
            />
          </div>
          <div>
            <label className="font-bold text-slate-700 block mb-1">Phone Number</label>
            <input
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+94 77 000 0000"
              className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold focus:outline-none focus:border-brand-500"
            />
          </div>
        </div>
        <div>
          <label className="font-bold text-slate-700 block mb-1.5">Team Logo Image (Optional)</label>
          <div className="flex items-center gap-3">
            {logoUrl ? (
              <img src={logoUrl} alt="Team Logo Preview" className="w-11 h-11 rounded-2xl object-cover border border-slate-200 bg-white shrink-0" />
            ) : (
              <div className="w-11 h-11 rounded-2xl bg-slate-100 border border-dashed border-slate-300 flex items-center justify-center text-[10px] font-bold text-slate-400 shrink-0">
                LOGO
              </div>
            )}
            <label className="cursor-pointer h-10 px-4 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-700 inline-flex items-center">
              Upload Team Logo
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(ev) => {
                  const file = ev.target.files?.[0];
                  if (!file) return;
                  const reader = new FileReader();
                  reader.onload = () => {
                    if (typeof reader.result === 'string') setLogoUrl(reader.result);
                  };
                  reader.readAsDataURL(file);
                }}
              />
            </label>
            {logoUrl && (
              <button type="button" onClick={() => setLogoUrl('')} className="text-[11px] font-bold text-rose-600">
                Remove
              </button>
            )}
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="h-10 px-4 rounded-full border border-slate-200 font-bold text-slate-600">
            Cancel
          </button>
          <button type="submit" disabled={loading} className="h-10 px-5 rounded-full bg-brand-500 hover:bg-brand-600 text-white font-bold">
            {loading ? 'Saving...' : 'Register Club'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

export function AddPlayerModal({
  open,
  team,
  onClose,
  onSubmit
}: {
  open: boolean;
  team: Team | null;
  onClose: () => void;
  onSubmit: (data: {
    teamId: string;
    name: string;
    jersey: number;
    role: string;
    area: string;
    nic: string;
    noNic: boolean;
    phone: string;
    email?: string;
    dob?: string;
    address?: string;
    avatarUrl?: string;
    isCaptain?: boolean;
  }) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [jersey, setJersey] = useState('21');
  const [role, setRole] = useState('Batsman');
  const [area, setArea] = useState(team?.area || 'Vavuniya Town');
  const [nic, setNic] = useState('');
  const [noNic, setNoNic] = useState(false);
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [dob, setDob] = useState('');
  const [address, setAddress] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('/avatars/player-1.svg');
  const [isCaptain, setIsCaptain] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (open && team) {
      setArea(team.area);
      setErrorMsg(null);
    }
  }, [open, team]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!team) return;
    setErrorMsg(null);
    setLoading(true);
    try {
      await onSubmit({
        teamId: team.id,
        name,
        jersey: Number(jersey) || 21,
        role,
        area: area || team.area,
        nic: noNic ? '' : nic.trim().toUpperCase(),
        noNic,
        phone,
        email,
        dob,
        address,
        avatarUrl,
        isCaptain
      });
      setName('');
      setNic('');
      setNoNic(false);
      setPhone('');
      setEmail('');
      setDob('');
      setAddress('');
      setIsCaptain(false);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to add player');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ModalShell open={open} title={`Add Player to ${team ? team.name : 'Club'}`} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-bold">{errorMsg}</div>
        )}
        <div className="grid grid-cols-3 gap-3">
          <div className="col-span-2">
            <label className="font-bold text-slate-700 block mb-1">Player Full Name *</label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. M. Ashik"
              className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold focus:outline-none focus:border-brand-500"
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
              className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold focus:outline-none focus:border-brand-500"
            />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="font-bold text-slate-700 block mb-1">NIC Number {noNic ? '' : '*'}</label>
            <input
              required={!noNic}
              disabled={noNic}
              pattern="^(\d{9}[VvXx]|\d{12})$"
              title="Enter 9 digits + V/X (e.g. 981451234V) or 12 digits (e.g. 200112345678)"
              value={noNic ? '' : nic}
              onChange={(e) => setNic(e.target.value)}
              placeholder={noNic ? 'Uses Board ID' : 'e.g. 200112345678 or 981451234V'}
              className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold uppercase disabled:bg-slate-100 focus:outline-none focus:border-brand-500"
            />
            <label className="mt-1.5 flex items-center gap-2 font-semibold text-slate-600">
              <input type="checkbox" checked={noNic} onChange={(e) => setNoNic(e.target.checked)} className="accent-brand-500" />
              No NIC. The player will use a Board ID.
            </label>
          </div>
          <div>
            <label className="font-bold text-slate-700 block mb-1">Phone Number *</label>
            <input
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+94 77 000 0000"
              className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold focus:outline-none focus:border-brand-500"
            />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="font-bold text-slate-700 block mb-1">Role *</label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value)}
              className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold focus:outline-none focus:border-brand-500"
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
              className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold focus:outline-none focus:border-brand-500"
            />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="font-bold text-slate-700 block mb-1">Date of Birth</label>
            <input
              type="date"
              value={dob}
              onChange={(e) => setDob(e.target.value)}
              className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold focus:outline-none focus:border-brand-500"
            />
          </div>
          <div>
            <label className="font-bold text-slate-700 block mb-1">
              Email * <span className="text-[10px] font-medium text-slate-400">(App Verification)</span>
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="player@sportynix.lk"
              className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold focus:outline-none focus:border-brand-500"
            />
          </div>
        </div>
        <div>
          <label className="font-bold text-slate-700 block mb-1">Home Address</label>
          <input
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="Street / Grama Niladhari Division, Vavuniya"
            className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold focus:outline-none focus:border-brand-500"
          />
        </div>
        <div>
          <label className="font-bold text-slate-700 block mb-1.5">Player ID Photo</label>
          <div className="flex flex-wrap items-center gap-2">
            {[1, 2, 3, 4, 5, 6].map((n) => {
              const src = `/avatars/player-${n}.svg`;
              return (
                <button
                  key={n}
                  type="button"
                  onClick={() => setAvatarUrl(src)}
                  className={`w-9 h-9 rounded-xl overflow-hidden border-2 transition-all ${
                    avatarUrl === src ? 'border-brand-500 scale-105' : 'border-slate-200 opacity-75 hover:opacity-100'
                  }`}
                >
                  <img src={src} alt={`Avatar ${n}`} className="w-full h-full object-cover" />
                </button>
              );
            })}
            <label className="cursor-pointer h-9 px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-bold text-slate-700 inline-flex items-center">
              Upload Photo
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(ev) => {
                  const file = ev.target.files?.[0];
                  if (!file) return;
                  const reader = new FileReader();
                  reader.onload = () => {
                    if (typeof reader.result === 'string') setAvatarUrl(reader.result);
                  };
                  reader.readAsDataURL(file);
                }}
              />
            </label>
          </div>
        </div>
        <label className="flex items-center gap-2.5 p-2.5 rounded-xl bg-amber-50/70 border border-amber-200/80 cursor-pointer">
          <input
            type="checkbox"
            checked={isCaptain}
            onChange={(e) => setIsCaptain(e.target.checked)}
            className="w-4 h-4 accent-amber-500 rounded"
          />
          <span className="font-bold text-slate-800">
            Team Captain <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-amber-400 text-slate-950 text-[9px] font-black ml-1">C</span>
          </span>
        </label>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="h-10 px-4 rounded-full border border-slate-200 font-bold text-slate-600">
            Cancel
          </button>
          <button type="submit" disabled={loading} className="h-10 px-5 rounded-full bg-brand-500 hover:bg-brand-600 text-white font-bold">
            {loading ? 'Adding...' : 'Add Player'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

export function HostTournamentModal({
  open,
  teams,
  onClose,
  onSubmit
}: {
  open: boolean;
  teams: Team[];
  onClose: () => void;
  onSubmit: (data: {
    name: string;
    organizerTeamId: string | null;
    venue: string;
    format: string;
    dates: string;
    teamsCount: number;
  }) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [orgId, setOrgId] = useState('');
  const [venue, setVenue] = useState('Vavuniya Town Ground');
  const [format, setFormat] = useState('10 Overs • Softball');
  const [dates, setDates] = useState('Dec 18 – Dec 28, 2026');
  const [teamsCount, setTeamsCount] = useState('16');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      await onSubmit({
        name,
        organizerTeamId: orgId || null,
        venue,
        format,
        dates,
        teamsCount: Number(teamsCount) || 12
      });
      setName('');
      onClose();
    } finally {
      setLoading(false);
    }
  };

  return (
    <ModalShell open={open} title="Host New Vavuniya Tournament" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
        <div>
          <label className="font-bold text-slate-700 block mb-1">Tournament Name</label>
          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Vavuniya Pongal Cup 2027"
            className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold focus:outline-none focus:border-brand-500"
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="font-bold text-slate-700 block mb-1">Organizer Club</label>
            <select
              value={orgId}
              onChange={(e) => setOrgId(e.target.value)}
              className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold focus:outline-none focus:border-brand-500"
            >
              <option value="">Vavuniya Cricket Board</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="font-bold text-slate-700 block mb-1">Venue Ground</label>
            <input
              required
              value={venue}
              onChange={(e) => setVenue(e.target.value)}
              className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold focus:outline-none focus:border-brand-500"
            />
          </div>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="font-bold text-slate-700 block mb-1">Format</label>
            <input
              required
              value={format}
              onChange={(e) => setFormat(e.target.value)}
              className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold focus:outline-none focus:border-brand-500"
            />
          </div>
          <div>
            <label className="font-bold text-slate-700 block mb-1">Dates</label>
            <input
              required
              value={dates}
              onChange={(e) => setDates(e.target.value)}
              className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold focus:outline-none focus:border-brand-500"
            />
          </div>
          <div>
            <label className="font-bold text-slate-700 block mb-1">Max Teams</label>
            <input
              type="number"
              min="4"
              max="64"
              value={teamsCount}
              onChange={(e) => setTeamsCount(e.target.value)}
              className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold focus:outline-none focus:border-brand-500"
            />
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="h-10 px-4 rounded-full border border-slate-200 font-bold text-slate-600">
            Cancel
          </button>
          <button type="submit" disabled={loading} className="h-10 px-5 rounded-full bg-brand-500 hover:bg-brand-600 text-white font-bold">
            {loading ? 'Launching...' : 'Launch Tournament'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

export function BulkImportPlayersModal({
  open,
  team,
  onClose,
  onSubmit
}: {
  open: boolean;
  team: Team | null;
  onClose: () => void;
  onSubmit: (
    teamId: string,
    rows: Array<{ jersey?: number; name: string; nic: string; noNic?: boolean; role?: string; phone?: string; email?: string }>
  ) => Promise<{
    inserted: number;
    skippedCount: number;
    skipped?: Array<{ row: number; name?: string; nic?: string; reason: string }>;
  }>;
}) {
  const [rawText, setRawText] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const parseRows = (input: string) => {
    const lines = input
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    const parsed: Array<{ jersey?: number; name: string; nic: string; noNic?: boolean; phone?: string; email?: string }> = [];
    for (const line of lines) {
      if (/^(no\b|#|name\b)/i.test(line) && /nic/i.test(line)) continue;
      // Sri Lankan NIC (12 digits or 9 digits + V/X), or the words NO NIC
      const nicMatch = line.match(/(\d{9}[VvXx]|\d{12}|\bno[ -]?nic\b)/i);
      if (!nicMatch) continue;
      const noNic = /^no/i.test(nicMatch[1]);
      const nic = noNic ? '' : nicMatch[1].toUpperCase();
      const beforeNic = line.slice(0, nicMatch.index).replace(/[\t,;]+$/g, '').trim();
      const afterNic = line.slice((nicMatch.index || 0) + nicMatch[1].length).trim();

      let jersey: number | undefined;
      let name = beforeNic;
      const numPrefix = beforeNic.match(/^(\d{1,3})[\t\s,.)]+(.+)$/);
      if (numPrefix) {
        jersey = Number(numPrefix[1]);
        name = numPrefix[2].trim();
      }
      name = name.replace(/[\t,;]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
      if (!name) continue;

      const emailMatch = afterNic.match(/([^\s,;]+@[^\s,;]+)/);
      const phoneMatch = afterNic.match(/((?:\+94|0)?7\d{8})/);
      parsed.push({
        ...(jersey ? { jersey } : {}),
        name,
        nic,
        ...(noNic ? { noNic } : {}),
        ...(phoneMatch ? { phone: phoneMatch[1] } : {}),
        ...(emailMatch ? { email: emailMatch[1] } : {})
      });
    }
    return parsed;
  };

  const preview = parseRows(rawText);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!team) return;
    if (preview.length === 0) {
      setErrorMsg('No valid rows detected. Include a name and a NIC (or NO NIC) on each line.');
      return;
    }
    setErrorMsg(null);
    setLoading(true);
    try {
      const res = await onSubmit(team.id, preview);
      if (res.inserted > 0 && (res.skippedCount || 0) === 0) {
        setRawText('');
        onClose();
      } else if (res.skipped && res.skipped.length > 0) {
        const sample = res.skipped
          .slice(0, 4)
          .map((s) => `Row ${s.row} (${s.name || s.nic}): ${s.reason}`)
          .join(' • ');
        const more = res.skipped.length > 4 ? ` (+${res.skipped.length - 4} more)` : '';
        setErrorMsg(`Imported ${res.inserted}, skipped ${res.skipped.length}: ${sample}${more}`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Bulk import failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ModalShell open={open} title={`Bulk Import Players — ${team ? team.name : 'Club'}`} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-bold">{errorMsg}</div>
        )}
        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-600 leading-relaxed">
          Copy and paste rows directly from Excel or a table (e.g. <strong>No | Name | NIC No | Phone | Email</strong>). Write <strong>NO NIC</strong> for players without one:
          <pre className="mt-1.5 font-mono text-[10px] text-slate-800 bg-white p-2 rounded-lg border border-slate-200 overflow-x-auto">
{`1\tBalaiya Deepan\t198512803684
2\tKamalendran Venusan\t931981781V`}
          </pre>
        </div>
        <div>
          <label className="font-bold text-slate-700 block mb-1">
            Paste Player Rows * ({preview.length} valid player{preview.length === 1 ? '' : 's'} detected)
          </label>
          <textarea
            rows={7}
            required
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder="Paste rows here from Excel / Google Sheets..."
            className="w-full p-3 rounded-xl border border-slate-200 font-mono text-[11px] focus:outline-none focus:border-brand-500"
          />
        </div>
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="h-10 px-4 rounded-full border border-slate-200 font-bold text-slate-600">
            Cancel
          </button>
          <button
            type="submit"
            disabled={loading || preview.length === 0}
            className="h-10 px-5 rounded-full bg-brand-500 hover:bg-brand-600 disabled:opacity-50 text-white font-bold"
          >
            {loading ? 'Importing...' : `Import ${preview.length} Players`}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}
