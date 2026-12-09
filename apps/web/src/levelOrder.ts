/** Seniority order of position levels in the list (most senior first). Edit this one array to change the default order. */
export const LEVEL_ORDER = ['SGM', 'ASGM', 'Sales Manager', 'Order Fulfillment Manager', 'Fresh Manager', 'Section Manager'] as const;

const norm = (s: string | null | undefined) => (s ?? '').trim().toLowerCase();
/** rank of a level; unknown levels come after every listed one */
export const levelRank = (level: string | null | undefined): number => {
  const i = LEVEL_ORDER.findIndex(l => norm(l) === norm(level));
  return i < 0 ? LEVEL_ORDER.length : i;
};
