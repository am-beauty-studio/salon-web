// Foto de la tarjeta de sellos para enviarla por WhatsApp desde Personal.
// Se dibuja en canvas con la misma paleta y los mismos recursos que la tarjeta
// real, sin capturas del DOM ni dependencias externas.

import { iconosServicio } from "./tarjeta-visual.js?v=1";

const SANS = '"Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
const SERIF = 'Georgia, "Times New Roman", serif';
const ANCHO = 1200;
const MARGEN = 90;
const UTIL = ANCHO - MARGEN * 2;
const COLUMNAS = 8;
const LADO_SELLO = 82;

const COLOR = {
  rosa: "#ce7c94",
  rosaOsc: "#96405c",
  rosaSuave: "#fbedf2",
  borde: "#e3bccc",
  oro: "#c9a24a",
  texto: "#3a2b31",
  muted: "#8a7680",
};

// Posición de cada cubierta en el sprite img/sellos.png (3 columnas x 2 filas).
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
  const ySellos = 442;
  const yPremio = ySellos + filas * 116 + 8;
  const yPie = yPremio + 110 + 48;
  const alto = yPie + 44;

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
    cargar(recurso("sellos.png")),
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
  dibujar(ctx, rama, ANCHO - 360, -130, 470, 470, { alfa: 0.9, espejoX: true });
  dibujar(ctx, rama, -150, alto - 330, 410, 410, { alfa: 0.45, espejoY: true });
  dibujar(ctx, flor, 18, alto - 270, 230, 230, { alfa: 0.6, giro: -0.15 });
  dibujar(ctx, filigrana, ANCHO / 2 - 170, alto - 205, 340, 150, { alfa: 0.32 });
  dibujar(ctx, mariposa, ANCHO - 285, 52, 62, 62, { alfa: 0.8, giro: -0.22 });
  for (const [x, y, tam, alfa] of [
    [520, 210, 18, 0.75], [1130, 330, 16, 0.6], [70, 380, 15, 0.55], [780, 320, 12, 0.5],
  ]) {
    dibujar(ctx, destello, x, y, tam, tam, { alfa });
  }
  dibujar(ctx, imagenMedallon, ANCHO / 2 - 220, alto / 2 - 230, 440, 440, { alfa: 0.055 });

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

  // Cabecera.
  ctx.fillStyle = COLOR.rosa;
  ctx.font = `800 16px ${SANS}`;
  textoEspaciado(ctx, "AM LUXURY BEAUTY STUDIO", MARGEN, 76, 3.6);

  ctx.fillStyle = COLOR.rosaOsc;
  ajustarFuente(ctx, datos.nombre || "Tarjeta de sellos", 720, 56, SERIF, 500, 34);
  ctx.fillText(datos.nombre || "Tarjeta de sellos", MARGEN, 144);

  ctx.fillStyle = COLOR.rosa;
  ctx.font = `700 15px ${SANS}`;
  textoEspaciado(ctx, sellos >= meta ? "¡TARJETA COMPLETADA!" : "TARJETA DE SELLOS", MARGEN, 178, 3);

  // Clienta.
  ctx.fillStyle = COLOR.muted;
  ctx.font = `800 12px ${SANS}`;
  textoEspaciado(ctx, "PARA", MARGEN, 248, 2.6);
  ctx.fillStyle = COLOR.texto;
  ajustarFuente(ctx, datos.cliente || "Clienta", 760, 32, SANS, 700, 20);
  ctx.fillText(datos.cliente || "Clienta", MARGEN, 286);
  if (datos.telefono) {
    ctx.fillStyle = COLOR.muted;
    ctx.font = `400 16px ${SANS}`;
    ctx.fillText(datos.telefono, MARGEN, 314);
  }

  // Medallón del servicio con aro.
  const mx = 982;
  const my = 68;
  ctx.beginPath();
  ctx.arc(mx, my + 72, 82, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(255, 255, 255, .8)";
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = "rgba(201, 162, 74, .55)";
  ctx.stroke();
  dibujar(ctx, imagenMedallon, mx - 62, my + 10, 124, 124);

  // Progreso.
  ctx.fillStyle = COLOR.texto;
  ctx.font = `700 26px ${SANS}`;
  ctx.fillText(`${sellos} de ${meta} sellos`, MARGEN, 372);
  ctx.fillStyle = COLOR.muted;
  ctx.font = `600 14px ${SANS}`;
  ctx.textAlign = "right";
  ctx.fillText(sellos >= meta ? "¡Tarjeta completa!" : `Meta: ${meta}`, ANCHO - MARGEN, 372);
  ctx.textAlign = "left";

  redondo(ctx, MARGEN, 390, UTIL, 10, 5);
  ctx.fillStyle = "rgba(206, 124, 148, .16)";
  ctx.fill();
  const avance = meta ? Math.min(1, sellos / meta) : 0;
  if (avance > 0) {
    redondo(ctx, MARGEN, 390, Math.max(10, UTIL * avance), 10, 5);
    const barra = ctx.createLinearGradient(MARGEN, 0, ANCHO - MARGEN, 0);
    barra.addColorStop(0, "#e9b7c8");
    barra.addColorStop(0.55, COLOR.rosa);
    barra.addColorStop(1, "#d9b55a");
    ctx.fillStyle = barra;
    ctx.fill();
  }

  // Sellos: conseguidos en rosa y pendientes con su cubierta. La última casilla
  // es el sello de regalo (meta + 1), igual que en la tarjeta real.
  const hueco = (UTIL - COLUMNAS * LADO_SELLO) / (COLUMNAS - 1);
  for (let i = 0; i <= meta; i += 1) {
    const columna = i % COLUMNAS;
    const fila = Math.floor(i / COLUMNAS);
    // Si la casilla de regalo queda sola en una fila nueva, se centra como en la web.
    const sola = i === meta && columna === 0;
    const cx = sola ? ANCHO / 2 : MARGEN + columna * (LADO_SELLO + hueco) + LADO_SELLO / 2;
    const cy = ySellos + fila * 116 + LADO_SELLO / 2;
    if (i === meta) selloRegalo(ctx, cx, cy, LADO_SELLO / 2, regalo, sellos >= meta);
    else if (i < sellos) selloConseguido(ctx, cx, cy, LADO_SELLO / 2, icono);
    else selloPendiente(ctx, cx, cy, LADO_SELLO / 2, capa, sprite);
  }

  // Premio.
  redondo(ctx, MARGEN, yPremio, UTIL, 110, 24);
  const premioFondo = ctx.createLinearGradient(MARGEN, yPremio, ANCHO - MARGEN, yPremio + 110);
  premioFondo.addColorStop(0, "rgba(255, 248, 250, .98)");
  premioFondo.addColorStop(1, "rgba(251, 237, 242, .98)");
  ctx.fillStyle = premioFondo;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = "rgba(206, 124, 148, .28)";
  ctx.stroke();

  dibujar(ctx, regalo, MARGEN + 30, yPremio + 28, 54, 54);
  ctx.fillStyle = COLOR.rosa;
  ctx.font = `800 12px ${SANS}`;
  textoEspaciado(ctx, "TU PREMIO", MARGEN + 104, yPremio + 34, 2);
  ctx.fillStyle = COLOR.texto;
  ctx.font = `650 23px ${SANS}`;
  const lineasPremio = envolver(ctx, datos.premio || "Un detalle especial", UTIL - 150).slice(0, 2);
  lineasPremio.forEach((linea, i) => {
    ctx.fillText(linea, MARGEN + 104, yPremio + 64 + i * 28);
  });

  // Velo inferior: deja leer el enlace aunque la decoración llegue al borde.
  const velo = ctx.createLinearGradient(0, yPie - 48, 0, alto);
  velo.addColorStop(0, "rgba(255, 250, 252, 0)");
  velo.addColorStop(0.45, "rgba(255, 250, 252, .9)");
  velo.addColorStop(1, "rgba(255, 250, 252, .98)");
  ctx.fillStyle = velo;
  ctx.fillRect(0, yPie - 48, ANCHO, alto - (yPie - 48));

  // Pie con el enlace público (sin el código personal).
  ctx.strokeStyle = "rgba(201, 162, 74, .45)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(MARGEN, yPie - 26);
  ctx.lineTo(ANCHO - MARGEN, yPie - 26);
  ctx.stroke();

  ctx.fillStyle = COLOR.muted;
  ctx.font = `600 14px ${SANS}`;
  ctx.fillText("Abre tu tarjeta en", MARGEN, yPie);
  ctx.fillStyle = COLOR.rosaOsc;
  ajustarFuente(ctx, datos.urlPublica || "tarjeta.html", 560, 18, SANS, 700, 13);
  ctx.fillText(datos.urlPublica || "tarjeta.html", MARGEN, yPie + 25);

  ctx.fillStyle = COLOR.rosa;
  ctx.font = `italic 16px ${SERIF}`;
  ctx.textAlign = "right";
  ctx.fillText("Muéstrala en tu próxima cita", ANCHO - MARGEN, yPie + 25);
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
    const win = window.open(whatsapp, "_blank", "noopener");
    if (!win) {
      return "whatsapp-bloqueado";
    }
    return "descargada";
  }
  return "sin-whatsapp";
}
