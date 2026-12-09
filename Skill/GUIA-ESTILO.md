# Guía de estilo · salon_web (AM Luxury Beauty Salon)

Documento de consulta obligatoria para cualquier elemento visual nuevo en
`Proyecto Salon API/salon_web`. Describe **cómo se ve y cómo se construye** la
interfaz: tokens, tipografía, componentes, patrones y reglas de implementación.
Antes de inventar un estilo, busca aquí el componente que ya existe.

> Regla de oro: **extender lo existente, no introducir un lenguaje visual
> paralelo**. Si algo no encaja en esta guía, primero se propone aquí.

---

## 1. Principios de diseño

1. **Lujo suave, no ostentoso.** Rosa pastel como color primario, oro solo como
   acento decorativo y mucho blanco. Nada de saturación alta ni contrastes duros.
2. **Femenino y cálido.** Fondo lino rosado (`#FDF7F9`), nunca gris ni negro.
   El texto es marrón ciruela (`#3A2B31`), no negro puro.
3. **Móvil primero.** Todo se diseña para 320–420 px y luego se amplía; la
   cabecera es fija y el menú de acciones vive abajo.
4. **Legible por encima de decorativo.** El rosa claro nunca se usa como texto
   sobre blanco: para texto va `--gold-dark` (`#96405C`).
5. **Sin dependencias.** Nada de frameworks CSS, Tailwind, Bootstrap, fuentes
   web ni librerías de iconos por CDN. Solo CSS propio y SVG inline.
6. **Movimiento discreto.** Transiciones de 0,15–0,25 s; las animaciones
   decorativas siempre dentro de `prefers-reduced-motion: no-preference`.
7. **Español de Cuba, cercano y directo.** Sin gritos, sin emojis en la UI
   (solo símbolos tipográficos cuando son parte del diseño).

---

## 2. Tokens de color

Definidos en `css/estilos.css` (`:root`, línea ~2). **Usa siempre las
variables**, salvo en degradados decorativos.

| Token | Valor | Uso |
|---|---|---|
| `--bg` | `#FDF7F9` | Fondo general (lino rosado) |
| `--card` | `#FFFFFF` | Tarjetas, inputs, superficies |
| `--gold` | `#CE7C94` | **Rosa primario**: botones, chips activos, iconos de acción |
| `--gold-dark` | `#96405C` | Texto de marca, títulos, iconos sobre claro |
| `--text` | `#3A2B31` | Texto principal |
| `--muted` | `#8A7680` | Texto secundario, etiquetas |
| `--border` | `#E3BCCC` | Bordes por defecto (1 px) |
| `--border-fuerte` | `#C895A9` | Tarjetas principales de formulario, controles segmentados |
| `--danger` | `#BE4A57` | Errores, acciones destructivas |
| `--ok` | `#4F8F6B` | Éxito, completado, cobrado |
| `--info` | `#5C7FAE` | Estados informativos (programada) |
| `--violeta` | `#8E6BB8` | **CUP** (dinero), cambios/reprogramaciones |
| `--ambar` | `#DFB98C` | Acentos neutros cálidos |
| `--verde` | `#5B9A6B` | Métricas positivas |
| `--naranja` | `#CE7C94` | Días con citas (alias del primario) |

> ⚠️ **Los nombres `--gold*` son históricos.** El primario ya no es dorado, es
> rosa pastel. No "arregles" el nombre ni su valor: media app depende de ellos.

### Tintes y derivados usados con frecuencia

| Valor | Uso |
|---|---|
| `#FBEDF2` | Banda de cabecera teñida, fondo de opción activa, estado suave |
| `#FFF5F8` | Fondo de input enfocado, botón secundario suave |
| `#FCF0F3` | Tarjeta KPI destacada |
| `#F0C8D4` | Borde de la KPI destacada |
| `#FFF8FA` / `#FFFDFB` / `#FFF9FB` | Blancos cálidos de la tarjeta de sellos |
| `#B25572` | Hover del primario (rosa medio) |
| `#6B4E9E` | Violeta oscuro para texto de badges CUP |
| `rgba(206, 124, 148, .06–.16)` | Tinte rosa para hover, fondos e iconos suaves |

### Regla del dinero (no es solo estética)

- **USD = rosa** (`--gold`), **CUP = violeta** (`--violeta`). Nunca se mezclan
  en un mismo total.
- En pantalla, el importe se pinta con `importe(valor, moneda)` de
  `js/util.js`; CUP sin centavos.
- El color comunica la moneda igual que el símbolo: `$` rosa, `$`/CUP violeta.

---

## 3. Tipografía

**Una sola familia de UI**, sin webfonts (carga instantánea, coherente con
Windows/Android):

```css
font-family: "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
```

**Georgia se reserva al "lujo"**: nombre de la tarjeta de sellos, títulos de la
página pública, cabeceras de paneles flotantes y campos editables de la tarjeta.
Nunca en etiquetas, botones, tablas ni cifras.

```css
font-family: Georgia, "Times New Roman", serif;
```

### Escala real del proyecto

| Rol | Tamaño / peso | Detalles |
|---|---|---|
| Cuerpo | 15 px / 400, `line-height 1.45` | Base de `body` |
| Título de vista | 20 px / 700 | `--gold-dark`, junto a icono circular de 38 px |
| Título de sección | 13 px / 700 | MAYÚSCULAS, `letter-spacing 1px`, `--gold-dark` |
| Etiqueta de campo | 13 px / 600 | `--muted`; se tiñe de `--gold-dark` en `:focus-within` |
| Input / botón | 14,5 px | Botón 600 |
| Cifra KPI | 26 px (27 en ≥561 px) / 400 | `font-variant-numeric: tabular-nums` |
| Nombre de marca (cabecera) | 14 px / 700 | MAYÚSCULAS, `letter-spacing 2px` |
| Eyebrow | 10–11 px / 700–800 | MAYÚSCULAS, `letter-spacing 1,2–2,2px`, `--muted` o `--gold` |
| Nombre en tarjeta de sellos | 27 px / 500 Georgia | `--tj-rosa-osc` |
| H1 público | `clamp(30px, 7vw, 43px)` / 500 Georgia | `--tp-rosa-oscuro` |
| Cifras grandes (ganancias) | 34 px / 700 | `--gold-dark` |

Reglas:
- **Nunca MAYÚSCULAS en frases largas**: solo eyebrows, títulos de sección y
  chips cortos, siempre con `letter-spacing`.
- Los importes y contadores llevan `tabular-nums` para que no "bailen".
- No uses más de dos pesos en un mismo bloque (400/600/700/800 ya cubren todo).

---

## 4. Espaciado, radios, sombras y movimiento

### Espaciado

Base de 4 px. Valores usados: `4, 6, 8, 9, 10, 12, 14, 16, 18, 20, 22, 26, 30`.

- Contenedor de app: `max-width: 1020px`, `padding: 16px 16px 90px`.
- Cabecera: `max-width: 1180px`, `padding: 9px 20px`.
- Tarjeta estándar: `padding: 14px`; separación entre tarjetas `10px`.
- Rejillas: `gap: 8–16px`; formularios `gap: 10–12px`.
- Títulos de sección: `margin: 18px 0 8px`.

### Radios

| Valor | Uso |
|---|---|
| `8–10px` | Detalles pequeños, chips mini, iconos |
| `12px` | **Inputs y botones** (`.btn`, `.input`) |
| `14px` | Tarjeta estándar, acordeón, fila de lista |
| `16px` | KPI, tarjetas de dashboard, modales |
| `18–20px` | Contenedores de filtros, paneles flotantes |
| `22px` | Menú inferior, hoja de cuenta, overlays de éxito |
| `28px` | Tarjeta de sellos (`.tj`) |
| `20px` / `999px` | Píldoras: chips, badges, estados |

### Sombras

| Token visual | Valor |
|---|---|
| Tarjeta normal | sin sombra o `0 1px 2px rgba(0,0,0,.04)` |
| KPI | `0 1px 3px rgba(0,0,0,.04)` |
| Cabecera fija | `0 6px 20px rgba(58,43,49,.05)` |
| Menú inferior | `0 12px 34px rgba(58,43,49,.16)` |
| Modal centrado | `0 18px 50px rgba(58,43,49,.22)` |
| Hoja inferior | `0 24px 60px rgba(58,43,49,.28)` |
| Tarjeta de sellos | `0 22px 48px rgba(83,47,60,.12)` |
| Fondo de overlay | `rgba(58,43,49,.45–.55)` |

Sombras siempre difusas, marrones (`58,43,49`), **nunca negras**.

### Movimiento

- Micro-interacciones: `.15s` (`background`, `color`, `border-color`).
- Paneles y hojas: `.2s`, `cubic-bezier(.2, .8, .2, 1)`.
- Aparición de contenido: `translateY(8–14px) + opacity`, `.2–.35s ease-out`.
- Animaciones decorativas (flores, sellos, brillos): **siempre** dentro de
  `@media (prefers-reduced-motion: no-preference)`, y con alternativa estática.
- Anima solo `opacity` y `transform`/`translate`. No animes `height`, `width`
  ni `top/left` salvo en barras de progreso.

### Estados de interacción (consistentes en toda la app)

```css
/* hover suave */
background: rgba(206, 124, 148, .10); color: var(--gold-dark);
/* activo / seleccionado */
background: var(--gold); border-color: var(--gold); color: #fff;
/* foco visible (siempre) */
outline: 2px solid var(--gold); outline-offset: 2px;
/* deshabilitado */
opacity: .45; cursor: not-allowed;
```

---

## 5. Estructura de pantalla

```
┌─ Cabecera fija (blur, 56 px; 98 px en ≤960) ─────────────┐
│ logo · marca · menú chips · usuario · salir              │
├──────────────────────────────────────────────────────────┤
│ .app  (max 1020 px, padding 16/16/90)                    │
│   .vista-cab    icono 38 px + h1 20 px + subtítulo       │
│   contenido (tarjetas, listas, formularios)              │
├──────────────────────────────────────────────────────────┤
│ menú inferior fijo (bottom 20, radio 22, blur)           │
└──────────────────────────────────────────────────────────┘
```

- Fondo `--bg`; la cabecera usa `rgba(253,247,249,.96)` + `backdrop-filter: blur(8px)`.
- `body` lleva `padding-top: 56px` (98 px por debajo de 960) y `padding-bottom`
  deja aire para el menú flotante.
- El FAB (`.fab-nueva`) va bajo la cabecera, alineado al borde del contenido:
  `top: 68px` (110 px en móvil), `52px` de diámetro, degradado rosa.
- `body.en-login` elimina cabecera y menú, centra la tarjeta translúcida y
  añade luces radiales al fondo.

### Cortes responsive reales

| Ancho | Qué cambia |
|---|---|
| `>1200` | Todo visible |
| `≤1200` | Se oculta el texto de marca (queda el logo) |
| `≤1060` | Menú superior solo texto (sin iconos) |
| `≤960` | Cabecera en dos filas; `body` a 98 px; FAB a 110 px |
| `≤720` | Menú a todo el ancho, usuario comprimido |
| `≤640` | Cabecera compacta (marca 10 px) |
| `≤560` | Formularios y tablas a una columna; KPIs apiladas |
| `≤520` | Controles de dashboard a ancho completo |
| `≤420` | Ajustes finos de tipografía y espacios |
| `≤360/340` | Casos extremos (nunca romper) |

El proyecto usa **consultas `max-width`** (escritorio → móvil), con la base ya
pensada para móvil.

---

## 6. Componentes base

Todos existen en `css/estilos.css`; reutilízalos antes de crear clases nuevas.

### 6.1 Tarjeta

```html
<div class="tarjeta">…</div>
```
`background: var(--card)`, borde 1 px `--border`, radio 14, padding 14.
Para formularios principales: `.cat-card` (borde `--border-fuerte`, radio 16,
cabecera en banda `#FBEDF2`).

### 6.2 Cabecera de vista

```html
<div class="vista-cab">
  <span class="vista-ico">${icono.calendario(22)}</span>
  <div class="vista-cab-texto">
    <h1 class="vista-titulo">Agenda</h1>
    <p class="vista-sub">Texto de apoyo opcional</p>
  </div>
</div>
```
El icono va en un círculo de 38 px con `rgba(206,124,148,.14)`.

### 6.3 Botones

| Clase | Aspecto |
|---|---|
| `.btn .btn-dorado` | Relleno rosa primario, texto blanco (acción principal) |
| `.btn .btn-contorno` | Borde `--border`, texto `--text` (secundaria) |
| `.btn .btn-verde` | Relleno verde (confirmar cobro/completar) |
| `.btn .btn-rojo` | Relleno rojo (destructivo) |
| `.btn .btn-rojo-contorno` | Borde rojo (destructivo suave) |
| `.btn .btn-mini` | 7/12 px, 13 px, radio 10 |
| `.btn .btn-bloque` | Ancho completo |

Altura implícita ~42 px, radio 12, `font-weight 600`. Dos acciones se separan
con `.fila-btns` (flex, `gap: 10px`, cada una `flex: 1`).
Los botones de solo icono llevan siempre `aria-label` y un `.ico` de 16–20 px.

### 6.4 Chips (filtros, empleadas, categorías)

```html
<div class="chips">
  <button class="chip activo" type="button">Todas</button>
  <button class="chip" type="button">Dayana</button>
</div>
```
Radio 20, padding 7/14, 13,5 px. Activo = relleno rosa + blanco + 600.
Filas largas: `.chips.fila` (scroll horizontal, sin scrollbar visible).
Chip de persona: `.chip-persona` + icono; chip "añadir": `.chip-enlace`
(borde discontinuo).

### 6.5 Formularios

```html
<label class="campo">
  <span class="etiqueta">Nombre</span>
  <input class="input" type="text" />
  <span class="nota">Texto de ayuda</span>
</label>
```
Input alto ~42 px, radio 12, borde `--border`; al enfocar: borde rosa, fondo
`#FFF5F8` y halo `0 0 0 3px rgba(206,124,148,.18)`. Con icono: `.campo-ico`
(el icono se posiciona a la izquierda y tiñe al enfocar).
Errores: `.error-txt` (rojo); confirmaciones: `.ok-txt` (verde).
Casillas: `.swicha` (20 px, `accent-color: var(--gold)`).

### 6.6 Badges de estado

```html
<span class="badge badge-programada">Programada</span>
```
Radio 12, padding 3/10, 11,5 px / 700.
`programada` azul info · `completada` verde · `cancelada` gris ·
`dorado` rosa · `rojo` peligro · `aviso` ámbar oscuro.
Nunca uses color solo: el texto del badge ya dice el estado.

### 6.7 KPI / dashboard

```html
<div class="dash-kpis">
  <div class="dash-kpi">
    <div class="dash-kpi-cab">
      <span class="dash-kpi-ico">${icono.dolar(16)}</span>
      <span class="dash-kpi-titulo">Ingresos</span>
    </div>
    <div class="dash-kpi-valores">
      <span class="dash-kpi-valor">$1 250.00</span>
    </div>
    <div class="dash-kpi-sub">Detalle secundario</div>
  </div>
</div>
```
Rejilla `repeat(auto-fit, minmax(230px, 1fr))`, `gap: 12px`. La tarjeta
destacada añade `.destacado` (fondo `#FCF0F3`). Variación con
`.dash-kpi-delta.sube/.baja/.igual`.
Gráficas: SVG generado en JS con la paleta rosa; período anterior en gris
punteado, sin depender de librerías.

### 6.8 Listas

```html
<div class="lista-fila">
  <span class="lista-principal">Nombre</span>
  <span class="lista-secundario">Detalle</span>
</div>
```
Radio 14, padding 12/14, borde 1 px, hover borde rosa. `opaca` para inactivos.

### 6.9 Acordeones

`<details class="acordeon">` con `<summary>` y `.acordeon-flecha` (círculo 28 px
que gira 90°). Abierto: borde rosa. Título `.acordeon-titulo`, importe a la
derecha `.acordeon-monto`. Cuerpo `.acordeon-cuerpo` con borde superior.
Se usa para el desglose de ganancias y para "más opciones".

### 6.10 Modales y hojas

- **Confirmación centrada**: `.modal-fondo` + `.modal-caja` (radio 16,
  max 380 px). Título rosa oscuro 16 px, mensaje 14 px, botones en fila.
- **Peligro**: `.modal-caja-peligro` con icono circular 64 px y botón rojo.
- **Éxito**: `.exito-fondo` + `.exito-caja` (radio 22, max 420 px), icono
  circular 66 px (verde o rosa), datos en `.exito-datos` sobre `--bg`.
- **Hoja inferior**: `.cuenta-fondo` + `.cuenta-hoja` (radio 22, asa), para
  acciones contextuales en móvil.

Siempre: fondo oscurecido `rgba(58,43,49,.45)`, cierre con X, clic fuera y Esc,
`role="dialog"` + `aria-modal="true"` + `aria-labelledby`.

### 6.11 Avisos (toast)

`aviso("Guardado", "ok")` de `js/util.js` → `.aviso-zona` (fijo bajo la
cabecera, ancho máx 420) + `.aviso` (fondo `--text`, blanco, radio 12).
Variantes `.error` (rojo) y `.ok` (verde). Duración corta, sin bloquear.

### 6.12 Estados vacíos y de carga

- Vacío: `<p class="vacio">Sin citas para este día</p>` (centrado, `--muted`,
  padding 30/10). Cuando aplique, añade una acción ("Crear cita").
- Carga: `esperar("Cargando…")` / `soltar()` de `js/util.js`.
- Arranque: pantalla `#despertar` (logo + "Conectando con el servidor…") que
  cubre la app mientras Render despierta; no la elimines.
- Tarjeta pública: `tarjeta.html` usa la intro del logo del login (7,7 s; el logo
  mide un 30 % menos que el doble del login: 235 px) y, si Render sigue
  despertando, la misma capa pasa a espera guiada: logo a 190 px, barra que llega
  al 92 % en 60 s, mensajes por tiempo y enlace de ayuda por WhatsApp a los 30 s.
  Nunca se muestra el código personal en ese enlace.
- Tarjeta pública, flujo QR (`?nueva=1`): al terminar la intro se abre el
  asistente de 3 páginas (`css/asistente-sellos.css` + `js/asistente-sellos.js`,
  clases `as-*`). Overlay con el mismo fondo que la zona del formulario, pétalos,
  tarjeta centrada de 480 px, fotos con corte diagonal y filo dorado, y
  tipografías autohospedadas en `fonts/` (Cormorant Garamond + Raleway). Se
  cierra con X, Finalizar o `Esc`; `main` queda `inert` y el foco vuelve al
  abridor. Las peticiones siguen en curso: si al cerrar el catálogo no llegó, la
  espera guiada retoma el relevo. El enlace "¿Cómo funciona?" de la solicitud lo
  reabre y solo aparece por el QR.
- Esqueletos: no hay sistema de skeletons; se prefiere el overlay de espera.

### 6.13 Selector de moneda y switches

- `.selector-moneda`: control segmentado de 2 opciones con deslizador rosa
  (`--gold` → `--gold-dark`); en modo bicolor USD rosa / CUP violeta.
- `.usuario-switch`: interruptor 46×26 con bolita blanca; activo en rosa.
- `.pe-interruptor`: versión compacta 34×20 para la tarjeta de sellos
  (activo verde).

---

## 7. La tarjeta de sellos (pieza insignia)

Es el elemento más "luxury" y el modelo a seguir cuando se pida algo
especial. Vive en `css/tarjeta-decoracion.css` (compartido por la página
pública y el panel) y usa su propio prefijo de variables `--tj-*`.

Anatomía:

1. **Papel**: degradado `linear-gradient(155deg,#fffdfb,#fff6f9,#fdecf2)` con
   luz radial blanca arriba a la izquierda; radio 28; sombra marrón difusa.
2. **Marco dorado fino**: pseudo-elemento con degradado
   `#d9b55a → #f6e7ae → #e9b7c8` y `mask` para dibujar solo el borde (1,6 px).
3. **Decoración botánica**: `img/deco/{rama,flor,mariposa,destello,filigrana,regalo}.svg`
   posicionada en las esquinas, con `opacity` y `filter: drop-shadow` suave.
4. **Eyebrow** 9 px / 800 / `letter-spacing 1.6px` en rosa.
5. **Nombre en Georgia** 27 px / 500 rosa oscuro.
6. **Clienta**: nombre 16 px / 700 + teléfono 12 px en `--tj-muted`.
7. **Medallón** del servicio (`.webp` de categoría) flotando, 74 px.
8. **Progreso**: cifra 26 px + barra de 5 px con degradado
   `#e9b7c8 → #ce7c94 → #d9b55a` y brillo animado.
9. **Sellos**: círculos, 8 columnas (4 en móvil), borde discontinuo cuando
   están pendientes; conseguidos con degradado rosa + aro dorado y rebote.
10. **Cubiertas**: sprite `img/sellos.webp` (3×2) como `background-size: 300% 200%`.
11. **Regalo**: última casilla con `regalo.svg`; al completar se ilumina en oro
    y se convierte en botón de canje.
12. **Premio**: banda con el texto del premio y acción de canje.

Reglas:
- El componente debe funcionar **sin JS** para el estado visual (clases CSS).
- Los símbolos de sello son tipográficos (`check`, `estrella`, `corazon`), no emoji.
- No cambies proporciones del sprite: cada celda se recorta y se estira a un
  cuadrado para que el círculo quede perfecto.
- Cualquier animación nueva: `@media (prefers-reduced-motion: no-preference)`.
- La página pública (`tarjeta.html`, prefijo `.tp-`) es **aislada**: sin PWA,
  storage, service worker, scripts inline ni datos sin escapar; `noindex`,
  `no-referrer` y CSP restrictiva. No la mezcles con el shell de la app.

---

## 8. Iconografía e imágenes

- **Iconos de UI**: SVG inline de `js/iconos.js` (estilo Feather: `viewBox 24`,
  trazo 2, extremos redondeados, `currentColor`). Tamaño estándar 16 px;
  20–22 px en cabeceras de vista; 34 px en overlays de éxito.
  El color lo pone el CSS (`--gold-dark`, blanco sobre relleno rosa).
- **Iconos de categoría**: `img/ico-<categoria>.webp` (19–22 px). Se obtienen con
  `icoCategoria()`; no inventes rutas.
- **Logo**: `img/logo.png` (marca) y `img/login-anim/*` (capas de la animación).
- **Decoración**: `img/deco/*.svg` (ramas, flor, mariposa, destello, filigrana,
  pétalo, corazón, regalo). Son ligeros y escalables; úsalos como `background`
  o `<img>` decorativo con `alt=""`.
- **Fotos de servicio/producto**: `.webp` optimizado; nunca PNG de varios MB.
- **Sprites**: `img/sellos.webp` (cubiertas de sellos). Al comprimir imágenes,
  mantén el tamaño de celda ≥ 2× el tamaño en pantalla.

---

## 9. Accesibilidad

- Todo botón de solo icono: `aria-label` descriptivo en español.
- Foco visible siempre (`outline: 2px solid var(--gold)`, offset 2). No lo
  elimines sin reemplazo.
- Contraste: texto pequeño nunca en `--gold` sobre blanco; usa `--gold-dark`.
  `--muted` es para texto secundario, no para datos críticos.
- Objetivos táctiles ≥ 36 px (mínimo 34 px en iconos compactos).
- Formularios: `label` asociado, `aria-live` en avisos, `role="status"` donde
  corresponda; los errores se anuncian en `.error-txt` junto al campo.
- Modales: foco al abrir, cierre con Esc, retorno del foco al cerrar.
- Respetar `prefers-reduced-motion` en cada animación nueva.
- El color nunca es el único portador de información (siempre texto o icono).

---

## 10. Rendimiento

- Sin build, sin bundler, sin CDN: HTML + CSS + módulos ES nativos.
- Iconos SVG inline (sin peticiones); decoración SVG; fotos WebP.
- Imágenes: comprime antes de commitear (`sellos.png` 2,5 MB → `.webp` 135 KB).
  Evita sprites gigantes: basta 2× del tamaño renderizado.
- No cargues fuentes: la pila del sistema ya es la identidad.
- No añadas `backdrop-filter` a listas largas (solo cabecera, menú, hojas).
- Carga diferida: las vistas se importan desde `js/app.js`; no importes módulos
  pesados en el arranque si solo se usan en una pantalla.

---

## 11. Reglas de implementación

### 11.1 Estructura

```
salon_web/
├─ index.html            # shell (cabecera, #contenido, menú inferior, zonas de modal)
├─ tarjeta.html          # página pública aislada
├─ css/
│  ├─ estilos.css        # tokens + toda la app
│  ├─ tarjetas-admin.css # panel de tarjetas (importa decoracion)
│  ├─ tarjeta-decoracion.css # .tj compartida
│  └─ tarjeta-publica.css    # .tp pública (importa decoracion)
├─ js/
│  ├─ app.js             # router hash (RUTAS) + shell
│  ├─ util.js            # $, escapeHtml, aviso, confirmar, importe…
│  ├─ iconos.js          # SVG Feather + icoCategoria()
│  └─ vistas/*.js        # una vista = export async function render(raiz, params, query)
└─ img/
```

### 11.2 Nombres de clases

- Prefijo por pantalla/módulo, en minúsculas y con guiones:
  `vista-`, `lista-`, `dash-`, `pt-` (panel tarjetas), `tj-` (tarjeta),
  `pe-` (edición), `tp-` (pública), `mi-` (menú inferior), `cal-` (calendario).
- Estados como clases sueltas: `activo`, `oculto`, `opaca`, `destacado`.
- No uses IDs para estilos nuevos (los IDs existen para el JS del shell).

### 11.3 HTML/JS

- Las vistas se construyen con template literals y se inyectan en `raiz`.
- **Todo dato de la API se escapa con `escapeHtml()`**.
- Reutiliza helpers: `aviso`, `confirmar`, `importe`, `etiqueta`, `hora`,
  `badgeCita`, `icono.*`. No dupliques formateos.
- Los textos visibles van en español, con tildes correctas y frases cortas.
- Nada de estilos inline salvo el bloque crítico de `index.html` (pantalla de
  despertar); el resto va en CSS.

### 11.4 Caché (se olvida siempre)

Al tocar un archivo hay que subir su `?v=`:

1. `css/estilos.css?v=N` → en `index.html`.
2. `css/tarjetas-admin.css?v=N` → en `index.html`.
3. `css/tarjeta-publica.css?v=N` → en `tarjeta.html`.
4. `@import url("tarjeta-decoracion.css?v=N")` → en ambos CSS anteriores.
5. Cada módulo JS que cambie: su `?v=` en quien lo importe.
6. `js/app.js?v=N` en `index.html` (es también el "web vN" visible).

Si un cambio no aparece, el `?v=` viejo es la primera causa.

### 11.5 Antes de dar por terminado

```powershell
Get-Content js\vistas\mi-vista.js -Raw -Encoding UTF8 | node --input-type=module --check
python servidor.py      # http://localhost:5500
```

- Revisa 360 px, 768 px y escritorio.
- Comprueba foco con teclado y que no haya scroll horizontal.
- Verifica que las imágenes nuevas estén comprimidas y con `width/height`.

---

## 12. Recetario rápido

### Nueva vista

```js
// js/vistas/mi-vista.js
import { icono } from "../iconos.js?v=N";

export async function render(raiz) {
  raiz.innerHTML = `
    <div class="vista-cab">
      <span class="vista-ico">${icono.tarjeta(22)}</span>
      <h1 class="vista-titulo">Mi vista</h1>
    </div>
    <div class="tarjeta">…</div>`;
}
```
Después: regístrala en `RUTAS` de `js/app.js` con la reja correcta
(`soloAdmin` / `soloSuperadmin`).

### Nueva sección dentro de una vista

```html
<p class="seccion-titulo">Servicios</p>
<div class="tarjeta">…</div>
```

### Formulario de dos columnas

```html
<div class="form-grid">   <!-- 2 columnas; 1 columna en ≤640 px -->
  <label class="campo">…</label>
  <label class="campo">…</label>
</div>
```
Para formularios grandes: `.form-seccion` (tarjeta con cabecera en banda) y
`.form-acciones` (acciones al pie; en móvil se apilan y el botón ocupa todo).

### Acción destructiva

```js
if (!(await confirmar("Eliminar servicio", "Esta acción no se puede deshacer.", "Eliminar"))) return;
```
Diálogo centrado, icono de peligro y botón rojo. Nunca borres sin confirmar.

### Mostrar dinero

```js
importe(valor, moneda)   // USD: $1 250.00 · CUP: $625 000
```

---

## 13. Anti-patrones (no hacer)

- ❌ Fondo blanco puro o gris frío en la app (usa `--bg`).
- ❌ Negro puro para texto (`#000` solo en impresión/media).
- ❌ Dorado real (`#C9A24A`) como color de UI: es solo decoración de la tarjeta.
- ❌ Rosa claro como color de texto sobre blanco.
- ❌ Sombras negras, grandes y duras; radios > 28 px en la app.
- ❌ Bordes de 2 px+ (salvo foco y elementos decorativos de la tarjeta).
- ❌ Gradientes de texto, neón, glassmorphism fuera de login/cabecera/hojas.
- ❌ Emojis como iconos; usa `js/iconos.js`.
- ❌ Fuentes externas, librerías CSS o de gráficas.
- ❌ Mayúsculas en párrafos y `letter-spacing` en texto corrido.
- ❌ Introducir un nuevo color sin justificarlo aquí (máx. 1 acento nuevo).
- ❌ Tocar `--gold` suponiendo que es dorado.
- ❌ Añadir una animación infinita sin `prefers-reduced-motion`.
- ❌ Cambiar el HTML del shell (`index.html`) sin actualizar `?v=`.

---

## 14. Referencias internas

| Tema | Archivo |
|---|---|
| Tokens, shell, componentes | `css/estilos.css` |
| Tarjeta de sellos compartida | `css/tarjeta-decoracion.css` |
| Panel de tarjetas | `css/tarjetas-admin.css` |
| Página pública | `css/tarjeta-publica.css` + `tarjeta.html` |
| Iconos | `js/iconos.js` |
| Utilidades de UI y formato | `js/util.js` |
| Modales de éxito/confirmación | `js/modal-exito.js`, `js/modal-confirmar.js` |
| Router y rejas de acceso | `js/app.js` |
| Normas funcionales del repo | `AGENTS.md` (raíz del workspace) |

---

*Mantén esta guía al día: si un componente nuevo se vuelve reutilizable,
documéntalo aquí con su clase y su receta.*
