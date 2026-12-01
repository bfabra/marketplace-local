# Cambios de maqueta · inventario vs `apps/web`

Última validación: **2026-12-01** (prestigio de tienda + reseñas de producto).

Comparación del working tree de `docs/diseno` contra **`apps/web`**.

## Validación de la carpeta (esta pasada)

| Chequeo | Resultado |
|---------|-----------|
| Tokens marca (`css/tokens.css`) | OK — Manrope, `#09305f`, `#fd6910` |
| `index.html` carga `reviews.js` + páginas vigentes | OK |
| Prestigio tienda (badge) | OK — público en cards / `#store` / producto “Vendido por” / panel |
| Valorar comercio | OK — UI con **compra verificada** (entregado/retirado); form disabled sin backend |
| Comentar producto | OK — sección siempre visible; publicar solo con compra de **ese** producto |
| Contrato | OK — `types/review.ts` (1 por producto, 1 por tienda, sin autovaloración) |
| Auth de referencia | OK — usar `js/pages/auth.js` (siguen en disco `login.js` / `register.js` = legacy) |
| Panel comerciante | OK — `js/pages/merchant.js` monolítico |
| Reglas documentadas | OK — `AGENTS.md` §3.6 |

**Importante:** al reemplazar `docs/diseno` desde un zip/export, **no pises** `public/brand/`, `public/images/`, `AGENTS.md` ni `LEGACY.md` (o volvé a copiarlos desde el repo).

---

## Marca (no negociable)

| Token | Valor |
|-------|--------|
| Tipografía | **Manrope** |
| Primario / navy | **`#09305f`** |
| Acento | **`#fd6910`** |

Fuente: `css/tokens.css` + `AGENTS.md`.

---

## Inventario por área

| # | Área (maqueta) | Qué cambió | Estado en `apps/web` | Acción |
|---|----------------|------------|----------------------|--------|
| 1 | **Reseñas** `js/components/reviews.js` | Badge prestigio (público); opinar producto + valorar tienda **solo con compra verificada** (entregado/retirado) | Badge empty en ventas; ticket Mis compras con CTAs disabled; **sin** API | Portar UI vacía. Backend: exigir pedido entregado/retirado (§3.6) |
| 2 | **Merchant** `merchant.js` (~+870) | Tab suscripción; **inbox chat**; Reputation; stock; carga masiva más visible | Rutas vendor OK (`plan`, productos, lote, equipo…). **Sin** chat | **Alinear UX** plan/productos/carga masiva. **Diferir chat** |
| 3 | **Checkout** `checkout.js` | Stepper 1→2→3; form SJ; MP multi-tienda | `/checkout` + `CheckoutSteps`; envío = **1 costo/dirección** | **Paridad visual**; no copiar tarifa × tienda demo |
| 4 | **Producto** `product.js` | `Reviews` + badge en “Vendido por” | Modal con Comprar ahora + favorito | Portar sección reseñas vacía + badge |
| 5 | **Tienda** `store.js` | Reputation; **chat** modal; valorar | Sin chat / valorar | Badge empty OK. **Diferir chat** |
| 6 | **Home** `home.js` | Une data demo + panel; ofertas; grillas | Home con API | Solo CSS/layout; no inventar datos |
| 7 | **Header** `header.js` | Menú comerciante/cuenta; badge carrito | Header + `UserMenu` | Micro-diff visual |
| 8 | **Carrito / perfil / auth** | Qty, detalle compra, ojito password | Login OK | Ver `#signup` abajo |
| 8b | **Signup** `#signup` (`auth.js`) | Tel país/tipo/nº; domicilio barrio + refs; dpto SJ; mapa pin demo | `/registro` alineado (mapa UX soft, coords no persisten) | Migración `052` refs en `registrar_cliente` |
| 9 | **Search / cards / data** | Une merchant+static; badge en card | API real | Badge cuando haya dato |
| 10 | **CSS** `layout` + `pages` | Responsive hero, grids, auth, product-detail | `marketplace.css` | Pasada mobile |
| 11 | **Tooling** `serve.js` | Preview local | — | OK |
| 12 | **Alta comercio** `onboarding.js` (#merchant) | Ver tabla debajo | `/vendor/nueva-tienda` | Alinear ubicación (dpto) |

### Alta “Configurá tu tienda” — campos maqueta vs app

| Campo | Maqueta (`onboarding.js`) | App (`/vendor/nueva-tienda`) |
|-------|---------------------------|------------------------------|
| Nombre | ✔ obligatorio | ✔ |
| CUIT | ✔ | ✔ |
| Razón social / correo | — | — (sacados del alta) |
| Teléfonos (país/tipo/nº + prefijo, máx. 3) | ✔ | ✔ (`TelefonosTienda`) |
| Rubro / subrubro | ✔ / opcional | ✔ |
| Especialidades | — | ✔ chips (**extra en app**) |
| Descripción | ✔ (máx. 240) | ✔ (máx. 500) |
| **Provincia** | ✔ select fijo SJ | ✔ (`TerritorioTienda`) |
| **Departamento** | ✔ **obligatorio** | ✔ (`TerritorioTienda` → `localidad_id`) |
| Localidad / villa / zona | ✔ | ✔ desplegable obligatorio (`san-juan-territorio`) |
| Calle y mapa | ✔ mapa demo + import Maps | ✔ mapa soft + Google si hay API key |
| Logo | ✔ | ✔ |

**Conclusión:** territorio alineado (Provincia + Departamento + Localidad/zona). Especialidades siguen como extra de la app.

---

## Prioridad

### Portar ya (sin API nueva)

1. UI vacía de reseñas en ficha/modal producto  
2. Badge “Sin valoraciones” (card / ficha / vendido por)  
3. Paridad panel: plan, listado productos, CTA carga masiva  
4. Checkout stepper / copy MP (sin cambiar reglas de envío)  
5. CSS mobile home + product-detail  
6. ~~**Alta tienda:** Provincia + Departamento~~ **Hecho** (`TerritorioTienda`; en DB el dpto = `localidad_id`). Teléfonos máx. 3.
7. ~~**Signup `#signup`:**~~ **Hecho** — teléfono estructurado, barrio/refs, departamento, mapa soft; API guarda `referencias`.

### Diferir

| Feature | Motivo |
|---------|--------|
| Chat tienda + inbox merchant | Sin backend |
| Reseñas / valoraciones persistentes | Sin tablas/API (maqueta ya deja UI disabled) |
| Tickets de ayuda | Sin backend |
| `$2.990 × tienda` | Choca con **un costo por dirección** |

### Ya OK / no portar

Favoritos, Comprar ahora, `/acerca`, `/ayuda`, footer, ojito auth, Excel masivo, `/vendor/.../plan`, datos quemados de `data.js`.

---

## Checklist

- [x] Restaurar logos + banner + `AGENTS.md` + `LEGACY.md`
- [x] `README.md` apunta a `apps/web`
- [ ] UI vacía reseñas en producto
- [ ] Badge reputación (empty)
- [x] Alta tienda: Provincia + Departamento (+ tel. máx. 3)
- [x] Signup `#signup` → `/registro` (tel + domicilio + mapa soft)
- [ ] Panel comerciante vs `#merchant-panel` (sin chat)
- [ ] Checkout visual
- [ ] CSS responsive
- [ ] **No** chat / **no** reseñas API aún

## Comandos

```powershell
git status --short docs/diseno
git diff --stat HEAD -- docs/diseno
cd docs/diseno; node serve.js
```

Rutas útiles: `#marketplace` · `#checkout` · `#merchant-panel` · `#store` · `#profile` · `#cart` · `#login` · `#signup`.
