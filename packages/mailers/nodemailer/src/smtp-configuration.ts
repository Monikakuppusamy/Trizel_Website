import { SmtpConfigSchema } from '@kit/mailers-shared';

export function getSMTPConfiguration() {
  // Handle empty strings as undefined for optional fields
  const user = process.env.EMAIL_USER?.trim() || undefined;
  const pass = process.env.EMAIL_PASSWORD?.trim() || undefined;
  
  const data = SmtpConfigSchema.parse({
    user: user,
    pass: pass,
    host: process.env.EMAIL_HOST,
    port: Number(process.env.EMAIL_PORT),
    secure: process.env.EMAIL_TLS !== 'false',
  });

  const config: any = {
    host: data.host,
    port: data.port,
    secure: data.secure,
  };

  // Only add auth if both user and password are provided
  if (data.user && data.pass) {
    config.auth = {
      user: data.user,
      pass: data.pass,
    };
  }

  return config;
}
