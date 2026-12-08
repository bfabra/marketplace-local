# Mercado Pago / Cobros — CompraLocal

Guía para entender el módulo de pagos: qué hay hoy, qué falta y cómo encararlo.
Última actualización: 2026-12-05.

---

## 1. Idea clave: son 2 (en realidad 3) flujos distintos

| Flujo | Quién paga | Para qué | Estado hoy |
|-------|------------|----------|------------|
| **A. Venta marketplace** | El comprador | Pagar el pedido (productos + envío) | **Fase 2 hecha:** Preference + webhook. Sin `MP_ACCESS_TOKEN` / OAuth de tienda, en dev cae a `/pago-simulado` |
| **B. Suscripción del comercio** | El dueño de la tienda | Plan Estándar / Pro | **Fase 3 hecha:** Preference + webhook → `cambiar_plan`. Sin token, en dev se simula |
| **C. Vincular cuenta MP** | El comercio autoriza su MP | Que el dinero de las ventas llegue a **su** cuenta | **Fase 1 hecha:** OAuth real (`/api/mercadopago/oauth/...`). En dev, botón de prueba si faltan `MP_*` |

Sin el flujo **C** (o sin `MP_ACCESS_TOKEN` de plataforma), no se puede cobrar ventas reales en Checkout Pro.

---

## 2. Qué ya está en la base (bien pensado)

| Pieza | Dónde | Rol |
|-------|--------|-----|
| Cuenta MP de la tienda | `cuentas_mp_tienda` (tokens cifrados + `mp_user_id`) | OAuth del comercio; solo servidor |
| Pagos de pedidos | `pagos` | Estados, `mp_payment_id`, monto, comisión, `respuesta_mp` |
| Reembolsos | `reembolsos` | Por parte de tienda (`pedido_tienda_id`) |
| Confirmación | `confirmar_pago` (operaciones / `pkg_compras`) | Exige que el monto coincida con el total del pedido |
| Plan B (sin split 1:N) | `pagos.pedido_tienda_id` | Un pago por tienda si MP no habilita split multi-vendedor |
| Simulación local | `pkg_compras.simular_pago` + `/pago-simulado/[id]` | Reemplaza el webhook mientras no hay integración real |
| Vínculo de prueba | `pkg_tiendas.vincular_mp_prueba` + `POST /stores/:id/mercadopago/prueba` | Solo desarrollo; omitido en producción |

**Regla:** la app **nunca** guarda datos de tarjetas; solo identificadores y estados de Mercado Pago.

Referencias útiles:

- Modelo: `docs/MODELO_DATOS.md` → Módulo 6 · Pagos de ventas  
- Base: `apps/api/prisma/marketplace-db/README.md` (§ webhook + `confirmar_pago`)  
- Tablas: migraciones `…_00600_pagos_ventas.sql`, `…_00200_tiendas_planes.sql`  
- App: `apps/api/src/modules/orders/orders.service.ts` (crear pedido + URL de pago)

---

## 3. Flujo de compra (Fase 2)

```
Carrito → checkout → crear_pedido (reserva stock)
                 → Preference Checkout Pro → init_point (MP)
                      └─ sin credenciales MP en dev: /pago-simulado/{pedidoId}
                 → webhook MP → confirmar_pago / rechazar_pago
```

El webhook consulta el pago en MP (token de plataforma o de la tienda) y llama `confirmar_pago` solo si el monto coincide con el total del pedido. Firma `x-signature` queda para un refuerzo posterior (`MP_WEBHOOK_SECRET`). Detalle en §9.

---

## 4. Checklist: qué hay que tener en cuenta

1. **Cuenta desarrollador Mercado Pago** + aplicación OAuth (Client ID, Client Secret, Redirect URI).  
2. **Cuentas de prueba** (vendedor + comprador) en sandbox.  
3. **Modelo de cobro del pedido multi-tienda:**  
   - ¿Un solo pago con split (1:N)?  
   - ¿O un pago por tienda (plan B ya previsto en SQL)?  
4. **Webhook obligatorio:** no confiar solo en el redirect del navegador tras pagar.  
5. **Idempotencia:** el mismo `mp_payment_id` no debe confirmar dos veces.  
6. **Validación de monto:** distinto del total del pedido → no confirmar + alerta a finanzas.  
7. **Tokens:** solo en servidor, cifrados; nunca al front ni en logs.  
8. **Suscripciones (flujo B):** Preference puntual o Preapproval (débito periódico); separado de las ventas.  
9. **Comisiones:** `comision_marketplace` / copy de términos (ej. comisión fija por unidad en la maqueta) — definir si las cobra MP, la plataforma o solo se registran.  
10. **Reembolsos / arrepentimiento:** API de refund de MP + tabla `reembolsos`.  
11. **Pedidos sin pago:** ya existe cierre a las 24 h (`cerrar_pedidos_sin_pago`).  
12. **Variables de entorno:** nunca exponer `service_role` ni secretos de MP con prefijo `NEXT_PUBLIC_`.

---

## 5. Plan de aprendizaje + implementación

### Fase 0 — Entender (sin código grande)

- Seguir el flujo: checkout → `crear_pedido` → pago simulado → `simular_pago` / `confirmar_pago`.  
- Diferenciar en la cabeza: **vincular tienda (C)** vs **pagar pedido (A)** vs **pagar plan (B)**.  
- Decidir modelo: split 1:N vs un pago por tienda.

### Fase 1 — Vincular comercio (OAuth)

- Crear app en Mercado Pago + redirect hacia el API.  
- Guardar tokens en `tiendas_mp` (reemplaza `vincular_mp_prueba`).  
- UI del panel: botón real “Conectar Mercado Pago”.

### Fase 2 — Cobro del pedido (flujo A) — hecha

Ver §9. Preference + `init_point`, webhook → `confirmar_pago` / `rechazar_pago`, back URLs a `/mis-compras/{id}`.

### Fase 3 — Suscripciones (flujo B) — hecha

Ver §10. Preference puntual (31 días / 1 mes en DB); cobro recurrente automático (Preapproval) queda fuera de esta fase.

### Fase 4 — Reembolsos y edge cases

- Cancelaciones, stock, montos que no cierran, reintentos de MP tras un rechazo (la base ya contempla reabrir en algunos casos).

---

## 6. Orden práctico recomendado

1. ~~Dibujar flujos A / B / C~~  
2. Abrir cuenta / app MP en **sandbox** + `MP_*` en el API.  
3. ~~OAuth de tienda (Fase 1)~~  
4. ~~Cobro de pedido + webhook (Fase 2)~~ — probar con `MP_ACCESS_TOKEN` + túnel HTTPS.  
5. ~~Suscripción de plan (Fase 3)~~ — mismo `MP_ACCESS_TOKEN` + webhook.

---

## 7. Archivos clave en el repo

| Área | Ruta |
|------|------|
| Preference + consulta pago | `apps/api/src/modules/mercadopago/mp-payments.ts` |
| Webhook + OAuth callback | `apps/api/src/modules/mercadopago/mercadopago.routes.ts` |
| Crear pedido + URL de pago | `apps/api/src/modules/orders/orders.service.ts` |
| UI retorno / reintento pago | `apps/web/src/app/mis-compras/[id]/page.tsx` |
| UI vincular MP (panel) | `apps/web/src/app/vendor/tiendas/[id]/page.tsx` |
| Pago simulado (fallback dev) | `apps/web/src/app/pago-simulado/[id]/page.tsx` |
| Checkout de plan | `apps/web/src/app/vendor/tiendas/[id]/plan/page.tsx` |
| Tablas pagos / reembolsos | `…/migrations/20261001000600_pagos_ventas.sql` |
| Tokens tienda | `…/migrations/20261001000200_tiendas_planes.sql` |

---

## 8. Fase 1 — OAuth de tienda (implementado)

### Endpoints

| Método | Ruta | Auth | Qué hace |
|--------|------|------|----------|
| `GET` | `/api/stores/:id/mercadopago/oauth` | Dueño | Devuelve `{ url }` de autorización MP |
| `GET` | `/api/mercadopago/oauth/callback` | Público (vuelve MP) | Intercambia `code`, guarda tokens cifrados, redirige al panel |
| `POST` | `/api/stores/:id/mercadopago/prueba` | Dueño | Solo desarrollo: vínculo falso (sigue existiendo) |

### Variables de entorno (`apps/api`)

```env
MP_CLIENT_ID=          # App ID en developers.mercadopago.com
MP_CLIENT_SECRET=      # Secret Key de la app
MP_REDIRECT_URI=http://localhost:3000/api/mercadopago/oauth/callback
MP_TOKEN_SECRET=       # opcional; si falta se usa JWT_SECRET para cifrar tokens
```

En la app de Mercado Pago (Argentina), la **Redirect URL** debe ser **exactamente** la misma que `MP_REDIRECT_URI`.

### Cómo probar en sandbox

1. Creá una aplicación en [Mercado Pago Developers](https://www.mercadopago.com.ar/developers) (tipo marketplace / pagos).  
2. Configurá la Redirect URI.  
3. Pegá Client ID / Secret en `.env.local` (o Render) y reiniciá el API.  
4. En el panel de la tienda → paso “Vincular Mercado Pago” → **Conectar Mercado Pago**.  
5. Autorizá con una cuenta vendedor de prueba.  
6. Debés volver a `/vendor/tiendas/{id}?mp=ok` y ver “Cuenta vinculada” (sin “(de prueba)”).

Sin esas vars, en desarrollo sigue el botón **Vincular cuenta de prueba**.

---

## 9. Fase 2 — Cobro del pedido + webhook (implementado)

### Cómo funciona

1. `POST /api/orders` crea el pedido (reserva stock).  
2. El API crea una **Preference** de Checkout Pro y devuelve `pago` = `init_point` (URL de MP).  
3. El comprador paga en Mercado Pago.  
4. MP llama `POST /api/webhooks/mercadopago` (también acepta IPN por query).  
5. El API consulta el pago en MP y llama `confirmar_pago` (monto = total del pedido) o `rechazar_pago`.

`external_reference` de la Preference = `pedido.id` (UUID).

### Quién cobra (collector)

| Caso | Token usado |
|------|-------------|
| Carrito de **1 tienda** con OAuth real (no `PRUEBA-`) | Access token del comercio |
| Multi-tienda u sin OAuth de tienda | `MP_ACCESS_TOKEN` de la plataforma |

Sin `MP_ACCESS_TOKEN` y sin OAuth real de una sola tienda: en **desarrollo** sigue `/pago-simulado/...`; en **producción** error 501/503.

### Endpoints nuevos

| Método | Ruta | Auth | Qué hace |
|--------|------|------|----------|
| `POST` | `/api/orders` | Comprador | Crea pedido + Preference; `{ id, pago }` |
| `POST` | `/api/orders/:id/pagar` | Comprador | Reintenta Preference si el pedido sigue pendiente |
| `POST/GET` | `/api/webhooks/mercadopago` | Público (MP) | Procesa aviso de pago |

### Variable nueva

```env
MP_ACCESS_TOKEN=TEST-...   # o APP_USR-... en producción
```

En la Preference, `notification_url` = `{origen de MP_REDIRECT_URI}/api/webhooks/mercadopago`.  
En local, para recibir webhooks necesitás un túnel HTTPS (ngrok / Cloudflare Tunnel) apuntando al API y esa misma URL en MP.

### Back URLs (vuelta al sitio)

- éxito → `/mis-compras/{id}?pago=aprobado`  
- pendiente → `/mis-compras/{id}?pago=pendiente`  
- fallo → `/mis-compras/{id}?pago=error`  

### Pendiente (Fases siguientes)

- Validar firma `x-signature` del webhook (`MP_WEBHOOK_SECRET`)  
- Split 1:N / liquidación a varias tiendas cuando el cobro es de plataforma  
- Renovación periódica de tokens OAuth (hoy se renueva al crear Preference si está por vencer)  
- Preapproval / cobro automático al renovar el mes  

---

## 10. Fase 3 — Suscripción del comercio (implementado)

### Cómo funciona

1. Dueño elige plan pago en `/vendor/tiendas/{id}/plan` → **Pagar con Mercado Pago**.  
2. `POST /api/stores/:id/plan` con `{ plan_id, metodo: "mercadopago" }` crea Preference (token de **plataforma**) y devuelve `{ pago: init_point }`.  
3. No se llama `cambiar_plan` todavía.  
4. Webhook `/api/webhooks/mercadopago` detecta `external_reference` = `plan:{userId}:{tiendaId}:{planId}`.  
5. Si el pago está `approved` y el monto = `precio_mensual` → `pkg_tiendas.cambiar_plan` (activa ~1 mes y registra `pagos_suscripcion`).

### Otros métodos

| Método | Comportamiento |
|--------|----------------|
| Mercado Pago + `MP_ACCESS_TOKEN` | Preference real |
| Sin token, desarrollo | Activa al instante con id `PRUEBA-…` |
| Transferencia | Solo desarrollo (simulado); en producción 501 |
| Plan gratis / cancelar a gratis | Sin cobro; `cambiar_plan` inmediato |

### Back URLs

- éxito / pendiente / fallo → `/vendor/tiendas/{id}/plan?pago=…`

### País del checkout (Colombia vs Argentina)

El `init_point` **lo elige Mercado Pago** según el país de la app / `MP_ACCESS_TOKEN`.  
No hay un link “genérico”: token de Colombia → `mercadopago.com.co`; token de Argentina → `mercadopago.com.ar`.

| Quién prueba | Dónde | Qué poner |
|--------------|--------|-----------|
| Dev en Colombia (local) | `apps/api/.env` | Token de [developers CO](https://www.mercadopago.com.co/developers) + `MP_CURRENCY=COP` |
| Dev en Argentina (local) | su `.env` local | Token de [developers AR](https://www.mercadopago.com.ar/developers) + `MP_CURRENCY=ARS` (o sin la var) |
| Deploy piloto / prod San Juan | Render | Credenciales **Argentina** + `MP_CURRENCY=ARS` |

No compartan el mismo `MP_ACCESS_TOKEN` de Colombia en un entorno donde el compañero de AR quiera probar el checkout argentino.

### Variables útiles en sandbox

```env
MP_CURRENCY=ARS      # default; en sandbox Colombia: COP
MP_SANDBOX=false     # con credenciales APP_USR de prueba suele ir mejor init_point + comprador de prueba
```

Pagá siempre con una **cuenta comprador de prueba** del **mismo país** que el token (incógnito si hace falta).

