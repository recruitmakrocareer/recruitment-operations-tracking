// Pure text validation for Note / free text. Same rules as apps/api/src/validate.ts; only the message language differs (this copy follows the viewer: Thai for store HR, English otherwise).
import { T } from './labels';
// Rejects: < 2 chars after trim, no/too few letters, one repeated letter ("กกกก"), low-diversity mash ("หกกหก"),
// and keyboard mash typed on a single keyboard row ("sdasd", "ฟหกดฟ").
const ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm', 'ๆไำพะัีรนยบลฃ', 'ฟหกดเ้่าสวง', 'ผปแอิืทมใฝ'];

export function textProblem(raw: unknown, label: string): string | null {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (s.length < 2) return T.check.min2(label);
  const letters = [...s.toLowerCase()].filter(c => /[\p{L}\p{M}]/u.test(c));
  const invalid = T.check.invalid(label);
  if (letters.length < 2) return T.check.letters2(label);
  const distinct = new Set(letters).size;
  if (distinct === 1) return invalid;
  if (letters.length >= 5 && distinct <= 2) return invalid;
  if (letters.length >= 4 && ROWS.some(row => letters.every(c => row.includes(c)))) return invalid;
  return null;
}
