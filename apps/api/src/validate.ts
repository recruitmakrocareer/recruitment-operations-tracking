// Pure text validation for acting_name and Note (no imports; keep identical to apps/web/src/validate.ts).
// Rejects: < 2 chars after trim, no/too few letters, one repeated letter ("กกกก"), low-diversity mash ("หกกหก"),
// and keyboard mash typed on a single keyboard row ("sdasd", "ฟหกดฟ").
const ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm', 'ๆไำพะัีรนยบลฃ', 'ฟหกดเ้่าสวง', 'ผปแอิืทมใฝ'];

export type TextIssue = 'too_short' | 'few_letters' | 'invalid';
/** which text rule failed (the code behind textProblem's message), or null when the text is fine */
export function textIssue(raw: unknown): TextIssue | null {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (s.length < 2) return 'too_short';
  const letters = [...s.toLowerCase()].filter(c => /[\p{L}\p{M}]/u.test(c));
  if (letters.length < 2) return 'few_letters';
  const distinct = new Set(letters).size;
  if (distinct === 1) return 'invalid';
  if (letters.length >= 5 && distinct <= 2) return 'invalid';
  if (letters.length >= 4 && ROWS.some(row => letters.every(c => row.includes(c)))) return 'invalid';
  return null;
}
export function textProblem(raw: unknown, label: string): string | null {
  switch (textIssue(raw)) {
    case 'too_short': return `${label}ต้องมีอย่างน้อย 2 ตัวอักษร`;
    case 'few_letters': return `${label}ต้องมีตัวอักษรอย่างน้อย 2 ตัว`;
    case 'invalid': return `${label}ไม่ถูกต้อง กรุณากรอกข้อความจริง (ห้ามพิมพ์ตัวอักษรซ้ำหรือกดคีย์บอร์ดมั่ว)`;
    default: return null;
  }
}
