// Foto de la tarjeta de sellos para enviarla por WhatsApp desde Personal.
// Se dibuja en canvas con la misma paleta y los mismos recursos que la tarjeta
// real, sin capturas del DOM ni dependencias externas.

import { iconosServicio } from "./tarjeta-visual.js?v=1";

const SANS = '"Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
const SERIF = 'Georgia, "Times New Roman", serif';
const ANCHO = 760;
const MARGEN = 48;
const UTIL = ANCHO - MARGEN * 2;
const COLUMNAS = 4;
const LADO_SELLO = 136;
const ALTO_FILA = 176;

const COLOR = {
  rosa: "#ce7c94",
  rosaOsc: "#96405c",
  rosaSuave: "#fbedf2",
  borde: "#e3bccc",
  oro: "#c9a24a",
  texto: "#3a2b31",
  muted: "#8a7680",
};

// Posición de cada cubierta en el sprite img/sellos.webp (3 columnas x 2 filas).
const CAPAS = {
  confianza: [0, 0],
  "siempre-bella": [1, 0],
  pasion: [2, 0],
  inspira: [0, 1],
  gracias: [1, 1],
  disfruta: [2, 1],
};

function recurso(ruta) {
  return new URL(`../img/${ruta}`, import.meta.url).href;
}

function cargar(src) {
  return new Promise((resolve) => {
    const imagen = new Image();
    imagen.decoding = "async";
    imagen.onload = () => resolve(imagen);
    imagen.onerror = () => resolve(null);
    imagen.src = src;
  });
}

function redondo(ctx, x, y, ancho, alto, radio) {
  const r = Math.min(radio, ancho / 2, alto / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + ancho - r, y);
  ctx.arcTo(x + ancho, y, x + ancho, y + r, r);
  ctx.lineTo(x + ancho, y + alto - r);
  ctx.arcTo(x + ancho, y + alto, x + ancho - r, y + alto, r);
  ctx.lineTo(x + r, y + alto);
  ctx.arcTo(x, y + alto, x, y + alto - r, r);
  ctx.lineTo(x, y + r);
  ctx.arcTo(x, y, x + r, y, r);
  ctx.closePath();
}

function dibujar(ctx, imagen, x, y, ancho, alto, opciones = {}) {
  if (!imagen) return;
  const { alfa = 1, giro = 0, espejoX = false, espejoY = false } = opciones;
  ctx.save();
  ctx.globalAlpha = alfa;
  ctx.translate(x + ancho / 2, y + alto / 2);
  ctx.rotate(giro);
  ctx.scale(espejoX ? -1 : 1, espejoY ? -1 : 1);
  ctx.drawImage(imagen, -ancho / 2, -alto / 2, ancho, alto);
  ctx.restore();
}

function textoEspaciado(ctx, texto, x, y, espacio) {
  let cursor = x;
  for (const letra of texto) {
    ctx.fillText(letra, cursor, y);
    cursor += ctx.measureText(letra).width + espacio;
  }
  return cursor - espacio;
}

function ajustarFuente(ctx, texto, maxAncho, tamano, familia, peso, minimo = 16) {
  let tam = tamano;
  do {
    ctx.font = `${peso} ${tam}px ${familia}`;
    if (ctx.measureText(texto).width <= maxAncho) break;
    tam -= 2;
  } while (tam > minimo);
  return tam;
}

function envolver(ctx, texto, maxAncho) {
  const palabras = String(texto || "").trim().split(/\s+/).filter(Boolean);
  const lineas = [];
  let actual = "";
  for (const palabra of palabras) {
    const prueba = actual ? `${actual} ${palabra}` : palabra;
    if (actual && ctx.measureText(prueba).width > maxAncho) {
      lineas.push(actual);
      actual = palabra;
    } else {
      actual = prueba;
    }
  }
  if (actual) lineas.push(actual);
  return lineas.length ? lineas : [""];
}

function estrella(ctx, cx, cy, exterior, interior) {
  ctx.beginPath();
  for (let i = 0; i < 10; i += 1) {
    const radio = i % 2 === 0 ? exterior : interior;
    const angulo = (Math.PI / 5) * i - Math.PI / 2;
    const x = cx + Math.cos(angulo) * radio;
    const y = cy + Math.sin(angulo) * radio;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
}

function corazon(ctx, cx, cy, tamano) {
  const t = tamano / 2;
  ctx.beginPath();
  ctx.moveTo(cx, cy + t * 0.86);
  ctx.bezierCurveTo(cx - t * 1.35, cy - t * 0.1, cx - t * 0.72, cy - t * 1.1, cx, cy - t * 0.42);
  ctx.bezierCurveTo(cx + t * 0.72, cy - t * 1.1, cx + t * 1.35, cy - t * 0.1, cx, cy + t * 0.86);
  ctx.closePath();
  ctx.fill();
}

// Divisor dorado del centro de la tarjeta: línea fina con rombo y remates.
function divisor(ctx, y) {
  const centro = ANCHO / 2;
  ctx.save();
  ctx.strokeStyle = "rgba(201, 162, 74, .55)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(MARGEN + 26, y);
  ctx.lineTo(centro - 28, y);
  ctx.moveTo(centro + 28, y);
  ctx.lineTo(ANCHO - MARGEN - 26, y);
  ctx.stroke();
  for (const x of [MARGEN + 26, ANCHO - MARGEN - 26]) {
    ctx.beginPath();
    ctx.arc(x, y, 2.5, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(201, 162, 74, .7)";
    ctx.fill();
  }
  ctx.beginPath();
  ctx.moveTo(centro, y - 12);
  ctx.lineTo(centro + 13, y);
  ctx.lineTo(centro, y + 12);
  ctx.lineTo(centro - 13, y);
  ctx.closePath();
  ctx.fillStyle = "#fff8fa";
  ctx.fill();
  ctx.strokeStyle = "rgba(201, 162, 74, .8)";
  ctx.stroke();
  ctx.restore();
}

function selloConseguido(ctx, cx, cy, radio, icono) {
  const relleno = ctx.createRadialGradient(
    cx - radio * 0.35, cy - radio * 0.42, radio * 0.08,
    cx, cy, radio,
  );
  relleno.addColorStop(0, "#e9a2b8");
  relleno.addColorStop(0.55, COLOR.rosa);
  relleno.addColorStop(1, "#b95f7c");
  ctx.beginPath();
  ctx.arc(cx, cy, radio, 0, Math.PI * 2);
  ctx.fillStyle = relleno;
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = "#fff";
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, radio + 4, 0, Math.PI * 2);
  ctx.lineWidth = 3;
  ctx.strokeStyle = COLOR.oro;
  ctx.stroke();

  ctx.save();
  ctx.fillStyle = "#fff";
  ctx.strokeStyle = "#fff";
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (icono === "estrella") {
    estrella(ctx, cx, cy + 1, radio * 0.5, radio * 0.22);
  } else if (icono === "corazon") {
    corazon(ctx, cx, cy + 2, radio * 0.86);
  } else {
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(cx - radio * 0.4, cy + radio * 0.03);
    ctx.lineTo(cx - radio * 0.12, cy + radio * 0.32);
    ctx.lineTo(cx + radio * 0.44, cy - radio * 0.32);
    ctx.stroke();
  }
  ctx.restore();

  // Destello del sello conseguido.
  ctx.save();
  ctx.translate(cx + radio * 0.72, cy - radio * 0.7);
  ctx.fillStyle = COLOR.oro;
  estrella(ctx, 0, 0, 7, 2.2);
  ctx.restore();
}

// Sello de regalo al final de la tira: se ilumina cuando la meta está completa.
function selloRegalo(ctx, cx, cy, radio, regalo, listo) {
  ctx.beginPath();
  ctx.arc(cx, cy, radio, 0, Math.PI * 2);
  ctx.fillStyle = listo ? "#fff3f7" : "#fffafb";
  ctx.fill();
  ctx.lineWidth = listo ? 4 : 2.5;
  ctx.strokeStyle = listo ? COLOR.oro : "rgba(201, 162, 74, .55)";
  ctx.stroke();
  const lado = radio * (listo ? 1.32 : 1.15);
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radio - 3, 0, Math.PI * 2);
  ctx.clip();
  ctx.drawImage(regalo, cx - lado / 2, cy - lado / 2, lado, lado);
  ctx.restore();
}

function selloPendiente(ctx, cx, cy, radio, capa, sprite) {
  const posicion = CAPAS[capa];
  if (posicion && sprite) {
    const anchoCelda = sprite.width / 3;
    const altoCelda = sprite.height / 2;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radio, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(
      sprite,
      posicion[0] * anchoCelda, posicion[1] * altoCelda, anchoCelda, altoCelda,
      cx - radio, cy - radio, radio * 2, radio * 2,
    );
    ctx.restore();
    ctx.beginPath();
    ctx.arc(cx, cy, radio, 0, Math.PI * 2);
    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(255, 255, 255, .85)";
    ctx.stroke();
    return;
  }
  ctx.beginPath();
  ctx.arc(cx, cy, radio, 0, Math.PI * 2);
  ctx.fillStyle = "#fffafb";
  ctx.fill();
  ctx.setLineDash([5, 5]);
  ctx.lineWidth = 2;
  ctx.strokeStyle = COLOR.borde;
  ctx.stroke();
  ctx.setLineDash([]);
}

function nombreArchivo(nombre) {
  const limpio = String(nombre || "clienta")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return `tarjeta-${limpio || "clienta"}.png`;
}

/** Crea la foto PNG de la tarjeta. Devuelve blob, URL temporal y nombre. */
export async function crearImagenTarjeta(datos) {
  const meta = Math.max(1, Math.min(20, Number(datos.meta) || 1));
  const sellos = Math.max(0, Math.min(meta, Number(datos.sellos) || 0));
  const icono = ["check", "estrella", "corazon"].includes(datos.icono) ? datos.icono : "check";
  const capa = CAPAS[datos.capa] ? datos.capa : "";
  const filas = Math.ceil((meta + 1) / COLUMNAS);
  const ySellos = 402;
  const altoPremio = 118;
  const yPremio = ySellos + filas * ALTO_FILA + 6;
  const yPie = yPremio + altoPremio + 40;
  const alto = yPie + 74;

  const medallon = iconosServicio(datos)[0] || "full-service";
  const [
    rama, flor, filigrana, destello, mariposa, regalo, imagenMedallon, sprite,
  ] = await Promise.all([
    cargar(recurso("deco/rama.svg")),
    cargar(recurso("deco/flor.svg")),
    cargar(recurso("deco/filigrana.svg")),
    cargar(recurso("deco/destello.svg")),
    cargar(recurso("deco/mariposa.svg")),
    cargar(recurso("deco/regalo.svg")),
    cargar(recurso(`ico-${medallon}.webp`)),
    cargar(recurso("sellos.webp")),
  ]);

  const lienzo = document.createElement("canvas");
  lienzo.width = ANCHO;
  lienzo.height = alto;
  const ctx = lienzo.getContext("2d");
  ctx.textBaseline = "alphabetic";

  const fondo = ctx.createLinearGradient(0, 0, ANCHO, alto);
  fondo.addColorStop(0, "#fffdfb");
  fondo.addColorStop(0.52, "#fff6f9");
  fondo.addColorStop(1, "#fdecf2");
  ctx.fillStyle = fondo;
  ctx.fillRect(0, 0, ANCHO, alto);

  const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, ANCHO * 0.95);
  halo.addColorStop(0, "rgba(255, 255, 255, .95)");
  halo.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, ANCHO, alto);

  // Decoración floral, la misma familia de recursos que la tarjeta real.
  dibujar(ctx, rama, ANCHO - 250, -100, 330, 330, { alfa: 0.85, espejoX: true });
  dibujar(ctx, rama, -130, alto - 300, 330, 330, { alfa: 0.4, espejoY: true });
  dibujar(ctx, flor, 6, alto - 226, 190, 190, { alfa: 0.5, giro: -0.15 });
  dibujar(ctx, filigrana, ANCHO / 2 - 130, alto - 196, 260, 110, { alfa: 0.28 });
  dibujar(ctx, mariposa, ANCHO - 160, 46, 50, 50, { alfa: 0.8, giro: -0.22 });
  for (const [x, y, tam, alfa] of [
    [104, 210, 15, 0.7], [ANCHO - 64, 250, 13, 0.55],
    [60, 356, 12, 0.5], [ANCHO - 80, 404, 10, 0.45],
  ]) {
    dibujar(ctx, destello, x, y, tam, tam, { alfa });
  }
  dibujar(ctx, imagenMedallon, ANCHO / 2 - 150, alto / 2 - 150, 300, 300, { alfa: 0.05 });

  // Marco dorado.
  const marco = ctx.createLinearGradient(0, 0, ANCHO, alto);
  marco.addColorStop(0, "#d9b55a");
  marco.addColorStop(0.22, "#f6e7ae");
  marco.addColorStop(0.48, "#e9b7c8");
  marco.addColorStop(0.7, "#d9b55a");
  marco.addColorStop(1, "#f6e7ae");
  redondo(ctx, 26, 26, ANCHO - 52, alto - 52, 38);
  ctx.lineWidth = 3;
  ctx.strokeStyle = marco;
  ctx.stroke();

  // Cabecera como la tarjeta en el móvil: rótulo, nombre y estado a la
  // izquierda; medallón del servicio a la derecha.
  const listo = sellos >= meta;
  ctx.fillStyle = COLOR.rosa;
  ctx.font = `800 12px ${SANS}`;
  textoEspaciado(ctx, "TARJETA DE SELLOS", MARGEN, 96, 2.6);

  ctx.fillStyle = COLOR.rosaOsc;
  ajustarFuente(ctx, datos.nombre || "Tarjeta de sellos", UTIL - 150, 46, SERIF, 500, 28);
  ctx.fillText(datos.nombre || "Tarjeta de sellos", MARGEN, 148);

  // A quién pertenece la tarjeta.
  ctx.fillStyle = COLOR.rosa;
  ctx.font = `650 15px ${SANS}`;
  const para = `Para ${datos.cliente || "Clienta"}`;
  const anchoPara = ctx.measureText(para).width;
  ctx.fillText(para, MARGEN, 180);
  if (datos.telefono) {
    ctx.fillStyle = COLOR.muted;
    ctx.font = `400 14px ${SANS}`;
    ctx.fillText(` · ${datos.telefono}`, MARGEN + anchoPara, 180);
  }

  ctx.fillStyle = COLOR.texto;
  ctx.font = `600 17px ${SANS}`;
  ctx.fillText(`${sellos} de ${meta} sellos`, MARGEN, 210);

  // Estado en píldora.
  const etiqueta = listo ? "Premio listo" : "En curso";
  ctx.font = `700 12px ${SANS}`;
  const anchoPildora = ctx.measureText(etiqueta).width + 34;
  redondo(ctx, MARGEN, 226, anchoPildora, 32, 16);
  ctx.fillStyle = listo ? COLOR.rosa : COLOR.rosaSuave;
  ctx.fill();
  ctx.fillStyle = listo ? "#fff" : COLOR.rosaOsc;
  ctx.textAlign = "center";
  ctx.fillText(etiqueta, MARGEN + anchoPildora / 2, 247);
  ctx.textAlign = "left";

  // Medallón del servicio con doble aro.
  const mx = ANCHO - MARGEN - 66;
  const my = 150;
  ctx.beginPath();
  ctx.arc(mx, my, 74, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(255, 248, 250, .95)";
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = "rgba(201, 162, 74, .6)";
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(mx, my, 67, 0, Math.PI * 2);
  ctx.lineWidth = 1;
  ctx.strokeStyle = "rgba(206, 124, 148, .45)";
  ctx.stroke();
  dibujar(ctx, imagenMedallon, mx - 58, my - 58, 116, 116);

  // Divisor dorado con rombo central.
  divisor(ctx, 300);

  // Progreso grande, como en el móvil.
  ctx.fillStyle = COLOR.texto;
  ctx.font = `800 32px ${SANS}`;
  ctx.fillText(`${sellos}/${meta}`, MARGEN, 356);
  ctx.fillStyle = COLOR.muted;
  ctx.font = `500 13px ${SANS}`;
  const ayuda = listo ? "¡Premio listo!" : (sellos === 1 ? "sello conseguido" : "sellos conseguidos");
  ctx.fillText(ayuda, MARGEN + 82, 355);

  redondo(ctx, MARGEN, 372, UTIL, 12, 6);
  ctx.fillStyle = "rgba(206, 124, 148, .16)";
  ctx.fill();
  const avance = meta ? Math.min(1, sellos / meta) : 0;
  if (avance > 0) {
    redondo(ctx, MARGEN, 372, Math.max(12, UTIL * avance), 12, 6);
    const barra = ctx.createLinearGradient(MARGEN, 0, ANCHO - MARGEN, 0);
    barra.addColorStop(0, "#e9b7c8");
    barra.addColorStop(0.55, COLOR.rosa);
    barra.addColorStop(1, "#d9b55a");
    ctx.fillStyle = barra;
    ctx.fill();
  }

  // Sellos en 4 columnas (como en el móvil). La última casilla es el regalo.
  const hueco = (UTIL - COLUMNAS * LADO_SELLO) / (COLUMNAS - 1);
  for (let i = 0; i <= meta; i += 1) {
    const columna = i % COLUMNAS;
    const fila = Math.floor(i / COLUMNAS);
    // Si la casilla de regalo queda sola en una fila nueva, se centra.
    const sola = i === meta && columna === 0;
    const cx = sola ? ANCHO / 2 : MARGEN + columna * (LADO_SELLO + hueco) + LADO_SELLO / 2;
    const cy = ySellos + fila * ALTO_FILA + LADO_SELLO / 2;
    if (i === meta) selloRegalo(ctx, cx, cy, LADO_SELLO / 2, regalo, listo);
    else if (i < sellos) selloConseguido(ctx, cx, cy, LADO_SELLO / 2, icono);
    else selloPendiente(ctx, cx, cy, LADO_SELLO / 2, capa, sprite);
  }

  // Corazones sueltos en los huecos, como en la tarjeta real.
  ctx.fillStyle = "rgba(233, 162, 184, .55)";
  corazon(ctx, MARGEN + LADO_SELLO + 22, ySellos + 12, 9);
  if (filas > 1) corazon(ctx, MARGEN + (LADO_SELLO + hueco) * 2 - hueco / 2, ySellos + 156, 8);

  // Premio.
  redondo(ctx, MARGEN, yPremio, UTIL, altoPremio, 26);
  const premioFondo = ctx.createLinearGradient(MARGEN, yPremio, ANCHO - MARGEN, yPremio + altoPremio);
  premioFondo.addColorStop(0, "rgba(255, 248, 250, .98)");
  premioFondo.addColorStop(1, "rgba(251, 237, 242, .98)");
  ctx.fillStyle = premioFondo;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = "rgba(206, 124, 148, .28)";
  ctx.stroke();

  redondo(ctx, MARGEN + 22, yPremio + 26, 66, 66, 18);
  ctx.fillStyle = "rgba(255, 255, 255, .92)";
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = "rgba(206, 124, 148, .22)";
  ctx.stroke();
  dibujar(ctx, regalo, MARGEN + 32, yPremio + 36, 46, 46);

  ctx.fillStyle = COLOR.rosa;
  ctx.font = `800 11px ${SANS}`;
  textoEspaciado(ctx, "PREMIO", MARGEN + 106, yPremio + 44, 2);
  ctx.fillStyle = COLOR.texto;
  ctx.font = `650 24px ${SANS}`;
  const lineasPremio = envolver(ctx, datos.premio || "Un detalle especial", UTIL - 150).slice(0, 2);
  lineasPremio.forEach((linea, i) => {
    ctx.fillText(linea, MARGEN + 106, yPremio + 78 + i * 30);
  });
  dibujar(ctx, flor, ANCHO - MARGEN - 92, yPremio + 30, 78, 78, { alfa: 0.22, giro: 0.2 });

  // Velo inferior: deja leer el enlace aunque la decoración llegue al borde.
  const velo = ctx.createLinearGradient(0, yPie - 48, 0, alto);
  velo.addColorStop(0, "rgba(255, 250, 252, 0)");
  velo.addColorStop(0.45, "rgba(255, 250, 252, .9)");
  velo.addColorStop(1, "rgba(255, 250, 252, .98)");
  ctx.fillStyle = velo;
  ctx.fillRect(0, yPie - 48, ANCHO, alto - (yPie - 48));

  // Pie centrado con el enlace público (sin el código personal).
  ctx.strokeStyle = "rgba(201, 162, 74, .45)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(MARGEN, yPie - 26);
  ctx.lineTo(ANCHO - MARGEN, yPie - 26);
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.fillStyle = COLOR.muted;
  ctx.font = `600 14px ${SANS}`;
  ctx.fillText("Abre tu tarjeta en", ANCHO / 2, yPie);
  ctx.fillStyle = COLOR.rosaOsc;
  ajustarFuente(ctx, datos.urlPublica || "tarjeta.html", UTIL, 18, SANS, 700, 13);
  ctx.fillText(datos.urlPublica || "tarjeta.html", ANCHO / 2, yPie + 24);

  ctx.fillStyle = COLOR.rosa;
  ctx.font = `italic 16px ${SERIF}`;
  ctx.fillText("Muéstrala en tu próxima cita", ANCHO / 2, yPie + 50);
  ctx.textAlign = "left";

  const blob = await new Promise((resolve) => lienzo.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("No pudimos crear la foto de la tarjeta.");
  return {
    blob,
    url: URL.createObjectURL(blob),
    archivo: nombreArchivo(datos.cliente),
  };
}

/** Libera la URL temporal de una foto creada con crearImagenTarjeta. */
export function liberarImagen(imagen) {
  if (imagen?.url) URL.revokeObjectURL(imagen.url);
}

/** Descarga la foto como archivo PNG. */
export function descargarImagen(imagen) {
  const enlace = document.createElement("a");
  enlace.href = imagen.url;
  enlace.download = imagen.archivo;
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
}

/**
 * Abre directo el WhatsApp de la clienta con el mensaje y descarga la foto
 * para adjuntarla. Mismo comportamiento en el móvil y en el ordenador.
 */
export async function enviarNotificacionWhatsApp(imagen, mensaje, whatsapp) {
  descargarImagen(imagen);
  if (!whatsapp) return "sin-whatsapp";
  const ventana = window.open(whatsapp, "_blank", "noopener");
  if (!ventana) return "whatsapp-bloqueado";
  return "descargada";
}

/**
 * Comparte la foto con el texto y el enlace. Usa la hoja nativa del sistema
 * cuando admite archivos; si no, descarga la foto y abre WhatsApp con el texto.
 */
export async function compartirImagen(imagen, mensaje, whatsapp) {
  const archivo = new File([imagen.blob], imagen.archivo, { type: "image/png" });
  const compartible = typeof navigator.share === "function"
    && typeof navigator.canShare === "function"
    && navigator.canShare({ files: [archivo] });
  if (compartible) {
    try {
      await navigator.share({ files: [archivo], text: mensaje });
      return "compartida";
    } catch (error) {
      if (error?.name === "AbortError") return "cancelada";
    }
  }
  descargarImagen(imagen);
  if (whatsapp) {
    const ventana = window.open(whatsapp, "_blank", "noopener");
    if (!ventana) {
      return "whatsapp-bloqueado";
    }
    return "descargada";
  }
  return "sin-whatsapp";
}
