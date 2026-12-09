import { createApp } from './app.js';
import { config } from './config.js';
import { closeDueCycles } from './jobs.js';
import { publish } from './realtime.js';

const app = await createApp();
await app.listen({ port: config.port, host: '0.0.0.0' });

// In-process job (no external cron): close cycles whose Promote/Transfer Done reached its effective date. Runs at start and every hour.
// On Azure App Service enable "Always On", otherwise the process (and this timer) may be unloaded when idle.
const closeDue = async () => {
  try {
    const closed = await closeDueCycles();
    for (const c of closed) publish({ type: 'vacancy.updated', id: c.vacancy_id, store_code: c.store_code, by: 'system', at: new Date().toISOString() });
    if (closed.length) app.log.info({ closed: closed.length }, 'closed cycles at effective date');
  } catch (e) { app.log.error(e, 'close-due-cycles job failed'); }
};
await closeDue();
setInterval(closeDue, 60 * 60 * 1000).unref();
