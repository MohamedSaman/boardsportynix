import type {
  Team,
  Player,
  Tournament,
  TeamRequest,
  RegistrationLink,
  BoardUser,
  Enquiry,
  MobileSyncConfig,
  MobileSyncLog,
  SupabaseStatus
} from '../types';

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers || {})
    },
    ...options
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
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
  updateTeam: (id: string, payload: Partial<Team>) =>
    request<Team>(`/api/teams/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),

  // Players
  getPlayers: () => request<Player[]>('/api/players'),
  createPlayer: (payload: Partial<Player>) =>
    request<Player>('/api/players', { method: 'POST', body: JSON.stringify(payload) }),
  updatePlayer: (id: string, payload: Partial<Player>) =>
    request<Player>(`/api/players/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),

  // Tournaments
  getTournaments: () => request<Tournament[]>('/api/tournaments'),
  createTournament: (payload: Partial<Tournament>) =>
    request<Tournament>('/api/tournaments', { method: 'POST', body: JSON.stringify(payload) }),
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

  // Users
  getUsers: () => request<BoardUser[]>('/api/users'),
  createUser: (payload: {
    fullName: string;
    email: string;
    phone: string;
    role: string;
    teamId?: string | null;
    area: string;
    password?: string;
  }) => request<BoardUser>('/api/users', { method: 'POST', body: JSON.stringify(payload) }),
  updateUser: (id: string, payload: Partial<BoardUser>) =>
    request<BoardUser>(`/api/users/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),

  // Enquiries
  getEnquiries: () => request<Enquiry[]>('/api/enquiries'),
  updateEnquiry: (id: string, payload: { status?: string; reply?: string }) =>
    request<Enquiry>(`/api/enquiries/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),

  // Mobile Sync
  getMobileSync: () => request<{ config: MobileSyncConfig; logs: MobileSyncLog[] }>('/api/mobile-sync/config'),
  saveMobileSyncConfig: (payload: Partial<MobileSyncConfig>) =>
    request<{ config: MobileSyncConfig; saved: boolean }>('/api/mobile-sync/config', {
      method: 'PUT',
      body: JSON.stringify(payload)
    }),
  pullMobileSync: (payload: { entityType?: string; simulate?: boolean }) =>
    request<{ success: boolean; mode: string; synced: Record<string, number>; message?: string }>(
      '/api/mobile-sync/pull',
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  // Database (Supabase) & Maps Settings
  getSettingsConfig: () =>
    request<{ supabase: SupabaseStatus; googleMapsApiKey: string; schemaSql: string }>('/api/settings/config'),
  saveSettingsConfig: (payload: { supabaseUrl?: string; supabaseKey?: string; googleMapsApiKey?: string }) =>
    request<{ saved: boolean; supabase: SupabaseStatus }>('/api/settings/config', {
      method: 'PUT',
      body: JSON.stringify(payload)
    }),
  pushToSupabase: () =>
    request<{ success: boolean; counts: Record<string, number>; message: string }>('/api/settings/supabase/sync', {
      method: 'POST'
    })
};
