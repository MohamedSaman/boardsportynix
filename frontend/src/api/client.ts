import type {
  Team,
  Player,
  Tournament,
  TournamentFull,
  TeamRequest,
  RegistrationLink,
  BoardUser,
  UserPermissions,
  Enquiry,
  MobileSyncConfig,
  MobileSyncLog,
  ExcelImportPreview,
  ExcelImportBatch,
  ImportReviewIssue,
  VerificationRequest,
  TeamChangeList,
  TeamChange
} from '../types';

export const BOARD_TOKEN_KEY = 'spx_board_token';

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const token = typeof window !== 'undefined' ? window.localStorage.getItem(BOARD_TOKEN_KEY) : null;
  const res = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { 'x-board-token': token } : {}),
      ...(options?.headers || {})
    }
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

async function uploadFile<T>(url: string, file: File): Promise<T> {
  const token = typeof window !== 'undefined' ? window.localStorage.getItem(BOARD_TOKEN_KEY) : null;
  const formData = new FormData();
  formData.append('file', file);
  const res = await fetch(url, {
    method: 'POST',
    body: formData,
    headers: token ? { 'x-board-token': token } : undefined
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string; detail?: string }).error || (data as { detail?: string }).detail || `Upload failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  // Teams
  getTeams: () => request<Team[]>('/api/teams'),
  createTeam: (payload: Partial<Team>) =>
    request<Team & { memberInviteLink?: RegistrationLink }>('/api/teams', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  updateTeam: (id: string, payload: Partial<Team> & { cascadePlayers?: boolean }) =>
    request<Team>(`/api/teams/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  bulkImportPlayers: (
    teamId: string,
    players: Array<{ jersey?: number; name: string; nic: string; noNic?: boolean; role?: string; phone?: string; email?: string }>
  ) =>
    request<{
      inserted: number;
      skippedCount: number;
      skipped: Array<{ row: number; name?: string; nic?: string; reason: string }>;
      players: Player[];
    }>(`/api/teams/${teamId}/bulk-players`, {
      method: 'POST',
      body: JSON.stringify({ players })
    }),

  // Players
  getPlayers: () => request<Player[]>('/api/players'),
  createPlayer: (payload: Partial<Player> & { noNic?: boolean }) =>
    request<Player>('/api/players', { method: 'POST', body: JSON.stringify(payload) }),
  updatePlayer: (id: string, payload: Partial<Player>) =>
    request<Player>(`/api/players/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deletePlayer: (id: string) => request<{ ok: boolean }>(`/api/players/${id}`, { method: 'DELETE' }),
  /** setAppId first replaces the ID the player saved in the app with the board's. */
  verifyPlayerMobile: (id: string, setAppId = false) =>
    request<{ matched: boolean; player: Player; message: string }>(
      `/api/players/${id}/verify-mobile${setAppId ? '?setAppId=true' : ''}`,
      { method: 'POST' }
    ),

  // Verification approval queue
  getVerifications: (status: 'Pending' | 'Approved' | 'Rejected') =>
    request<VerificationRequest[]>(`/api/verifications?status=${status}`),
  checkVerifications: () =>
    request<{ checked: number; pending: number }>('/api/verifications/check', { method: 'POST' }),
  approveVerification: (id: string, fingerprint: string) =>
    request<Player>(`/api/verifications/${id}/approve`, { method: 'POST', body: JSON.stringify({ fingerprint }) }),
  rejectVerification: (id: string, reason: string) =>
    request<Player>(`/api/verifications/${id}/reject`, { method: 'POST', body: JSON.stringify({ reason }) }),

  // Tournaments
  getTournaments: () => request<Tournament[]>('/api/tournaments'),
  createTournament: (payload: Partial<Tournament>) =>
    request<Tournament>('/api/tournaments', { method: 'POST', body: JSON.stringify(payload) }),
  getTournamentDetails: (id: string) => request<TournamentFull>(`/api/tournaments/${id}/details`),
  /** Reads the clubs' tournaments from the Sportynix app again */
  syncTournaments: () => request<Tournament[]>('/api/tournaments/sync', { method: 'POST' }),
  decideTournament: (id: string, decision: 'approve' | 'reject', note = '') =>
    request<Tournament>(`/api/tournaments/${id}/${decision}`, { method: 'POST', body: JSON.stringify({ note }) }),
  updateTournament: (id: string, payload: Partial<Tournament>) =>
    request<Tournament>(`/api/tournaments/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),

  // Team Requests
  getRequests: () => request<TeamRequest[]>('/api/requests'),
  approveRequest: (id: string) =>
    request<{ approved: boolean; teamId: string; teamName: string; memberInviteLink?: RegistrationLink }>(
      `/api/requests/${id}/approve`,
      { method: 'POST' }
    ),
  rejectRequest: (id: string) =>
    request<{ rejected: boolean }>(`/api/requests/${id}/reject`, { method: 'POST' }),

  // Leave, remove and join requests of the clubs' app teams
  getTeamChanges: () => request<TeamChangeList>('/api/team-changes'),
  decideTeamChange: (id: string, decision: 'approve' | 'reject', note = '') =>
    request<{ request: TeamChange; movedPlayerId: string | null }>(`/api/team-changes/${id}/${decision}`, {
      method: 'POST',
      body: JSON.stringify({ note })
    }),

  // Registration Links
  getLinks: () => request<RegistrationLink[]>('/api/links'),
  createLink: (payload: {
    type: 'team' | 'member';
    title: string;
    teamId?: string | null;
    expiresAt: string;
    maxUses?: number | null;
    notes?: string;
  }) => request<RegistrationLink>('/api/links', { method: 'POST', body: JSON.stringify(payload) }),
  updateLink: (id: string, payload: { expiresAt?: string; isActive?: boolean; maxUses?: number | null }) =>
    request<RegistrationLink>(`/api/links/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteLink: (id: string) => request<{ deleted: boolean }>(`/api/links/${id}`, { method: 'DELETE' }),

  // Public Link Portal
  getPublicLink: (token: string) =>
    request<{
      link: RegistrationLink;
      team: Partial<Team> | null;
      teams: Array<Partial<Team>>;
    }>(`/api/public/links/${token}`),
  submitPublicLink: (token: string, payload: Record<string, unknown>) =>
    request<{
      success: boolean;
      type: string;
      referenceId: string;
      team?: { id: string; name: string; code: string; status: string };
      memberInviteLink?: RegistrationLink;
      message: string;
    }>(`/api/public/links/${token}/submit`, { method: 'POST', body: JSON.stringify(payload) }),

  // Auth & Users + Permissions
  login: (payload: { email: string; password: string }) =>
    request<{ token: string; user: BoardUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  getMe: () => request<{ user: BoardUser }>('/api/auth/me'),
  logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),
  getRolePresets: () => request<Record<string, UserPermissions>>('/api/auth/roles'),
  getUsers: () => request<BoardUser[]>('/api/users'),
  createUser: (payload: {
    fullName: string;
    email: string;
    phone: string;
    role: string;
    teamId?: string | null;
    area: string;
    password?: string;
    permissions?: UserPermissions;
  }) => request<BoardUser>('/api/users', { method: 'POST', body: JSON.stringify(payload) }),
  updateUser: (id: string, payload: Partial<BoardUser> & { password?: string }) =>
    request<BoardUser>(`/api/users/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteUser: (id: string) => request<{ deleted: boolean }>(`/api/users/${id}`, { method: 'DELETE' }),

  // Enquiries
  getEnquiries: () => request<Enquiry[]>('/api/enquiries'),
  updateEnquiry: (id: string, payload: { status?: string; reply?: string }) =>
    request<Enquiry>(`/api/enquiries/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),

  // Mobile Sync
  getMobileSync: () => request<{ config: MobileSyncConfig; logs: MobileSyncLog[] }>('/api/mobile-sync/config'),
  saveMobileSyncConfig: (payload: { baseUrl?: string; apiKey?: string; webhookSecret?: string }) =>
    request<{ config: MobileSyncConfig; saved: boolean }>('/api/mobile-sync/config', {
      method: 'PUT',
      body: JSON.stringify(payload)
    }),
  pullMobileSync: () =>
    request<{ success: boolean; checked: number; pending: number; message: string }>('/api/mobile-sync/pull', {
      method: 'POST'
    }),

  // Excel Multi-Club Import & Review Queue
  previewExcelImport: (file: File) => uploadFile<ExcelImportPreview>('/api/imports/excel/preview', file),
  commitExcelImport: (file: File) => uploadFile<ExcelImportBatch>('/api/imports/excel/commit', file),
  getImportBatches: () => request<ExcelImportBatch[]>('/api/imports/batches'),
  getImportIssues: (status = 'open') => request<ImportReviewIssue[]>(`/api/imports/issues?status=${encodeURIComponent(status)}`),
  updateImportIssue: (id: string, status: 'open' | 'resolved' | 'ignored') =>
    request<ImportReviewIssue>(`/api/imports/issues/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status })
    }),

  // System Settings (MongoDB & Maps)
  getSettingsConfig: () =>
    request<{
      database: { mode: string; name: string; connected: boolean };
      googleMapsApiKey: string;
      counts?: Record<string, number>;
    }>('/api/settings/config'),
  saveSettingsConfig: (payload: { googleMapsApiKey?: string }) =>
    request<{ saved: boolean; googleMapsApiKey: string }>('/api/settings/config', {
      method: 'PUT',
      body: JSON.stringify(payload)
    })
};
