import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

const dbPath = path.resolve(process.cwd(), process.env.DATABASE_PATH || './data/researchpilot.db');
const dbDir = path.dirname(dbPath);
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

function openHealthyDatabase(filePath: string): Database.Database {
  const tryOpen = (): Database.Database => {
    const instance = new Database(filePath);
    instance.pragma('journal_mode = WAL');
    instance.pragma('foreign_keys = ON');
    instance.pragma('busy_timeout = 5000');
    const check = instance.pragma('quick_check', { simple: true });
    if (check !== 'ok') {
      instance.close();
      throw Object.assign(new Error(`SQLite integrity check failed: ${String(check)}`), {
        code: 'SQLITE_CORRUPT',
      });
    }
    return instance;
  };

  try {
    return tryOpen();
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    const msg = err instanceof Error ? err.message : String(err);
    const isCorrupt =
      code === 'SQLITE_CORRUPT' ||
      code === 'SQLITE_NOTADB' ||
      /malformed|not a database|integrity check failed/i.test(msg);

    if (!isCorrupt) throw err;

    console.warn(`Detected corrupted SQLite database at ${filePath}. Recreating clean database...`);
    for (const suffix of ['', '-wal', '-shm']) {
      const target = `${filePath}${suffix}`;
      if (fs.existsSync(target)) {
        try {
          fs.unlinkSync(target);
        } catch {
          // ignore unlink error
        }
      }
    }
    return tryOpen();
  }
}

export const db = openHealthyDatabase(dbPath);

export function initializeSchema(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'admin')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);

    CREATE TABLE IF NOT EXISTS system_config (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS student_profiles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      exam_code TEXT DEFAULT 'AP_EAPCET',
      entrance_rank INTEGER,
      inter_percentage REAL,
      subjects_stream TEXT DEFAULT 'MPC',
      preferred_branch TEXT DEFAULT 'CSE',
      preferred_location TEXT DEFAULT '',
      annual_budget INTEGER DEFAULT 150000,
      hostel_required INTEGER DEFAULT 0,
      category TEXT DEFAULT '',
      admission_year TEXT DEFAULT '2026-27',
      career_goals TEXT DEFAULT '',
      completed_steps_json TEXT DEFAULT '["profile"]',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS conversations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      session_key TEXT,
      title TEXT NOT NULL DEFAULT 'New Admission Guidance',
      language TEXT NOT NULL DEFAULT 'en',
      academic_year TEXT NOT NULL DEFAULT '2026-27',
      context_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_conversations_user ON conversations(user_id);

    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
      content TEXT NOT NULL,
      citations_json TEXT DEFAULT '[]',
      agent_events_json TEXT DEFAULT '[]',
      structured_data_json TEXT DEFAULT '{}',
      model_used TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_messages_conv ON messages(conversation_id);

    CREATE TABLE IF NOT EXISTS entrance_exams (
      code TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      full_name TEXT NOT NULL,
      authority TEXT NOT NULL,
      official_url TEXT NOT NULL,
      state_scope TEXT NOT NULL,
      schedule_summary TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS colleges (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      short_name TEXT NOT NULL,
      location TEXT NOT NULL,
      district TEXT NOT NULL,
      state TEXT NOT NULL,
      institution_type TEXT NOT NULL,
      accreditation TEXT NOT NULL,
      nirf_rank TEXT,
      hostel_available INTEGER NOT NULL DEFAULT 1,
      hostel_fee_annual INTEGER,
      placement_avg_lpa REAL,
      placement_rate_pct REAL,
      official_url TEXT NOT NULL,
      established_year INTEGER,
      exam_codes TEXT NOT NULL DEFAULT 'AP_EAPCET',
      stream TEXT NOT NULL DEFAULT 'Engineering',
      campus_facilities TEXT DEFAULT '',
      campus_life_json TEXT DEFAULT '{}',
      portal_check_steps_json TEXT DEFAULT '[]',
      verification_status TEXT NOT NULL DEFAULT 'verified_historical',
      academic_year TEXT NOT NULL DEFAULT '2025-26',
      source_title TEXT NOT NULL DEFAULT '',
      source_date TEXT NOT NULL DEFAULT '',
      last_verified_at TEXT NOT NULL DEFAULT (datetime('now')),
      is_demo_record INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_colleges_district ON colleges(district);
    CREATE INDEX IF NOT EXISTS idx_colleges_state ON colleges(state);
    CREATE INDEX IF NOT EXISTS idx_colleges_stream ON colleges(stream);

    CREATE TABLE IF NOT EXISTS courses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      short_name TEXT NOT NULL,
      stream TEXT NOT NULL DEFAULT 'Engineering',
      degree TEXT NOT NULL DEFAULT 'B.Tech',
      duration_years REAL NOT NULL DEFAULT 4,
      description TEXT NOT NULL,
      required_skills_json TEXT NOT NULL,
      difficulty_notes TEXT NOT NULL,
      career_paths_json TEXT NOT NULL,
      higher_ed_json TEXT NOT NULL,
      industry_apps_json TEXT NOT NULL,
      roadmap_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS college_courses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      college_id INTEGER NOT NULL REFERENCES colleges(id) ON DELETE CASCADE,
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      intake INTEGER,
      annual_tuition_fee INTEGER,
      verified INTEGER NOT NULL DEFAULT 1,
      UNIQUE(college_id, course_id)
    );
    CREATE INDEX IF NOT EXISTS idx_cc_college ON college_courses(college_id);

    CREATE TABLE IF NOT EXISTS eligibility_rules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      exam_code TEXT NOT NULL REFERENCES entrance_exams(code),
      course_code TEXT NOT NULL,
      min_inter_pct REAL NOT NULL,
      min_inter_pct_reserved REAL NOT NULL,
      required_subjects TEXT NOT NULL,
      max_qualifying_rank INTEGER,
      rule_summary TEXT NOT NULL,
      source_title TEXT NOT NULL,
      official_url TEXT NOT NULL,
      academic_year TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS historical_cutoffs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      college_id INTEGER NOT NULL REFERENCES colleges(id) ON DELETE CASCADE,
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      exam_code TEXT NOT NULL,
      academic_year TEXT NOT NULL,
      round TEXT NOT NULL DEFAULT 'Final Phase',
      category TEXT NOT NULL DEFAULT 'OC',
      gender TEXT NOT NULL DEFAULT 'ALL',
      opening_rank INTEGER,
      closing_rank INTEGER NOT NULL,
      verification_status TEXT NOT NULL DEFAULT 'verified_historical',
      source_title TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS idx_cutoffs_lookup ON historical_cutoffs(exam_code, course_id, category, closing_rank);
    CREATE INDEX IF NOT EXISTS idx_cutoffs_college ON historical_cutoffs(college_id);

    CREATE TABLE IF NOT EXISTS admission_cycles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      academic_year TEXT NOT NULL,
      exam_code TEXT NOT NULL,
      title TEXT NOT NULL,
      phase TEXT NOT NULL,
      event_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'scheduled',
      official_url TEXT NOT NULL,
      source_title TEXT NOT NULL,
      published_date TEXT NOT NULL,
      last_verified_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS scholarships (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      provider TEXT NOT NULL,
      scope TEXT NOT NULL,
      eligibility_summary TEXT NOT NULL,
      benefit_summary TEXT NOT NULL,
      annual_income_limit INTEGER,
      application_process TEXT NOT NULL,
      deadline_text TEXT NOT NULL,
      official_url TEXT NOT NULL,
      verification_status TEXT NOT NULL DEFAULT 'verified_current',
      academic_year TEXT NOT NULL DEFAULT '2025-26',
      published_date TEXT NOT NULL DEFAULT '2025-07-01',
      last_verified_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS fee_structures (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      college_id INTEGER NOT NULL REFERENCES colleges(id) ON DELETE CASCADE,
      academic_year TEXT NOT NULL,
      tuition_fee INTEGER NOT NULL,
      hostel_fee INTEGER,
      exam_fee INTEGER DEFAULT 2500,
      counselling_fee INTEGER DEFAULT 1200,
      misc_fee INTEGER DEFAULT 5000,
      is_verified INTEGER NOT NULL DEFAULT 1,
      source_title TEXT NOT NULL,
      UNIQUE(college_id, academic_year)
    );

    CREATE TABLE IF NOT EXISTS saved_colleges (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      college_id INTEGER NOT NULL REFERENCES colleges(id) ON DELETE CASCADE,
      notes TEXT DEFAULT '',
      priority INTEGER DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, college_id)
    );

    CREATE TABLE IF NOT EXISTS document_checklists (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      item_key TEXT NOT NULL,
      title TEXT NOT NULL,
      category_group TEXT NOT NULL CHECK (category_group IN ('required', 'conditional')),
      exam_scope TEXT NOT NULL DEFAULT 'ALL',
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed')),
      official_requirement TEXT NOT NULL DEFAULT '',
      notes TEXT DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, item_key)
    );

    CREATE TABLE IF NOT EXISTS uploaded_documents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      checklist_item_key TEXT,
      original_name TEXT NOT NULL,
      stored_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      extracted_summary TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS knowledge_sources (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      source_type TEXT NOT NULL DEFAULT 'official_guide',
      official_url TEXT NOT NULL DEFAULT '',
      academic_year TEXT NOT NULL DEFAULT '2025-26',
      published_date TEXT NOT NULL DEFAULT '',
      retrieved_at TEXT NOT NULL DEFAULT (datetime('now')),
      verification_status TEXT NOT NULL DEFAULT 'verified_current' CHECK (
        verification_status IN ('verified_current', 'verified_historical', 'stale', 'awaiting_review')
      ),
      content_hash TEXT NOT NULL UNIQUE,
      chunk_count INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'indexed',
      error_message TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS indexed_chunks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source_id INTEGER NOT NULL REFERENCES knowledge_sources(id) ON DELETE CASCADE,
      chunk_index INTEGER NOT NULL,
      heading TEXT NOT NULL DEFAULT '',
      content TEXT NOT NULL,
      metadata_json TEXT NOT NULL DEFAULT '{}',
      tokens_json TEXT NOT NULL DEFAULT '[]',
      embedding_json TEXT NOT NULL DEFAULT '[]',
      page_number INTEGER DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_chunks_source ON indexed_chunks(source_id);

    CREATE TABLE IF NOT EXISTS agent_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      conversation_id INTEGER REFERENCES conversations(id) ON DELETE SET NULL,
      message_id INTEGER REFERENCES messages(id) ON DELETE SET NULL,
      agent_name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'completed',
      duration_ms INTEGER NOT NULL DEFAULT 0,
      summary TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS source_citations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      message_id INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
      source_id INTEGER REFERENCES knowledge_sources(id) ON DELETE SET NULL,
      chunk_id INTEGER REFERENCES indexed_chunks(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      official_url TEXT DEFAULT '',
      academic_year TEXT DEFAULT '',
      verification_status TEXT DEFAULT 'verified_historical',
      excerpt TEXT DEFAULT '',
      relevance_score REAL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS user_feedback (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      message_id INTEGER REFERENCES messages(id) ON DELETE CASCADE,
      rating TEXT NOT NULL CHECK (rating IN ('helpful', 'unhelpful', 'inaccurate')),
      comment TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS application_settings (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      theme TEXT NOT NULL DEFAULT 'light',
      text_size TEXT NOT NULL DEFAULT 'standard',
      reduced_motion INTEGER NOT NULL DEFAULT 0,
      language TEXT NOT NULL DEFAULT 'en',
      response_length TEXT NOT NULL DEFAULT 'balanced',
      data_retention_days INTEGER NOT NULL DEFAULT 90,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      action TEXT NOT NULL,
      resource_type TEXT NOT NULL,
      resource_id TEXT DEFAULT '',
      details_json TEXT DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS pilot_feedback_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      message_id INTEGER REFERENCES messages(id) ON DELETE SET NULL,
      surface TEXT NOT NULL DEFAULT 'assistant',
      rating TEXT NOT NULL,
      college_code TEXT DEFAULT '',
      query_text TEXT DEFAULT '',
      chunk_ids_json TEXT DEFAULT '[]',
      latency_ms INTEGER DEFAULT 0,
      comment TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS fee_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      college_id INTEGER NOT NULL REFERENCES colleges(id) ON DELETE CASCADE,
      course_code TEXT NOT NULL DEFAULT 'ALL',
      academic_year TEXT NOT NULL,
      quota TEXT NOT NULL DEFAULT 'Convener Quota (Cat-A)',
      tuition_fee INTEGER NOT NULL,
      hostel_fee INTEGER,
      bus_fee INTEGER,
      fee_period TEXT NOT NULL DEFAULT 'Annual',
      go_number TEXT NOT NULL DEFAULT '',
      official_source_url TEXT NOT NULL DEFAULT '',
      verification_date TEXT NOT NULL DEFAULT '',
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(college_id, course_code, academic_year, quota)
    );
    CREATE INDEX IF NOT EXISTS idx_fee_history_college ON fee_history(college_id, academic_year);

    CREATE TABLE IF NOT EXISTS seat_matrices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      college_id INTEGER NOT NULL REFERENCES colleges(id) ON DELETE CASCADE,
      course_code TEXT NOT NULL,
      academic_year TEXT NOT NULL DEFAULT '2025-26',
      sanctioned_intake INTEGER NOT NULL,
      convener_seats INTEGER,
      management_seats INTEGER,
      current_vacancies INTEGER,
      vacancy_as_of TEXT DEFAULT '',
      source_url TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(college_id, course_code, academic_year)
    );
    CREATE INDEX IF NOT EXISTS idx_seat_matrices_college ON seat_matrices(college_id);

    CREATE TABLE IF NOT EXISTS institution_approvals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      college_id INTEGER NOT NULL REFERENCES colleges(id) ON DELETE CASCADE,
      regulatory_body TEXT NOT NULL,
      approval_status TEXT NOT NULL DEFAULT 'Approved',
      aishe_code TEXT DEFAULT '',
      academic_year TEXT NOT NULL DEFAULT '2025-26',
      source_url TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(college_id, regulatory_body, academic_year)
    );

    CREATE TABLE IF NOT EXISTS ingestion_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source_name TEXT NOT NULL,
      source_url TEXT NOT NULL DEFAULT '',
      records_processed INTEGER NOT NULL DEFAULT 0,
      records_updated INTEGER NOT NULL DEFAULT 0,
      duplicates_skipped INTEGER NOT NULL DEFAULT 0,
      missing_fee_count INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'completed',
      notes TEXT DEFAULT '',
      started_at TEXT NOT NULL DEFAULT (datetime('now')),
      completed_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  // Idempotent additive column migrations for existing databases
  const ensureColumn = (table: string, column: string, definition: string) => {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
    if (!cols.some((c) => c.name === column)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    }
  };

  ensureColumn('colleges', 'aishe_code', "TEXT DEFAULT ''");
  ensureColumn('colleges', 'counselling_code', "TEXT DEFAULT ''");
  ensureColumn('colleges', 'bus_available', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('colleges', 'bus_fee_annual', 'INTEGER');
  ensureColumn('colleges', 'bus_fee_min', 'INTEGER');
  ensureColumn('colleges', 'bus_fee_max', 'INTEGER');
  ensureColumn('colleges', 'hostel_fee_min', 'INTEGER');
  ensureColumn('colleges', 'hostel_fee_max', 'INTEGER');
  ensureColumn('colleges', 'fee_quota', "TEXT DEFAULT 'Convener Quota (Cat-A)'");
  ensureColumn('colleges', 'fee_go_number', "TEXT DEFAULT ''");
  ensureColumn('colleges', 'fee_source_url', "TEXT DEFAULT ''");
  ensureColumn('colleges', 'fee_verified_date', "TEXT DEFAULT ''");

  ensureColumn('fee_structures', 'quota', "TEXT DEFAULT 'Convener Quota (Cat-A)'");
  ensureColumn('fee_structures', 'course_code', "TEXT DEFAULT ''");
  ensureColumn('fee_structures', 'fee_period', "TEXT DEFAULT 'Annual'");
  ensureColumn('fee_structures', 'go_number', "TEXT DEFAULT ''");
  ensureColumn('fee_structures', 'official_source_url', "TEXT DEFAULT ''");
  ensureColumn('fee_structures', 'bus_fee', 'INTEGER');
  ensureColumn('fee_structures', 'bus_fee_min', 'INTEGER');
  ensureColumn('fee_structures', 'bus_fee_max', 'INTEGER');
  ensureColumn('fee_structures', 'hostel_fee_min', 'INTEGER');
  ensureColumn('fee_structures', 'hostel_fee_max', 'INTEGER');
  ensureColumn('fee_structures', 'verification_date', "TEXT DEFAULT ''");
  ensureColumn('fee_structures', 'fee_notes', "TEXT DEFAULT ''");
}

export function logAudit(
  userId: number | null,
  action: string,
  resourceType: string,
  resourceId = '',
  details: Record<string, unknown> = {}
): void {
  db.prepare(
    `INSERT INTO audit_logs (user_id, action, resource_type, resource_id, details_json)
     VALUES (?, ?, ?, ?, ?)`
  ).run(userId, action, resourceType, String(resourceId), JSON.stringify(details));
}
