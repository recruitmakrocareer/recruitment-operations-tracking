/// <reference types="vite/client" />
// Entry gate for Dashboard V2. Decided in main.tsx BEFORE the V1 <App/> is rendered, so opening V2 triggers none of V1's /api/me, /api/kpi, /api/vacancies, /api/lookups, SSE.
// Dev / preview only: V2 is reachable when (URL asks for it) AND (vite dev server OR a build made with VITE_DASHBOARD_V2_PREVIEW=1). A normal production build never mounts V2.
export const V2_FLAG_HASH = '#/dashboard-v2';
export interface GateEnv { DEV?: boolean; VITE_DASHBOARD_V2_PREVIEW?: string }
export function wantsV2(search: string, hash: string, env: GateEnv): boolean {
  const asked = new URLSearchParams(search).get('ui') === 'v2' || hash === V2_FLAG_HASH;
  return asked && (env.DEV === true || env.VITE_DASHBOARD_V2_PREVIEW === '1');
}
