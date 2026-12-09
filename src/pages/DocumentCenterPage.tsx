import React, { useCallback, useEffect, useState } from 'react';
import { Check, FileText, Trash2, Upload } from 'lucide-react';
import { usePortal } from '../context/PortalContext';
import { apiFetch } from '../services/api';

interface ChecklistItem {
  item_key: string;
  title: string;
  category_group: 'required' | 'conditional';
  exam_scope: string;
  status: 'pending' | 'completed';
  official_requirement: string;
  notes?: string;
}

interface UploadedDoc {
  id: number;
  checklist_item_key: string | null;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  extracted_summary: string;
  created_at: string;
}

export function DocumentCenterPage() {
  const { user, openAuthModal } = usePortal();
  const [checklist, setChecklist] = useState<ChecklistItem[]>([]);
  const [uploads, setUploads] = useState<UploadedDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploadKey, setUploadKey] = useState('entrance_rank_card');
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch<{ checklist: ChecklistItem[]; uploads: UploadedDoc[] }>('/documents/checklist');
      setChecklist(data.checklist || []);
      setUploads(data.uploads || []);
    } catch {
      setChecklist([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData, user]);

  async function toggleStatus(item: ChecklistItem) {
    const nextStatus = item.status === 'completed' ? 'pending' : 'completed';
    if (!user) {
      // Allow local interactive tracking for guests while prompting sign-in for persistence
      setChecklist((prev) =>
        prev.map((c) => (c.item_key === item.item_key ? { ...c, status: nextStatus } : c))
      );
      setMessage('Checklist updated in preview. Sign in to save progress across sessions.');
      return;
    }
    try {
      await apiFetch(`/documents/checklist/${encodeURIComponent(item.item_key)}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      setChecklist((prev) =>
        prev.map((c) => (c.item_key === item.item_key ? { ...c, status: nextStatus } : c))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update item.');
    }
  }

  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!user) {
      openAuthModal('login');
      return;
    }
    setUploading(true);
    setError('');
    setMessage('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('checklist_item_key', uploadKey);
      await apiFetch('/documents/upload', { method: 'POST', body: fd });
      setMessage(`Uploaded "${file.name}" and marked linked checklist item ready.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  async function deleteDoc(id: number) {
    try {
      await apiFetch(`/documents/${id}`, { method: 'DELETE' });
      setUploads((prev) => prev.filter((u) => u.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete document.');
    }
  }

  const requiredItems = checklist.filter((c) => c.category_group === 'required' && c.status !== 'completed');
  const conditionalItems = checklist.filter((c) => c.category_group === 'conditional' && c.status !== 'completed');
  const completedItems = checklist.filter((c) => c.status === 'completed');

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#071830] dark:text-white">
            Admission Document Center
          </h1>
          <p className="mt-1 text-sm text-[#273B56] dark:text-[#E9D4B5]">
            Organize required and conditional certificates for AP EAPCET, TG EAPCET, and JoSAA verification.
          </p>
        </div>
        <div className="text-xs font-mono tabular-nums text-[#273B56] dark:text-[#E9D4B5]">
          {completedItems.length} / {checklist.length} prepared
        </div>
      </div>

      {/* Privacy Notice */}
      <div className="rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-4 text-xs text-[#273B56] dark:border-[#B57E42]/40 dark:bg-[#101F30] dark:text-[#E9D4B5]">
        <strong className="text-[#071830] dark:text-white">Privacy Guidance:</strong> Do not upload sensitive government identity numbers (such as Aadhaar scans) here. Use the upload tool only for admission brochures, fee schedules, or optional personal notes. Submit official verification documents strictly on government counselling portals.
      </div>

      {message && <p className="text-xs font-medium text-[#16794B] dark:text-emerald-400">{message}</p>}
      {error && <p className="text-xs font-medium text-[#B42318] dark:text-red-400">{error}</p>}

      {loading ? (
        <div className="text-sm text-[#273B56]">Loading document checklist...</div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-8 space-y-6">
            {/* Required Pending */}
            <section className="rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-5 dark:border-[#B57E42]/40 dark:bg-[#101F30]">
              <h2 className="text-sm font-semibold text-[#071830] dark:text-white">
                Required Documents ({requiredItems.length} pending)
              </h2>
              <div className="mt-3 divide-y divide-[#B57E42]/45 dark:divide-[#B57E42]/30">
                {requiredItems.length === 0 ? (
                  <p className="py-3 text-xs text-[#16794B] dark:text-emerald-400">
                    All mandatory admission documents are marked ready.
                  </p>
                ) : (
                  requiredItems.map((item) => (
                    <div key={item.item_key} className="flex items-start gap-3 py-3">
                      <button
                        type="button"
                        onClick={() => toggleStatus(item)}
                        aria-label={`Mark ${item.title} ready`}
                        className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border border-[#B57E42]/65 bg-[#DFC399] hover:border-[#071830] dark:border-[#B57E42]/40 dark:bg-[#071830]"
                      >
                        <Check className="h-3.5 w-3.5 text-transparent" />
                      </button>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#071830] dark:text-white">{item.title}</p>
                        <p className="mt-0.5 text-xs text-[#273B56] dark:text-[#E9D4B5]">{item.official_requirement}</p>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>

            {/* Conditional Pending */}
            <section className="rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-5 dark:border-[#B57E42]/40 dark:bg-[#101F30]">
              <h2 className="text-sm font-semibold text-[#071830] dark:text-white">
                Conditional Documents ({conditionalItems.length} pending)
              </h2>
              <p className="mt-0.5 text-xs text-[#273B56] dark:text-[#E9D4B5]">
                Applicable only if claiming reservation seats, fee reimbursement, or non-local status.
              </p>
              <div className="mt-3 divide-y divide-[#B57E42]/45 dark:divide-[#B57E42]/30">
                {conditionalItems.map((item) => (
                  <div key={item.item_key} className="flex items-start gap-3 py-3">
                    <button
                      type="button"
                      onClick={() => toggleStatus(item)}
                      aria-label={`Mark ${item.title} ready`}
                      className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border border-[#B57E42]/65 bg-[#DFC399] hover:border-[#071830] dark:border-[#B57E42]/40 dark:bg-[#071830]"
                    >
                      <Check className="h-3.5 w-3.5 text-transparent" />
                    </button>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#071830] dark:text-white">{item.title}</p>
                      <p className="mt-0.5 text-xs text-[#273B56] dark:text-[#E9D4B5]">{item.official_requirement}</p>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Completed */}
            {completedItems.length > 0 && (
              <section className="rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-5 dark:border-[#B57E42]/40 dark:bg-[#101F30]">
                <h2 className="text-sm font-semibold text-[#16794B] dark:text-emerald-400">
                  Completed / Ready ({completedItems.length})
                </h2>
                <div className="mt-3 divide-y divide-[#B57E42]/45 dark:divide-[#B57E42]/30">
                  {completedItems.map((item) => (
                    <div key={item.item_key} className="flex items-start gap-3 py-3">
                      <button
                        type="button"
                        onClick={() => toggleStatus(item)}
                        aria-label={`Mark ${item.title} pending`}
                        className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border border-[#16794B] bg-[#16794B] text-white"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                      <div>
                        <p className="text-sm font-medium text-[#273B56] line-through dark:text-[#E9D4B5]">
                          {item.title}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>

          {/* Upload & Files Sidebar */}
          <div className="lg:col-span-4 space-y-5">
            <section className="rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-5 dark:border-[#B57E42]/40 dark:bg-[#101F30]">
              <h2 className="text-sm font-semibold text-[#071830] dark:text-white">
                Store Personal Reference File
              </h2>
              <p className="mt-1 text-xs text-[#273B56] dark:text-[#E9D4B5]">
                Upload PDF, TXT, CSV, or image copies (max 5 MB) linked to a checklist item. Private to your account.
              </p>

              <div className="mt-4 space-y-3">
                <div>
                  <label htmlFor="doc-link-key" className="block text-xs font-medium text-[#273B56] dark:text-[#E9D4B5]">
                    Checklist Item
                  </label>
                  <select
                    id="doc-link-key"
                    value={uploadKey}
                    onChange={(e) => setUploadKey(e.target.value)}
                    className="mt-1 w-full rounded-md border border-[#B57E42]/65 bg-[#F4E7D3] px-2.5 py-2 text-xs dark:border-[#B57E42]/40 dark:bg-[#071830]"
                  >
                    {checklist.map((c) => (
                      <option key={c.item_key} value={c.item_key}>
                        {c.title.slice(0, 48)}
                      </option>
                    ))}
                  </select>
                </div>

                <label className="flex cursor-pointer items-center justify-center gap-2 rounded-md border border-dashed border-[#071830] bg-[#F4E7D3] px-4 py-4 text-xs font-medium text-[#071830] hover:bg-[#CCA36B]/80 dark:bg-[#071830]">
                  <Upload className="h-4 w-4" />
                  <span>{uploading ? 'Uploading...' : user ? 'Select File to Upload' : 'Sign In to Upload Files'}</span>
                  <input
                    type="file"
                    accept=".pdf,.txt,.md,.csv,.png,.jpg,.jpeg"
                    onChange={handleUpload}
                    disabled={uploading}
                    className="hidden"
                  />
                </label>
              </div>
            </section>

            <section className="rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-5 dark:border-[#B57E42]/40 dark:bg-[#101F30]">
              <h2 className="text-sm font-semibold text-[#071830] dark:text-white">
                Uploaded Files ({uploads.length})
              </h2>
              <div className="mt-3 space-y-2.5">
                {uploads.length === 0 ? (
                  <p className="text-xs text-[#273B56] dark:text-[#E9D4B5]">No files uploaded yet.</p>
                ) : (
                  uploads.map((u) => (
                    <div
                      key={u.id}
                      className="flex items-start justify-between gap-2 rounded-md border border-[#B57E42]/65 p-3 text-xs dark:border-[#B57E42]/40"
                    >
                      <div className="min-w-0">
                        <p className="inline-flex items-center gap-1.5 font-medium text-[#071830] dark:text-white truncate">
                          <FileText className="h-3.5 w-3.5 shrink-0 text-[#071830]" />
                          <span className="truncate">{u.original_name}</span>
                        </p>
                        <p className="mt-0.5 text-[11px] text-[#273B56] dark:text-[#E9D4B5] font-mono">
                          {Math.round(u.size_bytes / 1024)} KB · {u.created_at.slice(0, 10)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => deleteDoc(u.id)}
                        aria-label={`Delete ${u.original_name}`}
                        className="rounded p-1 text-[#273B56] hover:text-[#B42318]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
