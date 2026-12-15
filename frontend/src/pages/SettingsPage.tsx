import { useEffect, useState } from 'react';
import {
  Users,
  Shield,
  Plus,
  Edit3,
  Trash2,
  Check,
  Lock,
  Database,
  Smartphone,
  Webhook,
  Copy,
  RefreshCw,
  Save,
  MapPin
} from 'lucide-react';
import type { BoardUser, MobileSyncConfig, MobileSyncLog, UserPermissions } from '../types';
import { api } from '../api/client';
import { ModalShell } from '../components/Modals';
import { StatusPill } from '../components/StatusPill';

const PERMISSION_META: Array<{ key: keyof UserPermissions; label: string; desc: string }> = [
  { key: 'editTeams', label: 'Teams & Approvals', desc: 'Create clubs, edit team names/grounds, approve requests' },
  { key: 'editPlayers', label: 'Players & Verification', desc: 'Add players, change eligibility, transfer & verify app' },
  { key: 'editTournaments', label: 'Tournaments', desc: 'Host new tournaments & update match stages/champions' },
  { key: 'manageLinks', label: 'Invite Links', desc: 'Create, pause, extend, or delete registration links' },
  { key: 'manageEnquiries', label: 'Enquiries', desc: 'Reply to official enquiries and resolve tickets' },
  { key: 'manageSettings', label: 'System & Mobile API', desc: 'Configure Django Mobile API & Google Maps key' },
  { key: 'manageUsers', label: 'Users & Permissions', desc: 'Create board officials & control role permissions' }
];

const DEFAULT_ROLE_PRESETS: Record<string, UserPermissions> = {
  President: {
    editTeams: true,
    editPlayers: true,
    editTournaments: true,
    manageLinks: true,
    manageEnquiries: true,
    manageSettings: true,
    manageUsers: true
  },
  Secretary: {
    editTeams: true,
    editPlayers: true,
    editTournaments: true,
    manageLinks: true,
    manageEnquiries: true,
    manageSettings: false,
    manageUsers: false
  },
  Treasurer: {
    editTeams: false,
    editPlayers: false,
    editTournaments: true,
    manageLinks: false,
    manageEnquiries: true,
    manageSettings: false,
    manageUsers: false
  },
  'Club Coordinator': {
    editTeams: false,
    editPlayers: true,
    editTournaments: false,
    manageLinks: true,
    manageEnquiries: false,
    manageSettings: false,
    manageUsers: false
  },
  Tester: {
    editTeams: false,
    editPlayers: false,
    editTournaments: false,
    manageLinks: false,
    manageEnquiries: false,
    manageSettings: false,
    manageUsers: false
  }
};

export function SettingsPage({
  currentUser,
  onUserUpdated,
  onSynced,
  onToast
}: {
  currentUser: BoardUser;
  onUserUpdated: (user: BoardUser) => void;
  onSynced: () => Promise<void>;
  onToast: (msg: string, isError?: boolean) => void;
}) {
  const [tab, setTab] = useState<'users' | 'system'>('users');
  const [users, setUsers] = useState<BoardUser[]>([]);
  const [rolePresets, setRolePresets] = useState<Record<string, UserPermissions>>(DEFAULT_ROLE_PRESETS);

  // User Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<BoardUser | null>(null);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [area, setArea] = useState('Vavuniya Town');
  const [role, setRole] = useState('Secretary');
  const [password, setPassword] = useState('Sportynix@2026');
  const [perms, setPerms] = useState<UserPermissions>(DEFAULT_ROLE_PRESETS.Secretary);
  const [savingUser, setSavingUser] = useState(false);

  // Mobile Sync & System state
  const [syncConfig, setSyncConfig] = useState<MobileSyncConfig | null>(null);
  const [syncLogs, setSyncLogs] = useState<MobileSyncLog[]>([]);
  const [dbInfo, setDbInfo] = useState<{ mode: string; name: string; connected: boolean } | null>(null);
  const [googleMapsApiKey, setGoogleMapsApiKey] = useState('');
  const [savingSync, setSavingSync] = useState(false);
  const [pulling, setPulling] = useState(false);

  const canManageUsers = Boolean(currentUser.permissions?.manageUsers);
  const canManageSettings = Boolean(currentUser.permissions?.manageSettings);

  const loadData = async () => {
    try {
      const [userList, presets, syncData, sysCfg] = await Promise.all([
        api.getUsers(),
        api.getRolePresets().catch(() => DEFAULT_ROLE_PRESETS),
        api.getMobileSync(),
        api.getSettingsConfig()
      ]);
      setUsers(userList);
      setRolePresets(presets);
      setSyncConfig(syncData.config);
      setSyncLogs(syncData.logs);
      setDbInfo(sysCfg.database);
      setGoogleMapsApiKey(sysCfg.googleMapsApiKey || '');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to load settings', true);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const openCreateModal = () => {
    setEditingUser(null);
    setFullName('');
    setEmail('');
    setPhone('');
    setArea('Vavuniya Town');
    setRole('Secretary');
    setPassword('Sportynix@2026');
    setPerms({ ...(rolePresets.Secretary || DEFAULT_ROLE_PRESETS.Secretary) });
    setModalOpen(true);
  };

  const openEditModal = (u: BoardUser) => {
    setEditingUser(u);
    setFullName(u.fullName);
    setEmail(u.email);
    setPhone(u.phone);
    setArea(u.area || 'Vavuniya Town');
    setRole(u.role);
    setPassword('');
    setPerms({ ...u.permissions });
    setModalOpen(true);
  };

  const handleRoleSelect = (nextRole: string) => {
    setRole(nextRole);
    const preset = rolePresets[nextRole] || DEFAULT_ROLE_PRESETS[nextRole];
    if (preset) {
      setPerms({ ...preset });
    }
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingUser(true);
    try {
      if (editingUser) {
        const updated = await api.updateUser(editingUser.id, {
          fullName,
          phone,
          area,
          role,
          permissions: perms,
          ...(password.trim() ? { password } : {})
        });
        setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
        if (updated.id === currentUser.id) {
          onUserUpdated(updated);
        }
        onToast(`Updated permissions for ${updated.fullName} (${updated.role})`);
      } else {
        const created = await api.createUser({
          fullName,
          email,
          phone,
          area,
          role,
          password,
          permissions: perms
        });
        setUsers((prev) => [...prev, created]);
        onToast(`Created ${created.role} account for ${created.fullName}`);
      }
      setModalOpen(false);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to save user', true);
    } finally {
      setSavingUser(false);
    }
  };

  const handleToggleStatus = async (u: BoardUser) => {
    try {
      const nextStatus = u.status === 'Active' ? 'Suspended' : 'Active';
      const updated = await api.updateUser(u.id, { status: nextStatus });
      setUsers((prev) => prev.map((item) => (item.id === u.id ? updated : item)));
      onToast(`${u.fullName} marked as ${nextStatus}`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Status update failed', true);
    }
  };

  const handleDeleteUser = async (u: BoardUser) => {
    try {
      await api.deleteUser(u.id);
      setUsers((prev) => prev.filter((item) => item.id !== u.id));
      onToast(`Removed user ${u.fullName}`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Delete failed', true);
    }
  };

  const handleSaveSystemSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!syncConfig) return;
    setSavingSync(true);
    try {
      await Promise.all([
        api.saveMobileSyncConfig(syncConfig),
        api.saveSettingsConfig({ googleMapsApiKey })
      ]);
      onToast('System & Sportynix Mobile Backend settings saved!');
      await loadData();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to save settings', true);
    } finally {
      setSavingSync(false);
    }
  };

  const handlePullSync = async () => {
    setPulling(true);
    try {
      const res = await api.pullMobileSync({ entityType: 'all' });
      onToast(res.message || 'Mobile App verification sync complete!');
      await loadData();
      await onSynced();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Sync failed', true);
    } finally {
      setPulling(false);
    }
  };

  const webhookUrl = `${window.location.origin}/api/mobile-sync/webhook`;

  return (
    <div className="space-y-5">
      {/* Header + Tabs */}
      <div className="bg-white rounded-[22px] p-5 sm:p-6 shadow-card border border-slate-200/60 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">Board Settings & User Permissions</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Manage Board officials (President, Secretary, Treasurer, Tester), granular edit permissions, and Mobile App sync.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('users')}
            className={`h-10 px-4 rounded-full text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
              tab === 'users' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Users className="w-3.5 h-3.5" /> Users & Permissions ({users.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('system')}
            className={`h-10 px-4 rounded-full text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
              tab === 'system' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5" /> Mobile API & System
          </button>
        </div>
      </div>

      {tab === 'users' ? (
        <div className="space-y-4">
          {!canManageUsers && (
            <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold flex items-center gap-2">
              <Lock className="w-4 h-4 shrink-0" />
              <span>
                You are signed in as <strong>{currentUser.role}</strong>. Only users with <strong>Users & Permissions</strong> access (such as President) can create or modify user permissions.
              </span>
            </div>
          )}

          <div className="flex justify-between items-center bg-white rounded-[22px] px-5 py-4 shadow-card border border-slate-200/60">
            <div className="text-xs font-bold text-slate-600">
              Active Session: <strong className="text-slate-900">{currentUser.fullName}</strong> ({currentUser.role})
            </div>
            {canManageUsers && (
              <button
                type="button"
                onClick={openCreateModal}
                className="h-10 px-4 rounded-full bg-brand-500 hover:bg-brand-600 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm"
              >
                <Plus className="w-4 h-4" /> Create User & Permissions
              </button>
            )}
          </div>

          <div className="bg-white rounded-[22px] shadow-card border border-slate-200/60 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-100">
                    <th className="py-3 px-5">Official / Member</th>
                    <th className="py-3 px-4">Role</th>
                    <th className="py-3 px-4">Access Permissions</th>
                    <th className="py-3 px-4">Status</th>
                    {canManageUsers && <th className="py-3 px-5 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {users.map((u) => {
                    const granted = PERMISSION_META.filter((pm) => u.permissions?.[pm.key]);
                    const isSuper = granted.length === PERMISSION_META.length;
                    const isReadOnly = granted.length === 0;
                    return (
                      <tr key={u.id} className="hover:bg-slate-50/70">
                        <td className="py-3.5 px-5">
                          <div className="font-extrabold text-slate-900">{u.fullName}</div>
                          <div className="text-[11px] text-slate-400 font-medium">
                            {u.email} {u.phone ? `• ${u.phone}` : ''}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-900 text-white text-[11px] font-bold">
                            <Shield className="w-3 h-3 text-brand-400" /> {u.role}
                          </span>
                        </td>
                        <td className="py-3.5 px-4">
                          {isSuper ? (
                            <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-extrabold">
                              Full Super Power (All Edit Access)
                            </span>
                          ) : isReadOnly ? (
                            <span className="px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-extrabold">
                              View Only (No Edit Access)
                            </span>
                          ) : (
                            <div className="flex flex-wrap gap-1 max-w-md">
                              {granted.map((g) => (
                                <span
                                  key={g.key}
                                  className="px-2 py-0.5 rounded-full bg-brand-50 text-brand-700 border border-brand-100 text-[10px] font-bold"
                                >
                                  {g.label}
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4">
                          <StatusPill status={u.status} />
                        </td>
                        {canManageUsers && (
                          <td className="py-3.5 px-5 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEditModal(u)}
                                className="px-3 py-1.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-bold inline-flex items-center gap-1"
                              >
                                <Edit3 className="w-3 h-3" /> Permissions
                              </button>
                              {u.id !== currentUser.id && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleToggleStatus(u)}
                                    className="px-3 py-1.5 rounded-full border border-slate-200 hover:bg-slate-50 text-slate-700 text-[11px] font-bold"
                                  >
                                    {u.status === 'Active' ? 'Suspend' : 'Activate'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteUser(u)}
                                    title="Delete User"
                                    className="p-1.5 rounded-full text-rose-600 hover:bg-rose-50"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {!canManageSettings && (
            <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold flex items-center gap-2">
              <Lock className="w-4 h-4 shrink-0" />
              <span>Read-only System view. Editing Mobile Backend & Maps keys requires System Settings permission.</span>
            </div>
          )}

          {/* MongoDB Status Banner */}
          <div className="bg-white rounded-[22px] p-5 shadow-card border border-slate-200/60 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                <Database className="w-5 h-5" />
              </div>
              <div>
                <div className="text-sm font-extrabold text-slate-900">
                  Local MongoDB Database: <span className="text-brand-600">{dbInfo?.name || 'sportynix'}</span>
                </div>
                <div className="text-xs text-slate-500">
                  Connected on 127.0.0.1:27017 • Mode: {dbInfo?.mode || 'mongodb'}
                </div>
              </div>
            </div>
            <StatusPill status={dbInfo?.connected ? 'Active' : 'Error'} />
          </div>

          {syncConfig && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <form
                onSubmit={handleSaveSystemSettings}
                className="lg:col-span-7 bg-white rounded-[22px] p-5 sm:p-6 shadow-card border border-slate-200/60 space-y-4 text-xs"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                    <Smartphone className="w-4 h-4 text-brand-500" />
                    <span>Django Mobile Backend & Maps Settings</span>
                  </div>
                  {canManageSettings && (
                    <button
                      type="button"
                      disabled={pulling}
                      onClick={handlePullSync}
                      className="h-9 px-3.5 rounded-full bg-slate-900 hover:bg-slate-800 text-white font-bold inline-flex items-center gap-1.5"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${pulling ? 'animate-spin' : ''}`} />
                      <span>{pulling ? 'Syncing...' : 'Sync App Verifications'}</span>
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Django API Base URL</label>
                    <input
                      disabled={!canManageSettings}
                      value={syncConfig.baseUrl}
                      onChange={(e) => setSyncConfig({ ...syncConfig, baseUrl: e.target.value })}
                      className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold disabled:bg-slate-50"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Django API Key / Bearer Token</label>
                    <input
                      disabled={!canManageSettings}
                      value={syncConfig.apiKey}
                      onChange={(e) => setSyncConfig({ ...syncConfig, apiKey: e.target.value })}
                      placeholder="Paste mobile backend token..."
                      className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold disabled:bg-slate-50"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Webhook Secret (x-sportynix-secret)</label>
                    <input
                      disabled={!canManageSettings}
                      value={syncConfig.webhookSecret}
                      onChange={(e) => setSyncConfig({ ...syncConfig, webhookSecret: e.target.value })}
                      className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold disabled:bg-slate-50"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 mb-1 flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-brand-500" /> Google Maps JS API Key (Optional)
                    </label>
                    <input
                      disabled={!canManageSettings}
                      value={googleMapsApiKey}
                      onChange={(e) => setGoogleMapsApiKey(e.target.value)}
                      placeholder="AIzaSy... (leave blank for OpenStreetMap)"
                      className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold disabled:bg-slate-50"
                    />
                  </div>
                </div>

                {canManageSettings && (
                  <div className="flex justify-end pt-1">
                    <button
                      type="submit"
                      disabled={savingSync}
                      className="h-10 px-5 rounded-full bg-brand-500 hover:bg-brand-600 text-white font-bold inline-flex items-center gap-1.5"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{savingSync ? 'Saving...' : 'Save System Settings'}</span>
                    </button>
                  </div>
                )}
              </form>

              <div className="lg:col-span-5 bg-white rounded-[22px] p-5 sm:p-6 shadow-card border border-slate-200/60 space-y-4 text-xs">
                <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                  <Webhook className="w-4 h-4 text-brand-500" />
                  <span>Inbound Webhook & Sync Logs</span>
                </div>
                <div className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-100 border border-slate-200">
                  <code className="text-[11px] font-bold text-slate-800 truncate flex-1">{webhookUrl}</code>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(webhookUrl);
                      onToast('Webhook URL copied!');
                    }}
                    className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-700"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                  {syncLogs.map((log) => (
                    <div key={log.id} className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                      <div className="flex items-center justify-between font-bold text-slate-800">
                        <span className="uppercase text-[10px]">{log.direction} • {log.entityType}</span>
                        <StatusPill status={log.status} />
                      </div>
                      <div className="text-[11px] text-slate-500 mt-1">{log.message}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Create / Edit User & Permissions Modal */}
      <ModalShell
        open={modalOpen}
        title={editingUser ? `Edit User & Permissions — ${editingUser.fullName}` : 'Create Board User & Permissions'}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSaveUser} className="space-y-3.5 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-bold text-slate-700 block mb-1">Full Name *</label>
              <input
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. K. Saman (Secretary)"
                className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold"
              />
            </div>
            <div>
              <label className="font-bold text-slate-700 block mb-1">Board Role *</label>
              <select
                value={role}
                onChange={(e) => handleRoleSelect(e.target.value)}
                className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-bold bg-white"
              >
                <option value="President">President (Full Super Power)</option>
                <option value="Secretary">Secretary</option>
                <option value="Treasurer">Treasurer</option>
                <option value="Club Coordinator">Club Coordinator</option>
                <option value="Tester">Tester (View Only — No Edit)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-bold text-slate-700 block mb-1">Login Email *</label>
              <input
                type="email"
                required
                disabled={Boolean(editingUser)}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="secretary@sportynix.lk"
                className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold disabled:bg-slate-50"
              />
            </div>
            <div>
              <label className="font-bold text-slate-700 block mb-1">Phone</label>
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+94 77 000 0000"
                className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-bold text-slate-700 block mb-1">
                {editingUser ? 'New Password (leave blank to keep)' : 'Login Password *'}
              </label>
              <input
                type="password"
                required={!editingUser}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Sportynix@2026"
                className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold"
              />
            </div>
            <div>
              <label className="font-bold text-slate-700 block mb-1">Area</label>
              <input
                value={area}
                onChange={(e) => setArea(e.target.value)}
                className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold"
              />
            </div>
          </div>

          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between">
              <label className="font-extrabold text-slate-800">Granular Access Permissions</label>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => setPerms({ ...DEFAULT_ROLE_PRESETS.President })}
                  className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700"
                >
                  Grant All (President)
                </button>
                <button
                  type="button"
                  onClick={() => setPerms({ ...DEFAULT_ROLE_PRESETS.Tester })}
                  className="text-[10px] font-bold px-2 py-0.5 rounded bg-rose-50 text-rose-700"
                >
                  Clear All (Tester)
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto p-1">
              {PERMISSION_META.map((pm) => {
                const checked = Boolean(perms[pm.key]);
                return (
                  <button
                    key={pm.key}
                    type="button"
                    onClick={() => setPerms((prev) => ({ ...prev, [pm.key]: !prev[pm.key] }))}
                    className={`p-2.5 rounded-xl border text-left transition-all flex items-start gap-2 ${
                      checked
                        ? 'bg-brand-50/70 border-brand-400 text-slate-900'
                        : 'bg-slate-50 border-slate-200 text-slate-500'
                    }`}
                  >
                    <span
                      className={`mt-0.5 w-4 h-4 rounded flex items-center justify-center shrink-0 ${
                        checked ? 'bg-brand-500 text-white' : 'bg-white border border-slate-300'
                      }`}
                    >
                      {checked && <Check className="w-3 h-3" />}
                    </span>
                    <div>
                      <div className="font-extrabold text-[11px]">{pm.label}</div>
                      <div className="text-[10px] opacity-80 leading-snug">{pm.desc}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="h-10 px-4 rounded-full border border-slate-200 font-bold text-slate-600">
              Cancel
            </button>
            <button type="submit" disabled={savingUser} className="h-10 px-5 rounded-full bg-brand-500 hover:bg-brand-600 text-white font-bold">
              {savingUser ? 'Saving...' : editingUser ? 'Save Permissions' : 'Create User'}
            </button>
          </div>
        </form>
      </ModalShell>
    </div>
  );
}
