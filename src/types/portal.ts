import type { GenUiBlock } from '../../shared/genuiSchema';

export type { GenUiBlock };

export interface AuthUser {
  id: number;
  email: string;
  full_name: string;
  role: 'student' | 'admin';
}

export interface StudentProfile {
  exam_code: string;
  entrance_rank: number | null;
  inter_percentage: number | null;
  subjects_stream: string;
  preferred_branch: string;
  preferred_location: string;
  annual_budget: number;
  hostel_required: number | boolean;
  category: string;
  admission_year: string;
  career_goals: string;
  completed_steps: string[];
  completion_pct?: number;
}

export interface CampusLifeInfo {
  culturals_and_fests?: string;
  culturals?: string;
  fests?: string;
  sports?: string;
  ncc?: string;
  nss?: string;
  classes_and_academics?: string;
  classes?: string;
}

export interface CollegeSummary {
  id: number;
  code: string;
  name: string;
  short_name: string;
  stream: string;
  location: string;
  district: string;
  state: string;
  institution_type: string;
  accreditation: string;
  nirf_rank: string | null;
  aishe_code?: string;
  counselling_code?: string;
  hostel_available: number;
  hostel_fee_annual: number | null;
  hostel_fee_min?: number | null;
  hostel_fee_max?: number | null;
  bus_available?: number;
  bus_fee_annual?: number | null;
  bus_fee_min?: number | null;
  bus_fee_max?: number | null;
  fee_quota?: string;
  fee_go_number?: string;
  fee_source_url?: string;
  fee_verified_date?: string;
  fee_notes?: string;
  placement_avg_lpa: number | null;
  placement_rate_pct: number | null;
  official_url: string;
  established_year: number | null;
  exam_codes: string;
  campus_facilities: string;
  campus_life?: CampusLifeInfo;
  portal_check_steps?: string[];
  verification_status: string;
  academic_year: string;
  source_title: string;
  source_date: string;
  last_verified_at: string;
  is_demo_record: number;
  annual_tuition_fee: number | null;
  exam_fee?: number | null;
  misc_fee?: number | null;
  closing_rank?: number | null;
  cutoff_branch?: string;
  cutoff_year?: string;
  cutoff_round?: string;
  cutoff_category?: string;
  courses?: Array<{ code: string; short_name: string; duration_years?: number; intake: number; annual_tuition_fee: number }>;
}

export interface RetrievedCitation {
  chunkId: number;
  sourceId: number;
  title: string;
  heading: string;
  content: string;
  officialUrl: string;
  academicYear: string;
  publishedDate: string;
  retrievedAt: string;
  verificationStatus: string;
  pageNumber: number;
  bm25Score: number;
  vectorScore: number;
  rrfScore: number;
}

export interface AgentEventItem {
  agent: string;
  status: string;
  durationMs: number;
  summary: string;
}

export interface StudentLiveContext {
  stream: string;
  examCode: string;
  rank: number | null;
  category: string;
  district: string;
  maxBudget: number | null;
  familyIncome: number | null;
}

export interface WidgetCollegeCard {
  id?: number;
  code: string;
  name: string;
  short_name?: string;
  stream?: string;
  location?: string;
  accreditation?: string;
  annual_tuition_fee?: number | null;
  hostel_fee_annual?: number | null;
  closing_rank?: number | null;
  branch?: string;
  tier?: string;
  official_url?: string;
}

export type PilotFeedbackRating = 'helpful' | 'unhelpful' | 'inaccurate' | 'outdated_cutoff' | 'wrong_fee';

export interface ChatMessage {
  id?: number;
  role: 'user' | 'assistant';
  content: string;
  intent?: string;
  genUiBlocks?: GenUiBlock[];
  citations?: RetrievedCitation[];
  agentEvents?: AgentEventItem[];
  structuredData?: Record<string, unknown>;
  widgetColleges?: WidgetCollegeCard[];
  latencyMs?: number;
  modelUsed?: string;
  createdAt?: string;
  followUpSuggestions?: string[];
  feedbackGiven?: PilotFeedbackRating;
  incomplete?: boolean;
  incompleteReason?: string;
  errorDetail?: string;
}

export interface ConversationItem {
  id: number;
  title: string;
  language: string;
  academic_year: string;
  context_json?: string;
  created_at: string;
  updated_at: string;
}

export interface AdmissionCycle {
  id: number;
  academic_year: string;
  exam_code: string;
  title: string;
  phase: string;
  event_date: string;
  status: string;
  official_url: string;
  source_title: string;
  published_date: string;
  last_verified_at: string;
}

export interface ScholarshipItem {
  id: number;
  name: string;
  provider: string;
  scope: string;
  eligibility_summary: string;
  benefit_summary: string;
  annual_income_limit: number | null;
  application_process: string;
  deadline_text: string;
  official_url: string;
  verification_status: string;
  academic_year: string;
  published_date: string;
  last_verified_at: string;
}

export interface CourseItem {
  id: number;
  code: string;
  name: string;
  short_name: string;
  stream: string;
  degree: string;
  duration_years: number;
  description: string;
  required_skills: string[];
  difficulty_notes: string;
  career_paths: string[];
  higher_ed: string[];
  industry_apps: string[];
  roadmap: Array<{ phase: string; focus: string }>;
}

export interface KnowledgeSourceItem {
  id: number;
  title: string;
  source_type: string;
  official_url: string;
  academic_year: string;
  published_date: string;
  retrieved_at: string;
  verification_status: 'verified_current' | 'verified_historical' | 'stale' | 'awaiting_review';
  chunk_count: number;
  status: string;
  error_message: string;
}

export function formatRupees(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) return 'Official data unavailable';
  return `₹${amount.toLocaleString('en-IN')}`;
}

export function formatFeeRange(
  mid: number | null | undefined,
  min?: number | null,
  max?: number | null,
  fallback = 'Official data unavailable'
): string {
  if (min && max && min !== max) {
    return `₹${min.toLocaleString('en-IN')}–₹${max.toLocaleString('en-IN')}`;
  }
  if (mid !== null && mid !== undefined && !Number.isNaN(mid)) {
    return `₹${mid.toLocaleString('en-IN')}`;
  }
  return fallback;
}

export function formatVerificationLabel(status: string): string {
  switch (status) {
    case 'live_web_verified':
      return 'Live Web Source';
    case 'verified_current':
      return 'Verified Current';
    case 'verified_historical':
      return 'Verified Historical';
    case 'stale':
      return 'Stale — Review Needed';
    case 'awaiting_review':
      return 'Awaiting Review';
    default:
      return 'Unavailable';
  }
}

export function isSafeHttpUrl(url: string | undefined | null): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}
