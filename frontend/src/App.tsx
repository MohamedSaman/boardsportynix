import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type {
  BoardUser,
  Enquiry,
  Player,
  RegistrationLink,
  Team,
  TeamRequest,
  Tournament,
  ViewKey
} from './types';
import { api, BOARD_TOKEN_KEY } from './api/client';
import { Navbar } from './components/Navbar';
import { PlayerDrawer } from './components/PlayerDrawer';
import { RegistrationLinkModal } from './components/RegistrationLinkModal';
import { AddPlayerModal, BulkImportPlayersModal, HostTournamentModal, ModalShell, RegisterTeamModal } from './components/Modals';
import { ExcelImportModal } from './components/ExcelImportModal';
import { Copy, ExternalLink, Clock, Users } from 'lucide-react';
import { formatDateTime, getPublicLinkUrl } from './utils/format';
import { DashboardPage } from './pages/DashboardPage';
import { TeamDetailPage, TeamsDirectoryPage } from './pages/TeamsPage';
import { TournamentsPage } from './pages/TournamentsPage';
import { PlayersPage } from './pages/PlayersPage';
import { VerificationsPage } from './pages/VerificationsPage';
import { LinksHubPage } from './pages/LinksHubPage';
import { RequestsPage } from './pages/RequestsAndUsersPages';
import { TeamChanges } from './components/TeamChanges';
import { EnquiriesPage } from './pages/EnquiriesPage';
import { PublicRegisterPage } from './pages/PublicRegisterPage';
import { SettingsPage } from './pages/SettingsPage';
import { LoginScreen } from './pages/LoginScreen';

interface ToastItem {
  id: number;
  msg: string;
  isError?: boolean;
}

export default function App() {
  // Check if URL is a public invite link: /register/:type/:token
  const pathname = typeof window !== 'undefined' ? window.location.pathname : '/';
  const publicMatch = pathname.match(/^\/register\/(?:team|member)\/([^/]+)\/?$/);
  if (publicMatch) {
    return <PublicRegisterPage token={decodeURIComponent(publicMatch[1])} />;
  }

  const [view, setView] = useState<ViewKey>('dashboard');
  const [currentUser, setCurrentUser] = useState<BoardUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [selectedTeamId, setSelectedTeamId] = useState<string>('team-rafa');
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);

  const [teams, setTeams] = useState<Team[]>([]);
  const [players, setPlayers] = useState<Player[]>([]);
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [requests, setRequests] = useState<TeamRequest[]>([]);
  const [teamChangeCount, setTeamChangeCount] = useState(0);
  const [links, setLinks] = useState<RegistrationLink[]>([]);
  const [enquiries, setEnquiries] = useState<Enquiry[]>([]);
  const [loading, setLoading] = useState(true);

  const [linkModalState, setLinkModalState] = useState<{
    open: boolean;
    type: 'team' | 'member';
    teamId: string | null;
  }>({ open: false, type: 'team', teamId: null });

  const [showRegisterTeamModal, setShowRegisterTeamModal] = useState(false);
  const [showExcelImportModal, setShowExcelImportModal] = useState(false);
  const [addPlayerTeamId, setAddPlayerTeamId] = useState<string | null>(null);
  const [bulkImportTeamId, setBulkImportTeamId] = useState<string | null>(null);
  const [showHostTournamentModal, setShowHostTournamentModal] = useState(false);
  const [teamMemberLinkBanner, setTeamMemberLinkBanner] = useState<{
    teamName: string;
    link: RegistrationLink;
  } | null>(null);

  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const showToast = useCallback((msg: string, isError = false) => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev, { id, msg, isError }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3400);
  }, []);

  const loadAll = useCallback(async () => {
    try {
      const [tm, pl, trn, rq, lnk, enq] = await Promise.all([
        api.getTeams(),
        api.getPlayers(),
        api.getTournaments(),
        api.getRequests(),
        api.getLinks(),
        api.getEnquiries()
      ]);
      setTeams(tm);
      setPlayers(pl);
      setTournaments(trn);
      setRequests(rq);
      setLinks(lnk);
      setEnquiries(enq);
      // The badge only: the Requests page reads the full list itself
      api.getTeamChanges().then((list) => setTeamChangeCount(list.pending.length)).catch(() => undefined);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to connect to Sportynix backend API', true);
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    const token = window.localStorage.getItem(BOARD_TOKEN_KEY);
    if (!token) {
      setAuthChecked(true);
      setLoading(false);
      return;
    }
    api
      .getMe()
      .then((res) => {
        setCurrentUser(res.user);
        loadAll();
      })
      .catch(() => {
        window.localStorage.removeItem(BOARD_TOKEN_KEY);
        setLoading(false);
      })
      .finally(() => setAuthChecked(true));
  }, [loadAll]);

  const refreshPlayers = useCallback(async () => setPlayers(await api.getPlayers()), []);

  const handleLoggedIn = (user: BoardUser) => {
    setCurrentUser(user);
    setView('dashboard');
    setLoading(true);
    loadAll();
  };

  const handleLogout = async () => {
    await api.logout().catch(() => {});
    window.localStorage.removeItem(BOARD_TOKEN_KEY);
    setCurrentUser(null);
    setSelectedPlayerId(null);
  };

  if (!authChecked) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="bg-white rounded-3xl p-8 shadow-card border border-slate-200 text-sm font-bold text-slate-500">
          Checking Sportynix Board session...
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return <LoginScreen onLoggedIn={handleLoggedIn} />;
  }

  const perms = currentUser.permissions;

  const openTeam = (teamId: string) => {
    setSelectedTeamId(teamId);
    setView('team-detail');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const navigateTo = (nextView: ViewKey) => {
    setView(nextView);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const activePlayer = selectedPlayerId ? players.find((p) => p.id === selectedPlayerId) || null : null;
  const activeTeam = teams.find((t) => t.id === selectedTeamId) || teams[0];
  const addPlayerTeam = addPlayerTeamId ? teams.find((t) => t.id === addPlayerTeamId) || null : null;

  const activeLinksCount = links.filter((l) => l.effectiveStatus === 'Active').length;
  const pendingVerificationsCount = players.filter(
    (p) => p.verificationStatus === 'Pending Approval' || (p.nicUpgrade && p.verificationReason === 'matched')
  ).length;
  const openEnquiriesCount = enquiries.filter((e) => e.status !== 'Resolved').length;

  return (
    <div className="max-w-[1440px] mx-auto px-3 sm:px-5 lg:px-7 py-3 sm:py-5 space-y-4 sm:space-y-5 overflow-x-hidden">
      <Navbar
        activeView={view}
        currentUser={currentUser}
        onNavigate={navigateTo}
        onQuickCreateLink={() => setLinkModalState({ open: true, type: 'team', teamId: null })}
        onQuickHostTournament={() => setShowHostTournamentModal(true)}
        onLogout={handleLogout}
        pendingRequestsCount={requests.length + teamChangeCount}
        openEnquiriesCount={openEnquiriesCount}
        activeLinksCount={activeLinksCount}
        pendingVerificationsCount={pendingVerificationsCount}
      />

      {loading ? (
        <div className="bg-white rounded-[24px] p-16 text-center shadow-card border border-slate-200/60">
          <div className="w-10 h-10 rounded-full border-4 border-brand-500 border-t-transparent animate-spin mx-auto mb-3" />
          <div className="text-sm font-extrabold text-slate-800">Loading Sportynix Vavuniya Board...</div>
        </div>
      ) : (
        <main>
          <AnimatePresence mode="wait">
            <motion.div
              key={`${view}-${view === 'team-detail' ? selectedTeamId : ''}`}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18 }}
            >
              {view === 'dashboard' && (
                <DashboardPage
                  teams={teams}
                  players={players}
                  tournaments={tournaments}
                  requests={requests}
                  enquiries={enquiries}
                  links={links}
                  canManageLinks={perms.manageLinks}
                  onNavigate={navigateTo}
                  onOpenTeam={openTeam}
                  onOpenPlayer={(id) => setSelectedPlayerId(id)}
                  onQuickCreateLink={() => setLinkModalState({ open: true, type: 'team', teamId: null })}
                  onToast={(msg) => showToast(msg)}
                />
              )}

              {view === 'teams' && (
                <TeamsDirectoryPage
                  teams={teams}
                  players={players}
                  canEditTeams={perms.editTeams}
                  canManageLinks={perms.manageLinks}
                  onOpenTeam={openTeam}
                  onOpenRegisterTeam={() => setShowRegisterTeamModal(true)}
                  onOpenExcelImport={() => setShowExcelImportModal(true)}
                  onCreateTeamFormLink={() => setLinkModalState({ open: true, type: 'team', teamId: null })}
                />
              )}

              {view === 'team-detail' && activeTeam && (
                <TeamDetailPage
                  team={activeTeam}
                  players={players}
                  tournaments={tournaments}
                  canEditTeams={perms.editTeams}
                  canEditPlayers={perms.editPlayers}
                  canManageLinks={perms.manageLinks}
                  onBack={() => navigateTo('teams')}
                  onOpenPlayer={(id) => setSelectedPlayerId(id)}
                  onOpenAddPlayer={(id) => setAddPlayerTeamId(id)}
                  onOpenBulkImport={(id) => setBulkImportTeamId(id)}
                  onCreateMemberInviteLink={(id) => setLinkModalState({ open: true, type: 'member', teamId: id })}
                  onUpdateTeamLogo={async (teamId, logoUrl) => {
                    const updated = await api.updateTeam(teamId, { logoUrl });
                    setTeams((prev) => prev.map((t) => (t.id === teamId ? updated : t)));
                    showToast(`${updated.name} logo updated!`);
                  }}
                  onUpdateTeamStatus={async (teamId, status, cascadePlayers) => {
                    const updated = await api.updateTeam(teamId, { status, cascadePlayers });
                    await loadAll();
                    showToast(`${updated.name} and squad updated to "${status}"`, status === 'Suspended');
                  }}
                />
              )}

              {view === 'tournaments' && (
                <TournamentsPage
                  tournaments={tournaments}
                  teams={teams}
                  players={players}
                  onOpenPlayer={(id) => {
                    setSelectedPlayerId(id);
                    // Match figures may have moved since the page loaded
                    void refreshPlayers();
                  }}
                  canEditTournaments={perms.editTournaments}
                  onOpenTeam={openTeam}
                  onOpenCreateTournament={() => setShowHostTournamentModal(true)}
                  onRefresh={async () => {
                    try {
                      setTournaments(await api.syncTournaments());
                    } catch (err) {
                      showToast(err instanceof Error ? err.message : 'Could not read tournaments from the app', true);
                    }
                  }}
                  onDecide={async (id, decision, note) => {
                    try {
                      const updated = await api.decideTournament(id, decision, note);
                      setTournaments((prev) => prev.map((t) => (t.id === id ? updated : t)));
                      showToast(
                        decision === 'approve'
                          ? `${updated.name} approved. Clubs can now apply in the app.`
                          : `${updated.name} rejected. The captain was told why.`
                      );
                      return true;
                    } catch (err) {
                      showToast(err instanceof Error ? err.message : 'Could not save the decision', true);
                      return false;
                    }
                  }}
                  onUpdateTournament={async (id, payload) => {
                    const updated = await api.updateTournament(id, payload);
                    setTournaments((prev) => prev.map((t) => (t.id === id ? updated : t)));
                    showToast(`Updated ${updated.name}`);
                  }}
                />
              )}

              {view === 'players' && (
                <PlayersPage
                  players={players}
                  teams={teams}
                  canEditTeams={perms.editTeams}
                  onOpenExcelImport={() => setShowExcelImportModal(true)}
                  onOpenPlayer={(id) => setSelectedPlayerId(id)}
                />
              )}

              {view === 'verifications' && perms.verifyPlayers && (
                <VerificationsPage
                  onPlayerChanged={async (updated) => {
                    setPlayers((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
                    setTeams(await api.getTeams());
                  }}
                  onChecked={refreshPlayers}
                  onOpenPlayer={(id) => setSelectedPlayerId(id)}
                  onToast={showToast}
                />
              )}

              {view === 'links' && (
                <LinksHubPage
                  links={links}
                  teams={teams}
                  canManageLinks={perms.manageLinks}
                  onCreateLink={(type = 'team') => setLinkModalState({ open: true, type, teamId: null })}
                  onExtendLink={async (id, hours) => {
                    const target = links.find((l) => l.id === id);
                    if (!target) return;
                    const base = Math.max(Date.now(), new Date(target.expiresAt).getTime());
                    const nextIso = new Date(base + hours * 3600 * 1000).toISOString();
                    const updated = await api.updateLink(id, { expiresAt: nextIso, isActive: true });
                    setLinks((prev) => prev.map((l) => (l.id === id ? updated : l)));
                    showToast(`Extended expiry by +${hours} hours!`);
                  }}
                  onToggleLink={async (id, isActive) => {
                    const updated = await api.updateLink(id, { isActive });
                    setLinks((prev) => prev.map((l) => (l.id === id ? updated : l)));
                    showToast(isActive ? 'Link enabled' : 'Link paused');
                  }}
                  onDeleteLink={async (id) => {
                    await api.deleteLink(id);
                    setLinks((prev) => prev.filter((l) => l.id !== id));
                    showToast('Registration link deleted');
                  }}
                  onToast={(m) => showToast(m)}
                />
              )}

              {view === 'requests' && (
                <div className="mb-6">
                  <TeamChanges
                    canDecide={perms.editPlayers}
                    onToast={showToast}
                    onCount={setTeamChangeCount}
                    onChanged={loadAll}
                  />
                </div>
              )}

              {view === 'requests' && (
                <RequestsPage
                  requests={requests}
                  canEditTeams={perms.editTeams}
                  canManageLinks={perms.manageLinks}
                  onApprove={async (id) => {
                    const res = await api.approveRequest(id);
                    showToast(`${res.teamName} approved & mapped onto Vavuniya District!`);
                    await loadAll();
                    if (res.memberInviteLink) {
                      setTeamMemberLinkBanner({ teamName: res.teamName, link: res.memberInviteLink });
                    }
                  }}
                  onReject={async (id) => {
                    await api.rejectRequest(id);
                    setRequests((prev) => prev.filter((r) => r.id !== id));
                    showToast('Team request rejected', true);
                  }}
                  onCreateTeamFormLink={() => setLinkModalState({ open: true, type: 'team', teamId: null })}
                />
              )}

              {view === 'enquiries' && (
                <EnquiriesPage
                  enquiries={enquiries}
                  canManageEnquiries={perms.manageEnquiries}
                  onUpdateEnquiry={async (id, status, reply) => {
                    const updated = await api.updateEnquiry(id, { status, reply });
                    setEnquiries((prev) => prev.map((e) => (e.id === id ? updated : e)));
                    showToast(`Enquiry marked as ${status}`);
                  }}
                />
              )}

              {view === 'settings' && (
                <SettingsPage
                  currentUser={currentUser}
                  onUserUpdated={(updated) => setCurrentUser(updated)}
                  onSynced={loadAll}
                  onToast={showToast}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </main>
      )}

      {/* Player Verification Slide-Over Drawer */}
      <PlayerDrawer
        player={activePlayer}
        teams={teams}
        canEditPlayers={perms.editPlayers}
        onClose={() => setSelectedPlayerId(null)}
        onOpenTeam={openTeam}
        onUpdateStatus={async (playerId, status) => {
          const updated = await api.updatePlayer(playerId, { status });
          setPlayers((prev) => prev.map((p) => (p.id === playerId ? updated : p)));
          showToast(`${updated.name} status updated to "${status}"`);
        }}
        onTransferTeam={async (playerId, teamId) => {
          const updated = await api.updatePlayer(playerId, { teamId });
          setPlayers((prev) => prev.map((p) => (p.id === playerId ? updated : p)));
          showToast(`${updated.name} club assignment updated!`);
        }}
        onVerifyMobile={async (playerId, setAppId) => {
          let res;
          try {
            res = await api.verifyPlayerMobile(playerId, setAppId);
          } catch (err) {
            showToast(err instanceof Error ? err.message : 'Check failed', true);
            return;
          }
          setPlayers((prev) => prev.map((p) => (p.id === playerId ? res.player : p)));
          showToast(res.message, !res.matched);
        }}
        onUpdateDetails={async (playerId, details) => {
          const updated = await api.updatePlayer(playerId, details);
          setPlayers((prev) => prev.map((p) => (p.id === playerId ? updated : p)));
          setTeams(await api.getTeams());
          showToast(`${updated.name} saved`);
        }}
        onDelete={async (playerId) => {
          await api.deletePlayer(playerId);
          setSelectedPlayerId(null);
          setPlayers((prev) => prev.filter((p) => p.id !== playerId));
          showToast('Player deleted');
          setTeams(await api.getTeams());
        }}
        onUpdateAvatar={async (playerId, avatarUrl) => {
          const updated = await api.updatePlayer(playerId, { avatarUrl });
          setPlayers((prev) => prev.map((p) => (p.id === playerId ? updated : p)));
          showToast(`${updated.name} ID card photo updated!`);
        }}
        onToggleCaptain={async (playerId, isCaptain) => {
          const updated = await api.updatePlayer(playerId, { isCaptain });
          const [freshTeams, freshPlayers] = await Promise.all([api.getTeams(), api.getPlayers()]);
          setTeams(freshTeams);
          setPlayers(freshPlayers);
          showToast(
            isCaptain
              ? `${updated.name} set as Team Captain (C)`
              : `${updated.name} removed as Team Captain`
          );
        }}
      />

      {/* Modals */}
      <RegistrationLinkModal
        open={linkModalState.open}
        teams={teams}
        defaultType={linkModalState.type}
        defaultTeamId={linkModalState.teamId}
        onClose={() => setLinkModalState((s) => ({ ...s, open: false }))}
        onCreated={(created) => setLinks((prev) => [created, ...prev])}
        onToast={showToast}
      />

      <RegisterTeamModal
        open={showRegisterTeamModal}
        onClose={() => setShowRegisterTeamModal(false)}
        onSubmit={async (data) => {
          const created = await api.createTeam(data);
          await loadAll();
          showToast(`${created.name} registered successfully!`);
          openTeam(created.id);
          if (created.memberInviteLink) {
            setTeamMemberLinkBanner({ teamName: created.name, link: created.memberInviteLink });
          }
        }}
      />

      {/* Auto-generated Team Member Invite Link Popup after Team Creation / Approval */}
      <ModalShell
        open={Boolean(teamMemberLinkBanner)}
        title={`Share Member Registration Link — ${teamMemberLinkBanner?.teamName || ''}`}
        onClose={() => setTeamMemberLinkBanner(null)}
      >
        {teamMemberLinkBanner && (
          <div className="space-y-4 text-xs">
            <div className="p-4 rounded-2xl bg-brand-50 border border-brand-200 text-brand-900 space-y-1">
              <div className="font-extrabold flex items-center gap-1.5 text-sm">
                <Users className="w-4 h-4 text-brand-600" />
                <span>Team Created! Share this link with club members</span>
              </div>
              <p className="text-slate-600">
                Players of <strong>{teamMemberLinkBanner.teamName}</strong> can use this single link to register themselves + NIC number directly under this team.
              </p>
            </div>

            <div className="flex items-center gap-2 p-2 pl-3.5 rounded-2xl bg-slate-100 border border-slate-200">
              <code className="text-xs font-bold text-slate-800 truncate flex-1">
                {getPublicLinkUrl('member', teamMemberLinkBanner.link.token)}
              </code>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(getPublicLinkUrl('member', teamMemberLinkBanner.link.token));
                  showToast('Team member registration link copied!');
                }}
                className="px-3.5 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-white font-bold inline-flex items-center gap-1.5 shrink-0"
              >
                <Copy className="w-3.5 h-3.5" /> Copy
              </button>
            </div>

            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <span className="inline-flex items-center gap-1 font-bold text-amber-700">
                <Clock className="w-3.5 h-3.5" /> Expires: {formatDateTime(teamMemberLinkBanner.link.expiresAt)}
              </span>
              <span>Max {teamMemberLinkBanner.link.maxUses || 25} members</span>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <a
                href={getPublicLinkUrl('member', teamMemberLinkBanner.link.token)}
                target="_blank"
                rel="noreferrer"
                className="h-10 px-4 rounded-full border border-slate-200 font-bold text-slate-700 inline-flex items-center gap-1.5"
              >
                <ExternalLink className="w-3.5 h-3.5 text-brand-500" /> Open Form
              </a>
              <button
                type="button"
                onClick={() => setTeamMemberLinkBanner(null)}
                className="h-10 px-5 rounded-full bg-slate-900 text-white font-bold"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </ModalShell>

      <AddPlayerModal
        open={Boolean(addPlayerTeamId)}
        team={addPlayerTeam}
        onClose={() => setAddPlayerTeamId(null)}
        onSubmit={async (data) => {
          const created = await api.createPlayer(data);
          if (created.isCaptain) {
            const [freshTeams, freshPlayers] = await Promise.all([api.getTeams(), api.getPlayers()]);
            setTeams(freshTeams);
            setPlayers(freshPlayers);
          } else {
            setPlayers((prev) => [created, ...prev]);
          }
          showToast(`${created.name} (${created.nic ? `NIC ${created.nic}` : `Board ID ${created.id}`}) added to squad!`);
        }}
      />

      <BulkImportPlayersModal
        open={Boolean(bulkImportTeamId)}
        team={bulkImportTeamId ? teams.find((t) => t.id === bulkImportTeamId) || null : null}
        onClose={() => setBulkImportTeamId(null)}
        onSubmit={async (teamId, rows) => {
          const res = await api.bulkImportPlayers(teamId, rows);
          await loadAll();
          showToast(
            res.skippedCount > 0
              ? `Imported ${res.inserted} players (${res.skippedCount} skipped)`
              : `Imported ${res.inserted} players with VAV ID cards!`,
            res.inserted === 0
          );
          return res;
        }}
      />

      <ExcelImportModal
        open={showExcelImportModal}
        onClose={() => setShowExcelImportModal(false)}
        onCommitted={async (batch) => {
          await loadAll();
          showToast(
            `Excel imported: ${batch.teamsCreated + batch.teamsUpdated} clubs, ${batch.playersInserted} new & ${batch.playersUpdated} updated players!`
          );
        }}
      />

      <HostTournamentModal
        open={showHostTournamentModal}
        teams={teams}
        onClose={() => setShowHostTournamentModal(false)}
        onSubmit={async (data) => {
          const created = await api.createTournament(data);
          setTournaments((prev) => [created, ...prev]);
          showToast(`"${created.name}" launched!`);
          navigateTo('tournaments');
        }}
      />

      {/* Animated Toast Container */}
      <div className="fixed bottom-5 right-5 z-[60] flex flex-col gap-2 pointer-events-none">
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, y: 12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.95 }}
              className={`pointer-events-auto flex items-center gap-2.5 px-4 py-3 rounded-2xl shadow-lg border text-sm font-semibold ${
                t.isError ? 'bg-rose-600 text-white border-rose-700' : 'bg-slate-900 text-white border-slate-800'
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${t.isError ? 'bg-white' : 'bg-brand-400'}`} />
              <span>{t.msg}</span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}
