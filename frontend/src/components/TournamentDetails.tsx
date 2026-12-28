import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Award, RefreshCw, Smartphone, Trophy } from 'lucide-react';
import { api } from '../api/client';
import type { Player, Team, Tournament, TournamentFixture, TournamentFull, TournamentInnings, TournamentRankedPlayer, TournamentSide } from '../types';
import { StatusPill } from './StatusPill';
import { WagonWheel } from './WagonWheel';

type Section = 'overview' | 'teams' | 'matches' | 'draw' | 'awards';

const ENTRY_LABELS: Record<string, string> = {
  pending: 'Waiting for host',
  approved: 'Accepted',
  finalized: 'Playing',
  rejected: 'Rejected by host',
  withdrawn: 'Withdrawn',
  waitlisted: 'Waitlisted'
};
const ENTRY_COLOURS: Record<string, string> = {
  pending: 'bg-amber-50 text-amber-700 border-amber-100',
  approved: 'bg-brand-50 text-brand-700 border-brand-100',
  finalized: 'bg-brand-50 text-brand-700 border-brand-100',
  live: 'bg-rose-50 text-rose-700 border-rose-200',
  completed: 'bg-slate-100 text-slate-600 border-slate-200'
};

function Chip({ value, label }: { value: string; label?: string }) {
  const text = label ?? value.charAt(0).toUpperCase() + value.slice(1);
  return (
    <span
      className={`inline-block px-2.5 py-0.5 rounded-full border text-[11px] font-bold ${
        ENTRY_COLOURS[value] ?? 'bg-slate-100 text-slate-600 border-slate-200'
      }`}
    >
      {text}
    </span>
  );
}

/** "Karunarathnam Kajuran" -> "K. Kajuran": initials, then the name the player goes by */
function shortName(full: string) {
  const parts = full.replace(/[.,]/g, ' ').split(/\s+/).filter(Boolean);
  if (parts.length < 2) return full;
  let main = parts.length - 1;
  while (main > 0 && parts[main].length <= 2) main -= 1;
  const initials = parts.filter((_, i) => i !== main).map((part) => part[0].toUpperCase());
  return `${initials.slice(0, 2).join('.')}. ${parts[main]}`;
}

/** "Viking Star Sports Club" -> "Viking Star": the part that tells clubs apart */
function shortTeam(name: string) {
  return name.replace(/\s+(sports|cricket)\s+club$/i, '').trim() || name;
}

function initials(name: string) {
  const words = name.replace(/[.,]/g, ' ').split(/\s+/).filter(Boolean);
  return ((words[0]?.[0] ?? '') + (words.length > 1 ? words[words.length - 1][0] : '')).toUpperCase() || '?';
}

/** The club's logo from the board, or its initials on the club colour until a logo is uploaded */
function ClubLogo({ team, name, className = 'w-9 h-9 text-xs' }: { team?: Team; name: string; className?: string }) {
  const [state, setState] = useState<'wait' | 'ok' | 'bad'>('wait');
  const showImage = Boolean(team?.logoUrl) && state !== 'bad';
  return (
    <span
      aria-hidden="true"
      className={`${className} relative shrink-0 rounded-xl ring-2 ring-white shadow-sm overflow-hidden flex items-center justify-center font-extrabold text-white`}
      style={{ backgroundColor: team?.accent || '#64748b' }}
    >
      {team?.shortCode?.slice(0, 3) || initials(shortTeam(name))}
      {showImage && (
        <img
          src={team?.logoUrl}
          alt=""
          loading="lazy"
          onLoad={() => setState('ok')}
          onError={() => setState('bad')}
          className={`absolute inset-0 w-full h-full object-cover bg-white ${state === 'ok' ? '' : 'opacity-0'}`}
        />
      )}
    </span>
  );
}

/** The player's photo from the board. Initials stay visible until the photo has really loaded */
function PlayerPhoto({ player, name, className = 'w-6 h-6 text-[9px]' }: { player?: Player; name: string; className?: string }) {
  const [state, setState] = useState<'wait' | 'ok' | 'bad'>('wait');
  const showImage = Boolean(player?.avatarUrl) && state !== 'bad';
  return (
    <span
      aria-hidden="true"
      className={`${className} relative shrink-0 rounded-full overflow-hidden bg-slate-200 text-slate-600 font-bold flex items-center justify-center`}
    >
      {initials(name)}
      {showImage && (
        <img
          src={player?.avatarUrl}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onLoad={() => setState('ok')}
          onError={() => setState('bad')}
          className={`absolute inset-0 w-full h-full object-cover ${state === 'ok' ? '' : 'opacity-0'}`}
        />
      )}
    </span>
  );
}

function day(value: string | null | undefined, withTime = false) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    ...(withTime ? { hour: 'numeric', minute: '2-digit', hour12: true } : {})
  });
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2 border-b border-slate-100 last:border-0 text-xs">
      <span className="text-slate-400 font-medium shrink-0">{label}</span>
      <span className="font-bold text-slate-800 text-right">{children || '—'}</span>
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="bg-white rounded-[22px] p-5 shadow-card border border-slate-200/60">
      <h2 className="text-sm font-extrabold text-slate-900 mb-3">{title}</h2>
      {children}
    </section>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="text-xs text-slate-500">{children}</p>;
}

export function TournamentDetails({
  tournamentId,
  teams,
  players,
  canEditTournaments,
  onBack,
  onOpenTeam,
  onOpenPlayer,
  onSavePrizes
}: {
  tournamentId: string;
  teams: Team[];
  players: Player[];
  onOpenPlayer: (playerId: string) => void;
  canEditTournaments: boolean;
  onBack: () => void;
  onOpenTeam: (teamId: string) => void;
  onSavePrizes: (id: string, payload: Partial<Tournament>) => Promise<void>;
}) {
  const [data, setData] = useState<TournamentFull | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [section, setSection] = useState<Section>('overview');
  const [editingPrizes, setEditingPrizes] = useState(false);
  const [prizes, setPrizes] = useState({ prizePool: '', entryFee: '', prizeNotes: '' });

  const load = useCallback(
    async (quiet = false) => {
      if (!quiet) {
        setLoading(true);
        setError('');
      }
      try {
        setData(await api.getTournamentDetails(tournamentId));
      } catch (err) {
        // A missed background refresh keeps the last score on screen
        if (!quiet) setError(err instanceof Error ? err.message : 'Could not load this tournament');
      }
      if (!quiet) setLoading(false);
    },
    [tournamentId]
  );
  useEffect(() => {
    void load();
  }, [load]);

  // While a match is being scored, follow it
  const anyLive = Boolean(data?.matches.some((m) => m.live));
  useEffect(() => {
    if (!anyLive) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) void load(true);
    }, 10000);
    return () => window.clearInterval(timer);
  }, [anyLive, load]);
  const [openCards, setOpenCards] = useState<Record<string, boolean>>({});

  const teamOf = (boardTeamId: string | null | undefined) => teams.find((t) => t.id === boardTeamId);
  const playerOf = (boardPlayerId: string | null | undefined) => players.find((p) => p.id === boardPlayerId);

  const club = (side: { name?: string; teamName?: string; boardTeamId: string | null }) => {
    const name = side.name ?? side.teamName ?? '';
    return side.boardTeamId && teams.some((t) => t.id === side.boardTeamId) ? (
      <button type="button" onClick={() => onOpenTeam(side.boardTeamId!)} className="font-extrabold text-brand-600 hover:underline">
        {name}
      </button>
    ) : (
      <span className="font-extrabold text-slate-800">{name}</span>
    );
  };

  if (!data) {
    return (
      <div className="bg-white rounded-[22px] p-8 shadow-card border border-slate-200/60 text-sm text-slate-500">
        <button type="button" onClick={onBack} className="flex items-center gap-1.5 text-xs font-bold text-slate-600 mb-4">
          <ArrowLeft className="w-4 h-4" /> All tournaments
        </button>
        {loading ? 'Loading tournament…' : error}
      </div>
    );
  }

  const { tournament: trn, info, awards } = data;
  const fromApp = trn.source === 'app';
  const entered = data.teams.filter((t) => ['approved', 'finalized'].includes(t.status));
  const tabs: [Section, string][] = [
    ['overview', 'Overview'],
    ['teams', `Teams (${data.teams.length})`],
    ['matches', `Matches (${data.matches.length})`],
    ['draw', 'Draw'],
    ['awards', 'Awards']
  ];

  // The draw: one column per round, in playing order
  const rounds = new Map<string, TournamentFixture[]>();
  [...data.matches]
    .sort((a, b) => (a.round ?? 99) - (b.round ?? 99) || (a.number ?? 0) - (b.number ?? 0))
    .forEach((match) => {
      const key = match.stage || (match.round ? `Round ${match.round}` : 'Fixtures');
      rounds.set(key, [...(rounds.get(key) ?? []), match]);
    });

  const sideRow = (side: TournamentSide | null, winner: string | null) => (
    <div className={`flex items-center gap-2 ${side && winner === side.name ? 'text-slate-900' : 'text-slate-500'}`}>
      {side ? (
        <ClubLogo team={teamOf(side.boardTeamId)} name={side.name} className="w-6 h-6 text-[8px]" />
      ) : (
        <span className="w-6 h-6 shrink-0 rounded-xl border border-dashed border-slate-300" />
      )}
      <span className={`flex-1 truncate ${side && winner === side.name ? 'font-extrabold' : 'font-semibold'}`}>
        {side ? shortTeam(side.name) : 'To be decided'}
      </span>
      <span className="font-bold tabular-nums shrink-0">{side?.score ?? ''}</span>
    </div>
  );

  /** One team of a match, large: logo above the name and score */
  const person = (who: { name: string; boardPlayerId: string | null }, strong = false) => {
    const known = playerOf(who.boardPlayerId);
    const look = `truncate text-left ${strong ? 'font-extrabold text-slate-900' : 'font-semibold text-slate-700'}`;
    return known ? (
      <button type="button" onClick={() => onOpenPlayer(known.id)} title={who.name} className={`${look} hover:text-brand-600 hover:underline`}>
        {shortName(who.name)}
      </button>
    ) : (
      <span title={who.name} className={look}>
        {shortName(who.name)}
      </span>
    );
  };

  const scorecard = (inning: TournamentInnings) => {
    const extras = inning.extrasDetail;
    const num = 'px-1.5 py-1 text-right tabular-nums';
    return (
      <div key={inning.number} className="rounded-2xl border border-slate-200 overflow-hidden">
        <div className="px-3 py-2 bg-slate-50 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <div className="text-xs font-extrabold text-slate-800">
            {shortTeam(inning.battingTeam)}
            <span className="ml-1.5 font-semibold text-slate-400">{inning.number === 1 ? '1st innings' : '2nd innings'}</span>
            {inning.live && <span className="ml-1.5 text-rose-600">• batting now</span>}
          </div>
          <div className="text-sm font-extrabold text-slate-900 tabular-nums">
            {inning.runs}/{inning.wickets}
            <span className="ml-1 text-[11px] font-semibold text-slate-500">({inning.overs} ov)</span>
          </div>
        </div>
        <div className="px-3 py-1.5 flex flex-wrap gap-x-4 gap-y-0.5 text-[11px] text-slate-600 border-b border-slate-100">
          <span>
            Run rate <b className="text-slate-900 tabular-nums">{inning.runRate.toFixed(2)}</b>
          </span>
          {inning.target != null && (
            <span>
              Target <b className="text-slate-900 tabular-nums">{inning.target}</b>
            </span>
          )}
          {inning.requiredRunRate != null && !inning.completed && (
            <span>
              Required rate <b className="text-slate-900 tabular-nums">{inning.requiredRunRate.toFixed(2)}</b>
            </span>
          )}
          <span>
            Extras <b className="text-slate-900 tabular-nums">{inning.extras}</b>
            {inning.extras > 0 && (
              <span className="text-slate-400">
                {' '}
                (w {extras.wides}, nb {extras.noBalls}, b {extras.byes}, lb {extras.legByes}
                {extras.penalty > 0 ? `, penalty ${extras.penalty}` : ''})
              </span>
            )}
          </span>
        </div>
        <table className="w-full text-[11px]">
          <thead>
            <tr className="text-[10px] uppercase tracking-wide text-slate-400">
              <th className="px-3 py-1 text-left font-bold">Batter</th>
              <th className={`${num} font-bold`}>R</th>
              <th className={`${num} font-bold`}>B</th>
              <th className={`${num} font-bold`}>4s</th>
              <th className={`${num} font-bold`}>6s</th>
              <th className={`${num} pr-3 font-bold`}>SR</th>
            </tr>
          </thead>
          <tbody>
            {inning.batters.length === 0 && (
              <tr>
                <td colSpan={6} className="px-3 py-2 text-slate-400">
                  No batter has faced a ball yet.
                </td>
              </tr>
            )}
            {inning.batters.map((b, idx) => (
              <tr key={`${b.name}-${idx}`} className={`border-t border-slate-100 ${b.batting ? 'bg-brand-50/50' : ''}`}>
                <td className="px-3 py-1 max-w-0 w-full">
                  <div className="flex items-baseline gap-1.5 min-w-0">
                    {person(b, b.batting)}
                    <span className="shrink-0 text-[10px] text-slate-400">{b.out ? b.howOut || 'out' : b.batting ? 'batting' : b.howOut || 'not out'}</span>
                  </div>
                </td>
                <td className={`${num} font-extrabold text-slate-900`}>{b.runs}</td>
                <td className={num}>{b.balls}</td>
                <td className={num}>{b.fours}</td>
                <td className={num}>{b.sixes}</td>
                <td className={`${num} pr-3`}>{b.strikeRate.toFixed(1)}</td>
              </tr>
            ))}
          </tbody>
          <thead>
            <tr className="text-[10px] uppercase tracking-wide text-slate-400 border-t border-slate-200">
              <th className="px-3 py-1 text-left font-bold">Bowler</th>
              <th className={`${num} font-bold`}>O</th>
              <th className={`${num} font-bold`}>M</th>
              <th className={`${num} font-bold`}>R</th>
              <th className={`${num} font-bold`}>W</th>
              <th className={`${num} pr-3 font-bold`}>Econ</th>
            </tr>
          </thead>
          <tbody>
            {inning.bowlers.length === 0 && (
              <tr>
                <td colSpan={6} className="px-3 py-2 text-slate-400">
                  No over has been bowled yet.
                </td>
              </tr>
            )}
            {inning.bowlers.map((b, idx) => (
              <tr key={`${b.name}-${idx}`} className={`border-t border-slate-100 ${b.bowling ? 'bg-brand-50/50' : ''}`}>
                <td className="px-3 py-1 max-w-0 w-full">
                  <div className="flex items-baseline gap-1.5 min-w-0">
                    {person(b, b.bowling)}
                    {b.bowling && <span className="shrink-0 text-[10px] text-slate-400">bowling</span>}
                  </div>
                </td>
                <td className={num}>{b.overs}</td>
                <td className={num}>{b.maidens}</td>
                <td className={num}>{b.runs}</td>
                <td className={`${num} font-extrabold text-slate-900`}>{b.wickets}</td>
                <td className={`${num} pr-3`}>{b.economy.toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {inning.shots && inning.shots.length > 0 && <WagonWheel shots={inning.shots} />}
      </div>
    );
  };

  const bigSide = (side: TournamentSide | null, winner: string | null) => (
    <div className="flex-1 min-w-0 flex flex-col items-center text-center gap-1.5">
      {side ? (
        <ClubLogo team={teamOf(side.boardTeamId)} name={side.name} className="w-14 h-14 text-sm" />
      ) : (
        <span className="w-14 h-14 rounded-xl border-2 border-dashed border-slate-300 flex items-center justify-center text-slate-300 text-lg font-bold">?</span>
      )}
      <div className={`text-xs leading-tight ${side ? 'font-extrabold text-slate-900' : 'font-semibold text-slate-400'}`}>
        {side ? side.name : 'To be decided'}
      </div>
      {side?.score && <div className="text-sm font-extrabold tabular-nums text-slate-900">{side.score}</div>}
      {side && winner === side.name && (
        <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-100 text-[10px] font-extrabold text-amber-700">Winner</span>
      )}
    </div>
  );

  const playerTable = (rows: TournamentRankedPlayer[], columns: [string, (p: TournamentRankedPlayer) => React.ReactNode][]) => (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead>
          <tr className="text-left text-slate-400">
            <th className="py-1.5 pr-3 font-medium">#</th>
            <th className="py-1.5 pr-3 font-medium">Player</th>
            <th className="py-1.5 pr-3 font-medium">Team</th>
            {columns.map(([label]) => (
              <th key={label} className="py-1.5 pl-3 font-medium text-right">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((p, idx) => (
            <tr key={`${p.name}-${p.team}-${idx}`} className="border-t border-slate-100">
              <td className="py-2 pr-3 text-slate-400">{idx + 1}</td>
              <td className="py-2 pr-3 font-bold text-slate-800">
                {p.name}
                {p.boardPlayerId && <span className="ml-1.5 font-semibold text-slate-400">{p.boardPlayerId}</span>}
              </td>
              <td className="py-2 pr-3 text-slate-600">{p.team}</td>
              {columns.map(([label, value]) => (
                <td key={label} className="py-2 pl-3 text-right font-bold tabular-nums text-slate-800">
                  {value(p)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-[22px] p-5 sm:p-6 shadow-card border border-slate-200/60">
        <button type="button" onClick={onBack} className="flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-slate-900 mb-3">
          <ArrowLeft className="w-4 h-4" /> All tournaments
        </button>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-extrabold text-brand-600">{trn.code}</span>
              <StatusPill status={trn.status} />
              {fromApp && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 text-[10px] font-bold">
                  <Smartphone className="w-3 h-3" /> Created in the Sportynix app
                </span>
              )}
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 mt-1">{trn.name}</h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              {trn.format} • {trn.dates} • {trn.stage}
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <div className="inline-flex flex-wrap bg-slate-100 p-1 rounded-full text-xs font-bold">
              {tabs.map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSection(key)}
                  className={`px-3.5 py-1.5 rounded-full transition-all ${
                    section === key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading}
              aria-label="Refresh tournament details"
              title="Read this tournament from the Sportynix app again"
              className="h-10 w-10 shrink-0 rounded-full border border-slate-200 bg-white text-slate-600 hover:text-brand-600 flex items-center justify-center disabled:opacity-60"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>
        {error && <p className="mt-3 text-xs font-semibold text-rose-600">{error}</p>}
      </div>

      {section === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <Card title="Tournament">
            {trn.description && <p className="text-xs text-slate-600 mb-2">{trn.description}</p>}
            <Fact label="Format">{info?.format ?? trn.format}</Fact>
            {info && (
              <>
                <Fact label="Overs">
                  {info.overs ? `${info.overs} overs${info.powerplayOvers ? `, ${info.powerplayOvers} powerplay` : ''}` : ''}
                </Fact>
                <Fact label="Ball">{info.variant ? info.variant.charAt(0).toUpperCase() + info.variant.slice(1) : ''}</Fact>
                <Fact label="Teams">
                  {entered.length} accepted of {info.teamCapacity}
                </Fact>
                <Fact label="Squad size">
                  {info.minPlayers}–{info.maxPlayers} players, {info.playingPlayers} play
                </Fact>
                <Fact label="Applications close">{day(info.applicationDeadline)}</Fact>
              </>
            )}
            <Fact label="Dates">{trn.dates}</Fact>
            <Fact label="Venue">{trn.venue}</Fact>
            <Fact label="Stage">
              {trn.stage} ({trn.progress}%)
            </Fact>
            {trn.champion && <Fact label="Champion">{trn.champion}</Fact>}
          </Card>

          <Card title="Host team">
            {info?.hostTeam ? (
              <>
                <div className="flex items-center gap-3 pb-2 mb-1 border-b border-slate-100">
                  <ClubLogo team={teamOf(info.hostTeam.boardTeamId)} name={info.hostTeam.name} className="w-12 h-12 text-sm" />
                  <div className="text-sm">{club(info.hostTeam)}</div>
                </div>
                <Fact label="Captain">{info.hostTeam.captainName}</Fact>
                <Fact label="Captain's phone">{info.hostTeam.captainPhone}</Fact>
                <Fact label="Members in the app">{info.hostTeam.members}</Fact>
                <Fact label="Area">{info.hostTeam.location}</Fact>
              </>
            ) : (
              <Fact label="Hosted by">{trn.organizerName}</Fact>
            )}
            {fromApp && (
              <Fact label="Created by">
                {trn.hostName}
                {trn.hostPhone ? ` • ${trn.hostPhone}` : ''}
              </Fact>
            )}
            {trn.decidedBy && (
              <Fact label={trn.status === 'Rejected' ? 'Rejected by' : 'Approved by'}>
                {trn.decidedBy}
                {trn.decidedAt ? ` • ${day(trn.decidedAt)}` : ''}
              </Fact>
            )}
            {trn.approvalNote && <Fact label="Board's note">{trn.approvalNote}</Fact>}
          </Card>

          <Card title="Prizes">
            {editingPrizes ? (
              <form
                className="space-y-2.5"
                onSubmit={async (e) => {
                  e.preventDefault();
                  await onSavePrizes(trn.id, prizes);
                  setEditingPrizes(false);
                  await load();
                }}
              >
                {(
                  [
                    ['prizePool', 'Prize pool', 'e.g. LKR 150,000'],
                    ['entryFee', 'Entry fee per team', 'e.g. LKR 5,000']
                  ] as const
                ).map(([key, label, hint]) => (
                  <label key={key} className="block text-[11px] font-bold text-slate-500">
                    {label}
                    <input
                      value={prizes[key]}
                      onChange={(e) => setPrizes({ ...prizes, [key]: e.target.value })}
                      placeholder={hint}
                      maxLength={100}
                      className="mt-1 w-full h-9 px-3 rounded-full border border-slate-200 text-xs font-semibold text-slate-800"
                    />
                  </label>
                ))}
                <label className="block text-[11px] font-bold text-slate-500">
                  Prize list
                  <textarea
                    value={prizes.prizeNotes}
                    onChange={(e) => setPrizes({ ...prizes, prizeNotes: e.target.value })}
                    rows={4}
                    maxLength={2000}
                    placeholder={'Champion: LKR 100,000 + trophy\nRunner-up: LKR 40,000\nMan of the Series: LKR 10,000'}
                    className="mt-1 w-full rounded-2xl border border-slate-200 p-3 text-xs text-slate-800"
                  />
                </label>
                <div className="flex gap-2">
                  <button type="button" onClick={() => setEditingPrizes(false)} className="h-9 flex-1 rounded-full border border-slate-200 text-xs font-bold text-slate-600">
                    Cancel
                  </button>
                  <button type="submit" className="h-9 flex-1 rounded-full bg-brand-500 hover:bg-brand-600 text-white text-xs font-bold">
                    Save prizes
                  </button>
                </div>
              </form>
            ) : (
              <>
                <Fact label="Prize pool">{trn.prizePool}</Fact>
                <Fact label="Entry fee per team">{trn.entryFee}</Fact>
                {trn.prizeNotes ? (
                  <p className="mt-2 text-xs text-slate-700 whitespace-pre-line">{trn.prizeNotes}</p>
                ) : (
                  <p className="mt-2 text-xs text-slate-500">No prize list recorded yet.</p>
                )}
                {fromApp && <p className="mt-2 text-[11px] text-slate-400">Prizes are recorded here by the board; the app does not collect them.</p>}
                {canEditTournaments && (
                  <button
                    type="button"
                    onClick={() => {
                      setPrizes({ prizePool: trn.prizePool ?? '', entryFee: trn.entryFee ?? '', prizeNotes: trn.prizeNotes ?? '' });
                      setEditingPrizes(true);
                    }}
                    className="mt-3 h-9 px-4 rounded-full border border-slate-200 text-xs font-bold text-slate-700 hover:border-brand-400"
                  >
                    {trn.prizePool || trn.prizeNotes ? 'Edit prizes' : 'Add prizes'}
                  </button>
                )}
              </>
            )}
          </Card>
        </div>
      )}

      {section === 'teams' &&
        (data.teams.length === 0 ? (
          <Card title="Teams">
            <Empty>{fromApp ? 'No club has applied yet.' : 'Teams of a tournament typed in on the board are listed on its card.'}</Empty>
          </Card>
        ) : (
          <section className="bg-white rounded-[22px] p-4 shadow-card border border-slate-200/60 overflow-x-auto">
            {/* One row, one column per team, so all squads can be compared at a glance */}
            <div
              className="grid gap-2.5"
              style={{ gridTemplateColumns: `repeat(${data.teams.length}, minmax(150px, 1fr))` }}
            >
              {data.teams.map((entry) => {
                const team = teamOf(entry.boardTeamId);
                return (
                  <div key={entry.applicationId} className="min-w-0 rounded-2xl border border-slate-200 bg-white overflow-hidden">
                    <div
                      className="h-14 bg-cover bg-center"
                      style={{
                        backgroundColor: team?.accent || '#64748b',
                        // The club's own banner; the stock ground drawings stay as a plain colour band
                        backgroundImage: team?.coverUrl && !team.coverUrl.startsWith('/grounds/') ? `url("${encodeURI(team.coverUrl)}")` : undefined,
                      }}
                    />
                    <div className="px-2.5 pb-2.5 -mt-6 flex flex-col items-center text-center">
                      <ClubLogo team={team} name={entry.teamName} className="w-12 h-12 text-sm" />
                      <div className="mt-1.5 text-xs leading-tight break-words" title={entry.teamName}>
                        {club({ ...entry, name: shortTeam(entry.teamName) })}
                      </div>
                      <div className="mt-1.5 flex items-center gap-1.5">
                        <Chip value={entry.status} label={ENTRY_LABELS[entry.status]} />
                        <span className="text-[10px] font-bold text-slate-400">{entry.players.length} players</span>
                      </div>
                    </div>
                    <ol className="px-1.5 pb-2 space-y-0.5 border-t border-slate-100 pt-1.5">
                      {entry.players.map((p, idx) => {
                        const known = playerOf(p.boardPlayerId);
                        const row = (
                          <>
                            <PlayerPhoto player={known} name={p.name} />
                            <span className={`flex-1 truncate text-left ${p.isCaptain ? 'font-extrabold text-slate-900' : 'font-semibold'}`}>
                              {shortName(p.name)}
                            </span>
                            {(p.isCaptain || p.isViceCaptain) && (
                              <span className="shrink-0 px-1 rounded bg-amber-100 text-amber-800 text-[9px] font-extrabold">
                                {p.isCaptain ? 'C' : 'VC'}
                              </span>
                            )}
                          </>
                        );
                        const title = `${p.name}${p.boardPlayerId ? ` • ${p.boardPlayerId}` : ' • not verified by the board'}`;
                        const look = `w-full flex items-center gap-1.5 px-1 py-0.5 rounded-lg text-[11px] ${
                          p.boardPlayerId ? 'text-slate-700' : 'text-rose-600'
                        }`;
                        return (
                          <li key={`${p.name}-${idx}`}>
                            {known ? (
                              <button type="button" title={title} onClick={() => onOpenPlayer(known.id)} className={`${look} hover:bg-brand-50`}>
                                {row}
                              </button>
                            ) : (
                              <div title={title} className={look}>
                                {row}
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ol>
                  </div>
                );
              })}
            </div>
            <p className="mt-3 text-[11px] text-slate-400">
              Click a player to open their board profile. Names in red are not verified by the board. Logos and photos come from the
              club and player records on this board.
            </p>
          </section>
        ))}

      {section === 'matches' &&
        (data.matches.length === 0 ? (
          <Card title="Matches">
            <Empty>
              No match has teams yet.
              {data.openSlots ? ` ${data.openSlots} time slots are open for teams to book.` : ''}
            </Empty>
          </Card>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
              {data.matches.map((match) => (
                <section
                  key={match.id}
                  className={`bg-white rounded-[22px] shadow-card border overflow-hidden ${match.live ? 'border-rose-200' : 'border-slate-200/60'}`}
                >
                  <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-100 flex items-center justify-between gap-2">
                    <div className="text-xs font-extrabold text-slate-800">
                      {match.number ? `Match ${match.number}` : 'Match'}
                      <span className="ml-1.5 font-semibold text-slate-400">{match.stage || (match.round ? `Round ${match.round}` : '')}</span>
                    </div>
                    <Chip value={match.status} label={match.live ? '● Live' : undefined} />
                  </div>
                  <div className="px-4 py-4 flex items-start gap-2">
                    {bigSide(match.team1, match.winner)}
                    <span className="mt-4 shrink-0 w-8 h-8 rounded-full bg-slate-100 text-slate-500 text-[10px] font-extrabold flex items-center justify-center">
                      VS
                    </span>
                    {bigSide(match.team2, match.winner)}
                  </div>
                  <div className="px-4 py-2.5 border-t border-slate-100 text-[11px] text-slate-500 space-y-0.5">
                    <div className="font-semibold text-slate-700">
                      {day(match.when, true) || 'Not scheduled'}
                      {match.venue ? ` • ${match.venue}` : ''}
                    </div>
                    {match.winner && (
                      <div className="font-bold text-slate-800">
                        {match.winner} won{match.result ? ` by ${match.result.replace(/^by /i, '')}` : ''}
                      </div>
                    )}
                    {!match.winner && match.result && <div>{match.result}</div>}
                    {match.toss && <div>Toss: {match.toss}</div>}
                    {match.playerOfMatch && <div>Player of the match: {match.playerOfMatch}</div>}
                  </div>
                  {(match.innings?.length ?? 0) > 0 && (
                    <div className="px-4 pb-4 space-y-2.5">
                      {(openCards[match.id] ?? Boolean(match.live)) && match.innings!.map(scorecard)}
                      <button
                        type="button"
                        onClick={() => setOpenCards((prev) => ({ ...prev, [match.id]: !(prev[match.id] ?? Boolean(match.live)) }))}
                        className="w-full rounded-xl border border-slate-200 py-1.5 text-[11px] font-bold text-slate-600 hover:bg-slate-50"
                      >
                        {(openCards[match.id] ?? Boolean(match.live)) ? 'Hide scorecard' : 'Show full scorecard'}
                      </button>
                    </div>
                  )}
                </section>
              ))}
            </div>
            {data.openSlots > 0 && <p className="text-[11px] text-slate-400 px-1">{data.openSlots} more time slots have no teams yet.</p>}
          </div>
        ))}

      {section === 'draw' && (
        <Card title="Draw">
          {data.matches.length === 0 ? (
            <Empty>The draw appears here once the host places teams into matches.</Empty>
          ) : (
            <div className="overflow-x-auto pb-2">
              <div className="flex items-stretch gap-6 min-w-max">
                {[...rounds.entries()].map(([name, matches]) => (
                  <div key={name} className="w-60 flex flex-col">
                    <div className="text-[11px] font-extrabold uppercase tracking-wide text-slate-400 mb-2">{name}</div>
                    <div className="flex-1 flex flex-col justify-around gap-3">
                      {matches.map((match) => (
                        <div key={match.id} className="rounded-2xl border border-slate-200 bg-slate-50/60 p-3 text-xs space-y-1.5">
                          <div className="flex items-center justify-between text-[10px] text-slate-400">
                            <span>{match.number ? `Match ${match.number}` : 'Match'}</span>
                            <span>{day(match.when)}</span>
                          </div>
                          {sideRow(match.team1, match.winner)}
                          <div className="border-t border-slate-200" />
                          {sideRow(match.team2, match.winner)}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
                {trn.champion && (
                  <div className="w-48 flex flex-col">
                    <div className="text-[11px] font-extrabold uppercase tracking-wide text-slate-400 mb-2">Champion</div>
                    <div className="flex-1 flex items-center">
                      <div className="w-full rounded-2xl bg-amber-50 border border-amber-100 p-3 flex items-center gap-2 text-xs font-extrabold text-amber-800">
                        <Trophy className="w-4 h-4 text-amber-600 shrink-0" />
                        <span>{trn.champion}</span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </Card>
      )}

      {section === 'awards' &&
        (!awards || awards.ranking.length === 0 ? (
          <Card title="Awards">
            {trn.champion && <Fact label="Champion">{trn.champion}</Fact>}
            <Empty>Player awards appear after the first match is scored in the app.</Empty>
          </Card>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <section className="lg:col-span-2 rounded-[22px] p-5 border border-amber-100 bg-amber-50 flex flex-col sm:flex-row sm:items-center gap-4">
              <Award className="w-9 h-9 text-amber-600 shrink-0" />
              <div className="flex-1">
                <div className="text-[11px] font-extrabold uppercase tracking-wide text-amber-700">
                  {awards.final ? 'Man of the Series' : 'Leading for Man of the Series'}
                </div>
                <div className="text-lg font-extrabold text-slate-900">
                  {awards.ranking[0].name}
                  <span className="ml-2 text-sm font-bold text-slate-500">{awards.ranking[0].team}</span>
                </div>
                <div className="text-xs text-slate-600">
                  {awards.ranking[0].points} points: {awards.ranking[0].runs} runs, {awards.ranking[0].wickets} wickets,{' '}
                  {awards.ranking[0].catches} catches, {awards.ranking[0].playerOfMatch} player of the match
                </div>
              </div>
              {trn.champion && (
                <div className="text-xs font-extrabold text-amber-800 flex items-center gap-1.5">
                  <Trophy className="w-4 h-4 text-amber-600" /> Champion: {trn.champion}
                </div>
              )}
            </section>
            <div className="lg:col-span-2">
              <Card title="Player ranking">
                {playerTable(awards.ranking, [
                  ['Matches', (p) => p.matches],
                  ['Runs', (p) => p.runs],
                  ['Wickets', (p) => p.wickets],
                  ['Catches', (p) => p.catches],
                  ['Points', (p) => p.points]
                ])}
                <p className="mt-3 text-[11px] text-slate-400">
                  Points: {awards.pointsRule.run} per run, {awards.pointsRule.wicket} per wicket, {awards.pointsRule.catch} per catch, run-out or
                  stumping, {awards.pointsRule.playerOfMatch} per player-of-the-match award. The board decides the award; this ranking is a guide.
                </p>
              </Card>
            </div>
            <Card title="Most runs">{playerTable(awards.topBatters, [['Matches', (p) => p.matches], ['Runs', (p) => p.runs]])}</Card>
            <Card title="Most wickets">{playerTable(awards.topBowlers, [['Matches', (p) => p.matches], ['Wickets', (p) => p.wickets]])}</Card>
          </div>
        ))}
    </div>
  );
}
