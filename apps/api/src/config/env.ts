import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import dotenv from 'dotenv';

// apps/api — independiente del cwd (raíz del monorepo o apps/api).
const apiRoot = path.resolve(fileURLToPath(new URL('../..', import.meta.url)));

/**
 * Entorno de variables:
 * - APP_ENV=local     → .env.local     (PostgreSQL en la PC)
 * - APP_ENV=supabase  → .env.supabase  (proyecto en la nube)
 * Si no hay .env.{APP_ENV}, se intenta el .env clásico (compatibilidad).
 *
 * En Render/Vercel las vars vienen de process.env; dotenv no las pisa.
 * Cadenas vacías del panel se tratan como “no definidas” (si no, rompe .default()).
 */
const perfilExplicit = Boolean(process.env.APP_ENV?.trim());
const perfil = (process.env.APP_ENV || 'local').trim().toLowerCase();
// Con APP_ENV=local|supabase el archivo de perfil debe ganar sobre `.env` (Prisma lo
// carga al crear el client). Sin APP_ENV (Render/Vercel) no pisamos el panel.
const cargado = dotenv.config({
  path: path.join(apiRoot, `.env.${perfil}`),
  override: perfilExplicit,
});
if (cargado.error) {
  dotenv.config({ path: path.join(apiRoot, '.env'), override: false });
}

/** Render a veces crea la key con valor ""; Zod no aplica .default() en ese caso. */
const vacio = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? undefined : v);

const opcional = z.preprocess(
  vacio,
  z
    .string()
    .optional()
    .transform((v) => v?.trim() || undefined)
);

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
    PORT: z.preprocess(vacio, z.string().default('3000')).transform(Number),
    // No usamos .url(): claves con @ # % sin encode rompen el parseo y son válidas para Prisma.
    DATABASE_URL: z.preprocess(
      vacio,
      z
        .string({ required_error: 'Falta DATABASE_URL (URI de Supabase en el panel de Render)' })
        .min(1)
        .refine((s) => /^postgres(ql)?:\/\//i.test(s), 'DATABASE_URL debe empezar con postgresql://')
    ),
    JWT_SECRET: z.preprocess(
      vacio,
      z.string({ required_error: 'Falta JWT_SECRET' }).min(10, 'JWT_SECRET debe tener al menos 10 caracteres')
    ),
    WEB_ORIGIN: z.preprocess(vacio, z.string().url().default('http://localhost:3001')),
    REDIS_URL: opcional,
    GOOGLE_CLIENT_ID: opcional,
    GOOGLE_MAPS_API_KEY: opcional,
    SMTP_HOST: opcional,
    SMTP_PORT: z.preprocess(vacio, z.string().default('587')).transform(Number),
    SMTP_USER: opcional,
    SMTP_PASS: opcional,
    MAIL_FROM: opcional,
    // Fotos: con ambas vars → Supabase Storage; sin ellas → disco local.
    SUPABASE_URL: opcional,
    SUPABASE_SERVICE_ROLE_KEY: opcional,
    // Mercado Pago OAuth (vincular cuenta del comercio). Las tres juntas o ninguna.
    MP_CLIENT_ID: opcional,
    MP_CLIENT_SECRET: opcional,
    MP_REDIRECT_URI: opcional,
    /** Opcional: si falta, se cifra con JWT_SECRET. */
    MP_TOKEN_SECRET: opcional,
    /**
     * Access Token de la aplicación (credenciales de prueba o producción).
     * Sirve para crear Preferences, consultar pagos y procesar el webhook.
     * Si el carrito es de una sola tienda con OAuth real, se usa el token del comercio.
     */
    MP_ACCESS_TOKEN: opcional,
    /** Moneda de Preferences (ARS en prod Argentina; COP útil en sandbox Colombia). */
    MP_CURRENCY: opcional,
    /**
     * Si es "true"/"1", usa sandbox_init_point aunque NODE_ENV=production.
     * Con credenciales nuevas (APP_USR de prueba) a veces conviene dejarlo apagado
     * y pagar con comprador de prueba + init_point.
     */
    MP_SANDBOX: opcional,
    /**
     * Origen público del API (https://….onrender.com), sin path.
     * Sirve para notification_url del webhook. En Render también se usa RENDER_EXTERNAL_URL.
     */
    API_PUBLIC_ORIGIN: opcional,
  })
  .superRefine((v, ctx) => {
    if (v.API_PUBLIC_ORIGIN) {
      try {
        const u = new URL(v.API_PUBLIC_ORIGIN);
        if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('bad');
      } catch {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'API_PUBLIC_ORIGIN debe ser una URL http(s) sin path (ej. https://tu-api.onrender.com)',
          path: ['API_PUBLIC_ORIGIN'],
        });
      }
    }
  })
  .superRefine((v, ctx) => {
    const url = v.SUPABASE_URL;
    const key = v.SUPABASE_SERVICE_ROLE_KEY;
    if ((url && !key) || (!url && key)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Definí SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY juntas (o ninguna, para disco local)',
      });
    }
    if (url) {
      try {
        new URL(url);
      } catch {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'SUPABASE_URL no es una URL válida',
          path: ['SUPABASE_URL'],
        });
      }
    }
    const mp = [v.MP_CLIENT_ID, v.MP_CLIENT_SECRET, v.MP_REDIRECT_URI].filter(Boolean).length;
    if (mp > 0 && mp < 3) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Definí MP_CLIENT_ID, MP_CLIENT_SECRET y MP_REDIRECT_URI juntas (o ninguna). Ver docs/MERCADO_PAGO.md',
      });
    }
    if (v.MP_REDIRECT_URI) {
      try {
        new URL(v.MP_REDIRECT_URI);
      } catch {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'MP_REDIRECT_URI no es una URL válida',
          path: ['MP_REDIRECT_URI'],
        });
      }
    }
  });

function cargarEnv() {
  const r = envSchema.safeParse(process.env);
  if (r.success) return r.data;

  console.error('\n[env] Variables de entorno inválidas o faltantes:\n');
  for (const issue of r.error.issues) {
    const donde = issue.path.length ? issue.path.join('.') : '(general)';
    console.error(`  · ${donde}: ${issue.message}`);
  }
  console.error(
    '\nEn Render → Environment: DATABASE_URL, JWT_SECRET, WEB_ORIGIN, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.\nVer docs/DESPLIEGUE.md § Environment Variables.\n'
  );
  process.exit(1);
}

export const env = cargarEnv();
export const appEnv = perfil;
