// Asistente de tarjetas de sellos: guía de 3 páginas del flujo QR.
// Solo se usa en tarjeta.html?nueva=1. El diseño viene del prototipo
// Skill/asistente-sellos-referencia.html; no se cambian textos ni formas.

const RUTA_FOTOS = "img/asistente/";
const TOTAL = 3;

let promesaAbierta = null;

const SVGS = {
  tarjeta: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M3 10h18"/></svg>',
  estrella: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.5 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z"/></svg>',
  movil: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><rect x="7" y="2" width="10" height="20" rx="3"/><path d="M11 18h2"/></svg>',
  regalo: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="8" width="18" height="4" rx="1"/><path d="M5 12v8h14v-8M12 8v12M12 8c-2-4-6-3-4.5-.5M12 8c2-4 6-3 4.5-.5"/></svg>',
  regaloGrande: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="8" width="18" height="4" rx="1"/><path d="M5 12v8h14v-8M12 8v12M12 8c-2-4-6-3-4.5-.5M12 8c2-4 6-3 4.5-.5"/></svg>',
};

// Marcado de cada página; todo son cadenas constantes (nunca datos de la API).
function marcadoPagina(numero) {
  if (numero === 1) {
    return `
      <div class="as-pagina as-activa" data-p="1">
        <div class="as-cabecera">
          <div class="as-fw">
            <div class="as-foto as-foto-1">
              <img src="${RUTA_FOTOS}asistente-1-que-es.jpg" width="640" height="684" decoding="async"
                   alt="Clienta mirando su tarjeta de sellos en el móvil" />
            </div>
          </div>
          <div><h1>Tu tarjeta de sellos</h1><p>AM Luxury Beauty Studio</p></div>
        </div>
        <div class="as-cuerpo">
          <p>Tu tarjeta digital de fidelidad: cada servicio suma un sello y al completarla recibes un premio.</p>
          <ul class="as-ideas">
            <li><span class="as-n">${SVGS.tarjeta}</span>Una tarjeta por cada tipo de servicio.</li>
            <li><span class="as-n">${SVGS.estrella}</span>Se activa con un código por WhatsApp.</li>
            <li><span class="as-n">${SVGS.movil}</span>La ves en tu móvil, sin papel.</li>
          </ul>
        </div>
      </div>`;
  }
  if (numero === 2) {
    return `
      <div class="as-pagina" data-p="2">
        <div class="as-cabecera">
          <div class="as-fw">
            <div class="as-foto as-foto-2">
              <img src="${RUTA_FOTOS}asistente-2-sellos.jpg" width="640" height="683" loading="eager" decoding="async"
                   alt="Clienta con sellos conseguidos en su tarjeta" />
            </div>
          </div>
          <div><h1>Así consigues sellos</h1><p>Un sello por cada cita</p></div>
        </div>
        <div class="as-cuerpo">
          <ol class="as-pasos">
            <li><span class="as-n">1</span>Reserva y asiste a tu cita del servicio de tu tarjeta.</li>
            <li><span class="as-n">2</span>Al terminar, el estudio marca un sello en tu tarjeta.</li>
            <li><span class="as-n">3</span>Abre tu tarjeta con tu código personal y mira cómo avanza.</li>
          </ol>
          <div class="as-sellos" aria-label="Ejemplo de progreso de sellos">
            <span class="as-sello as-ok">✓</span><span class="as-sello as-ok">✓</span><span class="as-sello"></span>
            <span class="as-sello as-regalo">${SVGS.regalo}</span>
            <small>Ejemplo</small>
          </div>
        </div>
      </div>`;
  }
  return `
      <div class="as-pagina" data-p="3">
        <div class="as-cabecera">
          <div class="as-fw">
            <div class="as-foto as-foto-3">
              <img src="${RUTA_FOTOS}asistente-3-premio.jpg" width="640" height="684" loading="eager" decoding="async"
                   alt="Clienta con la tarjeta completa, lista para canjear el premio" />
            </div>
          </div>
          <div><h1>Tu premio te espera</h1><p>Se canjea en tu siguiente cita</p></div>
        </div>
        <div class="as-cuerpo">
          <p>Cuando completas todos los sellos de tu tarjeta, el regalo se activa.</p>
          <div class="as-premio">
            <div class="as-ico">${SVGS.regaloGrande}</div>
            <div><span>Tu premio</span><b>Un regalo del estudio</b></div>
          </div>
          <ol class="as-pasos as-pasos-seguido">
            <li><span class="as-n">1</span>En tu próxima cita, abre tu tarjeta.</li>
            <li><span class="as-n">2</span>Toca el regalo para canjear y muéstraselo a tu especialista.</li>
          </ol>
        </div>
      </div>`;
}

function montar(alCerrar) {
  const principal = document.querySelector("main");
  const focoPrevio = document.activeElement;
  const reducir = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const temporizadores = new Set();

  function esperar(fn, ms) {
    const id = setTimeout(() => {
      temporizadores.delete(id);
      fn();
    }, ms);
    temporizadores.add(id);
    return id;
  }

  const capa = document.createElement("div");
  capa.className = "as-capa";
  capa.innerHTML = `
    <div class="as-fondo" aria-hidden="true"></div>
    <section class="as-asistente" role="dialog" aria-modal="true"
             aria-label="Asistente de tarjetas de sellos">
      <button class="as-cerrar" type="button" aria-label="Cerrar asistente">&times;</button>
      ${marcadoPagina(1)}
      ${marcadoPagina(2)}
      ${marcadoPagina(3)}
      <div class="as-pie">
        <div class="as-progreso">
          <span class="as-contador">Página 1 de 3</span>
          <div class="as-puntos" aria-hidden="true"><i class="as-on"></i><i></i><i></i></div>
        </div>
        <div class="as-acciones">
          <button class="as-btn as-suave" type="button" id="as-atras" hidden>Atrás</button>
          <button class="as-btn" type="button" id="as-siguiente">Siguiente</button>
        </div>
      </div>
    </section>`;

  const seccion = capa.querySelector(".as-asistente");
  const paginas = capa.querySelectorAll(".as-pagina");
  const puntos = capa.querySelectorAll(".as-puntos i");
  const botonSiguiente = capa.querySelector("#as-siguiente");
  const botonAtras = capa.querySelector("#as-atras");
  const botonCerrar = capa.querySelector(".as-cerrar");
  const contador = capa.querySelector(".as-contador");
  const fondo = capa.querySelector(".as-fondo");

  let pagina = 1;

  if (!reducir) {
    for (let i = 0; i < 14; i += 1) {
      const petalo = document.createElement("span");
      petalo.className = `as-petalo${i % 3 === 0 ? " as-petalo-oro" : ""}`;
      petalo.style.cssText =
        `left:${Math.random() * 100}%;` +
        `--dx:${Math.random() * 160 - 80}px;` +
        `animation-duration:${10 + Math.random() * 9}s;` +
        `animation-delay:-${Math.random() * 14}s`;
      fondo.appendChild(petalo);
    }
  }

  function confeti() {
    if (reducir) return;
    const colores = ["#d6336c", "#c9a24b", "#ecd9a0", "#f78fb3", "#9d1f4d"];
    for (let i = 0; i < 28; i += 1) {
      const trozo = document.createElement("span");
      const angulo = Math.random() * Math.PI * 2;
      const distancia = 90 + Math.random() * 140;
      trozo.className = "as-conf";
      trozo.style.cssText =
        `background:${colores[i % 5]};` +
        `--dx:${Math.cos(angulo) * distancia}px;` +
        `--dy:${Math.sin(angulo) * distancia - 20}px;` +
        `--r:${Math.random() * 720 - 360}deg`;
      seccion.appendChild(trozo);
      esperar(() => trozo.remove(), 2500);
    }
  }

  function ver() {
    paginas.forEach((elemento) => {
      elemento.classList.toggle("as-activa", Number(elemento.dataset.p) === pagina);
    });
    puntos.forEach((punto, indice) => punto.classList.toggle("as-on", indice === pagina - 1));
    botonSiguiente.textContent = pagina === TOTAL ? "Finalizar" : "Siguiente";
    botonAtras.hidden = pagina === 1;
    contador.textContent = `Página ${pagina} de ${TOTAL}`;
    capa.scrollTop = 0;
    if (pagina === TOTAL) confeti();
  }

  let cerrada = false;

  function cerrar() {
    if (cerrada) return;
    cerrada = true;
    temporizadores.forEach((id) => clearTimeout(id));
    temporizadores.clear();
    document.removeEventListener("keydown", alPulsar, true);
    capa.remove();
    document.body.classList.remove("as-abierto");
    principal?.removeAttribute("inert");
    if (focoPrevio && typeof focoPrevio.focus === "function" && focoPrevio.isConnected) {
      try { focoPrevio.focus({ preventScroll: true }); } catch { focoPrevio.focus(); }
    }
    promesaAbierta = null;
    if (typeof alCerrar === "function") alCerrar();
  }

  function alPulsar(evento) {
    if (evento.key === "Escape") {
      evento.preventDefault();
      cerrar();
      return;
    }
    if (evento.key !== "Tab") return;
    // Trampa de foco: solo los botones visibles del asistente.
    const enfocables = [...seccion.querySelectorAll("button")].filter(
      (elemento) => !elemento.hidden && !elemento.disabled
    );
    if (!enfocables.length) return;
    const primero = enfocables[0];
    const ultimo = enfocables[enfocables.length - 1];
    if (evento.shiftKey && document.activeElement === primero) {
      evento.preventDefault();
      ultimo.focus();
    } else if (!evento.shiftKey && document.activeElement === ultimo) {
      evento.preventDefault();
      primero.focus();
    }
  }

  botonSiguiente.addEventListener("click", () => {
    if (pagina < TOTAL) {
      pagina += 1;
      ver();
    } else {
      cerrar();
    }
  });
  botonAtras.addEventListener("click", () => {
    if (pagina > 1) {
      pagina -= 1;
      ver();
    }
  });
  botonCerrar.addEventListener("click", cerrar);

  document.body.classList.add("as-abierto");
  principal?.setAttribute("inert", "");
  document.body.appendChild(capa);
  document.addEventListener("keydown", alPulsar, true);
  ver();
  try { botonSiguiente.focus({ preventScroll: true }); } catch { botonSiguiente.focus(); }
}

/**
 * Abre el asistente de 3 páginas. Devuelve una promesa que se resuelve al cerrarlo.
 * Si ya está abierto, devuelve la misma promesa (no se monta dos veces).
 */
export function abrirAsistenteSellos() {
  if (promesaAbierta) return promesaAbierta;
  promesaAbierta = new Promise((resolver) => montar(resolver));
  return promesaAbierta;
}

/** Cierra el asistente si está abierto (equivale a pulsar la X). */
export function cerrarAsistenteSellos() {
  if (!promesaAbierta) return;
  document.querySelector(".as-capa .as-cerrar")?.click();
}
