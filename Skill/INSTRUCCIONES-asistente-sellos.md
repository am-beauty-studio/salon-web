# Instrucciones: asistente de tarjetas de sellos en `salon_web`

## 1. Objetivo

Incorporar a `salon_web` un **asistente de 3 páginas** que explica a las clientas cómo funcionan las tarjetas de sellos digitales de AM Luxury Beauty Studio. Es una guía tipo tutorial que se abre encima de la vista de la clienta.

El prototipo ya está hecho y aprobado visualmente. **No rediseñes nada**: tu trabajo es trasladarlo al proyecto respetando su estructura.

## 2. Archivos entregados

| Archivo | Para qué sirve |
|---|---|
| `asistente-sellos-referencia.html` | Prototipo completo (HTML + CSS + JS en un solo archivo). Es la **fuente de verdad** del diseño, textos y animaciones. |
| `img/asistente/asistente-1-que-es.jpg` | Foto de la página 1 |
| `img/asistente/asistente-2-sellos.jpg` | Foto de la página 2 |
| `img/asistente/asistente-3-premio.jpg` | Foto de la página 3 |

Abre el HTML de referencia en un navegador antes de empezar para ver el resultado esperado.

## 3. Comportamiento (no cambiar)

1. El asistente aparece como una tarjeta centrada, con fondo rosa suave y pétalos que caen.
2. **Tiene exactamente 3 páginas**, sin pantalla de bienvenida previa:
   1. **Tu tarjeta de sellos**: qué es la tarjeta. Botón **Siguiente**.
   2. **Así consigues sellos**: cómo se logran los sellos. Botón **Siguiente** (y **Atrás**).
   3. **Tu premio te espera**: el premio y cómo se canjea en la siguiente cita. Botón **Finalizar** (y **Atrás**).
3. Abajo a la izquierda se muestra siempre **"Página X de 3"** y los puntos de progreso.
4. Arriba a la derecha hay una **X** que cierra el asistente **por completo**. **Finalizar** y la tecla `Esc` hacen lo mismo.
5. Al cerrarlo no queda ningún botón para reabrirlo dentro del asistente (ver sección 5 para el acceso desde la vista).
6. Las fotos ocupan todo el ancho arriba, con forma angular (corte diagonal en la esquina inferior derecha y filo dorado). **No usar formas redondas.**
7. Animaciones: revelado de la foto, zoom lento, texto que entra escalonado, sellos que aparecen, regalo que salta con destello, confeti al llegar a la página 3 y brillo en el botón. Todas se desactivan con `prefers-reduced-motion`.

### Textos (no ponerlos fijos a 3 sellos ni a un premio concreto)

Cada tarjeta puede tener más o menos sellos y un premio distinto. Los textos deben seguir siendo **genéricos**:

- Página 3: *"Cuando completas todos los sellos de tu tarjeta, el regalo se activa."* y el premio se muestra como *"Un regalo del estudio"*. **No escribir "3 sellos" ni "Jelly" en el asistente.**
- Página 2: el ejemplo visual de sellos lleva la etiqueta "Ejemplo".

## 4. Cómo traducirlo al proyecto

Primero **lee la estructura real de `salon_web`** (`index.html`, `js/auth.js`, `js/vistas/*`, `css/estilos.css`) y sigue sus convenciones (módulos, nombres, cómo se registran las vistas). Después:

### 4.1 Imágenes
- Copia las 3 imágenes a `img/asistente/` (crea la carpeta).
- Usa esas rutas relativas. **No** incrustes base64 en el proyecto.

### 4.2 CSS → `css/asistente-sellos.css`
- Copia el contenido de `<style>` del prototipo, pero **adáptalo para que no afecte al resto de la web**:
  - Elimina las reglas globales de `html`, `body`, `:root { padding… }` y el fondo animado del `body`. El prototipo las tiene porque es una página suelta.
  - Mueve las variables (`--rosa`, `--oro`, etc.) a `#asistente-sellos { … }`, o reutiliza las del proyecto si ya existen colores equivalentes.
  - Dale prefijo `as-` a las clases genéricas que puedan chocar con `estilos.css` (`.btn`, `.cerrar`, `.pie`, `.foto`, `.fw`, `.cuerpo`, `.pasos`, `.puntos`, `.pagina`…), o enlaza todo bajo `#asistente-sellos .clase`.
  - Conserva los `@keyframes` (renómbralos con prefijo `as-` si hay riesgo de choque).
- El asistente se muestra como **overlay a pantalla completa**: contenedor `position:fixed; inset:0`, `z-index` por encima de la barra de navegación, fondo rosa degradado (o semitransparente) y tarjeta centrada con `max-width:480px`. Respeta `env(safe-area-inset-*)` para móviles.
- Bloquea el scroll del `body` mientras esté abierto y restáuralo al cerrar.
- Tipografías: **Cormorant Garamond** (títulos) y **Raleway** (texto). Si el proyecto ya las carga, reutilízalas; si no, añade el enlace de Google Fonts una sola vez.

### 4.3 JS → `js/vistas/asistente-sellos.js`
- Crea un módulo que exporte `abrirAsistenteSellos()` y `cerrarAsistenteSellos()`.
- Construye el DOM al abrir (copia el marcado de las 3 páginas del prototipo) y elimínalo al cerrar. Sin variables globales.
- Reutiliza la lógica del prototipo: navegación Siguiente/Atrás/Finalizar, contador "Página X de 3", puntos, `Esc`, confeti en la página 3 y pétalos de fondo.
- Los pétalos y el confeti se crean dentro del overlay, no en `document.body`, y se limpian al cerrar (incluidos los `setTimeout`).
- Accesibilidad: `role="dialog"`, `aria-modal="true"`, foco inicial en el botón Siguiente, devolver el foco a quien lo abrió al cerrar, foco visible en los botones.

## 5. Dónde y cuándo mostrarlo

- **Solo en la vista de la clienta** (la que se abre al entrar por el QR del studio y ver sus tarjetas de sellos). **Nunca** en las vistas de administración ni de empleadas.
- **Primera vez:** abrirlo automáticamente cuando la clienta entra por primera vez a la sección de tarjetas. Guarda `localStorage['am_asistente_sellos_visto'] = '1'` al cerrarlo o finalizarlo, dentro de `try/catch` por si el almacenamiento falla.
- **Siempre disponible:** añade un botón pequeño **"¿Cómo funciona?"** (con el estilo de botones de la web) en la vista de tarjetas que llame a `abrirAsistenteSellos()`.
- No debe interferir con el flujo existente de solicitar tarjeta ni con el código personal de la clienta.

## 6. PWA / caché

Si `salon_web` tiene service worker o lista de archivos en caché, añade:
`css/asistente-sellos.css`, `js/vistas/asistente-sellos.js` y las 3 imágenes de `img/asistente/`. Sube la versión de caché para que los móviles reciban los cambios. Recuerda que la web está publicada en GitHub Pages (repo `am-beauty-studio`).

## 7. Qué NO hacer

- No cambiar textos, orden de páginas, colores ni formas de las fotos.
- No añadir pantalla de bienvenida ni botón de reabrir dentro del asistente.
- No escribir un número fijo de sellos ni el nombre de un premio en el asistente.
- No modificar la API (`salon_api`) ni la base de datos: este cambio es solo de interfaz.
- No tocar los estilos globales existentes de la web.

## 8. Criterios de aceptación

- [ ] Se ve igual que el prototipo en móvil (360 px de ancho) y en escritorio.
- [ ] Las 3 páginas navegan bien con Siguiente, Atrás y Finalizar, y el contador dice "Página 1 de 3", "2 de 3" y "3 de 3".
- [ ] La X, Finalizar y `Esc` cierran el asistente por completo y se recupera el scroll de la página.
- [ ] Se abre solo la primera vez y el botón "¿Cómo funciona?" lo abre cuando se quiera.
- [ ] No aparece en las vistas de administración ni de empleadas.
- [ ] Ninguna regla del asistente cambia el aspecto del resto de la web (revisar login, panel y tarjetas).
- [ ] Sin errores en consola, también sin conexión si la PWA ya estaba instalada.
- [ ] Con "reducir movimiento" activado en el dispositivo no hay animaciones.
