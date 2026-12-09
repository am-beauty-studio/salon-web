// Página pública aislada: no comparte configuración ni estado con la SPA privada.
import { abrirAsistenteSellos } from "./asistente-sellos.js?v=1";

const API_RENDER = "https://salon-api-u08l.onrender.com";
const ERROR_TARJETA = {
  titulo: "No pudimos abrir tu tarjeta",
  mensaje: "Revisa el enlace o inténtalo más tarde.",
};

function apiParaEstaVisita(parametros) {
  const desarrollo = parametros.get("api");
  if (!desarrollo) return API_RENDER;
  try {
    const url = new URL(desarrollo);
    const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
    if (url.protocol === "http:" && local) return url.origin;
  } catch {
    // Una API alternativa no válida se ignora: nunca se contacta a un tercero.
  }
  return API_RENDER;
}

function nodo(etiqueta, clase = "", texto = "") {
  const elemento = document.createElement(etiqueta);
  if (clase) elemento.className = clase;
  if (texto !== "") elemento.textContent = String(texto);
  return elemento;
}

const SIMBOLOS_SELLO = { check: "✓", estrella: "★", corazon: "♥" };
// Cubiertas de img/sellos.webp (3 columnas x 2 filas).
const CAPAS_SELLO = new Set([
  "confianza", "siempre-bella", "pasion", "inspira", "gracias", "disfruta",
]);

// Medallones del servicio (img/ico-<nombre>.webp). Se elige por slug o por nombre.
function iconosServicio(tarjeta) {
  const texto = `${tarjeta.slug || ""} ${tarjeta.tipo || ""} ${tarjeta.nombre || ""}`
    .toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const spa = texto.includes("spa");
  if (texto.includes("ceja") || texto.includes("pesta")) return ["cejas", "pestanas"];
  if (texto.includes("full") && !texto.includes("pedicura")) return ["full-service"];
  if (texto.includes("pedicura")) return [spa || texto.includes("full") ? "pedicura-spa" : "pedicura"];
  if (texto.includes("manicura")) return [spa ? "manicura-spa" : "manicura"];
  return ["full-service"];
}

// Capa decorativa: hojas en los bordes, destellos SVG animados y marca de agua.
function crearDecoracion(iconos) {
  const capa = nodo("div", "tj-deco");
  capa.setAttribute("aria-hidden", "true");
  ["sup-der", "inf-izq", "sup-izq", "inf-der"].forEach((lugar) => {
    capa.appendChild(nodo("span", `tj-hoja tj-hoja-${lugar}`));
  });
  for (let i = 1; i <= 4; i += 1) capa.appendChild(nodo("span", `tj-flor tj-flor-${i}`));
  capa.append(nodo("span", "tj-perlas tj-perlas-sup"), nodo("span", "tj-perlas tj-perlas-inf"));
  for (let i = 1; i <= 5; i += 1) capa.appendChild(nodo("span", `tj-chispa tj-chispa-${i}`));
  capa.appendChild(nodo("span", "tj-mariposa"));
  for (let i = 1; i <= 4; i += 1) capa.appendChild(nodo("span", `tj-corazon tj-corazon-${i}`));
  const marca = nodo("img", "tj-marca-agua");
  marca.src = `img/ico-${iconos[0]}.webp`;
  marca.alt = "";
  capa.appendChild(marca);
  return capa;
}

function crearConfeti() {
  const lluvia = nodo("div", "tj-confeti");
  lluvia.setAttribute("aria-hidden", "true");
  for (let i = 0; i < 8; i += 1) lluvia.appendChild(nodo("span", "tj-petalo"));
  return lluvia;
}

function estadoVisible(estado) {
  if (estado === "activa") return "En progreso";
  if (estado === "completa") return "Premio listo";
  if (estado === "canjeada") return "Premio canjeado";
  return "Tarjeta de sellos";
}

function crearTarjeta(tarjeta, clienta = {}) {
  const meta = Math.max(0, Number(tarjeta.meta) || 0);
  const sellos = Math.max(0, Number(tarjeta.sellos) || 0);
  const estado = ["activa", "completa", "canjeada"].includes(tarjeta.estado)
    ? tarjeta.estado
    : "activa";
  const iconos = iconosServicio(tarjeta);

  const articulo = nodo("article", `tj tj-${estado}`);
  articulo.appendChild(crearDecoracion(iconos));
  if (estado === "completa") articulo.appendChild(crearConfeti());

  const cabecera = nodo("div", "tj-cab");
  const titulos = nodo("div", "tj-titulos");
  titulos.append(
    nodo("p", "tj-etq", "TARJETA DE SELLOS"),
    nodo("h2", "tj-nombre", tarjeta.nombre || "Mi tarjeta")
  );
  const nombreClienta = String(clienta.nombre || "").trim();
  const telefonoClienta = String(clienta.telefono || "").trim();
  if (nombreClienta) {
    // Debajo del nombre del servicio: a quién pertenece la tarjeta.
    const ficha = nodo("p", "tj-clienta");
    ficha.append(nodo("span", "tj-clienta-nombre", nombreClienta));
    if (telefonoClienta) ficha.append(nodo("span", "tj-clienta-telefono", telefonoClienta));
    titulos.appendChild(ficha);
  }
  titulos.appendChild(nodo("span", "tj-estado", estadoVisible(tarjeta.estado)));
  titulos.lastChild.style.marginTop = "10px";

  const medallones = nodo("div", `tj-medallones${iconos.length > 1 ? " tj-doble" : ""}`);
  iconos.forEach((nombre) => {
    const medallon = nodo("img", "tj-medallon");
    medallon.src = `img/ico-${nombre}.webp`;
    medallon.alt = "";
    medallones.appendChild(medallon);
  });
  cabecera.append(titulos, medallones);

  const progreso = nodo("div", "tj-progreso");
  progreso.append(
    nodo("strong", "", `${sellos}/${meta}`),
    nodo("span", "", sellos === 1 ? "sello conseguido" : "sellos conseguidos")
  );
  const barra = nodo("div", "tj-barra");
  barra.setAttribute("aria-hidden", "true");
  const relleno = nodo("i");
  relleno.style.setProperty("--pct", `${meta ? Math.min(100, Math.round((sellos / meta) * 100)) : 0}%`);
  barra.appendChild(relleno);

  const puntos = nodo("div", "tj-sellos");
  puntos.setAttribute("aria-label", `${sellos} de ${meta} sellos`);
  const simbolo = SIMBOLOS_SELLO[tarjeta.icono] || "✓";
  const capa = CAPAS_SELLO.has(tarjeta.capa) ? tarjeta.capa : "";
  for (let indice = 0; indice < meta; indice += 1) {
    const lleno = indice < sellos;
    const ultimo = lleno && indice === sellos - 1 && estado === "activa";
    const clases = `tj-sello${lleno ? " tj-lleno" : ""}${ultimo ? " tj-ultimo" : ""}` +
      `${!lleno && capa ? ` tj-capa-${capa}` : ""}`;
    const punto = nodo("span", clases);
    punto.style.setProperty("--i", String(indice));
    punto.setAttribute("aria-hidden", "true");
    // Los conseguidos llevan siempre el símbolo; la cubierta es para los pendientes.
    if (lleno) punto.textContent = simbolo;
    puntos.appendChild(punto);
  }
  // Sello de regalo tras el último sello: decorativo; se ilumina cuando el premio
  // está listo y se marca en verde cuando ya se canjeó.
  const regalo = nodo("span", `tj-sello tj-sello-regalo${
    estado === "completa" ? " tj-regalo-listo" : estado === "canjeada" ? " tj-regalo-hecho" : ""}`);
  regalo.setAttribute("aria-hidden", "true");
  puntos.appendChild(regalo);

  const premio = nodo("div", "tj-premio");
  const premioTextos = nodo("div", "tj-premio-textos");
  premioTextos.append(
    nodo("span", "tj-premio-etiqueta", estado === "canjeada" ? "TU PREMIO CANJEADO" : "TU PREMIO"),
    nodo("strong", "tj-premio-nombre", tarjeta.premio || "Un detalle especial para ti")
  );
  const iconoPremio = nodo("span", "tj-premio-icono");
  iconoPremio.setAttribute("aria-hidden", "true");
  premio.append(iconoPremio, premioTextos);

  articulo.append(cabecera, progreso, barra, puntos, premio);
  if (estado === "completa") {
    articulo.appendChild(nodo("p", "tj-mensaje-premio", "¡Lo conseguiste! Muéstranos esta tarjeta en tu próxima cita."));
  }
  return articulo;
}

// Pantalla inicial: misma secuencia del logo del login (js/vistas/login.js).
// La intro dura INTRO_MS. Si al terminar sigue una petición abierta, la
// pantalla no desaparece: pasa a una espera guiada (Render puede tardar ~40 s).
const INTRO_MS = 7700;
const INTRO_REDUCIDO_MS = 700;
const ESPERA_RETARDO_MS = 300;   // peticiones posteriores: no tapar respuestas rápidas
const ESPERA_MIN_MS = 600;       // evita un parpadeo si la respuesta llega justo al mostrarse
const ESPERA_AYUDA_MS = 30000;   // a partir de aquí se ofrece ayuda por WhatsApp
const BARRA_DURACION_MS = 60000;
const BARRA_TOPE = 0.92;
const ESPERA_MENSAJES = [
  { hasta: 9, texto: "El servidor estaba en reposo y se está despertando." },
  { hasta: 30, texto: "La primera vez del día puede tardar hasta 1 minuto. Gracias por esperar." },
  { hasta: 50, texto: "Ya casi está. Gracias por tu paciencia." },
  { hasta: Infinity, texto: "Está tardando más de lo normal. Revisa tu conexión a internet." },
];

// Se reemplaza al arrancar con el controlador real de la pantalla.
let pantalla = { peticion: () => () => {}, fallo: () => {} };

function animarMarcaInicio() {
  const marca = document.getElementById("tp-marca-am");
  const lienzo = document.getElementById("tp-despertar-fx");
  const raiz = document.getElementById("tp-despertar");
  if (!marca || !lienzo || !raiz) return () => {};

  const reducir = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reducir) return () => {};

  const ctx = lienzo.getContext("2d");
  if (!ctx) return () => {};

  const anillo = marca.querySelector(".tp-am-ring");
  const COLORES = ["229,123,150", "152,50,90", "255,150,185", "240,95,140"];
  const CORAZON = Array.from({ length: 28 }, (_, i) => {
    const t = i / 28 * 6.2832;
    return [
      Math.pow(Math.sin(t), 3),
      -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 16,
    ];
  });

  let ancho = 0;
  let alto = 0;
  let particulas = [];
  let vivo = true;
  let raf = 0;
  let estallido = false;
  const inicio = performance.now();
  const raton = { x: -999, y: -999 };
  const objetivo = { x: innerWidth / 2, y: innerHeight * .42 };
  const cursor = { ...objetivo };
  const suavizar = (p) => (p < .5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2);
  const color = () => COLORES[Math.random() * 4 | 0];

  // El aro empieza vacío y el JS lo va dibujando en el primer segundo.
  anillo?.style.setProperty("--a", "0deg");

  function redimensionar() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    ancho = lienzo.clientWidth;
    alto = lienzo.clientHeight;
    lienzo.width = ancho * dpr;
    lienzo.height = alto * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // Caja del logo relativa al lienzo (que ocupa toda la ventana).
  function caja() {
    const r = marca.getBoundingClientRect();
    const c = lienzo.getBoundingClientRect();
    return {
      x: r.left - c.left,
      y: r.top - c.top,
      w: r.width,
      cx: r.left - c.left + r.width / 2,
      cy: r.top - c.top + r.height / 2,
      R: r.width / 2,
    };
  }

  const agregar = (p) => particulas.push(Object.assign({ vida: 0, vx: 0, vy: 0, fase: Math.random() * 6.28 }, p));

  function ambiente() {
    const b = caja();
    const a = Math.random() * 6.283;
    if (Math.random() < .35) {
      // Destello sobre el aro.
      agregar({ t: "d", x: b.cx + Math.cos(a) * b.R, y: b.cy + Math.sin(a) * b.R,
        s: 2 + Math.random() * 3, max: 60 + Math.random() * 40, col: color() });
    } else {
      // Brillo que sube alrededor del logo.
      const R = b.R * (1.05 + Math.random() * .45);
      agregar({ t: "f", x: b.cx + Math.cos(a) * R, y: b.cy + Math.sin(a) * R * .9,
        vx: (Math.random() - .5) * .3, vy: -(.25 + Math.random() * .5),
        s: 1.5 + Math.random() * 2.5, max: 150 + Math.random() * 120, col: color(),
        fase: Math.random() * 6.28 });
    }
  }

  function corazon(x, y, s, giro) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(giro);
    ctx.scale(s, s);
    ctx.beginPath();
    CORAZON.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])));
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function cuadro(ahora) {
    if (!vivo) return;
    // Si la pantalla ya no está en el documento, se detiene y limpia sola.
    if (!document.contains(marca)) { detener(); return; }

    const t = (ahora - inicio) / 1000;
    const b = caja();

    // Aro: se dibuja girando, con chispa en la punta.
    if (t < 2.0) {
      const p = suavizar(Math.min(t / 1.9, 1));
      const ang = p * 366;
      anillo?.style.setProperty("--a", ang + "deg");
      const th = ang * Math.PI / 180;
      for (let i = 0; i < 2; i++) {
        agregar({ t: "s", x: b.cx + Math.sin(th) * b.R * .995,
          y: b.cy - Math.cos(th) * b.R * .995,
          vx: (Math.random() - .5) * .8, vy: (Math.random() - .5) * .8,
          s: 1 + Math.random() * 2.2, max: 22 + Math.random() * 14, col: color() });
      }
    } else if (t < 2.1) {
      anillo?.style.setProperty("--a", "366deg");
    }

    // Chispas siguiendo el frente de la firma mientras se escribe.
    if (t > 1.8 && t < 3.7) {
      const f = suavizar((t - 1.8) / 1.9) * 1.14 - .07;
      if (f > 0 && f < 1 && Math.random() < .6) {
        agregar({ t: "s", x: b.x + f * b.w, y: b.y + b.w * (.40 + Math.random() * .24),
          vx: (Math.random() - .5) * .6, vy: -Math.random() * .6,
          s: 1.5 + Math.random() * 2.5, max: 28 + Math.random() * 16, col: color() });
      }
    }

    // Estallido de luz cuando aparece "Beauty Studio".
    if (!estallido && t > 4.0) {
      estallido = true;
      for (let i = 0; i < 9; i++) {
        const a = Math.random() * 6.283;
        const d = b.R * (.3 + Math.random() * .7);
        agregar({ t: "d", x: b.cx + Math.cos(a) * d, y: b.cy + Math.sin(a) * d,
          s: 2 + Math.random() * 3.5, max: 50 + Math.random() * 30, col: color() });
      }
    }

    // Ambiente: pocas partículas para no recargar.
    const maxAmb = ancho < 600 ? 7 : 12;
    if (t > 2.4 && particulas.filter((p) => p.t === "f" || p.t === "d").length < maxAmb && Math.random() < .06) {
      ambiente();
    }

    ctx.clearRect(0, 0, ancho, alto);
    for (let i = particulas.length - 1; i >= 0; i--) {
      const p = particulas[i];
      p.vida++;
      const k = p.vida / p.max;
      if (k >= 1) { particulas.splice(i, 1); continue; }
      const al = Math.sin(k * Math.PI);
      p.x += p.vx;
      p.y += p.vy;
      if (p.t === "f") {
        p.x += Math.sin(p.vida * .03 + p.fase) * .3;
        const dx = p.x - raton.x;
        const dy = p.y - raton.y;
        const d = Math.hypot(dx, dy);
        if (d < 90 && d > 0) { p.x += dx / d * (90 - d) * .06; p.y += dy / d * (90 - d) * .06; }
      }
      ctx.fillStyle = `rgba(${p.col},${al * .9})`;
      ctx.shadowColor = `rgba(${p.col},${al})`;
      ctx.shadowBlur = 8;
      corazon(p.x, p.y, p.s * (p.t === "s" ? 1.6 : 2.2) * (.55 + al * .45),
        Math.sin(p.vida * .05 + p.fase) * .4);
    }
    ctx.shadowBlur = 0;

    // Luz y paralaje suaves hacia el cursor.
    cursor.x += (objetivo.x - cursor.x) * .06;
    cursor.y += (objetivo.y - cursor.y) * .06;
    raiz.style.setProperty("--tp-logo-px", ((cursor.x / innerWidth) - .5) * 2);
    raiz.style.setProperty("--tp-logo-py", ((cursor.y / innerHeight) - .5) * 2);

    raf = requestAnimationFrame(cuadro);
  }

  function moverRaton(e) {
    objetivo.x = e.clientX;
    objetivo.y = e.clientY;
    const r = lienzo.getBoundingClientRect();
    raton.x = e.clientX - r.left;
    raton.y = e.clientY - r.top;
  }

  function detener() {
    vivo = false;
    cancelAnimationFrame(raf);
    window.removeEventListener("pointermove", moverRaton);
    window.removeEventListener("resize", redimensionar);
  }

  window.addEventListener("pointermove", moverRaton);
  window.addEventListener("resize", redimensionar);
  redimensionar();
  raf = requestAnimationFrame(cuadro);

  return detener;
}

/**
 * Controla la pantalla: intro animada → espera guiada → oculta.
 * - `peticion()` marca una petición en curso y devuelve la función para cerrarla.
 * - `fallo()` retira la pantalla de inmediato para mostrar el aviso de error.
 */
function crearPantallaInicial() {
  const capa = document.getElementById("tp-despertar");
  if (!capa) {
    return {
      peticion: () => () => {},
      fallo: () => {},
      pausarEspera: () => {},
      reanudarEspera: () => {},
      alTerminarIntro: () => Promise.resolve(),
    };
  }

  const principal = document.querySelector("main");
  const bloqueEspera = document.getElementById("tp-espera");
  const barra = document.getElementById("tp-espera-barra");
  const mensaje = document.getElementById("tp-espera-msg");
  const reloj = document.getElementById("tp-espera-seg");
  const ayuda = document.getElementById("tp-espera-ayuda");

  principal?.setAttribute("inert", "");
  document.body.classList.add("tp-intro");
  // El JS está vivo: se anula el respaldo CSS que retiraba la capa sola.
  document.body.classList.add("tp-js");

  let detenerMarca = () => {};
  try {
    detenerMarca = animarMarcaInicio();
  } catch {
    // Si el lienzo falla, la secuencia CSS sigue y la pantalla se retira igual.
  }

  const reducir = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let estado = "intro"; // intro | espera | oculta
  let pausada = false; // el asistente ocupa la espera mientras está abierto
  let pendientes = 0;
  let activas = 0; // peticiones abiertas, aunque la capa esté oculta
  let generacion = 0; // invalida temporizadores de peticiones ya descartadas
  let esperaInicio = 0;
  let rafEspera = 0;
  let temporizadorIntro = 0;
  let temporizadorFin = 0;
  let resolverIntro = () => {};
  const introTerminada = new Promise((resolver) => { resolverIntro = resolver; });
  let ayudaVisible = false;
  let mensajeActual = "";
  let segundosActual = -1;

  function pintarEspera(ms) {
    const segundos = Math.floor(ms / 1000);
    if (barra) {
      const avance = Math.min(ms / BARRA_DURACION_MS, 1);
      // Curva suave: avanza rápido al principio y frena cerca del 92 %.
      const progreso = BARRA_TOPE * (1 - Math.pow(1 - avance, 2));
      barra.style.width = `${(progreso * 100).toFixed(1)}%`;
    }
    if (reloj && segundos !== segundosActual) {
      segundosActual = segundos;
      reloj.textContent = `${segundos} s`;
    }
    if (mensaje) {
      const texto = ESPERA_MENSAJES.find((m) => segundos < m.hasta).texto;
      if (texto !== mensajeActual) {
        mensajeActual = texto;
        mensaje.textContent = texto;
      }
    }
    if (!ayudaVisible && ayuda && ms >= ESPERA_AYUDA_MS) {
      ayudaVisible = true;
      ayuda.hidden = false;
    }
  }

  function cicloEspera() {
    if (estado !== "espera") return;
    pintarEspera(performance.now() - esperaInicio);
    rafEspera = requestAnimationFrame(cicloEspera);
  }

  function ocultar() {
    if (estado === "oculta") return;
    estado = "oculta";
    generacion += 1;
    pendientes = 0;
    clearTimeout(temporizadorIntro);
    clearTimeout(temporizadorFin);
    cancelAnimationFrame(rafEspera);
    detenerMarca();
    document.body.classList.remove("tp-intro");
    principal?.removeAttribute("inert");
    capa.classList.add("tp-despertar-fuera");
    capa.setAttribute("aria-hidden", "true");
  }

  function entrarEnEspera() {
    if (estado === "oculta") return;
    estado = "espera";
    clearTimeout(temporizadorIntro);
    detenerMarca();
    capa.classList.add("tp-despertar-espera");
    if (bloqueEspera) bloqueEspera.hidden = false;
    esperaInicio = performance.now();
    pintarEspera(0);
    rafEspera = requestAnimationFrame(cicloEspera);
  }

  // La capa se reutiliza: una petición posterior (p. ej. "Ver tarjeta") puede
  // volver a mostrarla sin repetir la intro.
  function mostrarSoloEspera() {
    if (estado === "espera") return;
    estado = "espera";
    detenerMarca();
    clearTimeout(temporizadorFin);
    capa.classList.remove("tp-despertar-fuera");
    capa.removeAttribute("aria-hidden");
    capa.classList.add("tp-despertar-solo-espera", "tp-despertar-espera");
    if (bloqueEspera) bloqueEspera.hidden = false;
    if (ayuda) ayuda.hidden = true;
    ayudaVisible = false;
    mensajeActual = "";
    segundosActual = -1;
    document.body.classList.add("tp-intro");
    principal?.setAttribute("inert", "");
    esperaInicio = performance.now();
    pintarEspera(0);
    cancelAnimationFrame(rafEspera);
    rafEspera = requestAnimationFrame(cicloEspera);
  }

  temporizadorIntro = setTimeout(() => {
    if (estado === "intro") {
      if (pausada) ocultar();
      else if (pendientes > 0) entrarEnEspera();
      else ocultar();
    }
    resolverIntro();
  }, reducir ? INTRO_REDUCIDO_MS : INTRO_MS);

  return {
    peticion() {
      let terminada = false;
      let mostrada = false;
      let temporizador = 0;
      const gen = generacion;
      activas += 1;

      const sumar = () => {
        if (mostrada) return;
        mostrada = true;
        pendientes += 1;
        clearTimeout(temporizadorFin);
      };

      const terminar = () => {
        if (terminada) return;
        terminada = true;
        clearTimeout(temporizador);
        activas = Math.max(0, activas - 1);
        if (mostrada) {
          mostrada = false;
          pendientes = Math.max(0, pendientes - 1);
        }
        if (estado === "espera" && activas === 0) {
          const restante = Math.max(0, ESPERA_MIN_MS - (performance.now() - esperaInicio));
          clearTimeout(temporizadorFin);
          temporizadorFin = setTimeout(() => {
            if (estado === "espera" && activas === 0) ocultar();
          }, restante);
        }
      };

      if (estado === "oculta" && !pausada) {
        // Petición posterior: la espera aparece solo si tarda un poco.
        temporizador = setTimeout(() => {
          if (terminada || gen !== generacion) return;
          sumar();
          mostrarSoloEspera();
        }, ESPERA_RETARDO_MS);
      } else {
        sumar();
      }

      return terminar;
    },

    fallo() {
      // Con el asistente abierto, el aviso se muestra al cerrarlo.
      if (pausada) return;
      ocultar();
    },

    // El asistente ocupa el tiempo de la intro: la espera no debe aparecer encima.
    pausarEspera() {
      pausada = true;
    },

    reanudarEspera() {
      pausada = false;
      if (activas > 0) mostrarSoloEspera();
    },

    alTerminarIntro() {
      return introTerminada;
    },
  };
}

async function iniciar() {
  pantalla = crearPantallaInicial();
  const parametros = new URLSearchParams(window.location.search);
  const codigoInicial = (parametros.get("c") || "").trim();
  const api = apiParaEstaVisita(parametros);

  // El código vive solo en variables; la URL limpia evita reenviarlo al navegar.
  window.history.replaceState(null, "", window.location.pathname + window.location.hash);

  const contenido = document.getElementById("tp-contenido");
  const entrada = document.getElementById("tp-codigo");
  const boton = document.getElementById("tp-ver");
  entrada.value = codigoInicial;

  const seccionAcceso = document.querySelector(".tp-acceso");
  const registro = document.getElementById("tp-registro");
  const formulario = document.getElementById("tp-form-registro");
  const contenedorTipos = document.getElementById("tp-tipos");
  const esperaTipos = document.getElementById("tp-tipos-espera");
  const medallonesRegistro = document.getElementById("tp-registro-medallones");
  const premioRegistro = document.getElementById("tp-registro-premio");
  const botonSolicitar = document.getElementById("tp-solicitar");
  const botonNueva = document.getElementById("tp-nueva");
  const botonComoFunciona = document.getElementById("tp-como-funciona");
  const toasts = document.getElementById("tp-toasts");
  let tiposCargados = false;
  let catalogo = [];
  let toastCarga = null;
  let temporizadorCarga = 0;
  let asistenteEnCurso = false;

  // Iconos estáticos de los avisos; nunca se inyecta contenido de la API.
  const ICONOS_TOAST = {
    error: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9" /><path d="M12 7.6v5.3" /><path d="M12 16.4h.01" /></svg>',
    info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9" /><path d="M12 11v5.3" /><path d="M12 7.6h.01" /></svg>',
    ok: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9" /><path d="m8.2 12.3 2.7 2.7 5-5.5" /></svg>',
  };

  // El fondo atenuado solo aparece mientras haya un aviso en pantalla.
  function actualizarFondoToasts() {
    toasts.classList.toggle("tp-toasts-visible", toasts.children.length > 0);
  }

  function cerrarToast(toast, inmediato = false) {
    if (!toast || !toast.isConnected) return;
    clearTimeout(toast.temporizador);
    toast.temporizador = 0;
    if (inmediato) {
      toast.remove();
      actualizarFondoToasts();
      return;
    }
    toast.classList.add("tp-toast-saliendo");
    toast.addEventListener("animationend", () => {
      toast.remove();
      actualizarFondoToasts();
    }, { once: true });
    // Respaldo por si el navegador no anima (movimiento reducido).
    setTimeout(() => {
      toast.remove();
      actualizarFondoToasts();
    }, 260);
  }

  // Los avisos aparecen centrados en la pantalla, sobre un fondo atenuado.
  function mostrarToast(tipo, titulo, mensaje, duracion = 6500) {
    const toast = nodo("div", `tp-toast tp-toast-${tipo}`);
    toast.setAttribute("role", tipo === "error" ? "alert" : "status");
    const icono = nodo("span", "tp-toast-icono");
    icono.setAttribute("aria-hidden", "true");
    if (tipo === "cargando") {
      icono.appendChild(nodo("span", "tp-toast-spinner"));
    } else {
      icono.innerHTML = ICONOS_TOAST[tipo] || ICONOS_TOAST.info;
    }
    const textos = nodo("div", "tp-toast-textos");
    textos.append(
      nodo("strong", "tp-toast-titulo", titulo),
      nodo("p", "tp-toast-mensaje", mensaje)
    );
    toast.append(icono, textos);
    if (tipo !== "cargando") {
      const cerrar = nodo("button", "tp-toast-cerrar", "×");
      cerrar.type = "button";
      cerrar.setAttribute("aria-label", "Cerrar aviso");
      cerrar.addEventListener("click", () => cerrarToast(toast));
      toast.appendChild(cerrar);
    }
    if (duracion > 0) {
      const barra = nodo("span", "tp-toast-progreso");
      barra.setAttribute("aria-hidden", "true");
      barra.style.setProperty("--duracion", `${duracion}ms`);
      toast.appendChild(barra);
      toast.temporizador = setTimeout(() => cerrarToast(toast), duracion);
    }
    toasts.appendChild(toast);
    // Centrado: se muestra un solo aviso a la vez para no tapar la tarjeta.
    [...toasts.children].forEach((otro) => {
      if (otro !== toast) cerrarToast(otro, true);
    });
    actualizarFondoToasts();
    return toast;
  }

  function mostrarCarga(titulo, mensaje) {
    clearTimeout(temporizadorCarga);
    if (toastCarga) {
      cerrarToast(toastCarga);
      toastCarga = null;
    }
    // Un pequeño retraso evita el parpadeo cuando la respuesta es inmediata.
    temporizadorCarga = setTimeout(() => {
      toastCarga = mostrarToast("cargando", titulo, mensaje, 0);
    }, 250);
  }

  function ocultarCarga() {
    clearTimeout(temporizadorCarga);
    temporizadorCarga = 0;
    if (toastCarga) {
      cerrarToast(toastCarga);
      toastCarga = null;
    }
  }

  function tipoElegido() {
    const marcado = contenedorTipos.querySelector('input[name="tipo"]:checked');
    return marcado ? marcado.value : "";
  }

  // La solicitud se muestra como una tarjeta: medallón del servicio y su premio.
  function pintarSolicitud() {
    const tipo = catalogo.find((t) => t.slug === tipoElegido()) || catalogo[0] || null;
    const iconos = tipo ? iconosServicio(tipo) : ["full-service"];
    medallonesRegistro.replaceChildren();
    iconos.forEach((nombre) => {
      const medallon = nodo("img", "tj-medallon");
      medallon.src = `img/ico-${nombre}.webp`;
      medallon.alt = "";
      medallonesRegistro.appendChild(medallon);
    });
    medallonesRegistro.classList.toggle("tj-doble", iconos.length > 1);
    premioRegistro.textContent = (tipo && tipo.premio) || "Un detalle especial para ti";
  }
  contenedorTipos.addEventListener("change", pintarSolicitud);

  async function cargarTipos() {
    if (tiposCargados) return;
    tiposCargados = true;
    esperaTipos.hidden = false;
    const terminarEspera = pantalla.peticion();
    try {
      const respuesta = await fetch(`${api}/tarjetas/publico/tipos`, {
        headers: { Accept: "application/json" },
        cache: "no-store",
        credentials: "omit",
        referrerPolicy: "no-referrer",
      });
      if (!respuesta.ok) throw new Error("tipos");
      const lista = await respuesta.json();
      const tipos = Array.isArray(lista) ? lista : [];
      if (!tipos.length) throw new Error("tipos");
      catalogo = tipos;
      contenedorTipos.replaceChildren();
      tipos.forEach((tipo, indice) => {
        // Cada opción es una tarjeta pequeña con el medallón del servicio.
        const etiqueta = nodo("label", "tp-tipo");
        const radio = document.createElement("input");
        radio.type = "radio";
        radio.name = "tipo";
        radio.value = tipo.slug;
        radio.required = true;
        radio.checked = indice === 0;
        const caja = nodo("span", "tp-tipo-caja");
        const medallones = nodo("span", "tp-tipo-medallones");
        iconosServicio(tipo).forEach((nombre) => {
          const medallon = nodo("img");
          medallon.src = `img/ico-${nombre}.webp`;
          medallon.alt = "";
          medallones.appendChild(medallon);
        });
        const textos = nodo("span", "tp-tipo-textos");
        textos.append(
          nodo("strong", "", tipo.nombre),
          nodo("span", "", `${tipo.meta} sellos`)
        );
        caja.append(medallones, textos);
        etiqueta.append(radio, caja);
        contenedorTipos.appendChild(etiqueta);
      });
      esperaTipos.hidden = true;
      pintarSolicitud();
    } catch {
      tiposCargados = false;
      esperaTipos.hidden = true;
      pantalla.fallo();
      // Con el asistente abierto el aviso se difiere: al cerrarlo se reintenta
      // la carga y, si vuelve a fallar, el aviso se muestra sin tapar la guía.
      if (!asistenteEnCurso) {
        mostrarToast("error", "No pudimos cargar las tarjetas", "Revisa tu conexión e inténtalo de nuevo en unos minutos.");
      }
    } finally {
      terminarEspera();
    }
  }

  // Flujo QR: se oculta el código y se descarga el catálogo mientras se ve la
  // intro y el asistente; el formulario espera a que la clienta cierre la guía.
  function prepararRegistro() {
    registro.hidden = true;
    seccionAcceso.hidden = true;
    contenido.hidden = true;
    botonNueva.hidden = true;
    ocultarCarga();
    cargarTipos();
  }

  function mostrarRegistro() {
    registro.hidden = false;
    seccionAcceso.hidden = true;
    contenido.hidden = true;
    botonNueva.hidden = true;
    ocultarCarga();
    cargarTipos();
  }

  botonNueva.addEventListener("click", mostrarRegistro);

  formulario.addEventListener("submit", async (evento) => {
    evento.preventDefault();
    if (botonSolicitar.disabled) return;
    const nombre = document.getElementById("tp-nombre").value.trim();
    const telefono = document.getElementById("tp-telefono").value.trim();
    if (nombre.length < 2) {
      mostrarToast(
        "info",
        "Falta tu nombre",
        "Escribe tu nombre para que sepamos a quién pertenece la tarjeta."
      );
      document.getElementById("tp-nombre").focus();
      return;
    }
    if (telefono.replace(/\D/g, "").length < 4) {
      mostrarToast(
        "info",
        "Revisa tu teléfono",
        "Escribe un número de WhatsApp válido, por ejemplo +53 5551 2345."
      );
      document.getElementById("tp-telefono").focus();
      return;
    }
    if (!tipoElegido()) {
      mostrarToast(
        "info",
        "Elige tu tarjeta",
        "Selecciona el tipo de tarjeta que quieres solicitar."
      );
      return;
    }
    botonSolicitar.disabled = true;
    mostrarCarga("Enviando tu solicitud…", "Esto toma solo un momento.");
    try {
      const respuesta = await fetch(`${api}/tarjetas/publico/solicitud`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          nombre,
          telefono,
          tipo: tipoElegido(),
          empresa: document.getElementById("tp-empresa").value,
        }),
        cache: "no-store",
        credentials: "omit",
        referrerPolicy: "no-referrer",
      });
      const datos = await respuesta.json().catch(() => ({}));
      if (!respuesta.ok) {
        const detalle = typeof datos.detail === "string" ? datos.detail : "";
        throw new Error(detalle || "No pudimos enviar tu solicitud. Inténtalo más tarde.");
      }
      registro.hidden = true;
      mostrarToast(
        "ok",
        "¡Todo listo!",
        datos.mensaje || "Te avisaremos por WhatsApp cuando tu tarjeta esté lista.",
        6000
      );
      seccionAcceso.hidden = false;
      botonNueva.hidden = false;
    } catch (fallo) {
      pantalla.fallo();
      mostrarToast(
        "error",
        "No pudimos enviar tu solicitud",
        fallo.message || "Inténtalo de nuevo en unos minutos."
      );
    } finally {
      ocultarCarga();
      botonSolicitar.disabled = false;
    }
  });

  async function consultar(codigo) {
    if (boton.disabled) return;
    if (!codigo) {
      mostrarToast(
        "info",
        "Falta tu código personal",
        "Escribe el código que te entregamos para ver tus tarjetas."
      );
      return;
    }
    boton.disabled = true;
    // La pantalla inicial cubre la espera; el aviso flotante solo se usa al enviar.
    const terminarEspera = pantalla.peticion();
    try {
      const respuesta = await fetch(`${api}/tarjetas/publico/${encodeURIComponent(codigo)}`, {
        method: "GET",
        headers: { Accept: "application/json" },
        cache: "no-store",
        credentials: "omit",
        referrerPolicy: "no-referrer",
      });
      if (!respuesta.ok) throw new Error("respuesta");
      const datos = await respuesta.json();
      const tarjetas = Array.isArray(datos.tarjetas) ? datos.tarjetas : [];
      const primerNombre = String(datos.nombre || "Clienta").trim().split(/\s+/)[0] || "Clienta";
      const clienta = {
        nombre: datos.cliente_nombre || "",
        telefono: datos.cliente_telefono || "",
      };

      document.getElementById("tp-saludo").textContent = `Hola, ${primerNombre}`;
      const lista = document.getElementById("tp-lista");
      lista.replaceChildren();
      tarjetas.forEach((tarjeta) => lista.appendChild(crearTarjeta(tarjeta, clienta)));
      document.getElementById("tp-vacio").hidden = tarjetas.length > 0;
      registro.hidden = true;
      contenido.hidden = false;
    } catch {
      pantalla.fallo();
      mostrarToast("error", ERROR_TARJETA.titulo, ERROR_TARJETA.mensaje);
      contenido.hidden = true;
    } finally {
      terminarEspera();
      boton.disabled = false;
    }
  }

  boton.addEventListener("click", () => consultar(entrada.value.trim()));
  entrada.addEventListener("keydown", (evento) => {
    if (evento.key === "Enter") consultar(entrada.value.trim());
  });

  if (botonComoFunciona) {
    botonComoFunciona.addEventListener("click", async () => {
      pantalla.pausarEspera();
      asistenteEnCurso = true;
      try {
        await abrirAsistenteSellos();
      } finally {
        asistenteEnCurso = false;
        // Si el catálogo aún no llegó, se reintenta al cerrar la guía.
        if (!tiposCargados) cargarTipos();
        pantalla.reanudarEspera();
      }
    });
  }

  const desdeQr = parametros.get("nueva") === "1" && !codigoInicial;
  if (desdeQr) {
    // Las tres fotos viajan junto al catálogo, mientras se ve el logo.
    ["asistente-1-que-es", "asistente-2-sellos", "asistente-3-premio"].forEach((nombre) => {
      const imagen = new Image();
      imagen.src = `img/asistente/${nombre}.jpg`;
    });
    botonComoFunciona.hidden = false;
    pantalla.pausarEspera();
    prepararRegistro();
    await pantalla.alTerminarIntro();
    asistenteEnCurso = true;
    await abrirAsistenteSellos();
    asistenteEnCurso = false;
    mostrarRegistro();
    pantalla.reanudarEspera();
  } else if (parametros.get("nueva") === "1") {
    mostrarRegistro();
  }

  if (codigoInicial) await consultar(codigoInicial);
}

iniciar();
