const list = (v?: string) => (v ?? '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);

export const config = {
  port: Number(process.env.PORT ?? 3000),
  authMode: (process.env.AUTH_MODE ?? 'easyauth') as 'dev' | 'easyauth',
  adminEmails: list(process.env.ADMIN_EMAILS),
  groups: { ta: process.env.GROUP_TA ?? '', exec: process.env.GROUP_EXEC ?? '', admin: process.env.GROUP_ADMIN ?? '' },
  db: {
    server: process.env.DB_SERVER ?? 'localhost',
    database: process.env.DB_NAME ?? 'vm',
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    auth: (process.env.DB_AUTH ?? 'sql') as 'sql' | 'msi',
    trustCert: (process.env.DB_TRUST_CERT ?? 'false') === 'true',
  },
};

// Safety: dev header auth must never run on Azure.
if (config.authMode === 'dev' && process.env.WEBSITE_SITE_NAME) {
  throw new Error('AUTH_MODE=dev is not allowed on Azure App Service');
}
