// acting_name is remembered per signed-in user (key = email from /api/me), never shared between users,
// and must be re-confirmed on the first open of each day (Asia/Bangkok).
const key = (email: string) => `actingName:${email.toLowerCase()}`;
export const bkkToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date());

function load(email: string): { name: string; confirmedOn: string } | null {
  try { const v = JSON.parse(localStorage.getItem(key(email)) ?? 'null'); return v && typeof v.name === 'string' ? v : null; } catch { return null; }
}
export const getActing = (email: string) => load(email)?.name ?? '';
export const actingConfirmedToday = (email: string) => load(email)?.confirmedOn === bkkToday();
export const saveActing = (email: string, name: string) => localStorage.setItem(key(email), JSON.stringify({ name: name.trim(), confirmedOn: bkkToday() }));
/** old shared key must never pre-fill another user's name */
export const clearLegacyActing = () => localStorage.removeItem('actingName');
