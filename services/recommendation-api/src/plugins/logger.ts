import pino from 'pino';

const redact = [
  'password',
  'apiKey',
  'secret',
  'token',
  'authorization',
  'stripeKey',
  'clerkSecretKey',
];

export const logger = pino({
  level: process.env.LOG_LEVEL ?? 'info',
  transport:
    process.env.NODE_ENV === 'development'
      ? { target: 'pino-pretty', options: { colorize: true } }
      : undefined,
  redact,
  base: {
    service: 'recommendation-api',
    env: process.env.NODE_ENV,
  },
});
