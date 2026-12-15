import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { X, ArrowRightLeft, Smartphone, RefreshCw, Printer, Camera } from 'lucide-react';
import type { Player, Team } from '../types';
import { AppVerifiedBadge, CaptainBadge, SportynixLogo, StatusPill, isTeamCaptain } from './StatusPill';

interface PlayerDrawerProps {
  player: Player | null;
  teams: Team[];
  canEditPlayers: boolean;
  onClose: () => void;
  onOpenTeam: (teamId: string) => void;
  onUpdateStatus: (playerId: string, status: string) => Promise<void>;
  onTransferTeam: (playerId: string, teamId: string | null) => Promise<void>;
  onVerifyMobile: (playerId: string) => Promise<void>;
  onUpdateAvatar?: (playerId: string, avatarUrl: string) => Promise<void>;
  onToggleCaptain?: (playerId: string, isCaptain: boolean) => Promise<void>;
}

function PlayerBarcode({ code }: { code: string }) {
  const bars = Array.from({ length: 30 }, (_, i) => {
    const ch = code.charCodeAt(i % code.length) + i * 7;
    return { w: (ch % 2) + 1, h: i % 6 === 0 ? 18 : 13 };
  });
  return (
    <div className="flex items-end gap-[1.5px] h-5" aria-hidden="true">
      {bars.map((b, idx) => (
        <span
          key={idx}
          className="bg-slate-900/85 rounded-[0.5px]"
          style={{ width: `${b.w}px`, height: `${b.h}px` }}
        />
      ))}
    </div>
  );
}

function PlayerQrSquare({ code }: { code: string }) {
  const cells: number[] = [];
  for (let r = 0; r < 7; r++) {
    for (let c = 0; c < 7; c++) {
      const inCorner =
        (r < 2 && c < 2) ||
        (r < 2 && c > 4) ||
        (r > 4 && c < 2);
      const seed = (code.charCodeAt((r * 7 + c) % code.length) + r * 11 + c * 5) % 2 === 0;
      if (inCorner || seed) cells.push(r * 7 + c);
    }
  }
  return (
    <svg viewBox="0 0 28 28" className="w-9 h-9 bg-white p-0.5 rounded-[4px] border border-slate-300 shrink-0">
      {cells.map((idx) => (
        <rect
          key={idx}
          x={(idx % 7) * 4}
          y={Math.floor(idx / 7) * 4}
          width="3.4"
          height="3.4"
          fill="#0f172a"
        />
      ))}
    </svg>
  );
}

export function PlayerDrawer({
  player,
  teams,
  canEditPlayers,
  onClose,
  onOpenTeam,
  onUpdateStatus,
  onTransferTeam,
  onVerifyMobile,
  onUpdateAvatar,
  onToggleCaptain
}: PlayerDrawerProps) {
  const [checkingMobile, setCheckingMobile] = useState(false);
  const [savingPhoto, setSavingPhoto] = useState(false);
  const [savingCaptain, setSavingCaptain] = useState(false);
  const team = player?.teamId ? teams.find((t) => t.id === player.teamId) : null;
  const isCapt = player ? isTeamCaptain(player, team) : false;

  const avatarSrc = player?.avatarUrl || '/avatars/player-1.svg';

  const handlePrintCard = () => {
    if (!player) return;
    const w = window.open('', '_blank', 'width=720,height=640');
    if (!w) return;
    const absAvatar = avatarSrc.startsWith('/') ? `${window.location.origin}${avatarSrc}` : avatarSrc;
    const verifiedText = player.appVerified ? 'APP VERIFIED' : 'PENDING APP LOGIN';
    const clubLabel = team ? team.name : 'Free Agent';
    w.document.write(`<!doctype html>
<html>
<head>
<title>${player.id} — ${player.name} | Sportynix CR80 Player ID Card</title>
<style>
  * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
  @page { size: auto; margin: 12mm; }
  body { font-family: 'Segoe UI', system-ui, -apple-system, sans-serif; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:10mm; min-height:100vh; margin:0; background:#e2e8f0; color:#0f172a; }
  .hint { font-size:11px; color:#475569; font-weight:600; }
  .sheet { display:flex; flex-wrap:wrap; gap:8mm; justify-content:center; }
  /* ISO/IEC 7810 ID-1 (CR80 Real Standard Size: 85.60mm x 53.98mm) */
  .cr80 {
    width: 85.6mm;
    height: 53.98mm;
    border-radius: 3.18mm;
    overflow: hidden;
    position: relative;
    background: #ffffff;
    box-shadow: 0 10px 28px rgba(15,23,42,0.18);
    border: 0.35mm solid #cbd5e1;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }
  .hdr {
    background: linear-gradient(120deg, #064e3b 0%, #0f172a 75%);
    color: #fff;
    padding: 2.3mm 3.4mm;
    display: flex;
    align-items: center;
    justify-content: space-between;
    border-bottom: 0.7mm solid #10b981;
  }
  .hdr-title { font-size: 7.2pt; font-weight: 800; letter-spacing: 0.06em; text-transform: uppercase; color: #6ee7b7; }
  .hdr-sub { font-size: 5.5pt; color: #cbd5e1; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; }
  .id-pill { background: #10b981; color: #022c22; font-family: ui-monospace, monospace; font-size: 7.6pt; font-weight: 900; padding: 0.8mm 2.3mm; border-radius: 999px; letter-spacing: 0.03em; }
  .body { padding: 2.8mm 3.4mm; display: flex; gap: 3mm; align-items: center; flex: 1; background: radial-gradient(circle at 90% 20%, rgba(16,185,129,0.08), transparent 60%); }
  .photo-col { display: flex; flex-direction: column; align-items: center; gap: 1mm; flex-shrink: 0; }
  .photo { width: 19mm; height: 23.5mm; object-fit: cover; border-radius: 1.8mm; border: 0.5mm solid #0a8442; background: #0f172a; }
  .jersey { font-size: 6pt; font-weight: 800; background: #0f172a; color: #fff; padding: 0.4mm 2mm; border-radius: 999px; }
  .info { flex: 1; min-width: 0; }
  .pname { font-size: 10pt; font-weight: 900; color: #0f172a; text-transform: uppercase; line-height: 1.1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .pclub { font-size: 7pt; font-weight: 800; color: #0a8442; margin-top: 0.7mm; }
  .fields { display: grid; grid-template-columns: 1fr 1fr; gap: 1.4mm 2.5mm; margin-top: 2mm; padding-top: 1.5mm; border-top: 0.25mm solid #e2e8f0; }
  .lbl { font-size: 4.8pt; font-weight: 700; text-transform: uppercase; color: #64748b; letter-spacing: 0.04em; }
  .val { font-size: 6.3pt; font-weight: 800; color: #0f172a; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .ftr { padding: 1.5mm 3.4mm; background: #f8fafc; border-top: 0.25mm solid #e2e8f0; display: flex; align-items: center; justify-content: space-between; font-size: 5.5pt; color: #475569; }
  .back-body { padding: 3.4mm; display: flex; flex-direction: column; justify-content: space-between; flex: 1; font-size: 6.2pt; color: #334155; }
  .mag { height: 6.5mm; background: #0f172a; margin-top: 3mm; }
  @media print { .hint { display:none; } body { background:#fff; } .cr80 { box-shadow:none; } }
</style>
</head>
<body>
  <div class="hint">CR80 Real ID Card Size (85.6mm × 53.98mm) — Front &amp; Back</div>
  <div class="sheet">
    <div class="cr80">
      <div class="hdr">
        <div>
          <div class="hdr-title">Vavuniya District Cricket Board</div>
          <div class="hdr-sub">Sportynix Official Player Pass</div>
        </div>
        <div class="id-pill">${player.id}</div>
      </div>
      <div class="body">
        <div class="photo-col">
          <img class="photo" src="${absAvatar}" alt="${player.name}" />
          <div class="jersey">JERSEY #${player.jersey}</div>
        </div>
        <div class="info">
          <div class="pname">${player.name}${isCapt ? ' (C)' : ''}</div>
          <div class="pclub">${clubLabel} • ${player.role}</div>
          <div class="fields">
            <div><div class="lbl">Board ID</div><div class="val">${player.id}</div></div>
            <div><div class="lbl">NIC Number</div><div class="val">${player.nic || 'N/A'}</div></div>
            <div><div class="lbl">Area / Division</div><div class="val">${player.area}</div></div>
            <div><div class="lbl">Verification</div><div class="val" style="color:${player.appVerified ? '#059669' : '#b45309'}">${verifiedText}</div></div>
          </div>
        </div>
      </div>
      <div class="ftr">
        <span style="font-family:monospace;font-weight:800;color:#0f172a;">${player.id} | SEASON 2026/27</span>
        <span style="font-weight:700;">Authorized • Vavuniya Board</span>
      </div>
    </div>

    <div class="cr80">
      <div class="mag"></div>
      <div class="back-body">
        <div>
          <div style="font-weight:800;color:#0f172a;font-size:6.8pt;margin-bottom:1.5mm;">PLAYER REGISTRATION DETAILS</div>
          <div>Phone: <strong>${player.phone || 'N/A'}</strong></div>
          <div>Email: <strong>${player.email || 'N/A'}</strong></div>
          <div>Batting / Bowling: <strong>${player.batting} / ${player.bowling}</strong></div>
          <div>Emergency Contact: <strong>${player.emergencyContact || 'N/A'}</strong></div>
        </div>
        <div style="display:flex;justify-content:space-between;align-items:flex-end;border-top:0.25mm solid #e2e8f0;padding-top:1.8mm;">
          <div style="font-size:5.3pt;color:#64748b;max-width:56mm;">
            This card remains the property of Sportynix Vavuniya Cricket Board. Must be presented before district league &amp; knockout matches.
          </div>
          <div style="text-align:right;">
            <div style="font-family:monospace;font-weight:900;font-size:7pt;color:#0a8442;">${player.id}</div>
            <div style="font-size:5pt;color:#64748b;">Board Secretary</div>
          </div>
        </div>
      </div>
    </div>
  </div>
  <script>window.onload=function(){setTimeout(function(){window.print();},250);};</script>
</body>
</html>`);
    w.document.close();
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !player || !onUpdateAvatar) return;
    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result === 'string') {
        setSavingPhoto(true);
        try {
          await onUpdateAvatar(player.id, reader.result);
        } finally {
          setSavingPhoto(false);
        }
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <AnimatePresence>
      {player && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[2px]"
          />
          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 360, damping: 34 }}
            className="fixed inset-y-0 right-0 z-50 w-full max-w-[470px] bg-white shadow-2xl border-l border-slate-200 flex flex-col overflow-hidden"
          >
            <div className="px-5 sm:px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
              <div className="flex items-center gap-2">
                <SportynixLogo className="w-6 h-6" />
                <span className="text-sm font-extrabold text-slate-900">Player Identity Card & Profile</span>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-8 h-8 rounded-full hover:bg-slate-200/70 flex items-center justify-center text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
              {/* Official CR80 Physical-Proportion Player Identity Card (85.6mm x 53.98mm -> aspect 1.586:1) */}
              <div className="w-full max-w-[400px] mx-auto aspect-[1.586/1] rounded-[14px] bg-white text-slate-900 shadow-[0_14px_34px_rgba(15,23,42,0.18)] border border-slate-300/90 overflow-hidden flex flex-col justify-between relative">
                {/* Metallic Security Header Strip */}
                <div className="bg-gradient-to-r from-emerald-950 via-slate-900 to-emerald-950 text-white px-3.5 py-2 flex items-center justify-between border-b-2 border-emerald-500 shrink-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <SportynixLogo className="w-5 h-5 shrink-0" />
                    <div className="min-w-0 leading-tight">
                      <div className="text-[9.5px] font-extrabold tracking-[0.09em] uppercase text-emerald-300 truncate">
                        Vavuniya District Cricket Board
                      </div>
                      <div className="text-[8px] text-slate-300 font-semibold uppercase tracking-wider">
                        Official Player Identity Card • 2026/27
                      </div>
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-400 text-slate-950 font-mono text-[11px] font-black tracking-wide shrink-0">
                    {player.id}
                  </span>
                </div>

                {/* Card Body (Passport Photo + Structured Official Fields) */}
                <div className="px-3.5 py-2.5 flex items-center gap-3 flex-1 bg-gradient-to-br from-white via-emerald-50/30 to-slate-50">
                  <div className="flex flex-col items-center gap-1 shrink-0">
                    <img
                      src={avatarSrc}
                      alt={player.name}
                      className="w-[70px] h-[86px] rounded-lg object-cover border-2 border-brand-600 bg-slate-900 shadow-sm"
                    />
                    <span className="px-2 py-0.5 rounded-full bg-slate-900 text-white font-extrabold text-[8.5px] tracking-wide">
                      JERSEY #{player.jersey}
                    </span>
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <h2 className="text-[15px] font-black uppercase tracking-tight text-slate-900 truncate leading-tight">
                        {player.name}
                      </h2>
                      {isCapt && <CaptainBadge size="xs" />}
                    </div>
                    <div className="text-[11px] font-extrabold text-brand-700 truncate">
                      {team ? team.name : 'Free Agent'} • {player.role}
                    </div>

                    <div className="grid grid-cols-2 gap-x-2.5 gap-y-1.5 mt-2 pt-1.5 border-t border-slate-200/80">
                      <div className="min-w-0">
                        <div className="text-[7.5px] font-bold uppercase tracking-wider text-slate-400">Board ID</div>
                        <div className="font-mono text-[10.5px] font-extrabold text-slate-900 truncate">{player.id}</div>
                      </div>
                      <div className="min-w-0">
                        <div className="text-[7.5px] font-bold uppercase tracking-wider text-slate-400">NIC Number</div>
                        <div className="font-mono text-[10px] font-extrabold text-slate-900 truncate">
                          {player.nic || 'Pending'}
                        </div>
                      </div>
                      <div className="min-w-0">
                        <div className="text-[7.5px] font-bold uppercase tracking-wider text-slate-400">Area</div>
                        <div className="text-[10px] font-bold text-slate-800 truncate">{player.area}</div>
                      </div>
                      <div className="min-w-0">
                        <div className="text-[7.5px] font-bold uppercase tracking-wider text-slate-400">Status</div>
                        <div
                          className={`text-[9.5px] font-extrabold truncate ${
                            player.appVerified ? 'text-emerald-700' : 'text-amber-700'
                          }`}
                        >
                          {player.appVerified ? 'APP VERIFIED' : 'PENDING APP'}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Security Barcode & QR Footer */}
                <div className="px-3.5 py-1.5 bg-slate-100/90 border-t border-slate-200 flex items-center justify-between gap-2 shrink-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <PlayerBarcode code={player.id} />
                    <div className="leading-tight">
                      <div className="font-mono text-[9px] font-extrabold text-slate-900">{player.id}</div>
                      <div className="text-[7.5px] font-semibold text-slate-500">Vavuniya Authorized</div>
                    </div>
                  </div>
                  <PlayerQrSquare code={player.id} />
                </div>
              </div>

              {/* Card Actions Outside Card (Keep PVC Card Clean) */}
              <div className="max-w-[400px] mx-auto flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <StatusPill status={player.status} />
                  <AppVerifiedBadge verified={player.appVerified} statusLabel={player.verificationStatus} compact />
                </div>
                <div className="flex items-center gap-1.5">
                  {canEditPlayers && onUpdateAvatar && (
                    <label className="cursor-pointer h-8 px-3 rounded-full border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-bold inline-flex items-center gap-1">
                      <Camera className="w-3.5 h-3.5 text-brand-600" />
                      <span>{savingPhoto ? 'Saving...' : 'Change Photo'}</span>
                      <input type="file" accept="image/*" className="hidden" onChange={handlePhotoUpload} />
                    </label>
                  )}
                  <button
                    type="button"
                    onClick={handlePrintCard}
                    className="h-8 px-3.5 rounded-full bg-slate-900 hover:bg-brand-600 text-white text-[11px] font-bold inline-flex items-center gap-1.5 transition-colors"
                  >
                    <Printer className="w-3.5 h-3.5" /> Print Real Size (85.6×54mm)
                  </button>
                </div>
              </div>

              {team && (
                <div className="flex justify-end max-w-[400px] mx-auto">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenTeam(team.id);
                    }}
                    className="px-3.5 py-1.5 rounded-full bg-brand-50 text-brand-700 text-xs font-bold border border-brand-100 hover:bg-brand-500 hover:text-white transition-colors"
                  >
                    Open {team.name} →
                  </button>
                </div>
              )}

              {/* Sportynix Mobile App Verification Card */}
              <div
                className={`p-4 rounded-2xl border space-y-2.5 ${
                  player.appVerified
                    ? 'bg-emerald-50/70 border-emerald-200'
                    : 'bg-rose-50/60 border-rose-200'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Smartphone
                      className={`w-4 h-4 shrink-0 ${
                        player.appVerified ? 'text-emerald-600' : 'text-rose-600'
                      }`}
                    />
                    <div>
                      <div className="text-xs font-extrabold text-slate-900">
                        {player.appVerified ? 'Verified on Sportynix Mobile App' : 'Unverified — Mobile App Login Needed'}
                      </div>
                      <div className="text-[11px] text-slate-500 font-medium">
                        {player.appVerified
                          ? `Linked ID: ${player.mobileUserId || 'Synced'} • Sport Rate: ${player.sportRate || 0}`
                          : 'Player must install Sportynix App and log in using this same Email & Phone.'}
                      </div>
                    </div>
                  </div>
                  {(player.sportRate ?? 0) > 0 && (
                    <span className="px-2.5 py-1 rounded-xl bg-white border border-emerald-200 text-emerald-700 text-xs font-extrabold tabular-nums shrink-0">
                      SR {player.sportRate}
                    </span>
                  )}
                </div>
                {canEditPlayers && (
                  <button
                    type="button"
                    disabled={checkingMobile}
                    onClick={async () => {
                      setCheckingMobile(true);
                      try {
                        await onVerifyMobile(player.id);
                      } finally {
                        setCheckingMobile(false);
                      }
                    }}
                    className="w-full h-9 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${checkingMobile ? 'animate-spin' : ''}`} />
                    <span>{checkingMobile ? 'Checking Django Mobile API...' : 'Verify with Sportynix Mobile Backend'}</span>
                  </button>
                )}
              </div>

              {/* Status Toggle & Transfer (Hidden for read-only accounts) */}
              {canEditPlayers && (
                <>
                  <div className="space-y-2">
                    <label className="text-xs font-extrabold text-slate-700">Live Playing Eligibility Status</label>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {['Active - Playing', 'On Hold', 'Suspended', 'Injured', 'Inactive', 'Free Agent'].map((st) => {
                        const isSelected = player.status === st;
                        const activeStyle =
                          st === 'Suspended'
                            ? 'bg-rose-600 text-white border-rose-600 shadow-sm'
                            : st === 'On Hold'
                              ? 'bg-amber-500 text-white border-amber-500 shadow-sm'
                              : 'bg-slate-900 text-white border-slate-900 shadow-sm';
                        return (
                          <button
                            key={st}
                            type="button"
                            onClick={() => onUpdateStatus(player.id, st)}
                            className={`px-3 py-2.5 rounded-xl text-xs font-bold border transition-all ${
                              isSelected
                                ? activeStyle
                                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            {st}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="text-xs font-extrabold text-slate-700 flex items-center gap-1.5">
                      <ArrowRightLeft className="w-3.5 h-3.5 text-brand-500" />
                      <span>Transfer / Reassign Club</span>
                    </label>
                    <select
                      value={player.teamId || ''}
                      onChange={(e) => onTransferTeam(player.id, e.target.value || null)}
                      className="w-full h-10 px-3.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-800 bg-white focus:outline-none focus:border-brand-500"
                    >
                      <option value="">Free Agent (Unassigned)</option>
                      {teams.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name} ({t.area})
                        </option>
                      ))}
                    </select>
                  </div>

                  {player.teamId && onToggleCaptain && (
                    <div className="flex items-center justify-between gap-3 p-3.5 rounded-2xl border border-amber-200/80 bg-amber-50/60">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <CaptainBadge size="sm" />
                        <div className="min-w-0">
                          <div className="text-xs font-extrabold text-slate-900">Team Captain Role</div>
                          <div className="text-[11px] font-medium text-slate-500 truncate">
                            {isCapt
                              ? `Currently Captain of ${team?.name || 'club'}`
                              : `Show "C" badge on ${team?.name || 'team'} player list`}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={savingCaptain}
                        onClick={async () => {
                          setSavingCaptain(true);
                          try {
                            await onToggleCaptain(player.id, !isCapt);
                          } finally {
                            setSavingCaptain(false);
                          }
                        }}
                        className={`h-8 px-3.5 rounded-full text-[11px] font-extrabold border transition-colors shrink-0 ${
                          isCapt
                            ? 'bg-white border-slate-200 text-slate-700 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200'
                            : 'bg-amber-400 border-amber-500/60 text-slate-950 hover:bg-amber-300'
                        }`}
                      >
                        {savingCaptain ? 'Saving...' : isCapt ? 'Remove (C)' : 'Make Captain (C)'}
                      </button>
                    </div>
                  )}
                </>
              )}

              {/* Career Stats */}
              <div className="grid grid-cols-4 gap-2">
                <div className="rounded-2xl bg-slate-50 border border-slate-100 p-2.5 text-center">
                  <div className="text-base sm:text-lg font-extrabold text-slate-900 tabular-nums">{player.matches}</div>
                  <div className="text-[10px] font-semibold text-slate-400">Matches</div>
                </div>
                <div className="rounded-2xl bg-slate-50 border border-slate-100 p-2.5 text-center">
                  <div className="text-base sm:text-lg font-extrabold text-slate-900 tabular-nums">{player.runs}</div>
                  <div className="text-[10px] font-semibold text-slate-400">Runs</div>
                </div>
                <div className="rounded-2xl bg-slate-50 border border-slate-100 p-2.5 text-center">
                  <div className="text-base sm:text-lg font-extrabold text-brand-600 tabular-nums">{player.wickets}</div>
                  <div className="text-[10px] font-semibold text-slate-400">Wickets</div>
                </div>
                <div className="rounded-2xl bg-slate-50 border border-slate-100 p-2.5 text-center">
                  <div className="text-base sm:text-lg font-extrabold text-slate-900 tabular-nums">{player.sr}</div>
                  <div className="text-[10px] font-semibold text-slate-400">Strike Rate</div>
                </div>
              </div>

              {/* Playing Style & Contact Verification */}
              <div className="rounded-2xl border border-slate-100 p-4 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-400 font-medium">Player ID</span>
                  <strong className="text-brand-700 font-mono">{player.id}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400 font-medium">NIC Number</span>
                  <strong className="text-slate-900 font-mono">{player.nic || 'Pending'}</strong>
                </div>
                {player.phone && (
                  <div className="flex justify-between">
                    <span className="text-slate-400 font-medium">Phone</span>
                    <strong className="text-slate-800">{player.phone}</strong>
                  </div>
                )}
                {player.email && (
                  <div className="flex justify-between">
                    <span className="text-slate-400 font-medium">Email</span>
                    <strong className="text-slate-800 truncate max-w-[230px]">{player.email}</strong>
                  </div>
                )}
                {player.dob && (
                  <div className="flex justify-between">
                    <span className="text-slate-400 font-medium">Date of Birth</span>
                    <strong className="text-slate-800">{player.dob}</strong>
                  </div>
                )}
                {player.address && (
                  <div className="flex justify-between gap-4">
                    <span className="text-slate-400 font-medium shrink-0">Address</span>
                    <strong className="text-slate-800 text-right">{player.address}</strong>
                  </div>
                )}
                {player.emergencyContact && (
                  <div className="flex justify-between">
                    <span className="text-slate-400 font-medium">Emergency Contact</span>
                    <strong className="text-slate-800">{player.emergencyContact}</strong>
                  </div>
                )}
                <div className="pt-1 border-t border-slate-100 flex justify-between">
                  <span className="text-slate-400 font-medium">Batting Style</span>
                  <strong className="text-slate-800">{player.batting}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400 font-medium">Bowling Style</span>
                  <strong className="text-slate-800">{player.bowling}</strong>
                </div>
              </div>

              {/* Club Transfer History */}
              <div>
                <h3 className="text-xs font-extrabold text-slate-700 uppercase tracking-wider mb-3">
                  Club Registration History
                </h3>
                <div className="space-y-2.5">
                  {(player.history || []).map((h, i) => (
                    <div
                      key={`${h.club}-${i}`}
                      className="flex items-center justify-between p-3 rounded-2xl bg-slate-50 border border-slate-100 text-xs"
                    >
                      <div>
                        <div className="font-extrabold text-slate-900">{h.club}</div>
                        <div className="text-[11px] font-medium text-slate-400">{h.period}</div>
                      </div>
                      <StatusPill status={h.status} />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
