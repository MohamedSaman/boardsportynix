export type ViewKey =
  | 'dashboard'
  | 'teams'
  | 'team-detail'
  | 'tournaments'
  | 'players'
  | 'verifications'
  | 'links'
  | 'requests'
  | 'enquiries'
  | 'settings';

export interface Team {
  id: string;
  name: string;
  normalizedName?: string;
  aliases?: string[];
  code: string;
  shortCode: string;
  accent: string;
  district?: string;
  area: string;
  ground: string;
  lat: number;
  lng: number;
  mapX: number;
  mapY: number;
  winRate: number;
  tournamentsCount: number;
  captain: string;
  captainPlayerId?: string | null;
  captainRole: string;
  manager: string;
  phone: string;
  status: string;
  rank: number;
  regDate: string;
  logoUrl?: string;
  coverUrl?: string;
  registeredPlayersCount?: number;
  flaggedPlayersCount?: number;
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
  rawName?: string;
  role: string;
  primaryRoleCode?: string;
  isWicketKeeper?: boolean;
  status: string;
  jersey: number;
  jerseyRaw?: string;
  area: string;
  hasNic?: boolean;
  nic: string;
  nicRaw?: string;
  nicNormalized?: string | null;
  nicStatus?: string;
  avatarUrl?: string;
  photoDriveUrl?: string;
  phone?: string;
  phoneAlt?: string;
  whatsapp?: string;
  email?: string;
  emailStatus?: string;
  dob?: string;
  dobStatus?: string;
  address?: string;
  emergencyContact?: string;
  batting: string;
  bowling: string;
  hasPreviousClub?: boolean;
  previousClub?: string;
  releaseDate?: string;
  hasReleaseLetter?: boolean;
  declarationAccepted?: boolean;
  dataQualityFlags?: string[];
  matches: number;
  runs: number;
  wickets: number;
  sr: number;
  sportRate?: number;
  appVerified?: boolean;
  verificationStatus?: string;
  mobileUserId?: string | null;
  verifiedAt?: string | null;
  verifiedBy?: string | null;
  verificationReason?: string | null;
  verificationNote?: string;
  appAccountMissing?: boolean;
  nicUpgrade?: { nic: string } | null;
  isCaptain: boolean;
  history: PlayerHistoryItem[];
  source?: string;
}

export interface VerificationRequest {
  id: string;
  playerId: string;
  kind: 'verify' | 'nic_change';
  status: 'Pending' | 'Approved' | 'Rejected';
  fingerprint: string;
  warnings: string[];
  boardPlayer: {
    id: string;
    name: string;
    dob: string | null;
    idType: 'nic' | 'board_id';
    idValue: string;
    phone: string | null;
    email: string | null;
    teamName: string | null;
    photoUrl: string | null;
  };
  appUser: {
    fullName: string;
    dateOfBirth: string | null;
    idValue: string;
    phone: string;
    email: string | null;
    photoUrl: string | null;
  };
  decidedBy?: string;
  decidedAt?: string;
  note?: string;
}

export interface ExcelImportPreview {
  fileName: string;
  totalRows: number;
  teamsCount: number;
  cleanPlayersCount: number;
  duplicatesArchivedCount: number;
  openIssuesCount: number;
  autoFixes: Record<string, number>;
  issueBreakdown: Record<string, number>;
  teamsPreview: Array<{
    name: string;
    area: string;
    registeredPlayersCount: number;
    flaggedPlayersCount: number;
    aliases: string[];
  }>;
  issuesPreview: Array<{
    excelRow: number;
    issueType: string;
    severity: string;
    clubName: string;
    playerName: string;
    rawValue: string;
    suggestedFix: string;
  }>;
}

export interface ExcelImportBatch {
  id: string;
  fileName: string;
  uploadedBy: string;
  status: string;
  totalRows: number;
  teamsCreated: number;
  teamsUpdated: number;
  playersInserted: number;
  playersUpdated: number;
  duplicatesArchived: number;
  openIssuesCount: number;
  disputeEnquiriesCreated?: number;
  autoFixes: Record<string, number>;
  issueBreakdown: Record<string, number>;
  createdAt: string;
}

export interface ImportReviewIssue {
  id: string;
  batchId: string;
  excelRow: number;
  serialNo: number;
  issueType: string;
  severity: 'error' | 'warning' | 'info';
  playerId?: string | null;
  teamId?: string | null;
  clubName: string;
  playerName: string;
  rawValue: string;
  suggestedFix: string;
  status: 'open' | 'resolved' | 'ignored';
  createdAt: string;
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
  verifyPlayers: boolean;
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
  hasApiKey: boolean;
  hasWebhookSecret: boolean;
  configured: boolean;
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
