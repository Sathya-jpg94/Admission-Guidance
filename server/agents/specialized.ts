import { db } from '../db/database.ts';
import { hybridSearch, type RetrievedEvidence } from '../rag/hybridSearch.ts';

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

function parseJsonSafe<T>(raw: unknown, fallback: T): T {
  if (!raw || typeof raw !== 'string') return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function getDefaultBranchForExam(examCode: string, stream?: string): string {
  const s = (stream || '').toLowerCase();
  if (s.includes('dental') || s.includes('bds')) return 'BDS';
  if (s.includes('nursing')) return 'BSC_NURSING';
  if (s.includes('allied') || s.includes('physio') || s.includes('bpt')) return 'BPT';
  if (s.includes('medical') || s.includes('mbbs')) return 'MBBS';
  if (s.includes('agri')) return 'BSC_AGRI';
  if (s.includes('pharmacy')) return 'BPHARM';
  if (s.includes('law')) return 'BALLB';
  if (s.includes('arts')) return 'BA';
  if (s.includes('science')) return 'BSC_CS';
  if (s.includes('commerce') || s.includes('b.com')) return 'BCOM';
  if (s.includes('bca')) return 'BCA';
  if (s.includes('bba') || s.includes('management')) return 'BBA';

  const code = (examCode || '').toUpperCase();
  if (code === 'NEET_UG') return 'MBBS';
  if (code === 'AP_EAPCET_BIPC') return 'BPHARM';
  if (code === 'CLAT' || code === 'AP_LAWCET') return 'BALLB';
  if (code === 'CUET_UG' || code === 'AP_OAMDC') return 'BBA';
  return 'CSE';
}

export interface EligibilityInput {
  exam_code: string;
  stream?: string;
  entrance_rank?: number | null;
  inter_percentage?: number | null;
  subjects_stream?: string;
  preferred_branch?: string;
  preferred_college_codes?: string[];
  category?: string;
  admission_year?: string;
}

export interface CollegeEligibilityEvaluation {
  college_id: number;
  college_code: string;
  college_name: string;
  short_name: string;
  stream: string;
  location: string;
  institution_type: string;
  accreditation: string;
  branch: string;
  category: string;
  historical_closing_rank: number | null;
  academic_year: string;
  assessment: string;
  annual_tuition_fee: number | null;
  hostel_fee_annual: number | null;
  exam_fee: number | null;
  misc_fee: number | null;
  fee_source: string | null;
  duration_years: number;
  official_url: string;
  portal_check_steps: string[];
  campus_life: CampusLifeInfo;
}

export interface EligibilityResult {
  status: 'Eligible' | 'Potentially eligible' | 'Not eligible' | 'Insufficient information';
  exam_code: string;
  stream: string;
  admission_year: string;
  checks: Array<{
    criterion: string;
    passed: boolean | null;
    detail: string;
  }>;
  missing_fields: string[];
  college_evaluations: CollegeEligibilityEvaluation[];
  source_title: string;
  official_url: string;
  explanation: string;
}

/**
 * Agent 3: Deterministic Eligibility Analysis Agent (All Streams)
 */
export function runEligibilityAgent(input: EligibilityInput): EligibilityResult {
  const examCode = (input.exam_code || 'AP_EAPCET').toUpperCase();
  const admissionYear = input.admission_year || '2026-27';
  const category = (input.category || 'OC').toUpperCase();
  const isReserved = ['BC-A', 'BC-B', 'BC-C', 'BC-D', 'BC-E', 'SC', 'ST'].includes(category);
  const branch = (input.preferred_branch || getDefaultBranchForExam(examCode, input.stream)).toUpperCase();

  const resolvedStream =
    input.stream ||
    (examCode === 'NEET_UG'
      ? 'Medical'
      : examCode === 'AP_EAPCET_BIPC'
      ? 'Pharmacy & Allied'
      : examCode === 'CLAT' || examCode === 'AP_LAWCET'
      ? 'Law'
      : examCode === 'CUET_UG' || examCode === 'AP_OAMDC'
      ? 'Commerce & Management'
      : 'Engineering');

  const rule = db
    .prepare('SELECT * FROM eligibility_rules WHERE exam_code = ? LIMIT 1')
    .get(examCode) as
    | {
        exam_code: string;
        min_inter_pct: number;
        min_inter_pct_reserved: number;
        required_subjects: string;
        max_qualifying_rank: number;
        rule_summary: string;
        source_title: string;
        official_url: string;
        academic_year: string;
      }
    | undefined;

  const missing: string[] = [];
  if (input.inter_percentage === undefined || input.inter_percentage === null || Number.isNaN(input.inter_percentage)) {
    missing.push('Intermediate / Class 12 percentage');
  }
  if (input.entrance_rank === undefined || input.entrance_rank === null || Number.isNaN(input.entrance_rank)) {
    missing.push(`${examCode.replace(/_/g, ' ')} rank`);
  }

  const checks: EligibilityResult['checks'] = [];
  const requiredPct = rule
    ? isReserved && (examCode !== 'JEE_MAIN' || ['SC', 'ST'].includes(category))
      ? rule.min_inter_pct_reserved
      : rule.min_inter_pct
    : examCode === 'NEET_UG'
    ? isReserved
      ? 40
      : 50
    : 45;

  // Stream-aware Subject check
  const defaultSubj =
    examCode === 'NEET_UG' || examCode === 'AP_EAPCET_BIPC'
      ? 'BiPC'
      : examCode === 'CLAT' || examCode === 'AP_LAWCET' || examCode === 'CUET_UG' || examCode === 'AP_OAMDC'
      ? 'Any 10+2'
      : 'MPC';
  const subjStream = (input.subjects_stream || defaultSubj).toUpperCase();

  let subjectsPassed = false;
  let subjectDetail = '';
  if (examCode === 'NEET_UG' || examCode === 'AP_EAPCET_BIPC') {
    subjectsPassed =
      subjStream.includes('BIPC') ||
      subjStream.includes('PCB') ||
      subjStream.includes('BIO') ||
      (examCode === 'AP_EAPCET_BIPC' && (subjStream.includes('MPC') || subjStream.includes('PCM')));
    subjectDetail = subjectsPassed
      ? `Stream "${subjStream}" satisfies the Biology, Physics & Chemistry requirement (${rule?.required_subjects || 'BiPC / PCB'}).`
      : `Stream "${subjStream}" does not show Biology, Physics & Chemistry (BiPC / PCB) required for ${examCode.replace(/_/g, ' ')} admissions.`;
  } else if (examCode === 'CLAT' || examCode === 'AP_LAWCET' || examCode === 'CUET_UG' || examCode === 'AP_OAMDC') {
    subjectsPassed = subjStream.trim().length > 0;
    subjectDetail = `Stream "${subjStream}" satisfies the recognized 10+2 stream eligibility (${rule?.required_subjects || 'Any 10+2 Stream'}).`;
  } else {
    subjectsPassed = subjStream.includes('MPC') || subjStream.includes('PCM') || subjStream.includes('MATH');
    subjectDetail = subjectsPassed
      ? `Stream "${subjStream}" satisfies the Physics & Mathematics requirement (${rule?.required_subjects || 'MPC'}).`
      : `Stream "${subjStream}" does not clearly indicate Mathematics & Physics required for B.Tech engineering admissions.`;
  }

  checks.push({
    criterion: 'Mandatory Subjects',
    passed: subjectsPassed,
    detail: subjectDetail,
  });

  // Marks check
  let marksPassed: boolean | null = null;
  if (input.inter_percentage !== undefined && input.inter_percentage !== null) {
    marksPassed = input.inter_percentage >= requiredPct;
    checks.push({
      criterion: 'Class 12 / Intermediate Minimum Percentage',
      passed: marksPassed,
      detail: marksPassed
        ? `${input.inter_percentage}% meets or exceeds the ${requiredPct}% threshold for ${category} candidates under ${examCode.replace(/_/g, ' ')} (${rule?.academic_year || '2025-26'} rules).`
        : `${input.inter_percentage}% is below the documented ${requiredPct}% threshold for ${category} candidates.`,
    });
  } else {
    checks.push({
      criterion: 'Class 12 / Intermediate Minimum Percentage',
      passed: null,
      detail: `Not provided. Required minimum is ${requiredPct}% for ${category}.`,
    });
  }

  // Rank check
  let rankPassed: boolean | null = null;
  if (input.entrance_rank !== undefined && input.entrance_rank !== null) {
    const validRank = input.entrance_rank > 0 && (!rule?.max_qualifying_rank || input.entrance_rank <= rule.max_qualifying_rank);
    rankPassed = validRank;
    checks.push({
      criterion: 'Entrance Examination Qualification',
      passed: validRank,
      detail: validRank
        ? `Rank ${input.entrance_rank.toLocaleString('en-IN')} is a valid qualifying rank for ${examCode.replace(/_/g, ' ')} counselling.`
        : `Rank ${input.entrance_rank.toLocaleString('en-IN')} exceeds typical counselling cutoff bounds; verify official qualifying status on the exam portal.`,
    });
  } else {
    checks.push({
      criterion: 'Entrance Examination Qualification',
      passed: null,
      detail: 'Entrance examination rank not yet provided.',
    });
  }

  // Evaluate colleges with full fee structures, direct official portal URLs, and portal check steps
  const collegeEvals: CollegeEligibilityEvaluation[] = [];
  const targetCodes = input.preferred_college_codes?.length ? input.preferred_college_codes.map((c) => c.toUpperCase()) : [];

  type EvalRow = {
    id: number;
    code: string;
    name: string;
    short_name: string;
    stream: string;
    location: string;
    institution_type: string;
    accreditation: string;
    official_url: string;
    hostel_fee_annual: number | null;
    campus_life_json: string | null;
    portal_check_steps_json: string | null;
    course_code: string | null;
    duration_years: number | null;
    course_tuition: number | null;
    fs_tuition: number | null;
    fs_hostel: number | null;
    fs_exam: number | null;
    fs_misc: number | null;
    fee_source: string | null;
    closing_rank: number | null;
    academic_year: string | null;
  };

  let rows: EvalRow[] = [];

  if (targetCodes.length > 0) {
    const placeholders = targetCodes.map(() => '?').join(',');
    rows = db
      .prepare(
          `SELECT col.id, col.code, col.name, col.short_name, col.stream, col.location,
                col.institution_type, col.accreditation, col.official_url, col.hostel_fee_annual,
                col.campus_life_json, col.portal_check_steps_json,
                crs.code as course_code, crs.duration_years,
                MIN(cc.annual_tuition_fee) as course_tuition,
                MIN(fs.tuition_fee) as fs_tuition, MIN(fs.hostel_fee) as fs_hostel, MIN(fs.exam_fee) as fs_exam, MIN(fs.misc_fee) as fs_misc, MAX(fs.source_title) as fee_source,
                MIN(hc.closing_rank) as closing_rank, MAX(hc.academic_year) as academic_year
         FROM colleges col
         LEFT JOIN courses crs ON crs.code = ?
         LEFT JOIN college_courses cc ON cc.college_id = col.id AND cc.course_id = crs.id
         LEFT JOIN fee_structures fs ON fs.college_id = col.id AND fs.academic_year = '2025-26'
         LEFT JOIN historical_cutoffs hc
           ON hc.college_id = col.id AND hc.course_id = crs.id AND hc.exam_code = ? AND hc.category = ? AND hc.academic_year = '2024-25'
         WHERE col.code IN (${placeholders})
         GROUP BY col.id`
      )
      .all(branch, examCode, category, ...targetCodes) as EvalRow[];
  } else {
    // Auto-match colleges for this exam + branch so fee structure & direct official portal links ALWAYS appear after eligibility
    rows = db
      .prepare(
        `SELECT col.id, col.code, col.name, col.short_name, col.stream, col.location,
                col.institution_type, col.accreditation, col.official_url, col.hostel_fee_annual,
                col.campus_life_json, col.portal_check_steps_json,
                crs.code as course_code, crs.duration_years,
                MIN(cc.annual_tuition_fee) as course_tuition,
                MIN(fs.tuition_fee) as fs_tuition, MIN(fs.hostel_fee) as fs_hostel, MIN(fs.exam_fee) as fs_exam, MIN(fs.misc_fee) as fs_misc, MAX(fs.source_title) as fee_source,
                MIN(hc.closing_rank) as closing_rank, MAX(hc.academic_year) as academic_year
         FROM colleges col
         JOIN college_courses cc ON cc.college_id = col.id
         JOIN courses crs ON crs.id = cc.course_id AND crs.code = ?
         LEFT JOIN fee_structures fs ON fs.college_id = col.id AND fs.academic_year = '2025-26'
         LEFT JOIN historical_cutoffs hc
           ON hc.college_id = col.id AND hc.course_id = crs.id AND hc.exam_code = ? AND hc.category = ? AND hc.academic_year = '2024-25'
         WHERE col.exam_codes LIKE ?
         GROUP BY col.id
         ORDER BY COALESCE(MIN(hc.closing_rank), 9999999) ASC
         LIMIT 8`
      )
      .all(branch, examCode, category, `%${examCode}%`) as EvalRow[];

    // If strict branch+exam yielded 0 rows, broaden to any course in colleges accepting this exam
    if (rows.length === 0) {
      rows = db
        .prepare(
          `SELECT col.id, col.code, col.name, col.short_name, col.stream, col.location,
                  col.institution_type, col.accreditation, col.official_url, col.hostel_fee_annual,
                  col.campus_life_json, col.portal_check_steps_json,
                  (SELECT c2.code FROM college_courses cc2 JOIN courses c2 ON c2.id = cc2.course_id WHERE cc2.college_id = col.id LIMIT 1) as course_code,
                  (SELECT c2.duration_years FROM college_courses cc2 JOIN courses c2 ON c2.id = cc2.course_id WHERE cc2.college_id = col.id LIMIT 1) as duration_years,
                  NULL as course_tuition,
                  MIN(fs.tuition_fee) as fs_tuition, MIN(fs.hostel_fee) as fs_hostel, MIN(fs.exam_fee) as fs_exam, MIN(fs.misc_fee) as fs_misc, MAX(fs.source_title) as fee_source,
                  (SELECT h2.closing_rank FROM historical_cutoffs h2 WHERE h2.college_id = col.id AND h2.category = ? ORDER BY h2.academic_year DESC LIMIT 1) as closing_rank,
                  '2024-25' as academic_year
           FROM colleges col
           LEFT JOIN fee_structures fs ON fs.college_id = col.id AND fs.academic_year = '2025-26'
           WHERE col.exam_codes LIKE ?
           GROUP BY col.id
           LIMIT 8`
        )
        .all(category, `%${examCode}%`) as EvalRow[];
    }
  }

  const seenEvalCodes = new Set<string>();
  for (const r of rows) {
    if (seenEvalCodes.has(r.code)) continue;
    seenEvalCodes.add(r.code);
    let assessment = 'Open official portal to verify latest seat matrix and counselling cutoff.';
    if (r.closing_rank && input.entrance_rank) {
      const ratio = input.entrance_rank / r.closing_rank;
      if (ratio <= 0.85) {
        assessment = `Historically Safer (2024–25 ${category} closing rank: ${r.closing_rank.toLocaleString('en-IN')}; not guaranteed).`;
      } else if (ratio <= 1.2) {
        assessment = `Target Band (2024–25 ${category} closing rank: ${r.closing_rank.toLocaleString('en-IN')}).`;
      } else {
        assessment = `Aspirational (2024–25 ${category} closing rank: ${r.closing_rank.toLocaleString('en-IN')}; rank is above prior cutoff).`;
      }
    } else if (r.closing_rank) {
      assessment = `2024–25 ${category} historical closing rank: ${r.closing_rank.toLocaleString('en-IN')}.`;
    }

    collegeEvals.push({
      college_id: r.id,
      college_code: r.code,
      college_name: r.name,
      short_name: r.short_name,
      stream: r.stream || resolvedStream,
      location: r.location,
      institution_type: r.institution_type,
      accreditation: r.accreditation,
      branch: r.course_code || branch,
      category,
      historical_closing_rank: r.closing_rank,
      academic_year: r.academic_year || '2024-25',
      assessment,
      annual_tuition_fee: r.course_tuition ?? r.fs_tuition ?? null,
      hostel_fee_annual: r.fs_hostel ?? r.hostel_fee_annual ?? null,
      exam_fee: r.fs_exam ?? null,
      misc_fee: r.fs_misc ?? null,
      fee_source: r.fee_source ?? null,
      duration_years: r.duration_years ?? (branch === 'MBBS' ? 5.5 : branch === 'BDS' || branch === 'BALLB' ? 5 : branch === 'BBA' || branch === 'BCOM' || branch === 'BSC_CS' ? 3 : 4),
      official_url: r.official_url,
      portal_check_steps: parseJsonSafe<string[]>(r.portal_check_steps_json, []),
      campus_life: parseJsonSafe<CampusLifeInfo>(r.campus_life_json, {}),
    });
  }

  // Sort college evaluations so Historically Safer & Target appear first when user has a rank
  if (input.entrance_rank) {
    const rankScore = (ev: CollegeEligibilityEvaluation) => {
      if (ev.assessment.startsWith('Historically Safer')) return 0;
      if (ev.assessment.startsWith('Target')) return 1;
      if (ev.assessment.startsWith('Aspirational')) return 2;
      return 3;
    };
    collegeEvals.sort((a, b) => rankScore(a) - rankScore(b));
  }

  let status: EligibilityResult['status'] = 'Insufficient information';
  if (missing.length > 0) {
    status = marksPassed === false || !subjectsPassed ? 'Not eligible' : 'Insufficient information';
  } else if (!subjectsPassed || marksPassed === false) {
    status =
      examCode === 'JEE_MAIN' && input.inter_percentage && input.inter_percentage >= 65
        ? 'Potentially eligible'
        : 'Not eligible';
  } else if (marksPassed && rankPassed) {
    status = 'Eligible';
  } else {
    status = 'Potentially eligible';
  }

  const explanation =
    status === 'Eligible'
      ? `Based on deterministic ${examCode.replace(/_/g, ' ')} rules (${rule?.academic_year || '2025-26'}), you satisfy the academic marks (${input.inter_percentage}% ≥ ${requiredPct}%), subject stream (${subjStream}), and entrance rank criteria to participate in counselling. Review the matching colleges, fee structures, and direct official portal links below.`
      : status === 'Not eligible'
      ? `One or more mandatory statutory criteria were not met (${checks.filter((c) => c.passed === false).map((c) => c.criterion).join(', ')}). Check official exemptions or alternative counselling pathways.`
      : status === 'Potentially eligible'
      ? `You may qualify conditionally (for example via state board top-20 percentile or mop-up/stray rounds). Verify directly on the official counselling portal.`
      : `Provide ${missing.join(' and ')} to complete a full deterministic eligibility evaluation.`;

  return {
    status,
    exam_code: examCode,
    stream: resolvedStream,
    admission_year: admissionYear,
    checks,
    missing_fields: missing,
    college_evaluations: collegeEvals,
    source_title: rule?.source_title || 'Official Admission Rules Reference',
    official_url: rule?.official_url || 'https://cets.apsche.ap.gov.in/',
    explanation,
  };
}

export interface RecommendationInput {
  exam_code?: string;
  stream?: string;
  rank?: number | null;
  branch?: string;
  location?: string;
  annual_budget?: number | null;
  hostel_required?: boolean;
  category?: string;
}

export interface CollegeRecommendation {
  college_id: number;
  code: string;
  name: string;
  short_name: string;
  stream: string;
  location: string;
  district: string;
  state: string;
  institution_type: string;
  accreditation: string;
  branch: string;
  annual_tuition_fee: number | null;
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
  estimated_total_annual: number | null;
  historical_closing_rank: number | null;
  cutoff_year: string;
  cutoff_category: string;
  tier: 'Aspirational' | 'Target' | 'Historically Safer';
  match_score: number;
  score_breakdown: {
    cutoff_alignment: number;
    budget_fit: number;
    location_fit: number;
    campus_accreditation: number;
  };
  match_reason: string;
  official_url: string;
  verification_status: string;
  portal_check_steps: string[];
  campus_life: CampusLifeInfo;
}

/**
 * Agent 4: Personalized Recommendation Agent (All Streams)
 */
export function runRecommendationAgent(input: RecommendationInput): {
  recommendations: CollegeRecommendation[];
  summary: string;
  budget_note: string;
} {
  const examCode = (input.exam_code || 'AP_EAPCET').toUpperCase();
  const branch = (input.branch || getDefaultBranchForExam(examCode, input.stream)).toUpperCase();
  const category = (input.category || 'OC').toUpperCase();
  const rank = input.rank ?? null;
  const budget = input.annual_budget ?? null;
  const locationQuery = (input.location || '').trim().toLowerCase();
  const streamFilter = (input.stream || '').trim().toLowerCase();

  const rows = db
    .prepare(
      `SELECT col.id, col.code, col.name, col.short_name, col.stream, col.location, col.district, col.state,
              col.institution_type, col.accreditation, col.hostel_available, col.hostel_fee_annual,
              col.hostel_fee_min, col.hostel_fee_max, col.bus_available, col.bus_fee_annual, col.bus_fee_min, col.bus_fee_max,
              col.fee_quota, col.fee_go_number, col.fee_source_url, col.fee_verified_date,
              col.official_url, col.verification_status, col.campus_life_json, col.portal_check_steps_json,
              MIN(cc.annual_tuition_fee) as annual_tuition_fee,
              MIN(hc.closing_rank) as closing_rank, MAX(hc.academic_year) as cutoff_year
       FROM colleges col
       JOIN college_courses cc ON cc.college_id = col.id
       JOIN courses crs ON crs.id = cc.course_id AND crs.code = ?
       LEFT JOIN historical_cutoffs hc
         ON hc.college_id = col.id AND hc.course_id = crs.id
         AND hc.exam_code = ? AND hc.category = ? AND hc.academic_year = '2024-25'
       WHERE col.exam_codes LIKE ?
       GROUP BY col.id`
    )
    .all(branch, examCode, category, `%${examCode}%`) as Array<{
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
    hostel_available: number;
    hostel_fee_annual: number | null;
    hostel_fee_min: number | null;
    hostel_fee_max: number | null;
    bus_available: number;
    bus_fee_annual: number | null;
    bus_fee_min: number | null;
    bus_fee_max: number | null;
    fee_quota: string;
    fee_go_number: string;
    fee_source_url: string;
    fee_verified_date: string;
    official_url: string;
    verification_status: string;
    campus_life_json: string | null;
    portal_check_steps_json: string | null;
    annual_tuition_fee: number | null;
    closing_rank: number | null;
    cutoff_year: string | null;
  }>;

  const locationTokens = locationQuery.split(/[\s,]+/).filter((t) => t.length >= 3);
  const vijayawadaCorridor =
    locationQuery.includes('vijayawada') ||
    locationQuery.includes('guntur') ||
    locationQuery.includes('amaravati') ||
    locationQuery.includes('mangalagiri');

  const scored: CollegeRecommendation[] = [];
  const seenRecCodes = new Set<string>();

  for (const r of rows) {
    if (seenRecCodes.has(r.code)) continue;
    seenRecCodes.add(r.code);
    if (streamFilter && !r.stream.toLowerCase().includes(streamFilter)) {
      continue;
    }

    const locText = `${r.location} ${r.district} ${r.state}`.toLowerCase();
    let locationMatch = true;
    let locationScore = 18;

    if (locationTokens.length > 0) {
      const directHit = locationTokens.some((tok) => locText.includes(tok));
      const corridorHit =
        vijayawadaCorridor &&
        (locText.includes('vijayawada') || locText.includes('guntur') || locText.includes('ntr') || locText.includes('mangalagiri'));
      if (directHit) {
        locationScore = 20;
      } else if (corridorHit) {
        locationScore = 16;
      } else {
        locationMatch = false;
        locationScore = 4;
      }
    }

    if (locationTokens.length > 0 && !locationMatch) {
      continue;
    }

    const tuition = r.annual_tuition_fee ?? null;
    const hostelFee = input.hostel_required ? r.hostel_fee_annual ?? 0 : 0;
    const totalAnnual = tuition !== null ? tuition + hostelFee : null;

    let budgetScore = 20;
    if (budget && tuition !== null) {
      const compareCost = input.hostel_required ? totalAnnual ?? tuition : tuition;
      if (compareCost <= budget) {
        budgetScore = 25;
      } else if (compareCost <= budget * 1.18) {
        budgetScore = 14;
      } else {
        if (tuition > budget * 1.25) continue;
        budgetScore = 6;
      }
    }

    let cutoffScore = 26;
    let tier: CollegeRecommendation['tier'] = 'Target';
    if (rank && r.closing_rank) {
      const ratio = rank / r.closing_rank;
      if (ratio <= 0.85) {
        tier = 'Historically Safer';
        cutoffScore = 36;
      } else if (ratio <= 1.18) {
        tier = 'Target';
        cutoffScore = 40;
      } else if (ratio <= 1.65) {
        tier = 'Aspirational';
        cutoffScore = 24;
      } else {
        tier = 'Aspirational';
        cutoffScore = 10;
      }
    }

    let campusScore = 10;
    if (r.accreditation.includes('A++') || r.accreditation.includes('INI') || r.accreditation.includes('NMC')) campusScore += 5;
    else if (r.accreditation.includes('A+') || r.accreditation.includes('BCI') || r.accreditation.includes('PCI')) campusScore += 3;
    else if (r.accreditation.includes('NBA')) campusScore += 2;
    if (input.hostel_required && !r.hostel_available) campusScore = Math.max(4, campusScore - 6);
    campusScore = Math.min(15, campusScore);

    const totalScore = Math.min(100, cutoffScore + budgetScore + locationScore + campusScore);

    const reasons: string[] = [];
    if (rank && r.closing_rank) {
      reasons.push(`2024–25 ${category} closing rank was ${r.closing_rank.toLocaleString('en-IN')} (${tier})`);
    }
    if (tuition !== null) {
      reasons.push(`convener tuition reference ₹${tuition.toLocaleString('en-IN')}/yr`);
    }
    if (locationTokens.length > 0) {
      reasons.push(`located in ${r.location}`);
    }

    scored.push({
      college_id: r.id,
      code: r.code,
      name: r.name,
      short_name: r.short_name,
      stream: r.stream || 'Engineering',
      location: r.location,
      district: r.district,
      state: r.state,
      institution_type: r.institution_type,
      accreditation: r.accreditation,
      branch,
      annual_tuition_fee: tuition,
      hostel_fee_annual: r.hostel_fee_annual,
      hostel_fee_min: r.hostel_fee_min,
      hostel_fee_max: r.hostel_fee_max,
      bus_available: r.bus_available,
      bus_fee_annual: r.bus_fee_annual,
      bus_fee_min: r.bus_fee_min,
      bus_fee_max: r.bus_fee_max,
      fee_quota: r.fee_quota,
      fee_go_number: r.fee_go_number,
      fee_source_url: r.fee_source_url,
      fee_verified_date: r.fee_verified_date,
      estimated_total_annual: totalAnnual,
      historical_closing_rank: r.closing_rank,
      cutoff_year: r.cutoff_year || '2024-25',
      cutoff_category: category,
      tier,
      match_score: totalScore,
      score_breakdown: {
        cutoff_alignment: cutoffScore,
        budget_fit: budgetScore,
        location_fit: locationScore,
        campus_accreditation: campusScore,
      },
      match_reason: reasons.join('; ') + '.',
      official_url: r.official_url,
      verification_status: r.verification_status,
      portal_check_steps: parseJsonSafe<string[]>(r.portal_check_steps_json, []),
      campus_life: parseJsonSafe<CampusLifeInfo>(r.campus_life_json, {}),
    });
  }

  scored.sort((a, b) => b.match_score - a.match_score);

  const budgetNote = budget
    ? `Tuition figures reflect historical Convener Quota (Category-A) references and exclude hostel/mess, transport, and exam fees unless hostel is toggled on. Budget evaluated against ₹${budget.toLocaleString('en-IN')}/yr.`
    : 'Published fees reflect Convener Quota tuition references and exclude hostel, transport, and university exam charges.';

  return {
    recommendations: scored.slice(0, 8),
    summary:
      scored.length > 0
        ? `Found ${scored.length} matching ${examCode.replace(/_/g, ' ')} ${branch} institutions${locationQuery ? ` near "${input.location}"` : ''}. Historically safer options indicate prior-year rank comfort and never guarantee seat allotment.`
        : `No exact institutional matches found in the indexed dataset for ${examCode.replace(/_/g, ' ')} ${branch}${locationQuery ? ` in "${input.location}"` : ''}. Try broadening location, branch, or budget filters.`,
    budget_note: budgetNote,
  };
}

/**
 * Agent 2: College Research Agent (All Streams + Campus Life + Portal Verification Steps)
 */
export function runCollegeResearchAgent(
  query: string,
  location?: string,
  stream?: string
): {
  colleges: Array<Record<string, unknown>>;
  evidence: RetrievedEvidence[];
} {
  const qLower = query.toLowerCase();
  const allColleges = db
    .prepare(
      `SELECT col.*,
              fs.tuition_fee as annual_tuition_fee,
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

  const stopWords = new Set([
    'about', 'college', 'colleges', 'tell', 'what', 'which', 'check', 'portal', 'link', 'links',
    'step', 'steps', 'fees', 'structure', 'best', 'branch', 'culturals', 'sports', 'fests',
    'classes', 'their', 'with', 'from', 'that', 'this', 'please', 'give', 'show', 'only', 'and',
    'the', 'for', 'how', 'into', 'are', 'you', 'can', 'get',
  ]);
  const words = qLower
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !stopWords.has(w));

  const streamLower = (stream || '').toLowerCase();

  // Score each college by direct name/code match first, then stream/location match
  const scoredColleges = allColleges.map((c) => {
    const nameHay = `${c.code} ${c.name} ${c.short_name}`.toLowerCase();
    const locHay = `${c.location} ${c.district} ${c.state}`.toLowerCase();
    const streamHay = String(c.stream || '').toLowerCase();
    const examHay = String(c.exam_codes || '').toLowerCase();
    let score = 0;

    if (qLower.includes(String(c.code).toLowerCase()) || qLower.includes(String(c.short_name).toLowerCase())) {
      score += 50;
    }
    for (const w of words) {
      if (nameHay.includes(w)) score += 12;
      if (locHay.includes(w)) score += 6;
      if (streamHay.includes(w)) score += 8;
      if (examHay.includes(w)) score += 5;
    }
    if (streamLower && streamHay.includes(streamLower)) score += 10;
    if (location && locHay.includes(location.toLowerCase())) score += 8;
    return { col: c, score };
  });

  scoredColleges.sort((a, b) => b.score - a.score);
  const topMatched = scoredColleges.filter((x) => x.score > 0).map((x) => x.col);
  const selected = (topMatched.length > 0 ? topMatched : allColleges).slice(0, 6);

  const enriched = selected.map((col) => {
    const courses = db
      .prepare(
        `SELECT crs.code, crs.name, crs.short_name, crs.duration_years, cc.intake, cc.annual_tuition_fee
         FROM college_courses cc
         JOIN courses crs ON crs.id = cc.course_id
         WHERE cc.college_id = ?`
      )
      .all(col.id);

    const feeHistory = db
      .prepare('SELECT academic_year, quota, tuition_fee, hostel_fee, bus_fee, go_number, verification_date, notes FROM fee_history WHERE college_id = ? ORDER BY academic_year DESC')
      .all(col.id);

    return {
      ...col,
      courses,
      fee_history: feeHistory,
      campus_life: parseJsonSafe<CampusLifeInfo>(col.campus_life_json, {}),
      portal_check_steps: parseJsonSafe<string[]>(col.portal_check_steps_json, []),
    };
  });

  const evidence = hybridSearch(query, { topK: 5 });
  return {
    colleges: enriched,
    evidence,
  };
}

/**
 * Agent 5: Course & Career Advisor Agent (All Streams)
 */
export function runCourseAdvisorAgent(query: string, stream?: string): Array<Record<string, unknown>> {
  const courses = db.prepare('SELECT * FROM courses').all() as Array<Record<string, unknown>>;
  const qLower = query.toLowerCase();
  const sLower = (stream || '').toLowerCase();

  const matched = courses.filter((c) => {
    const code = String(c.code);
    const hay = `${c.code} ${c.name} ${c.short_name} ${c.stream || ''} ${c.description}`.toLowerCase();
    if (sLower && String(c.stream || '').toLowerCase().includes(sLower)) return true;
    return (
      qLower.includes(code.toLowerCase()) ||
      qLower.includes(String(c.short_name).toLowerCase()) ||
      ((qLower.includes('medical') || qLower.includes('doctor') || qLower.includes('neet') || qLower.includes('mbbs')) && code === 'MBBS') ||
      ((qLower.includes('dental') || qLower.includes('bds')) && code === 'BDS') ||
      ((qLower.includes('nursing') || qLower.includes('nurse')) && code === 'BSC_NURSING') ||
      ((qLower.includes('allied') || qLower.includes('physio') || qLower.includes('bpt') || qLower.includes('paramedical')) && code === 'BPT') ||
      ((qLower.includes('pharmacy') || qLower.includes('pharma')) && code === 'BPHARM') ||
      ((qLower.includes('agri') || qLower.includes('farming')) && code === 'BSC_AGRI') ||
      ((qLower.includes('law') || qLower.includes('clat') || qLower.includes('advocate') || qLower.includes('llb')) && code === 'BALLB') ||
      ((qLower.includes('arts') || qLower.includes('humanities') || qLower.includes('b.a')) && code === 'BA') ||
      ((qLower.includes('bca') || qLower.includes('computer applications')) && code === 'BCA') ||
      ((qLower.includes('bba') || qLower.includes('management') || qLower.includes('mba')) && code === 'BBA') ||
      ((qLower.includes('bcom') || qLower.includes('commerce') || qLower.includes('chartered') || qLower.includes('accounting')) && code === 'BCOM') ||
      ((qLower.includes('bsc') || qLower.includes('science') || qLower.includes('degree')) && code === 'BSC_CS') ||
      (qLower.includes('ai') && code === 'CSM') ||
      (qLower.includes('data') && code === 'CSD') ||
      (qLower.includes('software') && (code === 'CSE' || code === 'IT')) ||
      hay.split(/\s+/).some((w) => w.length > 4 && qLower.includes(w))
    );
  });

  return (matched.length > 0 ? matched : courses.slice(0, 6)).map((c) => ({
    code: c.code,
    name: c.name,
    short_name: c.short_name,
    stream: c.stream || 'Engineering',
    degree: c.degree,
    duration_years: c.duration_years,
    description: c.description,
    required_skills: parseJsonSafe<string[]>(c.required_skills_json, []),
    difficulty_notes: c.difficulty_notes,
    career_paths: parseJsonSafe<string[]>(c.career_paths_json, []),
    higher_ed: parseJsonSafe<string[]>(c.higher_ed_json, []),
    roadmap: parseJsonSafe<string[]>(c.roadmap_json, []),
  }));
}

/**
 * Agent 6: Document Guidance Agent
 */
export function runDocumentGuidanceAgent(examCode = 'AP_EAPCET'): {
  exam_code: string;
  required: Array<{ title: string; requirement: string }>;
  conditional: Array<{ title: string; requirement: string }>;
  evidence: RetrievedEvidence[];
} {
  const isMedical = examCode === 'NEET_UG';
  const required = [
    { title: 'Class 10 (SSC) Marks Memo', requirement: 'Original + 2 copies for date-of-birth verification.' },
    {
      title: 'Intermediate / Class 12 Marks Memo',
      requirement: isMedical
        ? 'Verifies BiPC (Physics, Chemistry, Biology) subjects and NEET qualifying percentage.'
        : 'Verifies required 10+2 subjects and minimum qualifying percentage.',
    },
    { title: `${examCode.replace(/_/g, ' ')} Rank Card & Admit Card / Hall Ticket`, requirement: 'Downloaded from the official examination authority portal.' },
    { title: 'Transfer Certificate (TC) & Conduct Certificate', requirement: 'Submitted in original during college reporting.' },
    { title: 'Study Certificates (Class VI–XII)', requirement: 'Required for state local-area verification (AU/SVU/OU).' },
    { title: 'Provisional Allotment Order & Reporting Slip', requirement: 'Generated after web-option / counselling seat allotment.' },
  ];
  if (isMedical) {
    required.push({
      title: 'Medical Fitness Certificate & Anti-Ragging Affidavit',
      requirement: 'Mandatory at the time of MBBS / BDS physical reporting at the medical college.',
    });
  }
  const conditional = [
    { title: 'Integrated Income Certificate', requirement: 'Only if applying for state fee reimbursement or income-based scholarships.' },
    { title: 'Caste / EWS Certificate', requirement: 'Only when claiming BC / SC / ST / EWS reservation categories.' },
    { title: 'Residence / Non-Local Certificate', requirement: 'Required for private-study / non-local status verification.' },
  ];
  const evidence = hybridSearch(`admission document checklist ${examCode}`, { topK: 3 });
  return { exam_code: examCode, required, conditional, evidence };
}

/**
 * Agent 7: Scholarship & Financial Guidance Agent
 */
export function runScholarshipAgent(query: string): {
  scholarships: Array<Record<string, unknown>>;
  evidence: RetrievedEvidence[];
} {
  const all = db.prepare('SELECT * FROM scholarships').all() as Array<Record<string, unknown>>;
  const evidence = hybridSearch(`scholarship fee reimbursement tuition ${query}`, { topK: 4 });
  return { scholarships: all, evidence };
}

/**
 * Agent 8: Admission Counselling Agent
 */
export function runCounsellingAgent(examCode = 'AP_EAPCET'): {
  exam: Record<string, unknown> | undefined;
  cycles: Array<Record<string, unknown>>;
  evidence: RetrievedEvidence[];
} {
  const exam = db.prepare('SELECT * FROM entrance_exams WHERE code = ?').get(examCode) as
    | Record<string, unknown>
    | undefined;
  const cycles = db
    .prepare('SELECT * FROM admission_cycles WHERE exam_code = ? ORDER BY academic_year DESC')
    .all(examCode) as Array<Record<string, unknown>>;
  const evidence = hybridSearch(`${examCode} web counselling registration seat allotment`, { topK: 4 });
  return { exam, cycles, evidence };
}

/**
 * Agent 9: College Comparison Agent (All Streams + Campus Life)
 */
export function runComparisonAgent(
  collegeCodes: string[],
  branch = 'CSE',
  examCode = 'AP_EAPCET',
  category = 'OC'
): {
  colleges: Array<Record<string, unknown>>;
  branch: string;
  category: string;
} {
  const cleanCodes = collegeCodes.slice(0, 4).map((c) => c.toUpperCase());
  if (cleanCodes.length === 0) return { colleges: [], branch, category };

  const placeholders = cleanCodes.map(() => '?').join(',');
  const baseRows = db
    .prepare(
      `SELECT col.*,
              fs.tuition_fee as annual_tuition_fee,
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
       LEFT JOIN fee_structures fs ON fs.college_id = col.id AND fs.academic_year = '2025-26'
       WHERE col.code IN (${placeholders})`
    )
    .all(...cleanCodes) as Array<Record<string, unknown>>;

  const enriched = baseRows.map((col) => {
    const courses = db
      .prepare(
        `SELECT crs.code, crs.short_name, cc.intake, cc.annual_tuition_fee
         FROM college_courses cc
         JOIN courses crs ON crs.id = cc.course_id
         WHERE cc.college_id = ?`
      )
      .all(col.id) as Array<{ code: string; short_name: string; intake: number; annual_tuition_fee: number }>;

    const targetBranch = courses.some((c) => c.code === branch.toUpperCase())
      ? branch.toUpperCase()
      : courses[0]?.code || branch.toUpperCase();

    const cutoffs = db
      .prepare(
        `SELECT hc.academic_year, hc.round, hc.category, hc.opening_rank, hc.closing_rank, hc.exam_code
         FROM historical_cutoffs hc
         JOIN courses crs ON crs.id = hc.course_id AND crs.code = ?
         WHERE hc.college_id = ? AND hc.category = ?
         ORDER BY hc.academic_year DESC`
      )
      .all(targetBranch, col.id, category.toUpperCase()) as Array<{
      academic_year: string;
      round: string;
      category: string;
      opening_rank: number;
      closing_rank: number;
      exam_code: string;
    }>;

    return {
      ...col,
      courses,
      compared_branch: targetBranch,
      branch_cutoffs: cutoffs,
      latest_closing_rank: cutoffs[0]?.closing_rank ?? null,
      campus_life: parseJsonSafe<CampusLifeInfo>(col.campus_life_json, {}),
      portal_check_steps: parseJsonSafe<string[]>(col.portal_check_steps_json, []),
    };
  });

  return { colleges: enriched, branch: branch.toUpperCase(), category: category.toUpperCase() };
}

/**
 * Agent 10: Evidence Verification Agent
 */
export function runEvidenceVerificationAgent(
  evidence: RetrievedEvidence[],
  hasStructuredDbEvidence: boolean
): {
  verifiedCitations: RetrievedEvidence[];
  hasSufficientEvidence: boolean;
  uncertaintyNotice: string | null;
} {
  const uniqueMap = new Map<number, RetrievedEvidence>();
  for (const item of evidence) {
    if (!uniqueMap.has(item.chunkId)) uniqueMap.set(item.chunkId, item);
  }
  const verifiedCitations = Array.from(uniqueMap.values()).slice(0, 6);
  const hasSufficientEvidence = verifiedCitations.length > 0 || hasStructuredDbEvidence;
  const uncertaintyNotice = hasSufficientEvidence
    ? null
    : 'I could not verify this information from the available official sources.';

  return { verifiedCitations, hasSufficientEvidence, uncertaintyNotice };
}
