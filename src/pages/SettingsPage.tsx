import React, { useEffect, useState } from 'react';
import { Cpu, Download, Globe, Trash2 } from 'lucide-react';
import {
  usePortal,
  type ResponseLengthMode,
  type SupportedLanguage,
  type TextSizeMode,
  type ThemeMode,
} from '../context/PortalContext';
import { apiFetch } from '../services/api';
import { downloadProjectArchive } from '../services/downloadProject';

interface LiveModelStatus {
  active_provider: string;
  text_generation_provider?: string;
  reasoning_model: string;
  fast_model: string;
  live_web_search_supported?: boolean;
  live_web_search_provider?: string;
}

export function SettingsPage() {
  const {
    user,
    logout,
    openAuthModal,
    theme,
    setTheme,
    textSize,
    setTextSize,
    reducedMotion,
    setReducedMotion,
    language,
    setLanguage,
    responseLength,
    setResponseLength,
  } = usePortal();

  const [retentionDays, setRetentionDays] = useState(90);
  const [savedNotice, setSavedNotice] = useState('');
  const [deleteNotice, setDeleteNotice] = useState('');
  const [downloadingZip, setDownloadingZip] = useState(false);
  const [exportNotice, setExportNotice] = useState('');
  const [modelStatus, setModelStatus] = useState<LiveModelStatus | null>(null);

  useEffect(() => {
    apiFetch<LiveModelStatus>('/models')
      .then((d) => setModelStatus(d))
      .catch(() => setModelStatus(null));
  }, []);

  async function handleDownloadProject() {
    setDownloadingZip(true);
    setExportNotice('');
    try {
      await downloadProjectArchive();
      setExportNotice('Downloaded researchpilot-ai-project.zip (excludes private secrets & local DB files).');
    } catch (err) {
      setExportNotice(err instanceof Error ? err.message : 'Unable to download project archive.');
    } finally {
      setDownloadingZip(false);
    }
  }

  async function persistSettings() {
    setSavedNotice('');
    if (!user) {
      setSavedNotice('Display preferences applied for this session. Sign in to save permanently.');
      return;
    }
    try {
      await apiFetch('/settings', {
        method: 'PUT',
        body: JSON.stringify({
          theme,
          text_size: textSize,
          reduced_motion: reducedMotion,
          language,
          response_length: responseLength,
          data_retention_days: retentionDays,
        }),
      });
      setSavedNotice('Preferences saved to your account.');
    } catch {
      setSavedNotice('Applied locally; could not sync with server.');
    }
  }

  async function purgeConversations() {
    if (!user) return;
    try {
      const res = await apiFetch<{ deleted_count: number }>('/account/conversations', {
        method: 'DELETE',
      });
      setDeleteNotice(`Deleted ${res.deleted_count} saved conversation(s) from your account.`);
    } catch {
      setDeleteNotice('Unable to delete conversations.');
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#071830] dark:text-white">
          Settings &amp; Accessibility
        </h1>
        <p className="mt-1 text-sm text-[#273B56] dark:text-[#E9D4B5]">
          Customize appearance, reading size, motion preference, AI language, response detail, and privacy controls.
        </p>
      </div>

      {/* Live Active AI Engine Status */}
      {modelStatus && (
        <section className="rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-5 dark:border-[#B57E42]/30 dark:bg-[#101F30]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#B57E42]/15 text-[#071830] dark:text-[#DFC399]">
                <Cpu className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-[#071830] dark:text-white">Active AI Engine</h2>
                <p className="text-xs text-[#273B56] dark:text-[#E9D4B5]/75">
                  Server-configured text generation &amp; web-grounding capabilities
                </p>
              </div>
            </div>
            <span className="rounded-md bg-emerald-500/15 px-2.5 py-1 font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-300 uppercase">
              {modelStatus.active_provider}
            </span>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
            <div className="rounded-lg border border-[#B57E42]/65 bg-[#F4E7D3] p-3 dark:border-[#B57E42]/40 dark:bg-[#101F30]/85">
              <div className="text-[11px] text-[#273B56] dark:text-[#E9D4B5]/75">Active Text Model</div>
              <div className="mt-1 font-mono font-semibold text-[#071830] dark:text-[#DFC399] break-all">
                {modelStatus.reasoning_model}
              </div>
            </div>
            <div className="rounded-lg border border-[#B57E42]/65 bg-[#F4E7D3] p-3 dark:border-[#B57E42]/40 dark:bg-[#101F30]/85">
              <div className="flex items-center gap-1.5 text-[11px] text-[#273B56] dark:text-[#E9D4B5]/75">
                <Globe className="h-3.5 w-3.5" />
                Live Web Search Grounding
              </div>
              <div className="mt-1 font-semibold text-[#071830] dark:text-slate-100">
                {modelStatus.live_web_search_supported
                  ? `Available (${modelStatus.live_web_search_provider === 'gemini_google_search' ? 'Gemini Google Search' : 'Enabled'})`
                  : 'Not configured (Text generation only)'}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Display & Accessibility */}
      <section className="rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-6 space-y-5 dark:border-[#B57E42]/40 dark:bg-[#101F30]">
        <h2 className="text-base font-semibold text-[#071830] dark:text-white">Display &amp; Accessibility</h2>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="set-theme" className="block text-xs font-medium">Theme</label>
            <select
              id="set-theme"
              value={theme}
              onChange={(e) => setTheme(e.target.value as ThemeMode)}
              className="mt-1 w-full rounded-md border border-[#B57E42]/65 bg-[#F4E7D3] px-3 py-2 text-sm dark:border-[#B57E42]/40 dark:bg-[#071830]"
            >
              <option value="dark">Cosmic Holographic Dark</option>
              <option value="light">Clean Light Mode</option>
            </select>
          </div>

          <div>
            <label htmlFor="set-text" className="block text-xs font-medium">Text Size</label>
            <select
              id="set-text"
              value={textSize}
              onChange={(e) => setTextSize(e.target.value as TextSizeMode)}
              className="mt-1 w-full rounded-md border border-[#B57E42]/65 bg-[#F4E7D3] px-3 py-2 text-sm dark:border-[#B57E42]/40 dark:bg-[#071830]"
            >
              <option value="standard">Standard (16px)</option>
              <option value="large">Large Reading Mode (18px)</option>
            </select>
          </div>
        </div>

        <label className="flex items-center gap-2.5 text-sm cursor-pointer">
          <input
            type="checkbox"
            checked={reducedMotion}
            onChange={(e) => setReducedMotion(e.target.checked)}
            className="h-4 w-4 rounded"
          />
          Reduce UI transitions and motion effects
        </label>
      </section>

      {/* AI Guidance Preferences */}
      <section className="rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-6 space-y-5 dark:border-[#B57E42]/40 dark:bg-[#101F30]">
        <h2 className="text-base font-semibold text-[#071830] dark:text-white">AI Assistant Preferences</h2>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="set-lang" className="block text-xs font-medium">Preferred Language</label>
            <select
              id="set-lang"
              value={language}
              onChange={(e) => setLanguage(e.target.value as SupportedLanguage)}
              className="mt-1 w-full rounded-md border border-[#B57E42]/65 bg-[#F4E7D3] px-3 py-2 text-sm dark:border-[#B57E42]/40 dark:bg-[#071830]"
            >
              <option value="en">English</option>
              <option value="te">తెలుగు (Telugu)</option>
              <option value="hi">हिन्दी (Hindi)</option>
            </select>
          </div>

          <div>
            <label htmlFor="set-len" className="block text-xs font-medium">Response Length</label>
            <select
              id="set-len"
              value={responseLength}
              onChange={(e) => setResponseLength(e.target.value as ResponseLengthMode)}
              className="mt-1 w-full rounded-md border border-[#B57E42]/65 bg-[#F4E7D3] px-3 py-2 text-sm dark:border-[#B57E42]/40 dark:bg-[#071830]"
            >
              <option value="concise">Concise (Quick bullets)</option>
              <option value="balanced">Balanced (Adaptive)</option>
              <option value="detailed">Detailed (Full breakdown &amp; steps)</option>
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="set-ret" className="block text-xs font-medium">Conversation Data Retention Window</label>
          <select
            id="set-ret"
            value={retentionDays}
            onChange={(e) => setRetentionDays(Number(e.target.value))}
            className="mt-1 w-full sm:w-64 rounded-md border border-[#B57E42]/65 bg-[#DFC399] px-3 py-2 text-sm dark:border-[#B57E42]/40 dark:bg-[#071830]"
          >
            <option value={30}>30 Days</option>
            <option value={90}>90 Days</option>
            <option value={180}>180 Days</option>
          </select>
        </div>

        {savedNotice && <p className="text-xs font-medium text-[#16794B] dark:text-emerald-400">{savedNotice}</p>}

        <button
          type="button"
          onClick={persistSettings}
          className="rounded-md bg-[#071830] px-4 py-2 text-sm font-medium text-white hover:bg-[#101F30]"
        >
          Save Preferences
        </button>
      </section>

      {/* Account & Privacy */}
      <section className="rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-6 space-y-4 dark:border-[#B57E42]/40 dark:bg-[#101F30]">
        <h2 className="text-base font-semibold text-[#071830] dark:text-white">Account &amp; Data Privacy</h2>
        {user ? (
          <div className="space-y-4">
            <div className="text-sm">
              <p className="font-semibold">{user.full_name}</p>
              <p className="text-xs text-[#273B56] dark:text-[#E9D4B5]">
                {user.email} · Role: {user.role}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={purgeConversations}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#B42318]/40 px-3.5 py-2 text-xs font-medium text-[#B42318] hover:bg-[#FEF3F2] dark:text-red-400 dark:hover:bg-red-950/40"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete All Saved Conversations
              </button>
              <button
                type="button"
                onClick={logout}
                className="rounded-md border border-[#B57E42]/65 px-3.5 py-2 text-xs font-medium text-[#071830] hover:bg-[#E9D4B5] dark:border-[#B57E42]/40 dark:text-[#F4E7D3]"
              >
                Sign Out
              </button>
            </div>
            {deleteNotice && <p className="text-xs text-[#273B56] dark:text-[#E9D4B5]">{deleteNotice}</p>}
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-[#273B56] dark:text-[#E9D4B5]">
              You are currently browsing as a guest. Sign in to persist preferences, saved colleges, and checklists.
            </p>
            <button
              type="button"
              onClick={() => openAuthModal('login')}
              className="rounded-md bg-[#071830] px-4 py-2 text-sm font-medium text-white hover:bg-[#101F30]"
            >
              Sign In or Create Account
            </button>
          </div>
        )}
      </section>

      {/* Export & Self-Host Project */}
      <section className="rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-6 space-y-4 dark:border-[#B57E42]/40 dark:bg-[#101F30]">
        <div>
          <h2 className="text-base font-semibold text-[#071830] dark:text-white">
            Download Complete Project (.zip)
          </h2>
          <p className="mt-1 text-xs text-[#273B56] dark:text-[#E9D4B5]">
            Export the full React frontend, Express API server, Hybrid RAG engine, SQLite seed data, and configuration files as a ready-to-run ZIP archive (secrets and runtime user databases are automatically excluded).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={downloadingZip}
            onClick={handleDownloadProject}
            className="inline-flex items-center gap-2 rounded-md bg-[#071830] px-4 py-2 text-sm font-medium text-white hover:bg-[#101F30] disabled:opacity-60"
          >
            <Download className="h-4 w-4" />
            {downloadingZip ? 'Packaging ZIP...' : 'Download Whole Project (.zip)'}
          </button>
          <span className="text-xs text-[#273B56] dark:text-[#E9D4B5]">
            Unzip → <code className="font-mono">npm install</code> → copy <code className="font-mono">.env.example</code> to <code className="font-mono">.env</code> → <code className="font-mono">npm run dev</code>
          </span>
        </div>

        {exportNotice && (
          <p className="text-xs font-medium text-[#16794B] dark:text-emerald-400">{exportNotice}</p>
        )}
      </section>
    </div>
  );
}
