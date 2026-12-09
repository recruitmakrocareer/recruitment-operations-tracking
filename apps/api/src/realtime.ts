// v1: in-process SSE hub (works for one App Service instance).
// To scale out, replace `publish` with Azure Web PubSub (same VacancyEvent payload, group per store).
import { EventEmitter } from 'node:events';

export interface VacancyEvent { type: 'vacancy.created' | 'vacancy.updated'; id: number; store_code: string; by: string; at: string }

const bus = new EventEmitter();
bus.setMaxListeners(500);

export const publish = (e: VacancyEvent) => bus.emit('vacancy', e);
export const subscribe = (fn: (e: VacancyEvent) => void) => { bus.on('vacancy', fn); return () => bus.off('vacancy', fn); };
