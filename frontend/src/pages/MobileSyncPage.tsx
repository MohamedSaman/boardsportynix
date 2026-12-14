import { useEffect, useState } from 'react';
import { RefreshCw, Save, Webhook, Smartphone, Copy, Sparkles, Database, UploadCloud, MapPin } from 'lucide-react';
import type { MobileSyncConfig, MobileSyncLog, SupabaseStatus } from '../types';
import { api } from '../api/client';
import { StatusPill } from '../components/StatusPill';

export function MobileSyncPage({
  onSynced,
  onToast
}: {
  onSynced: () => Promise<void>;
  onToast: (msg: string, isError?: boolean) => void;
}) {
  const [config, setConfig] = useState<MobileSyncConfig | null>(null);
  const [logs, setLogs] = useState<MobileSyncLog[]>([]);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);

  // Supabase & Google Maps settings
  const [supaStatus, setSupaStatus] = useState<SupabaseStatus | null>(null);
  const [supabaseUrl, setSupabaseUrl] = useState('');
  const [supabaseKey, setSupabaseKey] = useState('');
  const [googleMapsApiKey, setGoogleMapsApiKey] = useState('');
  const [schemaSql, setSchemaSql] = useState('');
  const [showSchema, setShowSchema] = useState(false);
  const [savingDb, setSavingDb] = useState(false);
  const [pushingSupa, setPushingSupa] = useState(false);

  const loadAll = async () => {
    const [syncData, settingsData] = await Promise.all([api.getMobileSync(), api.getSettingsConfig()]);
    setConfig(syncData.config);
    setLogs(syncData.logs);
    setSupaStatus(settingsData.supabase);
    setSupabaseUrl(settingsData.supabase.url || '');
    setGoogleMapsApiKey(settingsData.googleMapsApiKey || '');
    setSchemaSql(settingsData.schemaSql || '');
  };

  useEffect(() => {
    loadAll();
  }, []);

  if (!config) {
    return (
      <div className="bg-white rounded-[22px] p-10 text-center text-sm font-bold text-slate-400">
        Loading Database & Sync Settings...
      </div>
    );
  }

  const webhookUrl = `${window.location.origin}/api/mobile-sync/webhook`;

  const handleSaveSupabase = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingDb(true);
    try {
      const res = await api.saveSettingsConfig({
        supabaseUrl,
        ...(supabaseKey ? { supabaseKey } : {}),
        googleMapsApiKey
      });
      setSupaStatus(res.supabase);
      onToast(res.supabase.message, !res.supabase.connected && res.supabase.configured);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to save database settings', true);
    } finally {
      setSavingDb(false);
    }
  };

  const handlePushToSupabase = async () => {
    setPushingSupa(true);
    try {
      const res = await api.pushToSupabase();
      onToast(res.message);
      await loadAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Supabase sync failed', true);
    } finally {
      setPushingSupa(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.saveMobileSyncConfig(config);
      onToast('Sportynix Mobile App API configuration saved!');
      await loadAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to save config', true);
    } finally {
      setSaving(false);
    }
  };

  const handlePull = async (simulate: boolean) => {
    setSyncing(true);
    try {
      const res = await api.pullMobileSync({ entityType: 'all', simulate });
      onToast(res.message || 'Mobile App sync complete!');
      await loadAll();
      await onSynced();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Sync failed', true);
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* ==================== SUPABASE & GOOGLE MAPS CONFIGURATION ==================== */}
      <div className="bg-white rounded-[22px] p-5 sm:p-6 shadow-card border border-slate-200/60 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <Database className="w-6 h-6 text-brand-500" />
              <h1 className="text-xl font-extrabold text-slate-900">Supabase PostgreSQL & Google Maps Setup</h1>
              {supaStatus && (
                <StatusPill status={supaStatus.activeMode === 'supabase' ? 'Active' : 'Ready'} />
              )}
            </div>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              {supaStatus?.message || 'Connect your Supabase project and Google Maps API key.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowSchema((s) => !s)}
              className="h-10 px-4 rounded-full border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-700"
            >
              {showSchema ? 'Hide schema.sql' : 'View Supabase schema.sql'}
            </button>
            <button
              type="button"
              disabled={pushingSupa}
              onClick={handlePushToSupabase}
              className="h-10 px-4 rounded-full bg-brand-500 hover:bg-brand-600 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm"
            >
              <UploadCloud className="w-4 h-4" />
              <span>{pushingSupa ? 'Pushing...' : 'Push Data to Supabase'}</span>
            </button>
          </div>
        </div>

        <form onSubmit={handleSaveSupabase} className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div>
            <label className="font-bold text-slate-700 block mb-1">Supabase Project URL</label>
            <input
              value={supabaseUrl}
              onChange={(e) => setSupabaseUrl(e.target.value)}
              placeholder="https://xxxxx.supabase.co"
              className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold"
            />
          </div>
          <div>
            <label className="font-bold text-slate-700 block mb-1">
              Supabase Service Role / Anon Key {supaStatus?.hasKey ? '(Saved)' : ''}
            </label>
            <input
              type="password"
              value={supabaseKey}
              onChange={(e) => setSupabaseKey(e.target.value)}
              placeholder={supaStatus?.hasKey ? '•••••••••••••••••••• (leave blank to keep)' : 'eyJhbGciOi...'}
              className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold"
            />
          </div>
          <div>
            <label className="font-bold text-slate-700 block mb-1 flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5 text-brand-500" /> Google Maps JS API Key
            </label>
            <div className="flex gap-2">
              <input
                value={googleMapsApiKey}
                onChange={(e) => setGoogleMapsApiKey(e.target.value)}
                placeholder="AIzaSy..."
                className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-mono text-[11px]"
              />
              <button
                type="submit"
                disabled={savingDb}
                className="h-10 px-4 rounded-xl bg-slate-900 hover:bg-brand-600 text-white font-bold shrink-0"
              >
                {savingDb ? 'Testing...' : 'Save'}
              </button>
            </div>
          </div>
        </form>

        {showSchema && schemaSql && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-slate-700">
                Copy and run this SQL in your Supabase Dashboard → SQL Editor:
              </span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(schemaSql);
                  onToast('Supabase schema.sql copied!');
                }}
                className="px-3 py-1 rounded-full bg-slate-900 text-white text-[11px] font-bold inline-flex items-center gap-1"
              >
                <Copy className="w-3 h-3" /> Copy SQL
              </button>
            </div>
            <pre className="p-4 rounded-2xl bg-slate-900 text-emerald-300 text-[11px] max-h-64 overflow-auto">
              {schemaSql}
            </pre>
          </div>
        )}
      </div>

      {/* ==================== MOBILE APP API CONNECTOR ==================== */}
      <div className="bg-white rounded-[22px] p-5 sm:p-6 shadow-card border border-slate-200/60 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 flex items-center gap-2.5">
            <Smartphone className="w-5 h-5 text-brand-500" />
            <span>Sportynix Main Mobile App API Connector</span>
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Connect your main Sportynix mobile backend to pull or receive live teams, players, tournaments, and user accounts.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={syncing}
            onClick={() => handlePull(true)}
            className="h-10 px-4 rounded-full border border-slate-200 hover:bg-slate-50 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5"
          >
            <Sparkles className="w-3.5 h-3.5 text-brand-500" /> Test Demo Sync
          </button>
          <button
            type="button"
            disabled={syncing}
            onClick={() => handlePull(false)}
            className="h-10 px-4 rounded-full bg-brand-500 hover:bg-brand-600 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            <span>{syncing ? 'Syncing...' : 'Pull Live App Data'}</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <form onSubmit={handleSave} className="lg:col-span-7 bg-white rounded-[22px] p-6 shadow-card border border-slate-200/60 space-y-4 text-xs">
          <h3 className="text-base font-extrabold text-slate-900">Mobile Backend REST Endpoints</h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-bold text-slate-700 block mb-1">App Name</label>
              <input
                value={config.appName}
                onChange={(e) => setConfig({ ...config, appName: e.target.value })}
                className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold"
              />
            </div>
            <div>
              <label className="font-bold text-slate-700 block mb-1">Mobile API Base URL</label>
              <input
                value={config.baseUrl}
                onChange={(e) => setConfig({ ...config, baseUrl: e.target.value })}
                placeholder="https://api.yourapp.com/v1"
                className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-bold text-slate-700 block mb-1">API Key / Bearer Token</label>
              <input
                type="password"
                value={config.apiKey}
                onChange={(e) => setConfig({ ...config, apiKey: e.target.value })}
                placeholder="Paste mobile backend token..."
                className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold"
              />
            </div>
            <div>
              <label className="font-bold text-slate-700 block mb-1">Webhook Secret Header</label>
              <input
                value={config.webhookSecret}
                onChange={(e) => setConfig({ ...config, webhookSecret: e.target.value })}
                className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-2">
            <div>
              <label className="font-bold text-slate-700 block mb-1">Teams Endpoint</label>
              <input
                value={config.teamsEndpoint}
                onChange={(e) => setConfig({ ...config, teamsEndpoint: e.target.value })}
                className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-mono text-[11px]"
              />
            </div>
            <div>
              <label className="font-bold text-slate-700 block mb-1">Players Endpoint</label>
              <input
                value={config.playersEndpoint}
                onChange={(e) => setConfig({ ...config, playersEndpoint: e.target.value })}
                className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-mono text-[11px]"
              />
            </div>
            <div>
              <label className="font-bold text-slate-700 block mb-1">Tournaments Endpoint</label>
              <input
                value={config.tournamentsEndpoint}
                onChange={(e) => setConfig({ ...config, tournamentsEndpoint: e.target.value })}
                className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-mono text-[11px]"
              />
            </div>
            <div>
              <label className="font-bold text-slate-700 block mb-1">Users Endpoint</label>
              <input
                value={config.usersEndpoint}
                onChange={(e) => setConfig({ ...config, usersEndpoint: e.target.value })}
                className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-mono text-[11px]"
              />
            </div>
          </div>

          <div className="pt-2 flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-400">
              Last Synced: {config.lastSyncedAt || 'Never'}
            </span>
            <button
              type="submit"
              disabled={saving}
              className="h-10 px-5 rounded-full bg-slate-900 hover:bg-brand-600 text-white font-bold inline-flex items-center gap-1.5 transition-colors"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : 'Save Configuration'}</span>
            </button>
          </div>
        </form>

        <div className="lg:col-span-5 space-y-5">
          <div className="bg-white rounded-[22px] p-5 shadow-card border border-slate-200/60 space-y-3 text-xs">
            <div className="flex items-center gap-2 font-extrabold text-slate-900 text-sm">
              <Webhook className="w-4 h-4 text-brand-500" />
              <span>Push Webhook for Your Mobile Backend</span>
            </div>
            <p className="text-slate-500">
              Your Sportynix mobile app backend can POST JSON directly to this endpoint with header{' '}
              <code className="px-1.5 py-0.5 rounded bg-slate-100 font-bold">x-sportynix-secret</code>:
            </p>
            <div className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-100 border border-slate-200">
              <code className="text-[11px] font-bold text-slate-800 truncate flex-1">{webhookUrl}</code>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(webhookUrl);
                  onToast('Webhook URL copied!');
                }}
                className="p-1.5 rounded-lg bg-white hover:bg-brand-500 hover:text-white text-slate-700"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
            </div>
            <pre className="p-3 rounded-xl bg-slate-900 text-emerald-300 text-[10px] overflow-x-auto">{`POST /api/mobile-sync/webhook
{
  "entityType": "teams", // or players, tournaments, users
  "records": [{ "id": "12", "name": "Vavuniya Lions", "area": "Town" }]
}`}</pre>
          </div>

          <div className="bg-white rounded-[22px] p-5 shadow-card border border-slate-200/60 space-y-3">
            <h3 className="text-sm font-extrabold text-slate-900">Sync Activity Log</h3>
            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {logs.map((log) => (
                <div key={log.id} className="p-3 rounded-2xl bg-slate-50 border border-slate-100 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-extrabold text-slate-800 uppercase text-[10px]">
                      {log.direction} • {log.entityType}
                    </span>
                    <StatusPill status={log.status} />
                  </div>
                  <div className="text-slate-600">{log.message}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
