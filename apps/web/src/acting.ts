// acting_name is remembered per signed-in user (key = email from /api/me) and never shared between users.
// It is asked for only when a user first needs to save something (see NameModal in App.tsx).
const key = (email: string) => `actingName:${email.toLowerCase()}`;

export function getActing(email: string): string {
  const raw = localStorage.getItem(key(email));
  if (!raw) return '';
  try { const v = JSON.parse(raw); return typeof v === 'string' ? v : typeof v?.name === 'string' ? v.name : ''; } catch { return raw; }
}
export const saveActing = (email: string, name: string) => localStorage.setItem(key(email), JSON.stringify({ name: name.trim() }));
/** old shared key must never pre-fill another user's name */
export const clearLegacyActing = () => localStorage.removeItem('actingName');
