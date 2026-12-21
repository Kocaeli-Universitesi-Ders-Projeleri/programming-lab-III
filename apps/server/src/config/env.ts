import { config } from 'dotenv';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { isIP } from 'node:net';
import { isAbsolute } from 'node:path';
config({ path: fileURLToPath(new URL('../../../../.env', import.meta.url)) });

function validMongoUri(value: string, production: boolean): boolean {
  try {
    const url = new URL(value);
    if (value.startsWith('mongodb://')) {
      return !production && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    }
    if (!value.startsWith('mongodb+srv://')) return false;
    return ![...url.searchParams].some(([key, option]) => {
      const setting = option.toLowerCase();
      return (/^(tls|ssl)$/i.test(key) && setting === 'false')
        || (/^(tlsAllowInvalidCertificates|tlsAllowInvalidHostnames|tlsInsecure)$/i.test(key) && setting === 'true');
    });
  } catch {
    return false;
  }
}

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  TRUSTED_PROXY_CIDRS: z.string().default('').refine(value => !value || value.split(',').every(part => { const [address, prefix] = part.trim().split('/'); const family = isIP(address); return family && (prefix === undefined || /^\d+$/.test(prefix) && +prefix > 0 && +prefix <= (family === 4 ? 32 : 128)); }), 'Proxy ayarı açık IP veya CIDR listesi olmalı.'),
  HSTS_MAX_AGE: z.coerce.number().int().min(0).max(31536000).default(0),
  JWT_SECRET: z.string().min(32),
  MAX_DOCUMENT_MB: z.coerce.number().int().min(1).max(20).default(10),
  PRIVATE_STORAGE_DIR: z.string().trim().optional().transform(v => v || undefined).refine(v => !v || isAbsolute(v), 'Depolama yolu mutlak olmalı.'),
  PRIVATE_STORAGE_BACKEND: z.enum(['filesystem', 'mongodb']).optional(),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  LISTEN_HOST: z.string().default('0.0.0.0').refine(v => isIP(v) > 0, 'LISTEN_HOST bir IP adresi olmalı.'),
  CLIENT_ORIGIN: z.string().url().default('http://localhost:5173').refine(v => { const u = new URL(v); return ['http:', 'https:'].includes(u.protocol) && u.pathname === '/' && !u.search && !u.hash && !u.username && !u.password; }, 'Origin yalnızca http/https scheme, host ve port içermeli.').transform(v => new URL(v).origin),
  GOOGLE_FORM_BRIDGE_URL: z.string().default('').refine(v => { if(!v)return true; try { const u=new URL(v);return u.protocol==='https:'&&u.hostname==='script.google.com'&&!u.port&&!u.username&&!u.password&&!u.search&&!u.hash&&/^\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(u.pathname); } catch{return false;} }, 'Kurum Apps Script HTTPS web uygulaması adresi gerekli.'),
  GOOGLE_FORM_BRIDGE_TOKEN: z.string().default(''),
  GOOGLE_FORM_INCLUDE_DOCUMENT: z.enum(['true', 'false']).default('false').transform(v => v === 'true'),
  GOOGLE_APPLICATION_CREDENTIALS: z.string().trim().default(''),
  GOOGLE_VISION_CREDENTIALS_JSON: z.string().trim().default(''),
  GOOGLE_VISION_OCR_API_KEY: z.string().trim().default(''),
  OCR_SPACE_API_KEY: z.string().trim().default(''),
  ALLOW_TEST_APPROVALS: z.enum(['true', 'false']).default('false').transform(v => v === 'true'),
  MONGODB_URI: z.string().default(''),
}).superRefine((values, ctx) => {
  const production = values.NODE_ENV === 'production';
  if (production && !values.CLIENT_ORIGIN.startsWith('https://')) {
    ctx.addIssue({ code: 'custom', path: ['CLIENT_ORIGIN'], message: 'Production frontend origin HTTPS olmalı.' });
  }
  if (production && !values.MONGODB_URI) {
    ctx.addIssue({ code: 'custom', path: ['MONGODB_URI'], message: 'Production Atlas bağlantısı zorunludur.' });
  } else if (values.MONGODB_URI && !validMongoUri(values.MONGODB_URI, production)) {
    const message = production
      ? 'Production için TLS ve sertifika doğrulaması açık bir Atlas bağlantısı gerekli.'
      : 'TLS doğrulamalı bir Atlas adresi veya bu bilgisayara ait bir MongoDB adresi gerekli.';
    ctx.addIssue({ code: 'custom', path: ['MONGODB_URI'], message });
  }
});
export const env = schema.parse(process.env);
