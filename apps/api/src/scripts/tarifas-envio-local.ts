/**
 * Desarrollo local: activa tarifas de envío para todas las localidades de San Juan
 * (sin tarifa activa el checkout no deja continuar).
 *
 *   npm run db:tarifas -w api
 */
import { PrismaClient } from '@prisma/client';

const COSTO_DEFAULT = 2999;
const COSTOS: Record<string, number> = {
  capital: 2500,
  rawson: 3000,
  chimbas: 3500,
  rivadavia: 3500,
  'santa-lucia': 3500,
  pocito: 3500,
};

const prisma = new PrismaClient();

async function main() {
  const localidades = await prisma.$queryRaw<
    { id: string; nombre: string; slug: string }[]
  >`
    select l.id, l.nombre, l.slug
    from public.localidades l
    join public.provincias p on p.id = l.provincia_id
    where p.slug = 'san-juan' or p.nombre ilike 'San Juan'
    order by l.nombre
  `;

  if (localidades.length === 0) {
    throw new Error('No hay localidades de San Juan. ¿Corriste las migraciones/seed?');
  }

  for (const l of localidades) {
    const costo = COSTOS[l.slug] ?? COSTO_DEFAULT;
    await prisma.$executeRaw`
      insert into public.tarifas_envio (localidad_id, costo, activa)
      values (${l.id}::uuid, ${costo}, true)
      on conflict (localidad_id) do update
        set costo = excluded.costo,
            activa = true,
            actualizado_en = now()
    `;
    console.log(`✓ ${l.nombre}: $${costo}`);
  }

  console.log(`\nListo: ${localidades.length} tarifas activas en San Juan.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
