// MOCK-ONLY recruiter identity. Canonical name = what the leaderboard groups by.
// Only an explicit, confirmed alias map merges names. No fuzzy / AI / case-insensitive matching. Production Recruiter Master ID mapping is NOT implemented here (separate track).
export const MOCK_ALIAS: Readonly<Record<string, string>> = Object.freeze({ Tee: 'Thaworn Saelim' });
/** canonical recruiter name, or null when there is no (valid) assigned recruiter */
export function canonicalRecruiter(name: string | null | undefined): string | null {
  if (name === null || name === undefined) return null;
  const n = name.trim();
  if (n === '') return null;
  return Object.prototype.hasOwnProperty.call(MOCK_ALIAS, n) ? MOCK_ALIAS[n] : n;
}
