import { useState } from 'react';
import { motion } from 'framer-motion';
import { CheckCircle2, UserPlus, Link2, Search } from 'lucide-react';
import type { TeamRequest, BoardUser, Team } from '../types';
import { StatusPill } from '../components/StatusPill';
import { ModalShell } from '../components/Modals';
import { getInitials } from '../utils/format';

export function RequestsPage({
  requests,
  canEditTeams,
  canManageLinks,
  onApprove,
  onReject,
  onCreateTeamFormLink
}: {
  requests: TeamRequest[];
  canEditTeams: boolean;
  canManageLinks: boolean;
  onApprove: (id: string) => Promise<void>;
  onReject: (id: string) => Promise<void>;
  onCreateTeamFormLink: () => void;
}) {
  return (
    <div className="space-y-5">
      <div className="bg-white rounded-[22px] p-5 sm:p-6 shadow-card border border-slate-200/60 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">New Club Registration Requests</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Approving a club automatically registers its squad and adds a live pin on the Vavuniya District Map.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {canManageLinks && (
            <button
              type="button"
              onClick={onCreateTeamFormLink}
              className="h-9 px-4 rounded-full border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-700 inline-flex items-center gap-1.5"
            >
              <Link2 className="w-3.5 h-3.5 text-brand-500" /> Share Form Link
            </button>
          )}
          <span className="px-3.5 py-1.5 rounded-full bg-brand-500 text-white text-xs font-bold">
            {requests.length} Pending
          </span>
        </div>
      </div>

      {requests.length === 0 ? (
        <div className="bg-white rounded-[22px] p-12 text-center shadow-card border border-slate-200/60">
          <div className="w-14 h-14 rounded-full bg-brand-50 text-brand-600 flex items-center justify-center mx-auto mb-3">
            <CheckCircle2 className="w-7 h-7" />
          </div>
          <h3 className="text-base font-extrabold text-slate-900">All club requests reviewed!</h3>
          <p className="text-xs text-slate-500 mt-1">
            Share a Team Registration Form Link to receive new Vavuniya club applications.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {requests.map((req, idx) => (
            <motion.div
              key={req.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: idx * 0.05 }}
              className="bg-white rounded-[22px] p-5 shadow-card border border-slate-200/60 flex flex-col justify-between space-y-4"
            >
              <div>
                <div className="flex items-center justify-between mb-3">
                  <span className="px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-100 text-[11px] font-bold">
                    Pending Approval
                  </span>
                  <span className="text-[11px] font-semibold text-slate-400">{req.date}</span>
                </div>
                <h3 className="text-lg font-extrabold text-slate-900">{req.teamName}</h3>
                <div className="text-xs font-semibold text-brand-600 mt-0.5">
                  {req.area} • {req.ground}
                </div>
                <p className="text-xs text-slate-500 mt-3 leading-relaxed">{req.notes}</p>

                <div className="mt-4 p-3 rounded-2xl bg-slate-50 border border-slate-100 space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Captain:</span>
                    <strong className="text-slate-800">{req.captain}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Phone:</span>
                    <strong className="text-slate-800">{req.phone}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Squad Size:</span>
                    <strong className="text-slate-800">{req.playersCount} Players</strong>
                  </div>
                </div>
              </div>

              {canEditTeams && (
                <div className="grid grid-cols-2 gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => onReject(req.id)}
                    className="h-10 rounded-full border border-slate-200 hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 text-xs font-bold text-slate-600 transition-colors"
                  >
                    Reject
                  </button>
                  <button
                    type="button"
                    onClick={() => onApprove(req.id)}
                    className="h-10 rounded-full bg-brand-500 hover:bg-brand-600 text-white text-xs font-bold shadow-sm transition-colors"
                  >
                    Approve Club
                  </button>
                </div>
              )}
            </motion.div>
          ))}
        </div>
      )}
    </div>
  );
}

export function UsersPage({
  users,
  teams,
  onCreateUser,
  onUpdateUserStatus,
  onCreateUserInviteLink
}: {
  users: BoardUser[];
  teams: Team[];
  onCreateUser: (payload: {
    fullName: string;
    email: string;
    phone: string;
    role: string;
    teamId: string | null;
    area: string;
    password: string;
  }) => Promise<void>;
  onUpdateUserStatus: (id: string, status: string) => Promise<void>;
  onCreateUserInviteLink: () => void;
}) {
  const [search, setSearch] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState('Club Manager');
  const [teamId, setTeamId] = useState('');
  const [area, setArea] = useState('Vavuniya Town');
  const [password, setPassword] = useState('Sportynix@2026');

  const q = search.trim().toLowerCase();
  const filtered = users.filter(
    (u) =>
      !q ||
      u.fullName.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      u.role.toLowerCase().includes(q)
  );

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    await onCreateUser({
      fullName,
      email,
      phone,
      role,
      teamId: teamId || null,
      area,
      password
    });
    setShowAdd(false);
    setFullName('');
    setEmail('');
    setPhone('');
  };

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-[22px] p-5 sm:p-6 shadow-card border border-slate-200/60 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">Portal Users & Club Officials</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Manage Board Admins, Club Managers, Team Captains, Scorers, and users onboarded via invite links or mobile sync.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2 bg-slate-100 rounded-full px-4 h-10 w-full sm:w-56">
            <Search className="w-4 h-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search user or role..."
              className="bg-transparent text-xs font-semibold text-slate-800 placeholder-slate-400 focus:outline-none w-full"
            />
          </div>
          <button
            type="button"
            onClick={onCreateUserInviteLink}
            className="h-10 px-4 rounded-full border border-slate-200 hover:bg-slate-50 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5"
          >
            <Link2 className="w-3.5 h-3.5 text-brand-500" /> User Register Link
          </button>
          <button
            type="button"
            onClick={() => setShowAdd(true)}
            className="h-10 px-4 rounded-full bg-brand-500 hover:bg-brand-600 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm"
          >
            <UserPlus className="w-4 h-4" /> Add User
          </button>
        </div>
      </div>

      <div className="bg-white rounded-[22px] shadow-card border border-slate-200/60 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-100">
                <th className="py-3 px-5">User</th>
                <th className="py-3 px-4">Role</th>
                <th className="py-3 px-4">Affiliated Club</th>
                <th className="py-3 px-4">Phone</th>
                <th className="py-3 px-4">Source</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filtered.map((u) => {
                const club = teams.find((t) => t.id === u.teamId);
                return (
                  <tr key={u.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3.5 px-5">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-full bg-slate-900 text-white font-extrabold text-xs flex items-center justify-center shrink-0">
                          {getInitials(u.fullName)}
                        </div>
                        <div>
                          <div className="font-extrabold text-slate-900">{u.fullName}</div>
                          <div className="text-[11px] text-slate-400 font-medium">{u.email}</div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-bold text-slate-700">{u.role}</td>
                    <td className="py-3.5 px-4 font-semibold text-slate-600">{club ? club.name : 'Vavuniya Board'}</td>
                    <td className="py-3.5 px-4 font-medium text-slate-500">{u.phone}</td>
                    <td className="py-3.5 px-4">
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[10px] font-bold uppercase">
                        {u.source || 'board'}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <StatusPill status={u.status} />
                    </td>
                    <td className="py-3.5 px-5 text-right">
                      <button
                        type="button"
                        onClick={() => onUpdateUserStatus(u.id, u.status === 'Active' ? 'Inactive' : 'Active')}
                        className="text-xs font-bold text-brand-600 hover:underline"
                      >
                        {u.status === 'Active' ? 'Deactivate' : 'Activate'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <ModalShell open={showAdd} title="Register Portal User" onClose={() => setShowAdd(false)}>
        <form onSubmit={handleCreate} className="space-y-3.5 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-bold text-slate-700 block mb-1">Full Name</label>
              <input
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. K. Suresh"
                className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold"
              />
            </div>
            <div>
              <label className="font-bold text-slate-700 block mb-1">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="suresh@sportynix.lk"
                className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-bold text-slate-700 block mb-1">Phone</label>
              <input
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+94 77 000 0000"
                className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold"
              />
            </div>
            <div>
              <label className="font-bold text-slate-700 block mb-1">Role</label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value)}
                className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold bg-white"
              >
                <option>Club Manager</option>
                <option>Team Captain</option>
                <option>Scorer</option>
                <option>Player</option>
                <option>Board Admin</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-bold text-slate-700 block mb-1">Affiliated Club</label>
              <select
                value={teamId}
                onChange={(e) => setTeamId(e.target.value)}
                className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold bg-white"
              >
                <option value="">Vavuniya Board / Independent</option>
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="font-bold text-slate-700 block mb-1">Area</label>
              <input
                required
                value={area}
                onChange={(e) => setArea(e.target.value)}
                className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold"
              />
            </div>
          </div>
          <div>
            <label className="font-bold text-slate-700 block mb-1">Initial Password</label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="h-10 px-4 rounded-full border border-slate-200 font-bold text-slate-600"
            >
              Cancel
            </button>
            <button type="submit" className="h-10 px-5 rounded-full bg-brand-500 hover:bg-brand-600 text-white font-bold">
              Create User
            </button>
          </div>
        </form>
      </ModalShell>
    </div>
  );
}
