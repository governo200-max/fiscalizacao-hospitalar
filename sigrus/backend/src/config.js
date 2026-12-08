import crypto from 'node:crypto';

const isProd = process.env.NODE_ENV === 'production';

if (isProd && !process.env.JWT_SECRET) {
  throw new Error('JWT_SECRET é obrigatório em produção.');
}
if (isProd && !process.env.DATA_ENCRYPTION_KEY) {
  throw new Error('DATA_ENCRYPTION_KEY (32 bytes em hex) é obrigatória em produção.');
}

if (isProd && process.env.SIGRUS_DEMO === '0' && !process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL é obrigatório quando SIGRUS_DEMO=0 (dados reais não podem ficar só em memória).');
}

export const config = {
  isProd,
  port: Number(process.env.PORT || 4000),
  // Em desenvolvimento gera segredos efêmeros (sessões caem ao reiniciar).
  jwtSecret: process.env.JWT_SECRET || crypto.randomBytes(48).toString('hex'),
  dataKey: process.env.DATA_ENCRYPTION_KEY
    ? Buffer.from(process.env.DATA_ENCRYPTION_KEY, 'hex')
    : crypto.randomBytes(32),
  sessionMinutes: Number(process.env.SESSION_MINUTES || 20), // expiração automática
  maxLoginAttempts: 5,
  lockMinutes: 15,
  retention: { auditDays: 1825, accessLogDays: 365, inspectionYears: 5 },
  demoMode: process.env.SIGRUS_DEMO !== '0',
  databaseUrl: process.env.DATABASE_URL || '',
  host: process.env.HOST || (isProd ? '127.0.0.1' : '0.0.0.0'), // produção: só localhost (proxy/Tailscale serve na frente)
  allowedOrigin: process.env.CORS_ORIGIN || null, // mesma origem por padrão
};
