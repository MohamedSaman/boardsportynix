import { useState } from 'react';
import { FileSpreadsheet, Upload, CheckCircle2, AlertTriangle, Users, ShieldCheck } from 'lucide-react';
import { ModalShell } from './Modals';
import { api } from '../api/client';
import type { ExcelImportBatch, ExcelImportPreview } from '../types';

export function ExcelImportModal({
  open,
  onClose,
  onCommitted
}: {
  open: boolean;
  onClose: () => void;
  onCommitted: (batch: ExcelImportBatch) => Promise<void>;
}) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ExcelImportPreview | null>(null);
  const [result, setResult] = useState<ExcelImportBatch | null>(null);
  const [loading, setLoading] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const resetAndClose = () => {
    setSelectedFile(null);
    setPreview(null);
    setResult(null);
    setErrorMsg(null);
    onClose();
  };

  const handleFileSelected = async (file: File | null) => {
    if (!file) return;
    setSelectedFile(file);
    setPreview(null);
    setResult(null);
    setErrorMsg(null);
    setLoading(true);
    try {
      const data = await api.previewExcelImport(file);
      setPreview(data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to parse Excel workbook');
    } finally {
      setLoading(false);
    }
  };

  const handleCommit = async () => {
    if (!selectedFile) return;
    setCommitting(true);
    setErrorMsg(null);
    try {
      const batch = await api.commitExcelImport(selectedFile);
      setResult(batch);
      await onCommitted(batch);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to import Excel data');
    } finally {
      setCommitting(false);
    }
  };

  return (
    <ModalShell open={open} title="Import Teams & Players from Excel (.xlsx)" onClose={resetAndClose}>
      <div className="space-y-4 text-xs">
        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-bold">{errorMsg}</div>
        )}

        {!result ? (
          <>
            <label className="block cursor-pointer rounded-2xl border-2 border-dashed border-slate-300 hover:border-brand-500 bg-slate-50/70 p-5 text-center transition-colors">
              <FileSpreadsheet className="w-8 h-8 text-brand-600 mx-auto mb-2" />
              <div className="font-extrabold text-slate-800 text-sm">
                {selectedFile ? selectedFile.name : 'Choose Sportynix Registration Excel (.xlsx)'}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                Auto-cleans club typos, normalizes 9/12-digit NICs &amp; SL phone numbers, recovers DOBs from NICs, and flags duplicates.
              </div>
              <input
                type="file"
                accept=".xlsx"
                className="hidden"
                onChange={(e) => handleFileSelected(e.target.files?.[0] || null)}
              />
            </label>

            {loading && (
              <div className="p-4 rounded-xl bg-brand-50 border border-brand-100 text-brand-800 font-bold text-center">
                Analyzing &amp; cleaning Excel rows...
              </div>
            )}

            {preview && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-center">
                    <div className="text-lg font-extrabold text-slate-900 tabular-nums">{preview.teamsCount}</div>
                    <div className="text-[10px] font-bold text-slate-500">Clean Clubs</div>
                  </div>
                  <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-center">
                    <div className="text-lg font-extrabold text-emerald-700 tabular-nums">{preview.cleanPlayersCount}</div>
                    <div className="text-[10px] font-bold text-emerald-700">Unique Players</div>
                  </div>
                  <div className="p-3 rounded-xl bg-sky-50 border border-sky-200 text-center">
                    <div className="text-lg font-extrabold text-sky-700 tabular-nums">{preview.duplicatesArchivedCount}</div>
                    <div className="text-[10px] font-bold text-sky-700">Duplicates Handled</div>
                  </div>
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-center">
                    <div className="text-lg font-extrabold text-amber-700 tabular-nums">{preview.openIssuesCount}</div>
                    <div className="text-[10px] font-bold text-amber-700">Review Flags</div>
                  </div>
                </div>

                {Object.keys(preview.autoFixes || {}).length > 0 && (
                  <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-1">
                    <div className="font-extrabold text-emerald-900 flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Automatic Data Fixes Ready</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {Object.entries(preview.autoFixes).map(([k, v]) => (
                        <span
                          key={k}
                          className="px-2 py-0.5 rounded-full bg-white border border-emerald-200 text-[10px] font-bold text-emerald-800"
                        >
                          {k.replace(/_/g, ' ')}: {v}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {preview.issuesPreview.length > 0 && (
                  <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 space-y-1.5 max-h-40 overflow-y-auto">
                    <div className="font-extrabold text-amber-900 flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                      <span>Sample Review Flags (imported &amp; queued for admin fix)</span>
                    </div>
                    {preview.issuesPreview.slice(0, 8).map((iss, i) => (
                      <div key={i} className="text-[11px] text-amber-900 border-t border-amber-200/60 pt-1">
                        <strong>Row {iss.excelRow}</strong> ({iss.playerName} — {iss.clubName}): {iss.rawValue}
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={resetAndClose}
                    className="h-10 px-4 rounded-full border border-slate-200 font-bold text-slate-600"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={committing}
                    onClick={handleCommit}
                    className="h-10 px-5 rounded-full bg-brand-500 hover:bg-brand-600 disabled:opacity-60 text-white font-bold inline-flex items-center gap-1.5"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{committing ? 'Importing...' : `Import ${preview.teamsCount} Clubs & ${preview.cleanPlayersCount} Players`}</span>
                  </button>
                </div>
              </div>
            )}
          </>
        ) : (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 space-y-1.5">
              <div className="font-extrabold text-sm flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>Excel Import Committed to MongoDB!</span>
              </div>
              <div className="grid grid-cols-2 gap-2 pt-1 text-[11px] font-semibold">
                <div className="flex items-center gap-1">
                  <Users className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Clubs: {result.teamsCreated} created, {result.teamsUpdated} updated</span>
                </div>
                <div>Players: {result.playersInserted} inserted, {result.playersUpdated} updated</div>
                <div>Duplicates archived: {result.duplicatesArchived}</div>
                <div>Open review flags: {result.openIssuesCount}</div>
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={resetAndClose}
                className="h-10 px-5 rounded-full bg-slate-900 text-white font-bold"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </div>
    </ModalShell>
  );
}
