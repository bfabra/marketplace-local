import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { env } from '../../config/env.js';

/** Clave de 32 bytes a partir del secreto de tokens MP (o JWT_SECRET). */
function clave() {
  const secreto = env.MP_TOKEN_SECRET ?? env.JWT_SECRET;
  return createHash('sha256').update(secreto).digest();
}

/** Cifra un texto sensible (tokens de Mercado Pago) para guardarlo en la base. */
export function cifrarSecreto(texto: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', clave(), iv);
  const enc = Buffer.concat([cipher.update(texto, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('base64url')}:${tag.toString('base64url')}:${enc.toString('base64url')}`;
}

/** Descifra un valor guardado con `cifrarSecreto`. */
export function descifrarSecreto(valor: string): string {
  const [ver, ivB64, tagB64, dataB64] = valor.split(':');
  if (ver !== 'v1' || !ivB64 || !tagB64 || !dataB64) {
    throw new Error('Formato de secreto cifrado inválido');
  }
  const decipher = createDecipheriv('aes-256-gcm', clave(), Buffer.from(ivB64, 'base64url'));
  decipher.setAuthTag(Buffer.from(tagB64, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(dataB64, 'base64url')), decipher.final()]).toString('utf8');
}
