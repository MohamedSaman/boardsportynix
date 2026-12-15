export type ViewKey =
  | 'dashboard'
  | 'teams'
  | 'team-detail'
  | 'tournaments'
  | 'players'
  | 'links'
  | 'requests'
  | 'enquiries'
  | 'settings';

export interface Team {
  id: string;
  name: string;
  code: string;
  shortCode: string;
  accent: string;
  area: string;
  ground: string;
  lat: number;
  lng: number;
  mapX: number;
  mapY: number;
  winRate: number;
  tournamentsCount: number;
  captain: string;
  captainRole: string;
  manager: string;
  phone: string;
  status: string;
  rank: number;
  regDate: string;
  logoUrl?: string;
  coverUrl?: string;
  appVerified?: boolean;
  verificationStatus?: string;
  verifiedPlayersCount?: number;
  mobileTeamId?: string | null;
  teamSportRating?: number;
  source?: string;
}

export interface PlayerHistoryItem {
  period: string;
  club: string;
  status: string;
}

export interface Player {
  id: string;
  teamId: string | null;
  name: string;
  role: string;
  status: string;
  jersey: number;
  area: string;
  nic: string;
  avatarUrl?: string;
  phone?: string;
  email?: string;
  dob?: string;
  address?: string;
  emergencyContact?: string;
  batting: string;
  bowling: string;
  matches: number;
  runs: number;
  wickets: number;
  sr: number;
  sportRate?: number;
  appVerified?: boolean;
  verificationStatus?: string;
  mobileUserId?: string | null;
  verifiedAt?: string | null;
  isCaptain: boolean;
  history: PlayerHistoryItem[];
  source?: string;
}

export interface Tournament {
  id: string;
  code: string;
  name: string;
  organizerTeamId: string | null;
  organizerName: string;
  venue: string;
  status: string;
  progress: number;
  stage: string;
  format: string;
  dates: string;
  teamsCount: number;
  participatingIds: string[];
  champion: string | null;
  prizePool?: string;
  entryFee?: string;
  source?: string;
}

export interface TeamRequest {
  id: string;
  teamName: string;
  area: string;
  ground: string;
  captain: string;
  phone: string;
  email?: string;
  playersCount: number;
  date: string;
  mapX: number;
  mapY: number;
  notes: string;
  squad?: Array<{ name: string; role?: string; jersey?: number }>;
  linkId?: string | null;
  status: string;
}

export interface RegistrationLink {
  id: string;
  token: string;
  type: 'team' | 'member';
  title: string;
  teamId: string | null;
  targetRole: string | null;
  createdBy: string;
  createdAt: string;
  expiresAt: string;
  maxUses: number | null;
  usedCount: number;
  isActive: boolean;
  isExpired: boolean;
  effectiveStatus: 'Active' | 'Expired' | 'Revoked' | 'Limit Reached';
  notes: string;
}

export interface UserPermissions {
  editTeams: boolean;
  editPlayers: boolean;
  editTournaments: boolean;
  manageLinks: boolean;
  manageEnquiries: boolean;
  manageSettings: boolean;
  manageUsers: boolean;
}

export interface BoardUser {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  role: string;
  teamId: string | null;
  area: string;
  status: string;
  permissions: UserPermissions;
  linkId?: string | null;
  source?: string;
  createdAt: string;
}

export interface Enquiry {
  id: string;
  subject: string;
  from: string;
  category: string;
  date: string;
  status: string;
  message: string;
  reply: string;
}

export interface MobileSyncConfig {
  appName: string;
  baseUrl: string;
  apiKey: string;
  webhookSecret: string;
  teamsEndpoint: string;
  playersEndpoint: string;
  tournamentsEndpoint: string;
  usersEndpoint: string;
  autoSyncEnabled: boolean;
  lastSyncedAt: string | null;
}

export interface MobileSyncLog {
  id: string;
  direction: 'pull' | 'webhook';
  entityType: string;
  recordsSynced: number;
  status: string;
  message: string;
  createdAt: string;
}

export interface SupabaseStatus {
  configured: boolean;
  connected: boolean;
  hasKey?: boolean;
  url: string;
  activeMode: 'supabase' | 'sqlite-fallback';
  message: string;
  tablesReady: boolean;
}
