import type { GenUiBlock } from '../../shared/genuiSchema.ts';

export type UniversalIntent =
  | 'general_knowledge'
  | 'mathematics'
  | 'programming'
  | 'science_engineering'
  | 'academic_explanation'
  | 'research'
  | 'current_affairs'
  | 'college_admissions'
  | 'career_guidance'
  | 'business_analysis'
  | 'creative_writing'
  | 'data_analysis'
  | 'comparison'
  | 'planning_scheduling'
  | 'document_analysis'
  | 'casual_conversation';

export type QueryComplexity = 'simple' | 'moderate' | 'complex';
export type ModelTaskProfile = 'fast' | 'balanced' | 'coding_math' | 'deep_research';

export interface IntentClassification {
  intent: UniversalIntent;
  secondaryIntents: UniversalIntent[];
  complexity: QueryComplexity;
  taskProfile: ModelTaskProfile;
  capabilities: {
    useGeneralLlm: boolean;
    useHybridRag: boolean;
    useLiveWebSearch: boolean;
    useAdmissionAgents: boolean;
    useMathTool: boolean;
    useDataTool: boolean;
    useDocumentTool: boolean;
    suggestVisualGenUi: boolean;
  };
  reason: string;
}

export interface MathToolResult {
  toolUsed: 'deterministic_math_engine';
  kind: 'quadratic' | 'arithmetic' | 'statistics' | 'percentage';
  summary: string;
  steps: { title: string; detail: string; formula?: string }[];
  finalAnswer: string;
  genUiBlock?: GenUiBlock;
}

export interface DataAnalysisToolResult {
  toolUsed: 'structured_data_analyzer';
  summary: string;
  rowCount: number;
  columns: string[];
  numericStats: Array<{
    column: string;
    count: number;
    min: number;
    max: number;
    mean: number;
    median: number;
    sum: number;
  }>;
  genUiBlocks: GenUiBlock[];
}

const ADMISSION_STRONG_RE =
  /\b(eapcet|eamcet|ap\s?eapcet|ts\s?eapcet|tg\s?eapcet|ecet|icet|pgcet|neet\s?ug|josaa|csab|apsche|tsche|tgeapcet|mcc|nmc|jnanabhumi|epass|convener\s?quota|management\s?quota|web\s?options|web\s?counselling|seat\s?allotment|closing\s?rank|cutoff\s?rank|last\s?rank|jntu[kah]?|svu|au\s?region|ou\s?region|vvit|rvr\s?jc|cbit|vasavi|vnr\s?vjiet|griet|kmit|srkr|gvpce|gayatri\s?vidya|acsr\s?nellore|osmania\s?medical|gandhi\s?medical|andhra\s?medical|guntur\s?medical)\b/i;

const ADMISSION_CONTEXT_RE =
  /\b(college|colleges|admission|admissions|counselling|counseling|cutoff|cutoffs|rank|ranks|branch|branches|scholarship|scholarships|hostel\s?fee|tuition\s?fee|b\.?tech|mbbs|bds|b\.?pharm|mba|mca|nirf|naac|aicte|ugc|seat\s?matrix|fee\s?reimbursement|eligibility)\b/i;

const ADMISSION_REGION_OR_PROFILE_RE =
  /\b(andhra|telangana|hyderabad|vijayawada|visakhapatnam|vizag|guntur|tirupati|warangal|nellore|kakinada|oc|bc-[a-e]|ews|sc|st|budget|lakh|lakhs|₹|inr|per\s?year|fees?)\b/i;

const CASUAL_RE =
  /^\s*(hi|hello|hey|hii+|yo|good\s?(morning|afternoon|evening|night)|how\s+are\s+you|what'?s\s+up|thanks|thank\s+you|ok|okay|cool|nice|who\s+are\s+you|what\s+can\s+you\s+do|bye|goodbye)[!?. ]*$/i;

const MATH_RE =
  /\b(solve|equation|quadratic|polynomial|integral|derivative|differentiate|integrate|matrix|determinant|eigenvalue|probability|permutation|combination|trigonometry|logarithm|algebra|calculus|geometry|theorem|proof|factorize|simplify|roots\s+of|calculate|compute|standard\s+deviation|variance|mean|median|emi|compound\s+interest)\b|[0-9]\s*[\^*/+-]\s*[0-9]|x\^2|x²/i;

const PROGRAMMING_RE =
  /\b(code|program|implement|function|algorithm|debug|bug|error|exception|stack\s?trace|compile|runtime|binary\s?search|quicksort|mergesort|dynamic\s?programming|recursion|linked\s?list|tree|graph|hash\s?map|api|rest|graphql|sql|regex|docker|kubernetes|git|react|typescript|javascript|python|java|c\+\+|rust|golang|go\s+lang|node\.?js|fastapi|express|html|css|tailwind|dsa|leetcode|time\s?complexity|big\s?o)\b/i;

const CURRENT_AFFAIRS_RE =
  /\b(latest|today|yesterday|this\s+week|this\s+month|current|2025|2026|2027|recent|breaking|news|live\s+score|stock\s+price|weather|update|updates|schedule|notification|released|announced|new\s+rules)\b/i;

const COMPARISON_RE =
  /\b(vs\.?|versus|compare|comparison|difference\s+between|pros\s+and\s+cons|better\s+than|trade-?offs|which\s+is\s+better)\b/i;

const PLANNING_RE =
  /\b(plan|roadmap|schedule|timetable|study\s+plan|itinerary|30-?day|60-?day|90-?day|week\s+by\s+week|day\s+by\s+day|timeline|checklist|milestone|preparation\s+strategy)\b/i;

const CREATIVE_RE =
  /\b(write\s+(an?|the)\s+(email|letter|essay|story|poem|speech|cover\s+letter|blog|post|script|bio|proposal|cold\s+email|linkedin)|draft\s+(an?|the)\s+(email|message|letter|proposal)|rewrite|polish\s+my|creative\s+writing)\b/i;

const DATA_ANALYSIS_RE =
  /\b(analyze|analyse|dataset|csv|json\s+data|plot|chart|graph|visualize|visualise|bar\s+chart|line\s+chart|pie\s+chart|trend|trends|metrics|kpi|sales\s+data|revenue\s+data|statistics|summary\s+stats)\b/i;

const ARCHITECTURE_OR_SCIENCE_RE =
  /\b(architecture|system\s+design|microservices|diagram|flowchart|sequence\s+diagram|computer\s+networks|tcp\/ip|osi\s+model|http|dns|database\s+index|physics|chemistry|biology|quantum|thermodynamics|circuit|neural\s+network|transformer|machine\s+learning|artificial\s+intelligence|deep\s+learning|operating\s+system|distributed\s+system)\b/i;

const CAREER_RE =
  /\b(career|resume|cv|interview|internship|job\s+search|salary|software\s+engineer|data\s+scientist|product\s+manager|switch\s+career|portfolio|placement|placements)\b/i;

const BUSINESS_RE =
  /\b(business\s+model|swot|market\s+analysis|startup|saas|pricing\s+strategy|unit\s+economics|cac|ltv|roi|revenue\s+model|go-?to-?market|competitor\s+analysis|financial\s+model)\b/i;

const RESEARCH_RE =
  /\b(research|literature\s+review|paper|citation|citations|methodology|hypothesis|systematic\s+review|meta-?analysis|benchmark|empirical|survey\s+of)\b/i;

const DOCUMENT_RE =
  /\b(uploaded\s+(file|doc|document|pdf|csv)|this\s+(file|document|pdf|csv|attachment)|summarize\s+(this|the)\s+(file|document|pdf|attachment)|extract\s+from\s+(the\s+)?(file|document|pdf))\b/i;

export function hasInlineStructuredDataset(text: string): boolean {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length >= 3) {
    const commaRows = lines.filter((l) => l.includes(',') && /\d/.test(l));
    if (commaRows.length >= 2) return true;
    const kvRows = lines.filter((l) => /^[A-Za-z0-9 _()-]{1,40}\s*[:=-]\s*[$₹€]?\d/.test(l));
    if (kvRows.length >= 3) return true;
  }
  // Inline JSON array with objects
  if (/\[\s*\{[\s\S]*\}\s*\]/.test(text)) return true;
  return false;
}

export function classifyUniversalIntent(params: {
  message: string;
  hasAttachment?: boolean;
  attachmentName?: string;
  history?: { role: string; content: string }[];
  liveWebSearchEnabled?: boolean;
}): IntentClassification {
  const raw = params.message.trim();
  const lower = raw.toLowerCase();
  const hasAttachment = Boolean(params.hasAttachment);
  const attachmentIsCsvOrJson = Boolean(
    params.attachmentName && /\.(csv|json|tsv)$/i.test(params.attachmentName)
  );
  const inlineData = hasInlineStructuredDataset(raw);

  // 1. Casual greetings & short social turns — fast direct LLM, zero RAG/tools
  if (!hasAttachment && CASUAL_RE.test(raw)) {
    return {
      intent: 'casual_conversation',
      secondaryIntents: [],
      complexity: 'simple',
      taskProfile: 'fast',
      capabilities: {
        useGeneralLlm: true,
        useHybridRag: false,
        useLiveWebSearch: false,
        useAdmissionAgents: false,
        useMathTool: false,
        useDataTool: false,
        useDocumentTool: false,
        suggestVisualGenUi: false,
      },
      reason: 'Short conversational message; direct fast response without retrieval overhead.',
    };
  }

  // Check recent conversation context ONLY for follow-up continuity when message is short & ambiguous
  const recentAssistantContext =
    raw.length < 90 && params.history && params.history.length > 0
      ? params.history
          .slice(-2)
          .map((h) => h.content)
          .join(' ')
      : '';
  const isExplicitFollowUp =
    /^(tell me more|explain further|continue|what about|compare them|and fees|cutoff|more details|expand|elaborate|give examples|show a chart|make a table)/i.test(
      raw
    );

  // 2. Detect Admission domain strictly (never hijack unrelated queries!)
  const strongAdmission = ADMISSION_STRONG_RE.test(raw);
  const moderateAdmission =
    ADMISSION_CONTEXT_RE.test(raw) &&
    (ADMISSION_REGION_OR_PROFILE_RE.test(raw) ||
      /\b(recommend|suggest|best|top|list|eligible|chances|safe|target|reach|counselling|cutoff|allotment|portal|official)\b/i.test(
        raw
      ));
  const followUpAdmission =
    isExplicitFollowUp &&
    ADMISSION_STRONG_RE.test(recentAssistantContext) &&
    !PROGRAMMING_RE.test(raw) &&
    !MATH_RE.test(raw);

  const isAdmission = strongAdmission || moderateAdmission || followUpAdmission;

  // 3. Detect secondary & primary domain signals
  const signals: UniversalIntent[] = [];
  if (hasAttachment || DOCUMENT_RE.test(raw)) signals.push('document_analysis');
  if (isAdmission) signals.push('college_admissions');
  if (inlineData || attachmentIsCsvOrJson || DATA_ANALYSIS_RE.test(raw)) signals.push('data_analysis');
  if (MATH_RE.test(raw) && !isAdmission) signals.push('mathematics');
  if (PROGRAMMING_RE.test(raw)) signals.push('programming');
  if (COMPARISON_RE.test(raw)) signals.push('comparison');
  if (PLANNING_RE.test(raw)) signals.push('planning_scheduling');
  if (CREATIVE_RE.test(raw)) signals.push('creative_writing');
  if (ARCHITECTURE_OR_SCIENCE_RE.test(raw)) signals.push('science_engineering');
  if (CAREER_RE.test(raw)) signals.push('career_guidance');
  if (BUSINESS_RE.test(raw)) signals.push('business_analysis');
  if (RESEARCH_RE.test(raw)) signals.push('research');
  if (CURRENT_AFFAIRS_RE.test(raw)) signals.push('current_affairs');
  if (/\b(explain|what is|how does|why does|define|overview|concepts?|fundamentals|tutorial)\b/i.test(raw)) {
    signals.push('academic_explanation');
  }

  // Determine primary intent with clear priority
  let primary: UniversalIntent = 'general_knowledge';
  if (hasAttachment && !isAdmission && !attachmentIsCsvOrJson) {
    primary = 'document_analysis';
  } else if (inlineData || attachmentIsCsvOrJson || (DATA_ANALYSIS_RE.test(raw) && !isAdmission)) {
    primary = 'data_analysis';
  } else if (isAdmission) {
    primary = 'college_admissions';
  } else if (MATH_RE.test(raw) && !PROGRAMMING_RE.test(raw)) {
    primary = 'mathematics';
  } else if (PROGRAMMING_RE.test(raw) && !PLANNING_RE.test(raw)) {
    primary = 'programming';
  } else if (PLANNING_RE.test(raw)) {
    primary = 'planning_scheduling';
  } else if (COMPARISON_RE.test(raw)) {
    primary = 'comparison';
  } else if (CREATIVE_RE.test(raw)) {
    primary = 'creative_writing';
  } else if (ARCHITECTURE_OR_SCIENCE_RE.test(raw)) {
    primary = 'science_engineering';
  } else if (BUSINESS_RE.test(raw)) {
    primary = 'business_analysis';
  } else if (CAREER_RE.test(raw)) {
    primary = 'career_guidance';
  } else if (RESEARCH_RE.test(raw)) {
    primary = 'research';
  } else if (CURRENT_AFFAIRS_RE.test(raw)) {
    primary = 'current_affairs';
  } else if (signals.includes('academic_explanation')) {
    primary = 'academic_explanation';
  }

  const secondaryIntents = Array.from(new Set(signals.filter((s) => s !== primary)));

  // Complexity estimation
  const wordCount = raw.split(/\s+/).filter(Boolean).length;
  const multiPart =
    (raw.match(/\b(and|also|plus|with|including|step-by-step|architecture|compare|diagram|chart|plan)\b/gi)
      ?.length ?? 0) >= 2;

  let complexity: QueryComplexity = 'moderate';
  if (
    wordCount <= 8 &&
    !isAdmission &&
    !hasAttachment &&
    !inlineData &&
    !multiPart &&
    (primary === 'general_knowledge' || primary === 'academic_explanation' || primary === 'creative_writing')
  ) {
    complexity = 'simple';
  } else if (
    wordCount > 24 ||
    multiPart ||
    isAdmission ||
    primary === 'data_analysis' ||
    primary === 'research' ||
    primary === 'planning_scheduling' ||
    primary === 'science_engineering' ||
    hasAttachment
  ) {
    complexity = 'complex';
  }

  const needsFreshWeb =
    Boolean(params.liveWebSearchEnabled) &&
    (primary === 'current_affairs' ||
      CURRENT_AFFAIRS_RE.test(raw) ||
      (isAdmission && /\b(latest|2026|2027|notification|schedule|dates|update|news|official)\b/i.test(raw)));

  const useMathTool =
    primary === 'mathematics' ||
    (/\b(quadratic|solve\s+for\s+x|roots\s+of|calculate|emi|compound\s+interest)\b/i.test(lower) &&
      /\d/.test(raw));

  const useDataTool = primary === 'data_analysis' && (inlineData || attachmentIsCsvOrJson);
  const useDocumentTool = hasAttachment;
  const useAdmissionAgents = isAdmission;
  // Use Hybrid RAG ONLY for college admissions OR explicit institutional knowledge queries
  const useHybridRag = isAdmission;

  const suggestVisualGenUi =
    primary === 'data_analysis' ||
    primary === 'comparison' ||
    primary === 'planning_scheduling' ||
    primary === 'mathematics' ||
    /\b(chart|graph|diagram|flowchart|architecture|timeline|roadmap|table|compare|visual|visualize|steps|step-by-step)\b/i.test(
      raw
    );

  let taskProfile: ModelTaskProfile = 'balanced';
  if (complexity === 'simple' && !useMathTool && !useAdmissionAgents) {
    taskProfile = 'fast';
  } else if (primary === 'programming' || primary === 'mathematics' || primary === 'data_analysis') {
    taskProfile = 'coding_math';
  } else if (
    primary === 'research' ||
    primary === 'science_engineering' ||
    primary === 'college_admissions' ||
    complexity === 'complex'
  ) {
    taskProfile = 'deep_research';
  }

  const reason = `Detected ${primary.replace(/_/g, ' ')} (${complexity})${
    secondaryIntents.length ? ` with ${secondaryIntents.slice(0, 2).join(', ')}` : ''
  }.`;

  return {
    intent: primary,
    secondaryIntents,
    complexity,
    taskProfile,
    capabilities: {
      useGeneralLlm: true,
      useHybridRag,
      useLiveWebSearch: needsFreshWeb,
      useAdmissionAgents,
      useMathTool,
      useDataTool,
      useDocumentTool,
      suggestVisualGenUi,
    },
    reason,
  };
}

// ============================================================================
// SAFE DETERMINISTIC MATH ENGINE (NO eval / NO new Function)
// ============================================================================

interface Token {
  type: 'number' | 'op' | 'fn' | 'lparen' | 'rparen';
  value: string;
}

const MATH_CONSTANTS: Record<string, number> = {
  pi: Math.PI,
  e: Math.E,
};

const MATH_FUNCTIONS: Record<string, (x: number) => number> = {
  sqrt: Math.sqrt,
  abs: Math.abs,
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  log: Math.log10,
  ln: Math.log,
  floor: Math.floor,
  ceil: Math.ceil,
  round: Math.round,
};

function tokenizeMathExpression(expr: string): Token[] | null {
  const cleaned = expr.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').trim();
  const tokens: Token[] = [];
  let i = 0;

  while (i < cleaned.length) {
    const ch = cleaned[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let num = '';
      while (i < cleaned.length && /[0-9.]/.test(cleaned[i])) {
        num += cleaned[i];
        i += 1;
      }
      if (!Number.isFinite(Number(num))) return null;
      tokens.push({ type: 'number', value: num });
      continue;
    }
    if (/[a-zA-Z]/.test(ch)) {
      let ident = '';
      while (i < cleaned.length && /[a-zA-Z]/.test(cleaned[i])) {
        ident += cleaned[i].toLowerCase();
        i += 1;
      }
      if (ident in MATH_CONSTANTS) {
        tokens.push({ type: 'number', value: String(MATH_CONSTANTS[ident]) });
      } else if (ident in MATH_FUNCTIONS) {
        tokens.push({ type: 'fn', value: ident });
      } else {
        return null;
      }
      continue;
    }
    if ('+-*/^%'.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i += 1;
      continue;
    }
    if (ch === '(') {
      tokens.push({ type: 'lparen', value: '(' });
      i += 1;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen', value: ')' });
      i += 1;
      continue;
    }
    return null;
  }
  return tokens.length > 0 ? tokens : null;
}

export function evaluateSafeArithmetic(expr: string): number | null {
  const tokens = tokenizeMathExpression(expr);
  if (!tokens) return null;
  let pos = 0;

  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  function parseExpression(): number {
    let left = parseTerm();
    while (peek()?.type === 'op' && (peek().value === '+' || peek().value === '-')) {
      const op = consume().value;
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseTerm(): number {
    let left = parsePower();
    while (
      peek()?.type === 'op' &&
      (peek().value === '*' || peek().value === '/' || peek().value === '%')
    ) {
      const op = consume().value;
      const right = parsePower();
      if (op === '*') left *= right;
      else if (op === '/') {
        if (right === 0) throw new Error('Division by zero');
        left /= right;
      } else left %= right;
    }
    return left;
  }

  function parsePower(): number {
    const base = parseUnary();
    if (peek()?.type === 'op' && peek().value === '^') {
      consume();
      const exponent = parsePower();
      return Math.pow(base, exponent);
    }
    return base;
  }

  function parseUnary(): number {
    if (peek()?.type === 'op' && (peek().value === '+' || peek().value === '-')) {
      const op = consume().value;
      const val = parseUnary();
      return op === '-' ? -val : val;
    }
    return parsePrimary();
  }

  function parsePrimary(): number {
    const tok = peek();
    if (!tok) throw new Error('Unexpected end of expression');
    if (tok.type === 'number') {
      consume();
      return Number(tok.value);
    }
    if (tok.type === 'fn') {
      const fnName = consume().value;
      if (peek()?.type !== 'lparen') throw new Error('Expected parenthesis after function');
      consume();
      const arg = parseExpression();
      if (peek()?.type !== 'rparen') throw new Error('Missing closing parenthesis');
      consume();
      return MATH_FUNCTIONS[fnName](arg);
    }
    if (tok.type === 'lparen') {
      consume();
      const val = parseExpression();
      if (peek()?.type !== 'rparen') throw new Error('Missing closing parenthesis');
      consume();
      return val;
    }
    throw new Error('Unexpected token');
  }

  try {
    const value = parseExpression();
    if (pos !== tokens.length || !Number.isFinite(value)) return null;
    return value;
  } catch {
    return null;
  }
}

function formatCleanNumber(n: number): string {
  if (Math.abs(n - Math.round(n)) < 1e-9) return String(Math.round(n));
  return Number(n.toFixed(6)).toString();
}

function parseQuadraticCoefficients(text: string): { a: number; b: number; c: number } | null {
  const normalized = text
    .replace(/²/g, '^2')
    .replace(/−/g, '-')
    .replace(/\s+/g, '');

  // Match pattern like 2x^2-5x+3=0 or x^2+5x+6=0 or x^2-9=0
  const eqMatch = normalized.match(/([+-]?\d*\.?\d*)x\^2([+-]\d*\.?\d*x)?([+-]\d+\.?\d*)?=(0|[+-]?\d+\.?\d*)/i);
  if (!eqMatch) return null;

  const parseCoeff = (raw: string | undefined, defaultVal: number): number => {
    if (!raw) return defaultVal;
    const cleaned = raw.replace(/x/i, '');
    if (cleaned === '' || cleaned === '+') return 1;
    if (cleaned === '-') return -1;
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : defaultVal;
  };

  const a = parseCoeff(eqMatch[1], 1);
  if (a === 0) return null;
  const b = eqMatch[2] ? parseCoeff(eqMatch[2], 0) : 0;
  const cLeft = eqMatch[3] ? Number(eqMatch[3]) : 0;
  const rhs = eqMatch[4] ? Number(eqMatch[4]) : 0;
  const c = cLeft - rhs;

  if (!Number.isFinite(a) || !Number.isFinite(b) || !Number.isFinite(c)) return null;
  return { a, b, c };
}

export function runMathTool(message: string): MathToolResult | null {
  // 1. Quadratic equation solver
  const quad = parseQuadraticCoefficients(message);
  if (quad) {
    const { a, b, c } = quad;
    const disc = b * b - 4 * a * c;
    const twoA = 2 * a;
    let finalAnswer = '';
    const steps: { title: string; detail: string; formula?: string }[] = [
      {
        title: 'Identify coefficients',
        detail: `Write the equation in standard form ax² + bx + c = 0.`,
        formula: `a = ${formatCleanNumber(a)},\\; b = ${formatCleanNumber(b)},\\; c = ${formatCleanNumber(c)}`,
      },
      {
        title: 'Compute the discriminant (Δ)',
        detail: `Substitute a, b, and c into Δ = b² − 4ac.`,
        formula: `\\Delta = (${formatCleanNumber(b)})^2 - 4(${formatCleanNumber(a)})(${formatCleanNumber(c)}) = ${formatCleanNumber(disc)}`,
      },
    ];

    if (disc > 0) {
      const sqrtD = Math.sqrt(disc);
      const x1 = (-b + sqrtD) / twoA;
      const x2 = (-b - sqrtD) / twoA;
      finalAnswer = `x₁ = ${formatCleanNumber(x1)}, x₂ = ${formatCleanNumber(x2)} (two distinct real roots)`;
      steps.push({
        title: 'Apply the quadratic formula',
        detail: `Since Δ > 0, there are two distinct real roots.`,
        formula: `x = \\frac{${formatCleanNumber(-b)} \\pm \\sqrt{${formatCleanNumber(disc)}}}{${formatCleanNumber(twoA)}} \\Rightarrow x_1 = ${formatCleanNumber(x1)},\\; x_2 = ${formatCleanNumber(x2)}`,
      });
    } else if (disc === 0) {
      const x = -b / twoA;
      finalAnswer = `x = ${formatCleanNumber(x)} (one repeated real root)`;
      steps.push({
        title: 'Apply the quadratic formula',
        detail: `Since Δ = 0, there is one repeated real root.`,
        formula: `x = \\frac{${formatCleanNumber(-b)}}{${formatCleanNumber(twoA)}} = ${formatCleanNumber(x)}`,
      });
    } else {
      const realPart = -b / twoA;
      const imagPart = Math.sqrt(-disc) / Math.abs(twoA);
      finalAnswer = `x = ${formatCleanNumber(realPart)} ± ${formatCleanNumber(imagPart)}i (complex conjugate roots)`;
      steps.push({
        title: 'Apply the quadratic formula (complex roots)',
        detail: `Since Δ < 0, the roots are complex conjugates.`,
        formula: `x = ${formatCleanNumber(realPart)} \\pm ${formatCleanNumber(imagPart)}i`,
      });
    }

    return {
      toolUsed: 'deterministic_math_engine',
      kind: 'quadratic',
      summary: `Solved ${formatCleanNumber(a)}x² + (${formatCleanNumber(b)})x + (${formatCleanNumber(c)}) = 0 deterministically: ${finalAnswer}.`,
      steps,
      finalAnswer,
      genUiBlock: {
        type: 'calculator',
        title: 'Interactive Quadratic Equation Solver',
        subtitle: 'Adjust coefficients a, b, and c to inspect the discriminant and roots live.',
        mode: 'quadratic',
        defaults: { a, b, c },
      },
    };
  }

  // 2. Percentage query ("what is 18% of 4500")
  const pctMatch = message.match(/(\d+(?:\.\d+)?)\s*%\s*of\s*[$₹€]?\s*(\d[\d,]*(?:\.\d+)?)/i);
  if (pctMatch) {
    const pct = Number(pctMatch[1]);
    const base = Number(pctMatch[2].replace(/,/g, ''));
    if (Number.isFinite(pct) && Number.isFinite(base)) {
      const result = (pct / 100) * base;
      return {
        toolUsed: 'deterministic_math_engine',
        kind: 'percentage',
        summary: `${pct}% of ${base} = ${formatCleanNumber(result)}`,
        steps: [
          {
            title: 'Convert percentage to decimal',
            detail: `${pct}% = ${formatCleanNumber(pct / 100)}`,
          },
          {
            title: 'Multiply by base value',
            detail: `${formatCleanNumber(pct / 100)} × ${base} = ${formatCleanNumber(result)}`,
          },
        ],
        finalAnswer: formatCleanNumber(result),
        genUiBlock: {
          type: 'calculator',
          title: 'Interactive Percentage Calculator',
          mode: 'percentage',
          defaults: { percent: pct, base },
        },
      };
    }
  }

  // 3. Direct arithmetic expression inside prompt
  const exprMatch = message.match(
    /(?:calculate|compute|evaluate|what\s+is|solve)?\s*([0-9(][0-9a-zA-Z.+\-*/^%()×÷−\s]{2,64}[0-9)])/i
  );
  if (exprMatch) {
    const candidate = exprMatch[1].trim();
    if (/[+\-*/^%×÷−]/.test(candidate)) {
      const value = evaluateSafeArithmetic(candidate);
      if (value !== null) {
        return {
          toolUsed: 'deterministic_math_engine',
          kind: 'arithmetic',
          summary: `${candidate} = ${formatCleanNumber(value)}`,
          steps: [
            {
              title: 'Exact deterministic evaluation',
              detail: `Evaluated expression safely with standard operator precedence.`,
              formula: `${candidate} = ${formatCleanNumber(value)}`,
            },
          ],
          finalAnswer: formatCleanNumber(value),
        };
      }
    }
  }

  return null;
}

// ============================================================================
// STRUCTURED DATA ANALYSIS TOOL (CSV / JSON / KEY-VALUE TABLES)
// ============================================================================

function computeMedian(sorted: number[]): number {
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function parseStructuredRows(rawText: string): {
  columns: string[];
  rows: Record<string, string | number>[];
} | null {
  // 1. Try JSON array
  const jsonMatch = rawText.match(/\[\s*\{[\s\S]*?\}\s*\]/);
  if (jsonMatch) {
    try {
      const arr = JSON.parse(jsonMatch[0]);
      if (Array.isArray(arr) && arr.length >= 2 && typeof arr[0] === 'object' && arr[0] !== null) {
        const columns = Array.from(
          new Set(arr.flatMap((row: Record<string, unknown>) => Object.keys(row)))
        ).slice(0, 8);
        const rows = arr.slice(0, 40).map((row: Record<string, unknown>) => {
          const clean: Record<string, string | number> = {};
          for (const col of columns) {
            const v = row[col];
            if (typeof v === 'number' && Number.isFinite(v)) clean[col] = v;
            else if (typeof v === 'string') {
              const num = Number(v.replace(/[₹$,%\s]/g, ''));
              clean[col] = v.trim() !== '' && Number.isFinite(num) && /^-?\d/.test(v.replace(/[₹$,\s]/g, '')) ? num : v;
            } else {
              clean[col] = String(v ?? '');
            }
          }
          return clean;
        });
        return { columns, rows };
      }
    } catch {
      // fall through
    }
  }

  // 2. Try CSV lines
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const csvLines = lines.filter((l) => l.includes(',') && !l.startsWith('#') && !l.startsWith('```'));
  if (csvLines.length >= 3) {
    const headerParts = csvLines[0].split(',').map((h) => h.trim().replace(/^["']|["']$/g, ''));
    if (headerParts.length >= 2 && headerParts.length <= 10) {
      const dataRows: Record<string, string | number>[] = [];
      for (const line of csvLines.slice(1, 41)) {
        const cells = line.split(',').map((c) => c.trim().replace(/^["']|["']$/g, ''));
        if (cells.length !== headerParts.length) continue;
        const row: Record<string, string | number> = {};
        headerParts.forEach((col, idx) => {
          const rawCell = cells[idx] ?? '';
          const numericStr = rawCell.replace(/[₹$,%\s]/g, '');
          const num = Number(numericStr);
          row[col] = numericStr !== '' && Number.isFinite(num) && /^-?\d+(\.\d+)?$/.test(numericStr) ? num : rawCell;
        });
        dataRows.push(row);
      }
      if (dataRows.length >= 2) {
        return { columns: headerParts, rows: dataRows };
      }
    }
  }

  // 3. Try Key: Value lines (e.g., "Jan: 120\nFeb: 150\nMar: 190")
  const kvPairs: Record<string, string | number>[] = [];
  for (const line of lines) {
    const m = line.match(/^[-*•]?\s*([A-Za-z0-9 _()-]{1,36})\s*[:=-]\s*[$₹€]?\s*(-?\d[\d,]*(?:\.\d+)?)\s*%?$/);
    if (m) {
      const val = Number(m[2].replace(/,/g, ''));
      if (Number.isFinite(val)) {
        kvPairs.push({ label: m[1].trim(), value: val });
      }
    }
  }
  if (kvPairs.length >= 3) {
    return { columns: ['label', 'value'], rows: kvPairs.slice(0, 40) };
  }

  return null;
}

const CHART_PALETTE = ['#38bdf8', '#818cf8', '#34d399', '#fbbf24', '#f472b6', '#a78bfa'];

export function runDataAnalysisTool(
  message: string,
  attachmentText?: string
): DataAnalysisToolResult | null {
  const combinedSource = attachmentText ? `${message}\n\n${attachmentText}` : message;
  const parsed = parseStructuredRows(combinedSource);
  if (!parsed || parsed.rows.length < 2) return null;

  const { columns, rows } = parsed;
  const numericColumns = columns.filter((col) => {
    const nums = rows.filter((r) => typeof r[col] === 'number');
    return nums.length >= Math.ceil(rows.length * 0.7);
  });

  if (numericColumns.length === 0) return null;

  const labelColumn = columns.find((col) => !numericColumns.includes(col)) ?? columns[0];
  const numericStats = numericColumns.slice(0, 4).map((col) => {
    const vals = rows.map((r) => Number(r[col])).filter((n) => Number.isFinite(n));
    const sorted = [...vals].sort((a, b) => a - b);
    const sum = vals.reduce((acc, v) => acc + v, 0);
    return {
      column: col,
      count: vals.length,
      min: sorted[0] ?? 0,
      max: sorted[sorted.length - 1] ?? 0,
      mean: vals.length ? Number((sum / vals.length).toFixed(2)) : 0,
      median: vals.length ? Number(computeMedian(sorted).toFixed(2)) : 0,
      sum: Number(sum.toFixed(2)),
    };
  });

  const wantsPie = /\bpie\s+chart\b/i.test(message);
  const wantsLine = /\b(line\s+chart|trend|over\s+time|monthly|quarterly|yearly|day)\b/i.test(message);
  const chartType: 'bar' | 'line' | 'area' | 'pie' = wantsPie
    ? 'pie'
    : wantsLine
      ? 'line'
      : 'bar';

  const chartSeries = numericColumns.slice(0, 4).map((col, idx) => ({
    key: col,
    label: col.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
    color: CHART_PALETTE[idx % CHART_PALETTE.length],
  }));

  const chartBlock: GenUiBlock = {
    type: 'chart',
    title: `Interactive ${chartType.charAt(0).toUpperCase() + chartType.slice(1)} Chart`,
    subtitle: `Computed from ${rows.length} structured records across ${numericColumns.join(', ')}`,
    chartType,
    xKey: labelColumn,
    series: chartSeries,
    data: rows,
    caption: 'Deterministic values parsed directly from the provided dataset.',
  };

  const statsSummary = numericStats
    .map(
      (s) =>
        `${s.column}: count=${s.count}, min=${s.min}, max=${s.max}, mean=${s.mean}, median=${s.median}, sum=${s.sum}`
    )
    .join(' | ');

  return {
    toolUsed: 'structured_data_analyzer',
    summary: `Parsed ${rows.length} rows (${columns.join(', ')}). ${statsSummary}`,
    rowCount: rows.length,
    columns,
    numericStats,
    genUiBlocks: [chartBlock],
  };
}
