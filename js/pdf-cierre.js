// Generador de PDF del Cierre sin librerías externas.
//
// El PDF se construye a mano (texto Helvetica, logo e iconos de categoría como
// JPEG) para que la descarga funcione incluso sin conexión a un CDN. El informe
// usa A4 vertical, repite la cabecera y el logo en cada página e incluye viñetas
// vectoriales para distinguir servicios y subtipos.

import { compararCategorias, importe, mostrarCategoria, textoSubtipo } from "./util.js?v=57";
import { icoCategoria } from "./iconos.js?v=65";

const W = 595.28;
const H = 841.89;
const M = 40;
const R = W - M;

const X_CONCEPTO = M + 7;
const X_CONCEPTO_FIN = M + 245;
const X_CITAS = M + 295;
const X_USD = M + 408;
const X_CUP = R;

const INK = "0.16 0.14 0.15";
const GOLD = "0.588 0.251 0.361";
const GOLD_DARK = "0.45 0.16 0.25";
const PINK = "0.984 0.929 0.949";
const PINK_LIGHT = "0.996 0.973 0.980";
const LINE = "0.89 0.80 0.85";
const GRAY = "0.45 0.41 0.43";
const VIOLETA = "0.557 0.420 0.722";

// Anchos Helvetica (1/1000 em) para calcular el texto alineado a la derecha.
const HW = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
  1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778,
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
  333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556,
  556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
];

const imgPromesas = new Map();

/** Imagen (logo o icono de categoría) convertida a JPEG para incrustarla en el PDF. */
function cargarImagen(ruta, altoMax = 180) {
  const clave = `${ruta}|${altoMax}`;
  if (imgPromesas.has(clave)) return imgPromesas.get(clave);
  const promesa = new Promise((resolver) => {
    let terminado = false;
    const fin = (valor) => {
      if (terminado) return;
      terminado = true;
      resolver(valor);
    };
    const img = new Image();
    img.onload = () => {
      try {
        if (!img.naturalHeight) return fin(null);
        const alto = Math.min(img.naturalHeight, altoMax);
        const ancho = Math.max(1, Math.round(img.naturalWidth * alto / img.naturalHeight));
        const lienzo = document.createElement("canvas");
        lienzo.width = ancho;
        lienzo.height = alto;
        const ctx = lienzo.getContext("2d");
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, ancho, alto);
        ctx.drawImage(img, 0, 0, ancho, alto);
        const dataUrl = lienzo.toDataURL("image/jpeg", 0.92);
        fin({ w: ancho, h: alto, data: atob(dataUrl.split(",")[1]) });
      } catch {
        fin(null);
      }
    };
    img.onerror = () => fin(null);
    setTimeout(() => fin(null), 3000);
    img.src = ruta;
  });
  imgPromesas.set(clave, promesa);
  return promesa;
}

function cargarLogo() {
  return cargarImagen("img/logo.png", 180);
}

function pdfFold(texto) {
  return String(texto ?? "")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/[^\x20-\xFF]/g, "?");
}

function pdfStr(texto) {
  let salida = "";
  for (let i = 0; i < texto.length; i++) {
    const ch = texto.charAt(i);
    const codigo = texto.charCodeAt(i);
    if (codigo === 40 || codigo === 41 || codigo === 92) salida += `\\${ch}`;
    else if (codigo < 32) salida += " ";
    else if (codigo < 127) salida += ch;
    else salida += `\\${(`00${codigo.toString(8)}`).slice(-3)}`;
  }
  return salida;
}

function anchoTexto(texto, tamano, negrita) {
  let ancho = 0;
  for (let i = 0; i < texto.length; i++) {
    let ch = texto.charAt(i);
    let codigo = texto.charCodeAt(i);
    if (codigo > 126) {
      try { ch = ch.normalize("NFD").charAt(0); } catch { /* sin normalización */ }
      codigo = ch.charCodeAt(0);
    }
    ancho += codigo >= 32 && codigo <= 126 ? HW[codigo - 32] : 556;
  }
  return ancho * tamano / 1000 * (negrita ? 1.07 : 1);
}

function envolver(texto, anchoMax, tamano, negrita) {
  const palabras = String(texto || "").split(" ");
  const lineas = [];
  let actual = "";
  for (const palabra of palabras) {
    const prueba = actual ? `${actual} ${palabra}` : palabra;
    if (!actual || anchoTexto(prueba, tamano, negrita) <= anchoMax) {
      actual = prueba;
    } else {
      lineas.push(actual);
      actual = palabra;
    }
  }
  if (actual) lineas.push(actual);
  return lineas.length ? lineas : [""];
}

function dosDigitos(n) {
  return String(n).padStart(2, "0");
}

function fechaHora(valor) {
  const fecha = valor ? new Date(valor) : new Date();
  if (Number.isNaN(fecha.getTime())) return "";
  return `${dosDigitos(fecha.getDate())}/${dosDigitos(fecha.getMonth() + 1)}/${fecha.getFullYear()} ` +
    `${dosDigitos(fecha.getHours())}:${dosDigitos(fecha.getMinutes())}`;
}

function limpiarNombre(texto) {
  return String(texto || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function citasTxt(valor) {
  return String(Number(valor || 0));
}

function normalizar(datos) {
  const categorias = [...(datos.categorias || [])].map((cat) => ({
    ...cat,
    servicios: [...(cat.servicios || [])].map((sv) => ({
      ...sv,
      subtipos: [...(sv.subtipos || [])],
    })),
  }));
  categorias.sort((a, b) => compararCategorias(a.categoria, b.categoria));
  for (const cat of categorias) {
    cat.servicios.sort(
      (a, b) =>
        Number(Boolean(a.es_adicional)) - Number(Boolean(b.es_adicional)) ||
        String(a.nombre || "").localeCompare(String(b.nombre || ""), "es")
    );
  }
  return { ...datos, categorias };
}

function construirPdf(datos, opciones, logo, iconos = new Map()) {
  const titulo = opciones.titulo || "Cierre";
  const periodoTexto = opciones.periodoTexto || "";
  const subtitulo = periodoTexto ? `Período: ${periodoTexto}` : "";
  const generado = `Generado: ${fechaHora(datos.generado_en)}`;
  const categorias = normalizar(datos).categorias;
  const total = datos.totales || {};

  // Objetos de imagen: el logo va primero y después un icono por categoría.
  const imagenes = [];
  if (logo) imagenes.push({ nombre: "Im1", img: logo });
  const iconosPorCategoria = new Map();
  for (const cat of categorias) {
    const img = iconos.get(cat.categoria);
    if (!img || iconosPorCategoria.has(cat.categoria)) continue;
    const nombre = `Im${imagenes.length + 1}`;
    imagenes.push({ nombre, img });
    iconosPorCategoria.set(cat.categoria, { nombre, w: img.w, h: img.h });
  }

  const paginas = [];
  let ops = [];
  let y = 0;

  const T = (texto, x, yy, tamano, negrita, rgb) => {
    ops.push(
      `BT /F${negrita ? 2 : 1} ${tamano} Tf ${rgb} rg ` +
      `${x.toFixed(2)} ${yy.toFixed(2)} Td (${pdfStr(pdfFold(texto))}) Tj ET`
    );
  };
  const TR = (texto, xr, yy, tamano, negrita, rgb) => {
    const limpio = pdfFold(texto);
    T(limpio, xr - anchoTexto(limpio, tamano, negrita), yy, tamano, negrita, rgb);
  };
  const LN = (x1, y1, x2, y2, grosor, rgb) => {
    ops.push(
      `${rgb} RG ${grosor} w ${x1.toFixed(2)} ${y1.toFixed(2)} m ` +
      `${x2.toFixed(2)} ${y2.toFixed(2)} l S`
    );
  };
  const RECT = (x, yy, ancho, alto, rgb) => {
    ops.push(`${rgb} rg ${x.toFixed(2)} ${yy.toFixed(2)} ${ancho.toFixed(2)} ${alto.toFixed(2)} re f`);
  };
  // Viñeta vectorial (círculo relleno o con borde).
  const CIRCULO = (x, yy, radio, rgb, relleno) => {
    const r = radio;
    const k = 0.5523 * r;
    const f = (n) => n.toFixed(2);
    const camino =
      `${f(x - r)} ${f(yy)} m ` +
      `${f(x - r)} ${f(yy + k)} ${f(x - k)} ${f(yy + r)} ${f(x)} ${f(yy + r)} c ` +
      `${f(x + k)} ${f(yy + r)} ${f(x + r)} ${f(yy + k)} ${f(x + r)} ${f(yy)} c ` +
      `${f(x + r)} ${f(yy - k)} ${f(x + k)} ${f(yy - r)} ${f(x)} ${f(yy - r)} c ` +
      `${f(x - k)} ${f(yy - r)} ${f(x - r)} ${f(yy - k)} ${f(x - r)} ${f(yy)} c `;
    ops.push(`${rgb} ${relleno ? "rg" : "RG"} ${relleno ? "" : "0.9 w "}${camino}${relleno ? "f" : "S"}`);
  };

  function tablaCabecera() {
    RECT(M, y - 17, R - M, 17, PINK);
    T("Concepto", X_CONCEPTO, y - 12, 8, true, GOLD_DARK);
    TR("Citas", X_CITAS, y - 12, 8, true, GOLD_DARK);
    TR("Recaudado USD", X_USD, y - 12, 8, true, GOLD_DARK);
    TR("Recaudado CUP", X_CUP, y - 12, 8, true, GOLD_DARK);
    y -= 19;
  }

  function nuevaPagina() {
    const primera = paginas.length === 0;
    ops = [];
    paginas.push(ops);
    y = H - M;
    const altoLogo = primera ? 44 : 28;
    let xTexto = M;
    if (logo && imagenes.length) {
      const anchoLogo = logo.w * altoLogo / logo.h;
      ops.push(
        `q ${anchoLogo.toFixed(2)} 0 0 ${altoLogo} ${M} ${(y - altoLogo).toFixed(2)} cm /${imagenes[0].nombre} Do Q`
      );
      xTexto = M + anchoLogo + 12;
    }
    T(titulo, xTexto, y - (primera ? 15 : 10), primera ? 17 : 11, true, INK);
    if (subtitulo) T(subtitulo, xTexto, y - (primera ? 33 : 22), primera ? 9.5 : 8, false, GOLD);
    if (primera) T(generado, xTexto, y - 48, 8, false, GRAY);
    y -= primera ? 60 : 38;
    LN(M, y, R, y, 1, LINE);
    y -= 12;
    tablaCabecera();
  }

  function sangriaFila(tipo, icono) {
    const base = tipo === "cat" || tipo === "total" || tipo === "cont" ? 0 : tipo === "sub" ? 20 : 10;
    return icono ? base + 16 : base;
  }

  function medir(texto, sangria, tamano, negrita) {
    const lineas = envolver(pdfFold(texto), X_CONCEPTO_FIN - (M + sangria), tamano, negrita);
    return { lineas, alto: Math.max(14, lineas.length * (tamano + 2.6) + 4) };
  }

  function dibujarFila(texto, item, tipo, icono) {
    const esCategoria = tipo === "cat";
    const esSub = tipo === "sub";
    const esTotal = tipo === "total";
    const esContinuacion = tipo === "cont";
    const sangria = sangriaFila(tipo, icono);
    const tamano = esCategoria ? 9.6 : esTotal ? 10.4 : esSub ? 8.2 : esContinuacion ? 8.4 : 9.2;
    const negrita = !esSub && !esContinuacion;
    const color = esCategoria || esTotal ? GOLD_DARK : esSub || esContinuacion ? GRAY : INK;
    const { lineas, alto } = medir(texto, sangria, tamano, negrita);

    if (esCategoria) RECT(M, y - alto, R - M, alto, PINK);
    else if (esTotal) RECT(M, y - alto, R - M, alto, PINK_LIGHT);
    else if (esSub || esContinuacion) RECT(M, y - alto, R - M, alto, "1 1 1");

    const base = y - tamano - 3;
    if (icono) {
      const altoIcono = Math.min(11, Math.max(7, alto - 4));
      const anchoIcono = Math.max(2, icono.w * altoIcono / icono.h);
      ops.push(
        `q ${anchoIcono.toFixed(2)} 0 0 ${altoIcono.toFixed(2)} ${M.toFixed(2)} ${(base - 1).toFixed(2)} cm /${icono.nombre} Do Q`
      );
    }
    if (tipo === "servicio") CIRCULO(M + 3.8, base + 2.2, 1.7, GOLD, true);
    else if (esSub) CIRCULO(M + 8.6, base + 1.8, 1.5, VIOLETA, false);
    lineas.forEach((linea, i) => {
      T(linea, M + sangria, base - i * (tamano + 2.6), tamano, negrita, color);
    });

    if (item) {
      TR(citasTxt(item.citas), X_CITAS, base, tamano, negrita, color);
      TR(importe(item.ingresos_usd, "USD"), X_USD, base, tamano, negrita, color);
      TR(importe(item.ingresos_cup, "CUP"), X_CUP, base, tamano, negrita, color);
    }

    y -= alto;
    LN(M, y, R, y, 0.35, LINE);
  }

  function hayEspacio(alto) {
    return y - alto >= M + 28;
  }

  nuevaPagina();

  for (const cat of categorias) {
    const etiquetaCat = mostrarCategoria(cat.categoria);
    const iconoCat = iconosPorCategoria.get(cat.categoria) || null;
    let medida = medir(etiquetaCat, sangriaFila("cat", iconoCat), 9.6, true);
    if (!hayEspacio(medida.alto)) nuevaPagina();
    dibujarFila(etiquetaCat, cat, "cat", iconoCat);

    for (const sv of cat.servicios) {
      const etiquetaSv = `${sv.nombre}${sv.es_adicional ? " (adicional)" : ""}${sv.activo === false ? " (inactivo)" : ""}`;
      medida = medir(etiquetaSv, sangriaFila("servicio"), 9.2, true);
      if (!hayEspacio(medida.alto)) {
        nuevaPagina();
        dibujarFila(`Categoría: ${etiquetaCat} (continuación)`, null, "cont", iconoCat);
      }
      dibujarFila(etiquetaSv, sv, "servicio");

      for (const sub of sv.subtipos) {
        const etiquetaSub = textoSubtipo(sub.subtipo);
        medida = medir(etiquetaSub, sangriaFila("sub"), 8.2, false);
        if (!hayEspacio(medida.alto)) {
          nuevaPagina();
          dibujarFila(`Categoría: ${etiquetaCat} · ${sv.nombre} (continuación)`, null, "cont", iconoCat);
        }
        dibujarFila(etiquetaSub, sub, "sub");
      }
    }
  }

  const etiquetaTotal = "TOTAL GENERAL";
  const medidaTotal = medir(etiquetaTotal, 0, 10.4, true);
  if (!hayEspacio(medidaTotal.alto + 6)) nuevaPagina();
  LN(M, y, R, y, 1.2, GOLD);
  y -= 3;
  dibujarFila(etiquetaTotal, total, "total");

  // Pie de página: estudio a la izquierda y número de página a la derecha.
  const totalPaginas = paginas.length;
  paginas.forEach((pagina, i) => {
    const izquierda = `AM Luxury Beauty Studio · ${titulo}`;
    const derecha = `Página ${i + 1} de ${totalPaginas}`;
    pagina.push(
      `BT /F1 7.5 Tf ${GRAY} rg ${M} 24 Td (${pdfStr(pdfFold(izquierda))}) Tj ET`
    );
    pagina.push(
      `BT /F1 7.5 Tf ${GRAY} rg ` +
      `${(R - anchoTexto(derecha, 7.5, false)).toFixed(2)} 24 Td ` +
      `(${pdfStr(pdfFold(derecha))}) Tj ET`
    );
  });

  let salida = "%PDF-1.4\n%\xE2\xE3\xCF\xD3\n";
  const offsets = [];
  const primero = 5 + imagenes.length;
  const hijos = paginas.map((_, i) => `${primero + i * 2} 0 R`);

  function agregar(numero, cuerpo) {
    offsets[numero] = salida.length;
    salida += `${numero} 0 obj\n${cuerpo}\nendobj\n`;
  }

  agregar(1, "<< /Type /Catalog /Pages 2 0 R >>");
  agregar(2, `<< /Type /Pages /Kids [${hijos.join(" ")}] /Count ${paginas.length} >>`);
  agregar(3, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  agregar(4, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  imagenes.forEach(({ img }, i) => {
    agregar(
      5 + i,
      `<< /Type /XObject /Subtype /Image /Width ${img.w} /Height ${img.h} ` +
      `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode ` +
      `/Length ${img.data.length} >>\nstream\n${img.data}\nendstream`
    );
  });

  const recursosImagenes = imagenes.length
    ? ` /XObject << ${imagenes.map(({ nombre }, i) => `/${nombre} ${5 + i} 0 R`).join(" ")} >>`
    : "";

  paginas.forEach((pagina, i) => {
    const numero = primero + i * 2;
    const stream = pagina.join("\n");
    agregar(
      numero,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] ` +
      `/Resources << /Font << /F1 3 0 R /F2 4 0 R >>${recursosImagenes} >> ` +
      `/Contents ${numero + 1} 0 R >>`
    );
    agregar(numero + 1, `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  });

  const objetos = primero + paginas.length * 2;
  const inicioXref = salida.length;
  salida += `xref\n0 ${objetos}\n0000000000 65535 f \n`;
  for (let k = 1; k < objetos; k++) {
    salida += `${String(offsets[k] || 0).padStart(10, "0")} 00000 n \n`;
  }
  salida += `trailer\n<< /Size ${objetos} /Root 1 0 R >>\nstartxref\n${inicioXref}\n%%EOF`;

  const bytes = new Uint8Array(salida.length);
  for (let i = 0; i < salida.length; i++) {
    bytes[i] = salida.charCodeAt(i) & 255;
  }
  return bytes;
}

/** Deja el logo listo antes de que se pulse «Descargar PDF». */
export function precargarLogo() {
  return cargarLogo();
}

/**
 * Genera y descarga el PDF del cierre.
 * @param {object} datos Respuesta de /finanzas/cierre.
 * @param {{periodo?: string, titulo?: string, periodoTexto?: string}} opciones
 */
export async function descargarCierrePdf(datos, opciones = {}) {
  const logo = await cargarLogo();
  const iconos = new Map();
  await Promise.all(normalizar(datos).categorias.map(async (cat) => {
    const ruta = icoCategoria(cat.categoria);
    if (!ruta) return;
    const img = await cargarImagen(ruta, 64);
    if (img) iconos.set(cat.categoria, img);
  }));
  const bytes = construirPdf(datos, opciones, logo, iconos);
  const blob = new Blob([bytes], { type: "application/pdf" });
  const nombre = [
    limpiarNombre(opciones.titulo || "Cierre"),
    limpiarNombre(opciones.periodoTexto || ""),
  ].filter(Boolean).join("-") + ".pdf";

  if (navigator.msSaveOrOpenBlob) {
    navigator.msSaveOrOpenBlob(blob, nombre);
    return;
  }
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement("a");
  enlace.href = url;
  enlace.download = nombre;
  enlace.style.display = "none";
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
