// The "acting name" feature was removed: changes are recorded under the signed-in user. Old browser values are deleted on load.
export function clearActing(): void {
  for (const k of Object.keys(localStorage)) if (k === 'actingName' || k.startsWith('actingName:')) localStorage.removeItem(k);
}
