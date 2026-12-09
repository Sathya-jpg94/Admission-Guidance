import {
  extractValidatedGenUiBlocks,
  stripInvalidGenUiBlocks,
  type GenUiBlock,
} from '../../shared/genuiSchema.ts';
import type { RetrievedEvidence } from '../rag/hybridSearch.ts';

export interface QualityValidationReport {
  valid: boolean;
  sanitizedContent: string;
  validatedBlocks: GenUiBlock[];
  checks: {
    nonEmpty: boolean;
    balancedCodeFences: boolean;
    citationsVerified: boolean;
    genUiBlocksValid: boolean;
    noRawSystemLeak: boolean;
  };
  warnings: string[];
}

function balanceCodeFences(markdown: string): { text: string; wasBalanced: boolean } {
  const fenceMatches = markdown.match(/```/g);
  const count = fenceMatches ? fenceMatches.length : 0;
  if (count % 2 === 0) {
    return { text: markdown, wasBalanced: true };
  }
  return { text: `${markdown.trimEnd()}\n\`\`\``, wasBalanced: false };
}

function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function validateResponseQuality(params: {
  rawContent: string;
  attachedBlocks?: GenUiBlock[];
  citations?: RetrievedEvidence[];
}): QualityValidationReport {
  const warnings: string[] = [];
  let working = (params.rawContent || '').trim();

  // 1. Check non-empty
  const nonEmpty = working.length > 0;
  if (!nonEmpty) {
    warnings.push('Empty response generated.');
  }

  // 2. Strip any malformed ```genui blocks so raw JSON is never leaked to users
  const { blocks: inlineBlocks, invalidCount } = extractValidatedGenUiBlocks(working);
  if (invalidCount > 0) {
    warnings.push(`Removed ${invalidCount} malformed Generative UI block(s) and preserved readable Markdown.`);
    working = stripInvalidGenUiBlocks(working).trim();
  }

  // 3. Ensure balanced fenced code blocks
  const fenceCheck = balanceCodeFences(working);
  working = fenceCheck.text;
  if (!fenceCheck.wasBalanced) {
    warnings.push('Auto-closed an unclosed code fence for clean rendering.');
  }

  // 4. Verify citation URLs are safe HTTP(S)
  const citations = params.citations || [];
  const invalidCitations = citations.filter((c) => c.officialUrl && !isSafeHttpUrl(c.officialUrl));
  const citationsVerified = invalidCitations.length === 0;
  if (!citationsVerified) {
    warnings.push(`Detected ${invalidCitations.length} non-HTTP citation URL(s).`);
  }

  // 5. Check no internal system prompt / debug JSON leakage
  const noRawSystemLeak = !/<<SYSTEM_INSTRUCTION>>|Previous Conversation Context:\nUser:/i.test(working);

  // Merge inline validated blocks + deterministic tool-attached blocks (avoiding duplicate types with same title)
  const combinedBlocks: GenUiBlock[] = [];
  const seenKeys = new Set<string>();
  for (const b of [...(params.attachedBlocks || []), ...inlineBlocks]) {
    const key = `${b.type}:${'title' in b ? b.title : 'filename' in b ? b.filename : ''}`;
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      combinedBlocks.push(b);
    }
  }

  return {
    valid: nonEmpty && citationsVerified && noRawSystemLeak,
    sanitizedContent: working,
    validatedBlocks: combinedBlocks,
    checks: {
      nonEmpty,
      balancedCodeFences: fenceCheck.wasBalanced,
      citationsVerified,
      genUiBlocksValid: invalidCount === 0,
      noRawSystemLeak,
    },
    warnings,
  };
}
