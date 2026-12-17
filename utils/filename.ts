// Build human-browsable filenames for the on-disk receipts folder, in the
// form:   YYYY-MM-DD_Loan-Name[-Lender]_<original-name>.<ext>
//
// Example:  2026-12-16_Personal-loan-CIMB_cimb-transfer-dec.pdf
//
// The user asked for Option 3 — meaningful AND sortable in Explorer, at the
// cost of looking busy for very long original names. We cap total length so
// Windows path limits aren't a concern.

const MAX_LEN = 180; // leaves headroom inside Windows' 260-char path budget

const INVALID = /[\\/:*?"<>|\x00-\x1f]/g;

export interface FilenameInput {
  // 'YYYY-MM-DD' — payment date (date paid)
  date: string;
  loanName: string | undefined;
  lenderName: string | undefined;
  originalName: string;
}

export function buildReceiptFilename(
  input: FilenameInput,
  existing: Set<string>,
): string {
  const datePart = sanitizeSegment(input.date) || 'unknown-date';
  const loanLender = [input.loanName, input.lenderName]
    .filter(Boolean)
    .map(s => sanitizeSegment(s!))
    .filter(Boolean)
    .join('-') || 'unnamed';
  const { stem, ext } = splitExt(sanitizeSegment(input.originalName) || 'receipt');

  const base = `${datePart}_${loanLender}_${stem || 'receipt'}`;
  const truncated = base.length > MAX_LEN - ext.length - 2
    ? base.slice(0, MAX_LEN - ext.length - 2)
    : base;

  // Resolve collisions with -2, -3, ...
  let candidate = `${truncated}${ext}`;
  let n = 2;
  while (existing.has(candidate)) {
    const suffix = `-${n}${ext}`;
    const room = MAX_LEN - suffix.length;
    candidate = `${truncated.slice(0, room)}${suffix}`;
    n++;
  }
  return candidate;
}

function sanitizeSegment(s: string): string {
  return s
    .replace(INVALID, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[.\-\s]+|[.\-\s]+$/g, '');
}

function splitExt(name: string): { stem: string; ext: string } {
  const dot = name.lastIndexOf('.');
  if (dot <= 0 || dot === name.length - 1) return { stem: name, ext: '' };
  return { stem: name.slice(0, dot), ext: name.slice(dot).toLowerCase() };
}
