import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Request, type Response } from 'express';
import multer from 'multer';
import { db, logAudit } from '../db/database.ts';
import { DEFAULT_CHECKLIST_ITEMS, ensureChecklistForUser } from '../db/seed.ts';
import { OFFICIAL_AP_DIRECTORIES } from '../db/seedApDirectory.ts';
import { getApFeeCoverageReport, syncApFeeIntelligence } from '../db/apFeeIntelligence.ts';
import { getProviderStatus, runLiveWebGroundedQuery, type WebGroundingSource } from '../ai/provider.ts';
import { buildProjectExportZip } from '../services/projectExport.ts';
import {
  hybridSearch,
  ingestKnowledgeDocument,
  reindexAllChunks,
} from '../rag/hybridSearch.ts';
import {
  runComparisonAgent,
  runEligibilityAgent,
  runRecommendationAgent,
} from '../agents/specialized.ts';
import {
  runSupervisorPipeline,
  type ConversationContextState,
} from '../agents/supervisor.ts';
import {
  createSession,
  extractBearerToken,
  getAdminClaimStatus,
  hashPassword,
  optionalAuth,
  rateLimit,
  requireAdmin,
  requireAuth,
  revokeSession,
  validateSafeExternalUrl,
  verifyPassword,
  type AuthenticatedRequest,
} from '../security/auth.ts';

const uploadsDir = path.resolve(process.cwd(), 'data', 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

const ALLOWED_MIME = new Set([
  'text/plain',
  'text/markdown',
  'text/csv',
  'application/pdf',
  'application/json',
  'image/png',
  'image/jpeg',
]);

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadsDir),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase().replace(/[^a-z0-9.]/g, '') || '.bin';
      cb(null, `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${ext}`);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIME.has(file.mimetype) || /\.(txt|md|csv|pdf|json|png|jpg|jpeg)$/i.test(file.originalname)) {
      cb(null, true);
    } else {
      cb(new Error('Unsupported file type. Allowed: PDF, TXT, MD, CSV, JSON, PNG, JPG.'));
    }
  },
});

function safeUnlinkUpload(storedName: string): void {
  const safeBase = path.basename(storedName);
  const resolved = path.resolve(uploadsDir, safeBase);
  if (resolved.startsWith(uploadsDir + path.sep) && fs.existsSync(resolved)) {
    fs.unlinkSync(resolved);
  }
}

function extractTextFromUploadedFile(filePath: string, mimeType: string): string {
  try {
    const resolved = path.resolve(filePath);
    if (!resolved.startsWith(uploadsDir + path.sep)) return '';
    if (mimeType.startsWith('text/') || mimeType === 'application/json' || /\.(txt|md|csv|json)$/i.test(resolved)) {
      return fs.readFileSync(resolved, 'utf8').slice(0, 20000);
    }
    if (mimeType === 'application/pdf' || resolved.endsWith('.pdf')) {
      const raw = fs.readFileSync(resolved).toString('latin1');
      const matches = raw.match(/\(([^()]{4,200})\)/g) || [];
      const extracted = matches
        .map((m) => m.slice(1, -1).replace(/\\([()\\])/g, '$1'))
        .filter((s) => /[a-zA-Z0-9]{3,}/.test(s))
        .join(' ');
      return extracted.slice(0, 15000);
    }
  } catch {
    return '';
  }
  return '';
}

function computeProfileCompletion(profile: Record<string, unknown> | undefined): number {
  if (!profile) return 0;
  const fields = [
    profile.exam_code,
    profile.entrance_rank,
    profile.inter_percentage,
    profile.preferred_branch,
    profile.preferred_location,
    profile.annual_budget,
    profile.admission_year,
  ];
  const filled = fields.filter((f) => f !== null && f !== undefined && String(f).trim() !== '').length;
  return Math.round((filled / fields.length) * 100);
}

export function createApiRouter(): express.Router {
  const router = express.Router();

  // ---- Health & Models ----
  router.get('/health', async (_req: Request, res: Response) => {
    const provider = await getProviderStatus();
    const counts = {
      colleges: (db.prepare('SELECT COUNT(*) as c FROM colleges').get() as { c: number }).c,
      courses: (db.prepare('SELECT COUNT(*) as c FROM courses').get() as { c: number }).c,
      cutoffs: (db.prepare('SELECT COUNT(*) as c FROM historical_cutoffs').get() as { c: number }).c,
      knowledge_sources: (db.prepare('SELECT COUNT(*) as c FROM knowledge_sources').get() as { c: number }).c,
      indexed_chunks: (db.prepare('SELECT COUNT(*) as c FROM indexed_chunks').get() as { c: number }).c,
      scholarships: (db.prepare('SELECT COUNT(*) as c FROM scholarships').get() as { c: number }).c,
    };
    res.json({
      status: 'ok',
      database: 'sqlite3_wal_connected',
      provider: provider.activeProvider,
      text_generation_provider: provider.textGenerationProvider,
      reasoning_model: provider.reasoningModel,
      fast_model: provider.fastModel,
      live_web_search_supported: provider.liveWebSearchSupported,
      live_web_search_provider: provider.liveWebSearchProvider,
      counts,
      timestamp: new Date().toISOString(),
    });
  });

  router.get('/models', async (_req: Request, res: Response) => {
    const status = await getProviderStatus();
    res.json({
      active_provider: status.activeProvider,
      text_generation_provider: status.textGenerationProvider,
      reasoning_model: status.reasoningModel,
      fast_model: status.fastModel,
      available_models: status.availableModels,
      live_web_search_supported: status.liveWebSearchSupported,
      live_web_search_provider: status.liveWebSearchProvider,
      openrouter_configured: status.hasOpenRouterKey,
      gemini_configured: status.hasGeminiKey,
    });
  });

  // ---- Authentication & Admin Claim ----
  router.get('/auth/admin-status', (_req: Request, res: Response) => {
    res.json(getAdminClaimStatus());
  });

  router.post('/auth/register', rateLimit(20, 60_000), (req: Request, res: Response) => {
    const { email, password, full_name } = req.body as {
      email?: string;
      password?: string;
      full_name?: string;
    };
    const cleanEmail = (email || '').trim().toLowerCase();
    const cleanName = (full_name || '').trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      res.status(400).json({ error: 'Please provide a valid email address.' });
      return;
    }
    if (!password || password.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters long.' });
      return;
    }
    if (!cleanName || cleanName.length < 2) {
      res.status(400).json({ error: 'Please enter your full name.' });
      return;
    }

    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail);
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const passwordHash = hashPassword(password);
    let userId = 0;
    const tx = db.transaction(() => {
      const result = db
        .prepare("INSERT INTO users (email, full_name, password_hash, role) VALUES (?, ?, ?, 'student')")
        .run(cleanEmail, cleanName, passwordHash);
      userId = Number(result.lastInsertRowid);
      db.prepare('INSERT INTO student_profiles (user_id) VALUES (?)').run(userId);
      db.prepare('INSERT INTO application_settings (user_id) VALUES (?)').run(userId);
    });
    tx();
    ensureChecklistForUser(userId);

    const token = createSession(userId);
    logAudit(userId, 'register', 'user', String(userId));
    res.status(201).json({
      token,
      user: { id: userId, email: cleanEmail, full_name: cleanName, role: 'student' },
    });
  });

  router.post('/auth/login', rateLimit(30, 60_000), (req: Request, res: Response) => {
    const { email, password } = req.body as { email?: string; password?: string };
    const cleanEmail = (email || '').trim().toLowerCase();
    if (!cleanEmail || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const userRow = db
      .prepare('SELECT id, email, full_name, password_hash, role FROM users WHERE email = ?')
      .get(cleanEmail) as
      | { id: number; email: string; full_name: string; password_hash: string; role: 'student' | 'admin' }
      | undefined;

    // Allow env ADMIN_PASSCODE override for admin sign-in when configured
    const envPasscode = process.env.ADMIN_PASSCODE?.trim();
    if (envPasscode && password === envPasscode && (!userRow || userRow.role === 'admin')) {
      let adminUser = userRow;
      if (!adminUser) {
        const resInsert = db
          .prepare("INSERT INTO users (email, full_name, password_hash, role) VALUES (?, 'Portal Administrator', ?, 'admin')")
          .run(cleanEmail, hashPassword(envPasscode));
        const newId = Number(resInsert.lastInsertRowid);
        db.prepare('INSERT OR IGNORE INTO student_profiles (user_id) VALUES (?)').run(newId);
        db.prepare('INSERT OR IGNORE INTO application_settings (user_id) VALUES (?)').run(newId);
        ensureChecklistForUser(newId);
        adminUser = { id: newId, email: cleanEmail, full_name: 'Portal Administrator', password_hash: '', role: 'admin' };
      }
      const token = createSession(adminUser.id);
      logAudit(adminUser.id, 'admin_login_env', 'user', String(adminUser.id));
      res.json({
        token,
        user: { id: adminUser.id, email: adminUser.email, full_name: adminUser.full_name, role: 'admin' },
      });
      return;
    }

    if (!userRow || !verifyPassword(password, userRow.password_hash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const token = createSession(userRow.id);
    logAudit(userRow.id, 'login', 'user', String(userRow.id));
    res.json({
      token,
      user: {
        id: userRow.id,
        email: userRow.email,
        full_name: userRow.full_name,
        role: userRow.role,
      },
    });
  });

  // One-time atomic first-run admin setup when ADMIN_PASSCODE is unset and no admin exists yet
  router.post('/auth/claim-admin', rateLimit(10, 60_000), (req: Request, res: Response) => {
    const status = getAdminClaimStatus();
    if (!status.requiresSetup) {
      res.status(403).json({
        error: 'Administrator access is already configured. Please sign in with your administrator credentials.',
      });
      return;
    }
    const { email, password, full_name } = req.body as {
      email?: string;
      password?: string;
      full_name?: string;
    };
    const cleanEmail = (email || '').trim().toLowerCase();
    const cleanName = (full_name || 'Portal Administrator').trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      res.status(400).json({ error: 'Please enter a valid administrator email.' });
      return;
    }
    if (!password || password.length < 8) {
      res.status(400).json({ error: 'Administrator password must be at least 8 characters.' });
      return;
    }

    let adminId = 0;
    const tx = db.transaction(() => {
      const checkAgain = db.prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1").get();
      if (checkAgain) {
        throw new Error('ALREADY_CLAIMED');
      }
      const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail) as
        | { id: number }
        | undefined;
      const hash = hashPassword(password);
      if (existing) {
        db.prepare("UPDATE users SET role = 'admin', password_hash = ?, full_name = ?, updated_at = datetime('now') WHERE id = ?").run(
          hash,
          cleanName,
          existing.id
        );
        adminId = existing.id;
      } else {
        const ins = db
          .prepare("INSERT INTO users (email, full_name, password_hash, role) VALUES (?, ?, ?, 'admin')")
          .run(cleanEmail, cleanName, hash);
        adminId = Number(ins.lastInsertRowid);
        db.prepare('INSERT OR IGNORE INTO student_profiles (user_id) VALUES (?)').run(adminId);
        db.prepare('INSERT OR IGNORE INTO application_settings (user_id) VALUES (?)').run(adminId);
      }
    });

    try {
      tx();
    } catch (err) {
      if ((err as Error).message === 'ALREADY_CLAIMED') {
        res.status(403).json({ error: 'Administrator access has already been claimed.' });
        return;
      }
      throw err;
    }

    ensureChecklistForUser(adminId);
    const token = createSession(adminId);
    logAudit(adminId, 'claim_admin', 'user', String(adminId));
    res.status(201).json({
      token,
      user: { id: adminId, email: cleanEmail, full_name: cleanName, role: 'admin' },
    });
  });

  router.post('/auth/logout', (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (token) revokeSession(token);
    res.json({ ok: true });
  });

  router.get('/auth/me', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json({ user: req.user || null });
  });

  // ---- Student Profile ----
  router.get('/profile', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const userId = req.user!.id;
    let profile = db.prepare('SELECT * FROM student_profiles WHERE user_id = ?').get(userId) as
      | Record<string, unknown>
      | undefined;
    if (!profile) {
      db.prepare('INSERT INTO student_profiles (user_id) VALUES (?)').run(userId);
      profile = db.prepare('SELECT * FROM student_profiles WHERE user_id = ?').get(userId) as Record<string, unknown>;
    }
    res.json({
      ...profile,
      completed_steps: JSON.parse(String(profile.completed_steps_json || '["profile"]')),
      completion_pct: computeProfileCompletion(profile),
    });
  });

  router.put('/profile', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const userId = req.user!.id;
    const body = req.body as Record<string, unknown>;
    const existing = db.prepare('SELECT * FROM student_profiles WHERE user_id = ?').get(userId) as
      | Record<string, unknown>
      | undefined;

    const examCode = String(body.exam_code ?? existing?.exam_code ?? 'AP_EAPCET');
    const entranceRank =
      body.entrance_rank === '' || body.entrance_rank === null || body.entrance_rank === undefined
        ? null
        : Number(body.entrance_rank);
    const interPct =
      body.inter_percentage === '' || body.inter_percentage === null || body.inter_percentage === undefined
        ? null
        : Number(body.inter_percentage);
    const subjectsStream = String(body.subjects_stream ?? existing?.subjects_stream ?? 'MPC');
    const preferredBranch = String(body.preferred_branch ?? existing?.preferred_branch ?? 'CSE');
    const preferredLocation = String(body.preferred_location ?? existing?.preferred_location ?? '');
    const annualBudget =
      body.annual_budget === '' || body.annual_budget === null || body.annual_budget === undefined
        ? 150000
        : Number(body.annual_budget);
    const hostelRequired = body.hostel_required ? 1 : 0;
    const category = String(body.category ?? existing?.category ?? '');
    const admissionYear = String(body.admission_year ?? existing?.admission_year ?? '2026-27');
    const careerGoals = String(body.career_goals ?? existing?.career_goals ?? '');
    const completedSteps = Array.isArray(body.completed_steps)
      ? body.completed_steps
      : JSON.parse(String(existing?.completed_steps_json || '["profile"]'));

    if (interPct !== null && (Number.isNaN(interPct) || interPct < 0 || interPct > 100)) {
      res.status(400).json({ error: 'Intermediate / Class 12 percentage must be between 0 and 100.' });
      return;
    }
    if (entranceRank !== null && (Number.isNaN(entranceRank) || entranceRank < 1)) {
      res.status(400).json({ error: 'Entrance rank must be a positive number.' });
      return;
    }

    db.prepare(
      `INSERT INTO student_profiles
        (user_id, exam_code, entrance_rank, inter_percentage, subjects_stream, preferred_branch, preferred_location, annual_budget, hostel_required, category, admission_year, career_goals, completed_steps_json, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(user_id) DO UPDATE SET
        exam_code = excluded.exam_code,
        entrance_rank = excluded.entrance_rank,
        inter_percentage = excluded.inter_percentage,
        subjects_stream = excluded.subjects_stream,
        preferred_branch = excluded.preferred_branch,
        preferred_location = excluded.preferred_location,
        annual_budget = excluded.annual_budget,
        hostel_required = excluded.hostel_required,
        category = excluded.category,
        admission_year = excluded.admission_year,
        career_goals = excluded.career_goals,
        completed_steps_json = excluded.completed_steps_json,
        updated_at = datetime('now')`
    ).run(
      userId,
      examCode,
      entranceRank,
      interPct,
      subjectsStream,
      preferredBranch,
      preferredLocation,
      annualBudget,
      hostelRequired,
      category,
      admissionYear,
      careerGoals,
      JSON.stringify(completedSteps)
    );

    const updated = db.prepare('SELECT * FROM student_profiles WHERE user_id = ?').get(userId) as Record<
      string,
      unknown
    >;
    res.json({
      ...updated,
      completed_steps: completedSteps,
      completion_pct: computeProfileCompletion(updated),
      saved: true,
    });
  });

  // ---- Student Dashboard Summary (Real DB Records) ----
  router.get('/dashboard', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const userId = req.user?.id ?? null;
    const sessionKey = String(req.headers['x-session-key'] || '');
    const academicYear = String(req.query.year || '2026-27');

    const notices = db
      .prepare('SELECT * FROM admission_cycles WHERE academic_year = ? OR status != ? ORDER BY id ASC LIMIT 6')
      .all(academicYear, 'archived');

    if (!userId) {
      const guestConvs = sessionKey
        ? db
            .prepare('SELECT id, title, updated_at, academic_year FROM conversations WHERE user_id IS NULL AND session_key = ? ORDER BY updated_at DESC LIMIT 5')
            .all(sessionKey)
        : [];
      const suggested = runRecommendationAgent({ exam_code: 'AP_EAPCET', branch: 'CSE' }).recommendations.slice(0, 4);
      res.json({
        authenticated: false,
        profile: null,
        profile_completion_pct: 0,
        saved_colleges: [],
        pending_documents_count: DEFAULT_CHECKLIST_ITEMS.length,
        completed_documents_count: 0,
        recent_conversations: guestConvs,
        admission_notices: notices,
        suggested_colleges: suggested,
      });
      return;
    }

    ensureChecklistForUser(userId);
    const profile = db.prepare('SELECT * FROM student_profiles WHERE user_id = ?').get(userId) as
      | Record<string, unknown>
      | undefined;

    const savedColleges = db
      .prepare(
        `SELECT sc.college_id, sc.notes, sc.created_at, col.code, col.name, col.short_name, col.location, col.accreditation, fs.tuition_fee as annual_tuition_fee
         FROM saved_colleges sc
         JOIN colleges col ON col.id = sc.college_id
         LEFT JOIN fee_structures fs ON fs.college_id = col.id AND fs.academic_year = '2025-26'
         WHERE sc.user_id = ?
         ORDER BY sc.created_at DESC`
      )
      .all(userId);

    const docStats = db
      .prepare(
        `SELECT
          SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) as pending_count,
          SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) as completed_count
         FROM document_checklists WHERE user_id = ?`
      )
      .get(userId) as { pending_count: number; completed_count: number };

    const recentConvs = db
      .prepare(
        'SELECT id, title, updated_at, academic_year FROM conversations WHERE user_id = ? ORDER BY updated_at DESC LIMIT 5'
      )
      .all(userId);

    const suggested = runRecommendationAgent({
      exam_code: String(profile?.exam_code || 'AP_EAPCET'),
      rank: profile?.entrance_rank ? Number(profile.entrance_rank) : null,
      branch: String(profile?.preferred_branch || 'CSE'),
      location: String(profile?.preferred_location || ''),
      annual_budget: profile?.annual_budget ? Number(profile.annual_budget) : null,
      hostel_required: Boolean(profile?.hostel_required),
      category: String(profile?.category || 'OC'),
    }).recommendations.slice(0, 4);

    res.json({
      authenticated: true,
      profile: profile
        ? {
            ...profile,
            completed_steps: JSON.parse(String(profile.completed_steps_json || '["profile"]')),
          }
        : null,
      profile_completion_pct: computeProfileCompletion(profile),
      saved_colleges: savedColleges,
      pending_documents_count: docStats.pending_count || 0,
      completed_documents_count: docStats.completed_count || 0,
      recent_conversations: recentConvs,
      admission_notices: notices,
      suggested_colleges: suggested,
    });
  });

  // ---- Conversations & AI Chat (JSON + SSE Streaming) ----
  router.get('/conversations', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const userId = req.user?.id ?? null;
    const sessionKey = String(req.headers['x-session-key'] || '');
    const rows = userId
      ? db
          .prepare('SELECT id, title, language, academic_year, context_json, created_at, updated_at FROM conversations WHERE user_id = ? ORDER BY updated_at DESC')
          .all(userId)
      : sessionKey
      ? db
          .prepare('SELECT id, title, language, academic_year, context_json, created_at, updated_at FROM conversations WHERE user_id IS NULL AND session_key = ? ORDER BY updated_at DESC')
          .all(sessionKey)
      : [];
    res.json({ conversations: rows });
  });

  router.get('/conversations/:id', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const convId = Number(req.params.id);
    const userId = req.user?.id ?? null;
    const sessionKey = String(req.headers['x-session-key'] || '');

    const conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(convId) as
      | { id: number; user_id: number | null; session_key: string | null; title: string; context_json: string; language: string; academic_year: string }
      | undefined;

    if (!conv) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    if (conv.user_id !== null && conv.user_id !== userId) {
      res.status(403).json({ error: 'Access denied to this conversation.' });
      return;
    }
    if (conv.user_id === null && conv.session_key && conv.session_key !== sessionKey) {
      res.status(403).json({ error: 'Access denied to this conversation.' });
      return;
    }

    const messages = db
      .prepare('SELECT * FROM messages WHERE conversation_id = ? ORDER BY id ASC')
      .all(convId) as Array<Record<string, unknown>>;

    res.json({
      conversation: {
        ...conv,
        context: JSON.parse(conv.context_json || '{}'),
      },
      messages: messages.map((m) => ({
        id: m.id,
        role: m.role,
        content: m.content,
        citations: JSON.parse(String(m.citations_json || '[]')),
        agentEvents: JSON.parse(String(m.agent_events_json || '[]')),
        structuredData: JSON.parse(String(m.structured_data_json || '{}')),
        modelUsed: m.model_used,
        createdAt: m.created_at,
      })),
    });
  });

  router.delete('/conversations/:id', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const convId = Number(req.params.id);
    const userId = req.user?.id ?? null;
    const sessionKey = String(req.headers['x-session-key'] || '');

    const conv = db.prepare('SELECT id, user_id, session_key FROM conversations WHERE id = ?').get(convId) as
      | { id: number; user_id: number | null; session_key: string | null }
      | undefined;

    if (!conv) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    if ((conv.user_id !== null && conv.user_id !== userId) || (conv.user_id === null && conv.session_key !== sessionKey)) {
      res.status(403).json({ error: 'Not authorized to delete this conversation.' });
      return;
    }

    db.prepare('DELETE FROM conversations WHERE id = ?').run(convId);
    res.json({ deleted: true, id: convId });
  });

  // Helper to resolve or create a conversation
  function resolveConversation(req: AuthenticatedRequest, convIdInput?: number, titleSeed?: string, language = 'en', academicYear = '2026-27') {
    const userId = req.user?.id ?? null;
    const sessionKey = String(req.headers['x-session-key'] || 'guest-default');

    if (convIdInput) {
      const existing = db.prepare('SELECT * FROM conversations WHERE id = ?').get(convIdInput) as
        | { id: number; user_id: number | null; session_key: string | null; context_json: string }
        | undefined;
      if (
        existing &&
        ((existing.user_id !== null && existing.user_id === userId) ||
          (existing.user_id === null && existing.session_key === sessionKey))
      ) {
        return {
          id: existing.id,
          priorContext: JSON.parse(existing.context_json || '{}') as ConversationContextState,
        };
      }
    }

    const title = (titleSeed || 'New Admission Guidance').slice(0, 70);
    const resInsert = db
      .prepare(
        `INSERT INTO conversations (user_id, session_key, title, language, academic_year, context_json)
         VALUES (?, ?, ?, ?, ?, '{}')`
      )
      .run(userId, userId ? null : sessionKey, title, language, academicYear);
    return {
      id: Number(resInsert.lastInsertRowid),
      priorContext: {} as ConversationContextState,
    };
  }

  // Non-streaming POST /api/chat
  router.post('/chat', optionalAuth, rateLimit(30, 60_000), async (req: AuthenticatedRequest, res: Response) => {
    try {
      const {
        message,
        conversation_id,
        language,
        response_length,
        academic_year,
        attachment_summary,
        attachment_name,
        enable_web_search,
      } = req.body as {
        message?: string;
        conversation_id?: number;
        language?: string;
        response_length?: string;
        academic_year?: string;
        attachment_summary?: string;
        attachment_name?: string;
        enable_web_search?: boolean;
      };
      if (!message || !message.trim()) {
        res.status(400).json({ error: 'Message text is required.' });
        return;
      }

      const conv = resolveConversation(req, conversation_id, message.trim(), language || 'en', academic_year || '2026-27');
      const historyRows = db
        .prepare("SELECT role, content FROM messages WHERE conversation_id = ? AND role IN ('user', 'assistant') ORDER BY id ASC")
        .all(conv.id) as Array<{ role: 'user' | 'assistant'; content: string }>;

      db.prepare("INSERT INTO messages (conversation_id, role, content) VALUES (?, 'user', ?)").run(conv.id, message.trim());

      const pipelineStart = Date.now();
      const output = await runSupervisorPipeline({
        message: message.trim(),
        conversationId: conv.id,
        userId: req.user?.id ?? null,
        priorContext: conv.priorContext,
        history: historyRows,
        language,
        responseLength: response_length,
        attachmentSummary: attachment_summary,
        attachmentName: attachment_name,
        enableWebSearch: enable_web_search !== false,
      });

      const msgInsert = db
        .prepare(
          `INSERT INTO messages (conversation_id, role, content, citations_json, agent_events_json, structured_data_json, model_used)
           VALUES (?, 'assistant', ?, ?, ?, ?, ?)`
        )
        .run(
          conv.id,
          output.content,
          JSON.stringify(output.citations),
          JSON.stringify(output.agentEvents),
          JSON.stringify(output.structuredData),
          output.modelUsed
        );
      const assistantMsgId = Number(msgInsert.lastInsertRowid);

      const insertCit = db.prepare(
        `INSERT INTO source_citations (message_id, source_id, chunk_id, title, official_url, academic_year, verification_status, excerpt, relevance_score)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const c of output.citations) {
        insertCit.run(
          assistantMsgId,
          c.sourceId > 0 ? c.sourceId : null,
          c.chunkId > 0 ? c.chunkId : null,
          c.title,
          c.officialUrl,
          c.academicYear,
          c.verificationStatus,
          c.content.slice(0, 240),
          c.rrfScore
        );
      }

      db.prepare("UPDATE conversations SET context_json = ?, updated_at = datetime('now') WHERE id = ?").run(
        JSON.stringify(output.updatedContext),
        conv.id
      );

      res.json({
        conversation_id: conv.id,
        message_id: assistantMsgId,
        content: output.content,
        intent: output.intent,
        genui_blocks: output.genUiBlocks,
        quality_checks: output.qualityReport.checks,
        citations: output.citations,
        agent_events: output.agentEvents,
        context: output.updatedContext,
        follow_up_suggestions: output.followUpSuggestions,
        structured_data: output.structuredData,
        latency_ms: Date.now() - pipelineStart,
        model_used: output.modelUsed,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Chat processing error.' });
    }
  });

  // SSE Streaming POST /api/chat/stream
  router.post('/chat/stream', optionalAuth, rateLimit(30, 60_000), async (req: AuthenticatedRequest, res: Response) => {
    const {
      message,
      conversation_id,
      language,
      response_length,
      academic_year,
      attachment_summary,
      attachment_name,
      enable_web_search,
      student_context,
    } = req.body as {
      message?: string;
      conversation_id?: number;
      language?: string;
      response_length?: string;
      academic_year?: string;
      attachment_summary?: string;
      attachment_name?: string;
      enable_web_search?: boolean;
      student_context?: {
        stream?: string;
        exam_code?: string;
        rank?: number | null;
        category?: string;
        location?: string;
        annual_budget?: number | null;
      };
    };

    if (!message || !message.trim()) {
      res.status(400).json({ error: 'Message text is required.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const abortController = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    });

    const sendEvent = (event: string, data: unknown) => {
      if (res.writableEnded) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    try {
      const conv = resolveConversation(req, conversation_id, message.trim(), language || 'en', academic_year || '2026-27');
      const historyRows = db
        .prepare("SELECT role, content FROM messages WHERE conversation_id = ? AND role IN ('user', 'assistant') ORDER BY id ASC")
        .all(conv.id) as Array<{ role: 'user' | 'assistant'; content: string }>;

      db.prepare("INSERT INTO messages (conversation_id, role, content) VALUES (?, 'user', ?)").run(conv.id, message.trim());
      sendEvent('meta', { conversation_id: conv.id });

      const mergedPriorContext = {
        ...conv.priorContext,
        ...(student_context?.stream ? { stream: student_context.stream } : {}),
        ...(student_context?.exam_code ? { exam_code: student_context.exam_code } : {}),
        ...(typeof student_context?.rank === 'number' && student_context.rank > 0 ? { rank: student_context.rank } : {}),
        ...(student_context?.category ? { category: student_context.category } : {}),
        ...(student_context?.location ? { location: student_context.location } : {}),
        ...(typeof student_context?.annual_budget === 'number' && student_context.annual_budget > 0
          ? { annual_budget: student_context.annual_budget }
          : {}),
      };

      const pipelineStart = Date.now();
      const output = await runSupervisorPipeline({
        message: message.trim(),
        conversationId: conv.id,
        userId: req.user?.id ?? null,
        priorContext: mergedPriorContext,
        history: historyRows,
        language,
        responseLength: response_length,
        attachmentSummary: attachment_summary,
        attachmentName: attachment_name,
        enableWebSearch: enable_web_search !== false,
        onEvent: (type, payload) => sendEvent(type, payload),
        signal: abortController.signal,
      });

      const msgInsert = db
        .prepare(
          `INSERT INTO messages (conversation_id, role, content, citations_json, agent_events_json, structured_data_json, model_used)
           VALUES (?, 'assistant', ?, ?, ?, ?, ?)`
        )
        .run(
          conv.id,
          output.content,
          JSON.stringify(output.citations),
          JSON.stringify(output.agentEvents),
          JSON.stringify(output.structuredData),
          output.modelUsed
        );
      const assistantMsgId = Number(msgInsert.lastInsertRowid);

      const insertCit = db.prepare(
        `INSERT INTO source_citations (message_id, source_id, chunk_id, title, official_url, academic_year, verification_status, excerpt, relevance_score)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const c of output.citations) {
        insertCit.run(
          assistantMsgId,
          c.sourceId > 0 ? c.sourceId : null,
          c.chunkId > 0 ? c.chunkId : null,
          c.title,
          c.officialUrl,
          c.academicYear,
          c.verificationStatus,
          c.content.slice(0, 240),
          c.rrfScore
        );
      }

      db.prepare("UPDATE conversations SET context_json = ?, updated_at = datetime('now') WHERE id = ?").run(
        JSON.stringify(output.updatedContext),
        conv.id
      );

      // Extract interactive college cards ONLY when query intent is college_admissions
      const widgetMap = new Map<string, Record<string, unknown>>();
      if (output.intent === 'college_admissions') {
        const sd = output.structuredData as {
          recommendations?: Array<Record<string, unknown>>;
          eligibility?: { college_evaluations?: Array<Record<string, unknown>> };
          comparison?: Array<Record<string, unknown>>;
        };

        if (Array.isArray(sd.recommendations)) {
          for (const r of sd.recommendations.slice(0, 4)) {
            const code = String(r.code || '');
            if (code && !widgetMap.has(code)) {
              widgetMap.set(code, {
                id: r.college_id,
                code,
                name: r.name,
                short_name: r.short_name,
                stream: r.stream || 'Engineering',
                location: r.location,
                accreditation: r.accreditation,
                annual_tuition_fee: r.annual_tuition_fee ?? null,
                hostel_fee_annual: r.hostel_fee_annual ?? null,
                closing_rank: r.historical_closing_rank ?? null,
                branch: r.branch || '',
                tier: r.tier || '',
                official_url: r.official_url || '',
              });
            }
          }
        }
        if (widgetMap.size < 4 && Array.isArray(sd.eligibility?.college_evaluations)) {
          for (const e of sd.eligibility!.college_evaluations.slice(0, 4)) {
            const code = String(e.college_code || '');
            if (code && !widgetMap.has(code)) {
              widgetMap.set(code, {
                id: e.college_id,
                code,
                name: e.college_name,
                short_name: e.short_name,
                stream: e.stream || 'Engineering',
                location: e.location,
                accreditation: e.accreditation,
                annual_tuition_fee: e.annual_tuition_fee ?? null,
                hostel_fee_annual: e.hostel_fee_annual ?? null,
                closing_rank: e.historical_closing_rank ?? null,
                branch: e.branch || '',
                tier: String(e.assessment || '').startsWith('Historically Safer')
                  ? 'Historically Safer'
                  : String(e.assessment || '').startsWith('Target')
                    ? 'Target'
                    : 'Aspirational',
                official_url: e.official_url || '',
              });
            }
          }
        }
        if (widgetMap.size === 0) {
          const lowerMsg = message.trim().toLowerCase();
          const allCols = db
            .prepare(
              `SELECT col.id, col.code, col.name, col.short_name, col.stream, col.location, col.accreditation,
                      col.hostel_fee_annual, col.official_url,
                      (SELECT MIN(fs.tuition_fee) FROM fee_structures fs WHERE fs.college_id = col.id) as annual_tuition_fee,
                      (SELECT MIN(hc.closing_rank) FROM historical_cutoffs hc WHERE hc.college_id = col.id AND hc.category = 'OC') as closing_rank
               FROM colleges col`
            )
            .all() as Array<Record<string, unknown>>;
          for (const c of allCols) {
            if (widgetMap.size >= 3) break;
            const code = String(c.code || '');
            const shortName = String(c.short_name || '').toLowerCase();
            const fullName = String(c.name || '').toLowerCase();
            const codeRe = code.length >= 3 ? new RegExp(`\\b${code.toLowerCase()}\\b`, 'i') : null;
            if ((codeRe && codeRe.test(lowerMsg)) || (shortName.length >= 4 && lowerMsg.includes(shortName)) || lowerMsg.includes(fullName)) {
              widgetMap.set(code, {
                id: c.id,
                code,
                name: c.name,
                short_name: c.short_name,
                stream: c.stream,
                location: c.location,
                accreditation: c.accreditation,
                annual_tuition_fee: c.annual_tuition_fee ?? null,
                hostel_fee_annual: c.hostel_fee_annual ?? null,
                closing_rank: c.closing_rank ?? null,
                official_url: c.official_url || '',
              });
            }
          }
        }
      }

      const widgetColleges = Array.from(widgetMap.values());
      const latencyMs = Date.now() - pipelineStart;

      sendEvent('done', {
        conversation_id: conv.id,
        message_id: assistantMsgId,
        content: output.content,
        intent: output.intent,
        genui_blocks: output.genUiBlocks,
        quality_checks: output.qualityReport.checks,
        citations: output.citations,
        agent_events: output.agentEvents,
        context: output.updatedContext,
        follow_up_suggestions: output.followUpSuggestions,
        structured_data: output.structuredData,
        widget_colleges: widgetColleges,
        latency_ms: latencyMs,
        model_used: output.modelUsed,
      });
      res.end();
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        res.end();
        return;
      }
      sendEvent('error', { message: err instanceof Error ? err.message : 'Streaming failed.' });
      res.end();
    }
  });

  // ---- Real-Time Official Admission Updates (Live Google Search Grounded) ----
  let liveUpdatesCache: {
    fetched_at: string;
    model_used: string;
    summary_markdown: string;
    sources: WebGroundingSource[];
  } | null = null;
  let liveUpdatesFetchedMs = 0;

  async function fetchFreshLiveUpdates() {
    const today = new Date().toISOString().slice(0, 10);
    const result = await runLiveWebGroundedQuery({
      systemInstruction: `You are an official Indian Higher Education & Andhra Pradesh Admissions Bulletin Tracker. Today's date is ${today}. Use live Google Search to report ONLY real, verifiable recent updates and schedules for major Indian & AP entrance exams and counselling portals. Present clean concise bullet points grouped by exam with exact dates/statuses and clickable official portal links. Never invent unverified dates.`,
      prompt: `Search the live web for the latest official updates, schedules, and portal notifications for:
1. AP EAPCET (APSCHE Engineering, Agriculture & Pharmacy counselling)
2. NEET UG / Dr. NTR University of Health Sciences (AP MBBS, BDS, Nursing admissions)
3. AP OAMDC (AP Degree Admissions: BA, B.Sc, B.Com, BBA, BCA)
4. AP LAWCET & CLAT (Law admissions)
5. JEE Main & JoSAA (NITs, IIITs, IITs)
Provide a concise bulleted bulletin (5 bullets, 1–2 sentences each) with official links and dates as of ${today}.`,
    });
    liveUpdatesCache = {
      fetched_at: result.fetchedAt,
      model_used: result.modelUsed,
      summary_markdown: result.text,
      sources: result.webSources,
    };
    liveUpdatesFetchedMs = Date.now();
    return liveUpdatesCache;
  }

  router.get('/live-updates', rateLimit(20, 60_000), async (_req: Request, res: Response) => {
    try {
      const cacheFresh = liveUpdatesCache && Date.now() - liveUpdatesFetchedMs < 30 * 60 * 1000;
      const data = cacheFresh ? liveUpdatesCache : await fetchFreshLiveUpdates();
      res.json(data);
    } catch (err) {
      res.status(503).json({
        error: err instanceof Error ? err.message : 'Unable to fetch live official updates right now.',
      });
    }
  });

  router.post('/live-updates/refresh', rateLimit(6, 60_000), async (_req: Request, res: Response) => {
    try {
      const data = await fetchFreshLiveUpdates();
      res.json(data);
    } catch (err) {
      res.status(503).json({
        error: err instanceof Error ? err.message : 'Unable to refresh live updates right now.',
      });
    }
  });

  // ---- Real-Time Live Lookup for ANY College (Anywhere in AP, India, or Worldwide) ----
  router.post('/colleges/live-lookup', rateLimit(15, 60_000), async (req: Request, res: Response) => {
    try {
      const { query } = req.body as { query?: string };
      const clean = (query || '').trim();
      if (!clean || clean.length < 2) {
        res.status(400).json({ error: 'Please enter a college name or URL to look up.' });
        return;
      }

      const hasUrl = /https?:\/\/[^\s]+/i.test(clean);
      const result = await runLiveWebGroundedQuery({
        enableUrlContext: hasUrl,
        systemInstruction: `You are ResearchPilot AI's Real-Time Official Institution Verifier. Use live Google Search to look up accurate, real-world information about the requested college or university (anywhere in Andhra Pradesh, India, or worldwide).
Structure your Markdown response cleanly with:
1. **Official Institution Overview & Direct Portal Link** (exact clickable official website URL, location, affiliation/approvals such as NMC/AICTE/UGC/NAAC/PCI/BCI/DCI)
2. **Courses & Reference Fee Structure** (major programs, typical tuition & hostel fee ranges, entrance exam required)
3. **Step-by-Step Guide to Check the Official Portal** (numbered steps to check admissions, fees, seat matrix, and notifications on their website)
4. **Campus Life & Academics** (fests/culturals, sports, NCC/NSS, academic environment)
Never fabricate URLs or unverified numbers; clearly note when an institution does not publish a figure publicly.`,
        prompt: `Provide a real-time verified admission and official portal profile for: "${clean}"`,
      });

      res.json({
        query: clean,
        report_markdown: result.text,
        sources: result.webSources,
        model_used: result.modelUsed,
        fetched_at: result.fetchedAt,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Live college lookup failed.',
      });
    }
  });

  // ---- Official AP Stream Directories & Live Counts ----
  router.get('/directories', (req: Request, res: Response) => {
    const stateParam = String(req.query.state || '').trim();
    const filterByState = stateParam && stateParam.toLowerCase() !== 'all';

    const countRows = (
      filterByState
        ? db
            .prepare('SELECT stream, COUNT(*) as count FROM colleges WHERE LOWER(state) = LOWER(?) GROUP BY stream')
            .all(stateParam)
        : db.prepare('SELECT stream, COUNT(*) as count FROM colleges GROUP BY stream').all()
    ) as Array<{ stream: string; count: number }>;

    const streamCounts: Record<string, number> = {};
    let totalIndexed = 0;
    for (const r of countRows) {
      const key = r.stream || 'Engineering';
      streamCounts[key] = r.count;
      totalIndexed += r.count;
    }

    const autonomousCount = (
      filterByState
        ? db
            .prepare(
              "SELECT COUNT(*) as c FROM colleges WHERE LOWER(state) = LOWER(?) AND (LOWER(accreditation) LIKE '%autonomous%' OR LOWER(institution_type) LIKE '%autonomous%')"
            )
            .get(stateParam)
        : db
            .prepare(
              "SELECT COUNT(*) as c FROM colleges WHERE LOWER(accreditation) LIKE '%autonomous%' OR LOWER(institution_type) LIKE '%autonomous%'"
            )
            .get()
    ) as { c: number };

    const directories = OFFICIAL_AP_DIRECTORIES.map((dir) => ({
      ...dir,
      indexed_count:
        dir.stream === 'Autonomous Colleges'
          ? autonomousCount.c
          : dir.stream === 'All Higher Education Institutions' || dir.stream === 'State Counselling'
          ? totalIndexed
          : streamCounts[dir.stream] ?? 0,
    }));

    res.json({
      state: filterByState ? stateParam : 'all',
      total_indexed: totalIndexed,
      stream_counts: streamCounts,
      directories,
    });
  });

  // ---- Colleges Explorer & Detail & Comparison ----
  router.get('/colleges', (req: Request, res: Response) => {
    const q = String(req.query.q || '').trim().toLowerCase();
    const stream = String(req.query.stream || '').trim().toLowerCase();
    const stateFilter = String(req.query.state || '').trim().toLowerCase();
    const letter = String(req.query.letter || '').trim().toUpperCase();
    const location = String(req.query.location || '').trim().toLowerCase();
    const course = String(req.query.course || '').trim().toUpperCase();
    const exam = String(req.query.exam || '').trim().toUpperCase();
    const accreditation = String(req.query.accreditation || '').trim().toLowerCase();
    const maxFee = req.query.maxFee ? Number(req.query.maxFee) : null;
    const category = String(req.query.category || 'OC').trim().toUpperCase();
    const sort = String(req.query.sort || 'name_asc');

    const rows = db
      .prepare(
        `SELECT col.*,
                COALESCE(fs.tuition_fee, (SELECT MIN(cc2.annual_tuition_fee) FROM college_courses cc2 WHERE cc2.college_id = col.id)) as annual_tuition_fee,
                COALESCE(fs.hostel_fee, col.hostel_fee_annual) as hostel_fee,
                COALESCE(fs.hostel_fee_min, col.hostel_fee_min) as hostel_fee_min,
                COALESCE(fs.hostel_fee_max, col.hostel_fee_max) as hostel_fee_max,
                COALESCE(fs.bus_fee, col.bus_fee_annual) as bus_fee_annual,
                COALESCE(fs.bus_fee_min, col.bus_fee_min) as bus_fee_min,
                COALESCE(fs.bus_fee_max, col.bus_fee_max) as bus_fee_max,
                fs.exam_fee, fs.misc_fee,
                COALESCE(fs.quota, col.fee_quota) as fee_quota,
                COALESCE(fs.go_number, col.fee_go_number) as fee_go_number,
                COALESCE(fs.official_source_url, col.fee_source_url) as fee_source_url,
                COALESCE(fs.verification_date, col.fee_verified_date) as fee_verified_date,
                fs.fee_notes,
                fs.source_title as fee_source
         FROM colleges col
         LEFT JOIN fee_structures fs ON fs.college_id = col.id AND fs.academic_year = '2025-26'`
      )
      .all() as Array<Record<string, unknown>>;

    // Compute live stream counts for the active state scope
    const streamCounts: Record<string, number> = {};
    for (const r of rows) {
      if (stateFilter && stateFilter !== 'all' && String(r.state || '').toLowerCase() !== stateFilter) {
        continue;
      }
      const s = String(r.stream || 'Engineering');
      streamCounts[s] = (streamCounts[s] || 0) + 1;
    }

    const enriched = rows
      .filter((col) => {
        if (stateFilter && stateFilter !== 'all') {
          if (String(col.state || '').toLowerCase() !== stateFilter) return false;
        }
        if (stream && stream !== 'all') {
          const colStream = String(col.stream || '').toLowerCase();
          if (colStream !== stream && !colStream.includes(stream)) return false;
        }
        if (letter && /^[A-Z]$/.test(letter)) {
          if (!String(col.name || '').trim().toUpperCase().startsWith(letter)) return false;
        }
        if (q) {
          const hay = `${col.code} ${col.name} ${col.short_name} ${col.stream} ${col.location} ${col.district} ${col.state}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        if (location) {
          const locHay = `${col.location} ${col.district} ${col.state}`.toLowerCase();
          if (!locHay.includes(location)) return false;
        }
        if (exam && !String(col.exam_codes || '').toUpperCase().includes(exam)) return false;
        if (accreditation && !String(col.accreditation || '').toLowerCase().includes(accreditation)) return false;
        if (maxFee && typeof col.annual_tuition_fee === 'number' && col.annual_tuition_fee > maxFee) return false;
        return true;
      })
      .map((col) => {
        const courses = db
          .prepare(
            `SELECT crs.code, crs.short_name, crs.duration_years, cc.intake, cc.annual_tuition_fee
             FROM college_courses cc
             JOIN courses crs ON crs.id = cc.course_id
             WHERE cc.college_id = ?`
          )
          .all(col.id) as Array<{ code: string; short_name: string; duration_years: number; intake: number; annual_tuition_fee: number }>;

        // Pick requested course, else CSE if offered, else the college's primary offered course (e.g., MBBS, BDS, BSC_NURSING, BPT, BALLB, BPHARM, BBA)
        const targetBranch =
          course || (courses.some((c) => c.code === 'CSE') ? 'CSE' : courses[0]?.code || 'CSE');

        const cutoff = db
          .prepare(
            `SELECT hc.closing_rank, hc.opening_rank, hc.academic_year, hc.round, hc.category, hc.exam_code
             FROM historical_cutoffs hc
             JOIN courses crs ON crs.id = hc.course_id AND crs.code = ?
             WHERE hc.college_id = ? AND hc.category = ? AND hc.academic_year = '2024-25'
             LIMIT 1`
          )
          .get(targetBranch, col.id, category) as
          | {
              closing_rank: number;
              opening_rank: number;
              academic_year: string;
              round: string;
              category: string;
              exam_code: string;
            }
          | undefined;

        let campusLife: Record<string, string> = {};
        let portalCheckSteps: string[] = [];
        try {
          campusLife = JSON.parse(String(col.campus_life_json || '{}'));
        } catch {
          campusLife = {};
        }
        try {
          portalCheckSteps = JSON.parse(String(col.portal_check_steps_json || '[]'));
        } catch {
          portalCheckSteps = [];
        }

        return {
          ...col,
          stream: String(col.stream || 'Engineering'),
          courses,
          campus_life: campusLife,
          portal_check_steps: portalCheckSteps,
          cutoff_branch: targetBranch,
          closing_rank: cutoff?.closing_rank ?? null,
          cutoff_year: cutoff?.academic_year ?? '2024-25',
          cutoff_round: cutoff?.round ?? 'Final Phase',
          cutoff_category: category,
        } as Record<string, unknown>;
      })
      .filter((col) => {
        if (course) {
          const hasCourse = (col.courses as Array<{ code: string }>).some((c) => c.code === course);
          if (!hasCourse) return false;
        }
        return true;
      });

    enriched.sort((a, b) => {
      if (sort === 'fee_asc') return Number(a.annual_tuition_fee ?? 9999999) - Number(b.annual_tuition_fee ?? 9999999);
      if (sort === 'fee_desc') return Number(b.annual_tuition_fee ?? 0) - Number(a.annual_tuition_fee ?? 0);
      if (sort === 'cutoff_asc') return Number(a.closing_rank ?? 9999999) - Number(b.closing_rank ?? 9999999);
      // Default: strict alphabetical order A-Z by institution name
      return String(a.name).localeCompare(String(b.name), 'en', { sensitivity: 'base' });
    });

    res.json({ total: enriched.length, stream_counts: streamCounts, colleges: enriched });
  });

  router.get('/colleges/:id', (req: Request, res: Response) => {
    const idOrCode = req.params.id;
    const col = (
      /^\d+$/.test(idOrCode)
        ? db.prepare('SELECT * FROM colleges WHERE id = ?').get(Number(idOrCode))
        : db.prepare('SELECT * FROM colleges WHERE code = ?').get(idOrCode.toUpperCase())
    ) as Record<string, unknown> | undefined;

    if (!col) {
      res.status(404).json({ error: 'College not found.' });
      return;
    }

    let campusLife: Record<string, string> = {};
    let portalCheckSteps: string[] = [];
    try {
      campusLife = JSON.parse(String(col.campus_life_json || '{}'));
    } catch {
      campusLife = {};
    }
    try {
      portalCheckSteps = JSON.parse(String(col.portal_check_steps_json || '[]'));
    } catch {
      portalCheckSteps = [];
    }

    const courses = db
      .prepare(
        `SELECT crs.code, crs.name, crs.short_name, crs.duration_years, cc.intake, cc.annual_tuition_fee
         FROM college_courses cc
         JOIN courses crs ON crs.id = cc.course_id
         WHERE cc.college_id = ?`
      )
      .all(col.id);

    const cutoffs = db
      .prepare(
        `SELECT hc.*, crs.code as course_code, crs.short_name as course_name
         FROM historical_cutoffs hc
         JOIN courses crs ON crs.id = hc.course_id
         WHERE hc.college_id = ?
         ORDER BY hc.academic_year DESC, crs.code ASC, hc.closing_rank ASC`
      )
      .all(col.id);

    const feeStructure = db
      .prepare('SELECT * FROM fee_structures WHERE college_id = ? ORDER BY academic_year DESC LIMIT 1')
      .get(col.id);

    const feeHistory = db
      .prepare('SELECT * FROM fee_history WHERE college_id = ? ORDER BY academic_year DESC, quota ASC')
      .all(col.id);

    const seatMatrix = db
      .prepare('SELECT * FROM seat_matrices WHERE college_id = ? ORDER BY course_code ASC')
      .all(col.id);

    const approvals = db
      .prepare('SELECT * FROM institution_approvals WHERE college_id = ? ORDER BY regulatory_body ASC')
      .all(col.id);

    res.json({
      college: {
        ...col,
        stream: String(col.stream || 'Engineering'),
        campus_life: campusLife,
        portal_check_steps: portalCheckSteps,
      },
      courses,
      cutoffs,
      fee_structure: feeStructure,
      fee_history: feeHistory,
      seat_matrix: seatMatrix,
      approvals,
    });
  });

  // Public read-only AP Higher Education Fee Coverage & Data-Quality Report
  router.get('/fees/coverage', (_req: Request, res: Response) => {
    res.json(getApFeeCoverageReport());
  });

  router.post('/colleges/compare', (req: Request, res: Response) => {
    const { college_codes, branch, exam_code, category } = req.body as {
      college_codes?: string[];
      branch?: string;
      exam_code?: string;
      category?: string;
    };
    if (!Array.isArray(college_codes) || college_codes.length < 1) {
      res.status(400).json({ error: 'Provide at least 1 college code to compare (up to 4).' });
      return;
    }
    const result = runComparisonAgent(
      college_codes.slice(0, 4),
      branch || 'CSE',
      exam_code || 'AP_EAPCET',
      category || 'OC'
    );
    res.json(result);
  });

  // ---- Saved Colleges ----
  router.get('/saved-colleges', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const rows = db
      .prepare(
        `SELECT sc.id, sc.college_id, sc.notes, sc.priority, sc.created_at,
                col.code, col.name, col.short_name, col.location, col.district, col.state,
                col.accreditation, col.official_url, col.verification_status,
                col.bus_available,
                fs.tuition_fee as annual_tuition_fee, fs.hostel_fee,
                COALESCE(fs.bus_fee, col.bus_fee_annual) as bus_fee_annual,
                COALESCE(fs.go_number, col.fee_go_number) as fee_go_number
         FROM saved_colleges sc
         JOIN colleges col ON col.id = sc.college_id
         LEFT JOIN fee_structures fs ON fs.college_id = col.id AND fs.academic_year = '2025-26'
         WHERE sc.user_id = ?
         ORDER BY sc.created_at DESC`
      )
      .all(req.user!.id);
    res.json({ saved_colleges: rows });
  });

  router.post('/saved-colleges', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const { college_id, notes } = req.body as { college_id?: number; notes?: string };
    if (!college_id) {
      res.status(400).json({ error: 'college_id is required.' });
      return;
    }
    db.prepare(
      `INSERT INTO saved_colleges (user_id, college_id, notes)
       VALUES (?, ?, ?)
       ON CONFLICT(user_id, college_id) DO UPDATE SET notes = excluded.notes`
    ).run(req.user!.id, Number(college_id), notes || '');
    res.status(201).json({ saved: true, college_id: Number(college_id) });
  });

  router.delete('/saved-colleges/:collegeId', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    db.prepare('DELETE FROM saved_colleges WHERE user_id = ? AND college_id = ?').run(
      req.user!.id,
      Number(req.params.collegeId)
    );
    res.json({ removed: true });
  });

  // ---- Courses, Eligibility, Recommendations, Scholarships, Cycles ----
  router.get('/courses', (req: Request, res: Response) => {
    const streamFilter = String(req.query.stream || '').trim().toLowerCase();
    const rows = db.prepare('SELECT * FROM courses ORDER BY id ASC').all() as Array<Record<string, unknown>>;
    const mapped = rows
      .map((c) => ({
        id: c.id,
        code: c.code,
        name: c.name,
        short_name: c.short_name,
        stream: String(c.stream || 'Engineering'),
        degree: c.degree,
        duration_years: c.duration_years,
        description: c.description,
        required_skills: JSON.parse(String(c.required_skills_json)),
        difficulty_notes: c.difficulty_notes,
        career_paths: JSON.parse(String(c.career_paths_json)),
        higher_ed: JSON.parse(String(c.higher_ed_json)),
        industry_apps: JSON.parse(String(c.industry_apps_json)),
        roadmap: JSON.parse(String(c.roadmap_json)),
      }))
      .filter((c) => !streamFilter || streamFilter === 'all' || c.stream.toLowerCase().includes(streamFilter));
    res.json({ courses: mapped });
  });

  router.post('/eligibility/check', (req: Request, res: Response) => {
    const result = runEligibilityAgent(req.body || {});
    res.json(result);
  });

  router.post('/recommendations', (req: Request, res: Response) => {
    const result = runRecommendationAgent(req.body || {});
    res.json(result);
  });

  router.get('/scholarships', (req: Request, res: Response) => {
    const scope = String(req.query.scope || '').toLowerCase();
    const maxIncome = req.query.income ? Number(req.query.income) : null;
    const rows = db.prepare('SELECT * FROM scholarships ORDER BY id ASC').all() as Array<Record<string, unknown>>;
    const filtered = rows.filter((s) => {
      if (scope && !String(s.scope).toLowerCase().includes(scope)) return false;
      if (maxIncome && typeof s.annual_income_limit === 'number' && maxIncome > s.annual_income_limit) return false;
      return true;
    });
    res.json({ scholarships: filtered });
  });

  router.get('/admission-cycles', (req: Request, res: Response) => {
    const year = String(req.query.year || '');
    const rows = year
      ? db.prepare('SELECT * FROM admission_cycles WHERE academic_year = ? ORDER BY id ASC').all(year)
      : db.prepare('SELECT * FROM admission_cycles ORDER BY academic_year DESC, id ASC').all();
    res.json({ cycles: rows });
  });

  // ---- Document Center ----
  router.get('/documents/checklist', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    if (!req.user) {
      res.json({
        authenticated: false,
        checklist: DEFAULT_CHECKLIST_ITEMS.map((item) => ({ ...item, status: 'pending', notes: '' })),
        uploads: [],
      });
      return;
    }
    ensureChecklistForUser(req.user.id);
    const checklist = db
      .prepare('SELECT * FROM document_checklists WHERE user_id = ? ORDER BY category_group ASC, id ASC')
      .all(req.user.id);
    const uploads = db
      .prepare('SELECT id, checklist_item_key, original_name, mime_type, size_bytes, extracted_summary, created_at FROM uploaded_documents WHERE user_id = ? ORDER BY created_at DESC')
      .all(req.user.id);
    res.json({ authenticated: true, checklist, uploads });
  });

  router.patch('/documents/checklist/:itemKey', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const { status, notes } = req.body as { status?: 'pending' | 'completed'; notes?: string };
    ensureChecklistForUser(req.user!.id);
    if (status && status !== 'pending' && status !== 'completed') {
      res.status(400).json({ error: 'Invalid status value.' });
      return;
    }
    db.prepare(
      `UPDATE document_checklists
       SET status = COALESCE(?, status), notes = COALESCE(?, notes), updated_at = datetime('now')
       WHERE user_id = ? AND item_key = ?`
    ).run(status ?? null, notes ?? null, req.user!.id, req.params.itemKey);
    res.json({ updated: true });
  });

  router.post('/documents/upload', optionalAuth, upload.single('file'), (req: AuthenticatedRequest, res: Response) => {
    if (!req.file) {
      res.status(400).json({ error: 'Please select a file to upload (PDF, TXT, MD, CSV, PNG, JPG; max 5MB).' });
      return;
    }
    const extractedText = extractTextFromUploadedFile(req.file.path, req.file.mimetype);
    const summary = extractedText
      ? extractedText.slice(0, 1200)
      : `Uploaded file: ${req.file.originalname} (${Math.round(req.file.size / 1024)} KB)`;

    if (!req.user) {
      // Guest chat brochure upload: extract text summary and remove temporary file immediately
      safeUnlinkUpload(req.file.filename);
      res.status(201).json({
        temporary: true,
        original_name: req.file.originalname,
        extracted_summary: summary,
      });
      return;
    }

    const checklistKey = req.body.checklist_item_key ? String(req.body.checklist_item_key) : null;
    const ins = db
      .prepare(
        `INSERT INTO uploaded_documents (user_id, checklist_item_key, original_name, stored_name, mime_type, size_bytes, extracted_summary)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        req.user.id,
        checklistKey,
        req.file.originalname,
        req.file.filename,
        req.file.mimetype,
        req.file.size,
        summary
      );
    if (checklistKey) {
      db.prepare(
        "UPDATE document_checklists SET status = 'completed', updated_at = datetime('now') WHERE user_id = ? AND item_key = ?"
      ).run(req.user.id, checklistKey);
    }

    res.status(201).json({
      id: Number(ins.lastInsertRowid),
      original_name: req.file.originalname,
      size_bytes: req.file.size,
      checklist_item_key: checklistKey,
      extracted_summary: summary,
    });
  });

  router.delete('/documents/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const doc = db
      .prepare('SELECT id, stored_name FROM uploaded_documents WHERE id = ? AND user_id = ?')
      .get(Number(req.params.id), req.user!.id) as { id: number; stored_name: string } | undefined;
    if (!doc) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }
    safeUnlinkUpload(doc.stored_name);
    db.prepare('DELETE FROM uploaded_documents WHERE id = ? AND user_id = ?').run(doc.id, req.user!.id);
    res.json({ deleted: true });
  });

  // ---- Knowledge Center & RAG Ingestion ----
  router.get('/knowledge/sources', (_req: Request, res: Response) => {
    const sources = db
      .prepare('SELECT * FROM knowledge_sources ORDER BY retrieved_at DESC, id DESC')
      .all();
    const totalChunks = (db.prepare('SELECT COUNT(*) as c FROM indexed_chunks').get() as { c: number }).c;
    const collegeCount = (db.prepare('SELECT COUNT(*) as c FROM colleges').get() as { c: number }).c;
    const cutoffCount = (db.prepare('SELECT COUNT(*) as c FROM historical_cutoffs').get() as { c: number }).c;
    res.json({
      sources,
      stats: {
        total_sources: sources.length,
        total_chunks: totalChunks,
        total_colleges: collegeCount,
        total_cutoffs: cutoffCount,
      },
    });
  });

  router.post('/knowledge/search', (req: Request, res: Response) => {
    const { query, top_k, academic_year } = req.body as {
      query?: string;
      top_k?: number;
      academic_year?: string;
    };
    if (!query || !query.trim()) {
      res.status(400).json({ error: 'Search query is required.' });
      return;
    }
    const results = hybridSearch(query.trim(), {
      topK: Math.min(10, Number(top_k) || 5),
      academicYear: academic_year || undefined,
    });
    res.json({ query: query.trim(), results });
  });

  router.post(
    '/knowledge/ingest',
    requireAdmin,
    upload.single('file'),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const title = String(req.body.title || req.file?.originalname || '').trim();
        const officialUrl = String(req.body.official_url || '').trim();
        const academicYear = String(req.body.academic_year || '2025-26').trim();
        const sourceType = String(req.body.source_type || 'official_document').trim();
        const verificationStatus = (req.body.verification_status || 'awaiting_review') as
          | 'verified_current'
          | 'verified_historical'
          | 'stale'
          | 'awaiting_review';

        let content = String(req.body.content || '').trim();

        if (req.file) {
          content = extractTextFromUploadedFile(req.file.path, req.file.mimetype);
          safeUnlinkUpload(req.file.filename);
        } else if (!content && officialUrl) {
          const urlCheck = validateSafeExternalUrl(officialUrl);
          if (!urlCheck.valid || !urlCheck.url) {
            res.status(400).json({ error: urlCheck.error || 'Unsafe URL blocked.' });
            return;
          }
          const resp = await fetch(urlCheck.url.toString(), {
            headers: { 'User-Agent': 'ResearchPilot-IngestionBot/1.0' },
            signal: AbortSignal.timeout(8000),
          });
          if (!resp.ok) {
            res.status(400).json({ error: `Could not fetch URL (HTTP ${resp.status}).` });
            return;
          }
          const html = await resp.text();
          content = html
            .replace(/<script[\s\S]*?<\/script>/gi, ' ')
            .replace(/<style[\s\S]*?<\/style>/gi, ' ')
            .replace(/<[^>]+>/g, ' ')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 25000);
        }

        if (!title || !content) {
          res.status(400).json({ error: 'Title and document content (file, pasted text, or fetchable URL) are required.' });
          return;
        }

        const result = ingestKnowledgeDocument({
          title,
          content,
          sourceType,
          officialUrl,
          academicYear,
          verificationStatus,
        });

        logAudit(req.user!.id, 'knowledge_ingest', 'knowledge_source', String(result.sourceId || ''), {
          title,
          duplicate: result.duplicate,
          chunks: result.chunkCount,
        });

        res.status(result.duplicate ? 200 : 201).json(result);
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Document ingestion failed.' });
      }
    }
  );

  router.post('/knowledge/reindex', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const result = reindexAllChunks();
    logAudit(req.user!.id, 'knowledge_reindex', 'rag_index', 'all', result);
    res.json(result);
  });

  router.patch('/knowledge/sources/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const { verification_status } = req.body as { verification_status?: string };
    const allowed = ['verified_current', 'verified_historical', 'stale', 'awaiting_review'];
    if (!verification_status || !allowed.includes(verification_status)) {
      res.status(400).json({ error: 'Invalid verification_status.' });
      return;
    }
    db.prepare('UPDATE knowledge_sources SET verification_status = ? WHERE id = ?').run(
      verification_status,
      Number(req.params.id)
    );
    logAudit(req.user!.id, 'update_source_status', 'knowledge_source', req.params.id, { verification_status });
    res.json({ updated: true });
  });

  router.delete('/knowledge/sources/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    db.prepare('DELETE FROM knowledge_sources WHERE id = ?').run(Number(req.params.id));
    logAudit(req.user!.id, 'delete_source', 'knowledge_source', req.params.id);
    res.json({ deleted: true });
  });

  // ---- Feedback & Lightweight Research Pilot Telemetry ----
  router.post('/feedback', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const { message_id, rating, comment, surface, college_code, query_text, chunk_ids, latency_ms } = req.body as {
      message_id?: number;
      rating?: 'helpful' | 'unhelpful' | 'inaccurate' | 'outdated_cutoff' | 'wrong_fee';
      comment?: string;
      surface?: string;
      college_code?: string;
      query_text?: string;
      chunk_ids?: number[];
      latency_ms?: number;
    };
    const allowed = ['helpful', 'unhelpful', 'inaccurate', 'outdated_cutoff', 'wrong_fee'];
    if (!rating || !allowed.includes(rating)) {
      res.status(400).json({ error: 'Valid rating is required.' });
      return;
    }

    const mappedRating: 'helpful' | 'unhelpful' | 'inaccurate' =
      rating === 'helpful' ? 'helpful' : rating === 'unhelpful' ? 'unhelpful' : 'inaccurate';
    const taggedComment =
      rating === 'outdated_cutoff' || rating === 'wrong_fee'
        ? `[${rating}] ${(comment || college_code || '').trim()}`.slice(0, 500)
        : (comment || '').slice(0, 500);

    db.prepare(
      'INSERT INTO user_feedback (user_id, message_id, rating, comment) VALUES (?, ?, ?, ?)'
    ).run(req.user?.id ?? null, message_id ? Number(message_id) : null, mappedRating, taggedComment);

    db.prepare(
      `INSERT INTO pilot_feedback_events (user_id, message_id, surface, rating, college_code, query_text, chunk_ids_json, latency_ms, comment)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      req.user?.id ?? null,
      message_id ? Number(message_id) : null,
      (surface || 'assistant').slice(0, 60),
      rating,
      (college_code || '').slice(0, 32),
      (query_text || '').slice(0, 400),
      JSON.stringify(Array.isArray(chunk_ids) ? chunk_ids.slice(0, 20) : []),
      Number(latency_ms || 0),
      taggedComment
    );
    res.status(201).json({ recorded: true });
  });

  // ---- Settings & Data Deletion ----
  router.get('/settings', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    let settings = db
      .prepare('SELECT * FROM application_settings WHERE user_id = ?')
      .get(req.user!.id) as Record<string, unknown> | undefined;
    if (!settings) {
      db.prepare('INSERT INTO application_settings (user_id) VALUES (?)').run(req.user!.id);
      settings = db.prepare('SELECT * FROM application_settings WHERE user_id = ?').get(req.user!.id) as Record<
        string,
        unknown
      >;
    }
    res.json(settings);
  });

  router.put('/settings', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const { theme, text_size, reduced_motion, language, response_length, data_retention_days } = req.body as Record<
      string,
      unknown
    >;
    db.prepare(
      `INSERT INTO application_settings (user_id, theme, text_size, reduced_motion, language, response_length, data_retention_days, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(user_id) DO UPDATE SET
         theme = excluded.theme,
         text_size = excluded.text_size,
         reduced_motion = excluded.reduced_motion,
         language = excluded.language,
         response_length = excluded.response_length,
         data_retention_days = excluded.data_retention_days,
         updated_at = datetime('now')`
    ).run(
      req.user!.id,
      String(theme || 'light'),
      String(text_size || 'standard'),
      reduced_motion ? 1 : 0,
      String(language || 'en'),
      String(response_length || 'balanced'),
      Number(data_retention_days) || 90
    );
    res.json({ saved: true });
  });

  router.delete('/account/conversations', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const info = db.prepare('DELETE FROM conversations WHERE user_id = ?').run(req.user!.id);
    logAudit(req.user!.id, 'purge_conversations', 'conversation', 'all', { deleted: info.changes });
    res.json({ deleted_count: info.changes });
  });

  // ---- Admin Analytics & College Data Management ----
  router.get('/admin/analytics', requireAdmin, async (_req: AuthenticatedRequest, res: Response) => {
    const provider = await getProviderStatus();
    const totals = {
      users: (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c,
      conversations: (db.prepare('SELECT COUNT(*) as c FROM conversations').get() as { c: number }).c,
      messages: (db.prepare('SELECT COUNT(*) as c FROM messages').get() as { c: number }).c,
      colleges: (db.prepare('SELECT COUNT(*) as c FROM colleges').get() as { c: number }).c,
      cutoffs: (db.prepare('SELECT COUNT(*) as c FROM historical_cutoffs').get() as { c: number }).c,
      knowledge_sources: (db.prepare('SELECT COUNT(*) as c FROM knowledge_sources').get() as { c: number }).c,
      indexed_chunks: (db.prepare('SELECT COUNT(*) as c FROM indexed_chunks').get() as { c: number }).c,
    };

    const agentStats = db
      .prepare(
        `SELECT agent_name, COUNT(*) as run_count, ROUND(AVG(duration_ms), 1) as avg_ms
         FROM agent_runs
         GROUP BY agent_name
         ORDER BY run_count DESC`
      )
      .all();

    const feedbackRows = db
      .prepare(
        `SELECT uf.id, uf.rating, uf.comment, uf.created_at, m.model_used
         FROM user_feedback uf
         LEFT JOIN messages m ON m.id = uf.message_id
         ORDER BY uf.created_at DESC LIMIT 20`
      )
      .all();

    const sourceStatusBreakdown = db
      .prepare(
        `SELECT verification_status, COUNT(*) as count
         FROM knowledge_sources
         GROUP BY verification_status`
      )
      .all();

    const auditLogs = db
      .prepare('SELECT id, action, resource_type, resource_id, details_json, created_at FROM audit_logs ORDER BY id DESC LIMIT 25')
      .all();

    res.json({
      provider,
      totals,
      agent_stats: agentStats,
      feedback: feedbackRows,
      source_status_breakdown: sourceStatusBreakdown,
      audit_logs: auditLogs,
    });
  });

  router.post('/admin/colleges', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const {
      code,
      name,
      short_name,
      stream,
      location,
      district,
      state,
      institution_type,
      accreditation,
      annual_tuition_fee,
      hostel_fee_annual,
      official_url,
      exam_codes,
    } = req.body as Record<string, unknown>;

    if (!code || !name || !location || !official_url) {
      res.status(400).json({ error: 'College code, name, location, and official_url are required.' });
      return;
    }

    const urlCheck = validateSafeExternalUrl(String(official_url));
    if (!urlCheck.valid) {
      res.status(400).json({ error: urlCheck.error });
      return;
    }

    try {
      const ins = db
        .prepare(
          `INSERT INTO colleges
            (code, name, short_name, stream, location, district, state, institution_type, accreditation, hostel_available, hostel_fee_annual, official_url, exam_codes, verification_status, academic_year, source_title, source_date, is_demo_record)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, 'verified_current', '2025-26', 'Admin Verified Record', date('now'), 0)`
        )
        .run(
          String(code).toUpperCase().trim(),
          String(name).trim(),
          String(short_name || name).trim(),
          String(stream || 'Engineering').trim(),
          String(location).trim(),
          String(district || location).trim(),
          String(state || 'Andhra Pradesh').trim(),
          String(institution_type || 'Private Autonomous').trim(),
          String(accreditation || 'AICTE Approved').trim(),
          hostel_fee_annual ? Number(hostel_fee_annual) : null,
          String(official_url).trim(),
          String(exam_codes || 'AP_EAPCET').trim()
        );
      const colId = Number(ins.lastInsertRowid);
      if (annual_tuition_fee) {
        db.prepare(
          `INSERT INTO fee_structures (college_id, academic_year, tuition_fee, hostel_fee, is_verified, source_title)
           VALUES (?, '2025-26', ?, ?, 1, 'Admin Verified Record')`
        ).run(colId, Number(annual_tuition_fee), hostel_fee_annual ? Number(hostel_fee_annual) : null);
      }
      logAudit(req.user!.id, 'create_college', 'college', String(colId), { code });
      res.status(201).json({ id: colId, code: String(code).toUpperCase().trim() });
    } catch (err) {
      res.status(409).json({ error: err instanceof Error ? err.message : 'College code may already exist.' });
    }
  });

  // Admin Data-Quality Coverage Audit & On-Demand APHERMC Fee Sync
  router.get('/admin/data-quality', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    res.json(getApFeeCoverageReport());
  });

  router.post('/admin/ingestion/run', requireAdmin, rateLimit(10, 60_000), (req: AuthenticatedRequest, res: Response) => {
    const result = syncApFeeIntelligence();
    const coverage = getApFeeCoverageReport();
    db.prepare(
      `INSERT INTO ingestion_runs
        (source_name, source_url, records_processed, records_updated, duplicates_skipped, missing_fee_count, status, notes)
       VALUES ('Manual Admin APHERMC Fee Sync', 'https://aphermc.ap.gov.in/gos.html', ?, ?, ?, ?, 'completed', ?)`
    ).run(
      result.processed,
      result.updated,
      result.duplicatesSkipped,
      Number(coverage.totals.missing_tuition_count || 0),
      `Admin-triggered incremental sync completed (${result.newInstitutionsAdded} added, ${result.updated} refreshed).`
    );
    logAudit(req.user!.id, 'run_fee_ingestion', 'database', 'ap_fee_intelligence', result);
    res.json({ synced: true, ...result, coverage: getApFeeCoverageReport() });
  });

  // ---- Complete Project Source Export (.zip, strictly allowlisted, excludes secrets & runtime DBs) ----
  router.get('/project/export', rateLimit(15, 60_000), (_req: Request, res: Response) => {
    try {
      const { buffer, fileCount } = buildProjectExportZip(process.cwd());
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="researchpilot-ai-project.zip"');
      res.setHeader('Content-Length', String(buffer.length));
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Export-File-Count', String(fileCount));
      res.send(buffer);
    } catch {
      res.status(500).json({ error: 'Unable to package project archive right now.' });
    }
  });

  return router;
}
