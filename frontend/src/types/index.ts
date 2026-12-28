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
  /** 'app' when a club created it in the Sportynix app; the board then only approves or rejects it */
  source?: string;
  description?: string;
  hostName?: string;
  hostPhone?: string;
  teamCapacity?: number;
  minPlayers?: number;
  applicationsWaiting?: number;
  approvalNote?: string;
  decidedBy?: string;
  decidedAt?: string;
  /** Prizes are recorded by the board; the app does not hold them */
  prizeNotes?: string;
}

export interface TournamentSquadPlayer {
  name: string;
  boardPlayerId: string | null;
  role: string;
  jersey: number | null;
  isCaptain: boolean;
  isViceCaptain: boolean;
}

export interface TournamentEntry {
  applicationId: string;
  boardTeamId: string | null;
  teamName: string;
  /** pending, approved, finalized, rejected, withdrawn or waitlisted */
  status: string;
  appliedBy: string;
  appliedAt: string;
  reviewNote: string;
  seed: number | null;
  group: string | null;
  standing: string | null;
  players: TournamentSquadPlayer[];
}

export interface TournamentSide {
  name: string;
  boardTeamId: string | null;
  score: string | null;
}

export interface ScorecardBatter {
  name: string;
  boardPlayerId: string | null;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  out: boolean;
  howOut: string;
  batting: boolean;
}

export interface ScorecardBowler {
  name: string;
  boardPlayerId: string | null;
  overs: string;
  runs: number;
  wickets: number;
  maidens: number;
  dots: number;
  economy: number;
  bowling: boolean;
}

export interface ScorecardShot {
  angle: number;
  distance: number;
  runs: number;
  batter: string;
  boardPlayerId: string | null;
}

export interface TournamentInnings {
  number: number;
  battingTeam: string;
  runs: number;
  wickets: number;
  overs: string;
  runRate: number;
  requiredRunRate: number | null;
  target: number | null;
  extras: number;
  extrasDetail: { wides: number; noBalls: number; byes: number; legByes: number; penalty: number };
  completed: boolean;
  live: boolean;
  batters: ScorecardBatter[];
  bowlers: ScorecardBowler[];
  shots?: ScorecardShot[];
}

export interface TournamentFixture {
  id: string;
  number: number | null;
  stage: string;
  round: number | null;
  when: string | null;
  venue: string;
  status: string;
  live?: boolean;
  innings?: TournamentInnings[];
  team1: TournamentSide | null;
  team2: TournamentSide | null;
  winner: string | null;
  result: string;
  toss: string;
  playerOfMatch: string;
}

export interface TournamentRankedPlayer {
  name: string;
  team: string;
  boardPlayerId: string | null;
  matches: number;
  runs: number;
  wickets: number;
  catches: number;
  playerOfMatch: number;
  points: number;
}

export interface TournamentFull {
  tournament: Tournament;
  /** Rules and host as the app holds them; null for a tournament the board typed in itself */
  info: {
    overs: number | null;
    powerplayOvers: number | null;
    ballsPerOver: number | null;
    variant: string;
    format: string;
    teamCapacity: number;
    minPlayers: number;
    maxPlayers: number;
    playingPlayers: number;
    applicationOpenDate: string | null;
    applicationDeadline: string | null;
    startDate: string | null;
    endDate: string | null;
    hostTeam: {
      boardTeamId: string | null;
      name: string;
      captainName: string;
      captainPhone: string;
      members: number;
      location: string;
    } | null;
  } | null;
  teams: TournamentEntry[];
  matches: TournamentFixture[];
  openSlots: number;
  awards: {
    pointsRule: { run: number; wicket: number; catch: number; playerOfMatch: number };
    final: boolean;
    ranking: TournamentRankedPlayer[];
    topBatters: TournamentRankedPlayer[];
    topBowlers: TournamentRankedPlayer[];
  } | null;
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

/** A player leaving, being removed from, or joining a club's team in the Sportynix app */
export interface TeamChange {
  id: string;
  kind: 'leave' | 'remove' | 'join';
  status: 'pending_board' | 'approved' | 'rejected' | string;
  reason: string;
  note: string;
  createdAt?: string | null;
  decidedAt?: string | null;
  teamId: string;
  teamName: string;
  playerName: string;
  appName: string;
  playerId?: string | null;
  playerRole: string;
  playerPhoto: string;
  registered: boolean;
  boardClub: string;
  fromTeams: string[];
  requestedBy: string;
  captain: string;
  decidedBy: string;
  decidedByRole: string;
}

export interface TeamChangeList {
  pending: TeamChange[];
  decided: TeamChange[];
  waitingForCaptain: number;
  connected: boolean;
}
