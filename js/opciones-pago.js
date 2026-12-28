// Opciones de pago de una cita:
// - catalogo: se cobra el precio completo del catálogo (100 %).
// - empleada: solo se cobra la comisión configurada de la especialista.
// - casa: la cita queda en $0, sin ganancias para la empleada ni para la casa.
// El importe real y su distribución los confirma la API; aquí solo se
// anticipa el cobro para el resumen en vivo del formulario.

import { escapeHtml, usd, etiquetaAdicional } from "./util.js?v=58";
import { icono } from "./iconos.js?v=65";

export const OPCION_CATALOGO = "catalogo";
export const OPCION_EMPLEADA = "empleada";
export const OPCION_CASA = "casa";

export const OPCIONES_PAGO = [
  {
    id: OPCION_CATALOGO,
    titulo: "Catálogo (100 %)",
    nombreLargo: "Catálogo completo",
    nombreCorto: "Catálogo",
    pista: "100 %",
    descripcion: "Se cobra el 100 % del precio del servicio.",
  },
  {
    id: OPCION_EMPLEADA,
    titulo: "Solo empleada",
    nombreLargo: "Solo la empleada",
    nombreCorto: "Empleada",
    pista: "Comisión",
    descripcion:
      "Solo se cobra la comisión configurada de la especialista; la casa no factura ganancia.",
  },
  {
    id: OPCION_CASA,
    titulo: "Por la casa (0 %)",
    nombreLargo: "Por la casa",
    nombreCorto: "Casa",
    pista: "0 %",
    descripcion:
      "Sin cobro ni ganancias para la especialista ni para la casa.",
  },
];

const ICONOS_OPCION = {
  [OPCION_CATALOGO]: (t) => icono.etiqueta(t),
  [OPCION_EMPLEADA]: (t) => icono.usuario(t),
  [OPCION_CASA]: (t) => icono.caja(t),
};

/** Devuelve una opción válida; cualquier valor desconocido se trata como catálogo. */
export function normalizarOpcionPago(opcion) {
  const valor = String(opcion || OPCION_CATALOGO).trim().toLowerCase();
  return OPCIONES_PAGO.some((o) => o.id === valor) ? valor : OPCION_CATALOGO;
}

export function infoOpcionPago(opcion) {
  const id = normalizarOpcionPago(opcion);
  return OPCIONES_PAGO.find((o) => o.id === id) || OPCIONES_PAGO[0];
}

export function etiquetaOpcionPago(opcion) {
  return infoOpcionPago(opcion).titulo;
}

export function descripcionOpcionPago(opcion) {
  return infoOpcionPago(opcion).descripcion;
}

/** Nombre de una sola palabra: Catálogo, Empleada, Casa. */
export function nombreCortoOpcionPago(opcion) {
  return infoOpcionPago(opcion).nombreCorto;
}

// Cómo se lee cada modalidad dentro de una frase, sin tecnicismos:
// "Manicura al 100 % · Parafina por la casa".
const TEXTO_PAGO_OPCION = {
  [OPCION_CATALOGO]: "al 100 %",
  [OPCION_EMPLEADA]: "Solo comisión de la trabajadora",
  [OPCION_CASA]: "Va por la Casa",
};

/** Frase breve de la modalidad para tarjetas y resúmenes. */
export function textoPagoOpcion(opcion) {
  return TEXTO_PAGO_OPCION[normalizarOpcionPago(opcion)];
}

/** True si la modalidad no cobra el catálogo completo. */
export function esOpcionPagoEspecial(opcion) {
  return normalizarOpcionPago(opcion) !== OPCION_CATALOGO;
}

function centavos(valor) {
  return Math.round(Number(valor || 0) * 100);
}

/**
 * Importe que paga la clienta por un servicio, con el mismo redondeo
 * (mitad hacia arriba) que la API. En "empleada" usa el porcentaje de la
 * especialista configurado en el servicio.
 */
export function precioCobro(precio, pctTrabajadora, opcion = OPCION_CATALOGO) {
  const id = normalizarOpcionPago(opcion);
  const precioCent = centavos(precio);
  if (id === OPCION_CASA) return 0;
  if (id === OPCION_EMPLEADA) {
    const pctCent = Math.round(Number(pctTrabajadora || 0) * 100);
    return Math.floor((precioCent * pctCent + 5000) / 10000) / 100;
  }
  return precioCent / 100;
}

/**
 * Resumen de pago de uno o varios servicios, pensado para leerse de un vistazo
 * en la agenda, el detalle y las confirmaciones.
 *
 * - Si todo se cobra al 100 % devuelve "" (es lo normal y no hace falta repetirlo).
 * - Si todo comparte una modalidad: "Pago: Va por la Casa" /
 *   "Pago: Solo comisión de la trabajadora".
 * - Si hay modalidades mixtas nombra cada servicio separados por "/":
 *   "Pago: Manicura estándar al 100 % / Parafina Va por la Casa".
 */
export function resumenPagoServicios(servicios) {
  const lista = (servicios || [])
    .filter(Boolean)
    .map((s) => ({
      nombre: String(s.nombre || "").trim(),
      opcion: normalizarOpcionPago(s.opcion_pago ?? s.opcion),
    }));
  if (!lista.length) return "";
  const opciones = new Set(lista.map((s) => s.opcion));
  if (opciones.size === 1) {
    if (lista[0].opcion === OPCION_CATALOGO) return "";
    return `Pago: ${textoPagoOpcion(lista[0].opcion)}`;
  }
  return `Pago: ${lista
    .map((s) => `${s.nombre ? `${s.nombre} ` : ""}${textoPagoOpcion(s.opcion)}`)
    .join(" / ")}`;
}

/** Texto breve para tarjetas, fichas y detalle (vacío si todo es al 100 %). */
export function textoPagoCita(cita) {
  const principal = {
    nombre: cita?.servicio_nombre || "",
    opcion_pago: cita?.opcion_pago,
  };
  const extras = (cita?.adicionales_detalle || []).map((d) => ({
    nombre: etiquetaAdicional(d),
    opcion_pago: d.opcion_pago,
  }));
  return resumenPagoServicios([principal, ...extras]);
}

/**
 * Tarjetas de opción de pago con icono. En escritorio muestran el nombre
 * completo y una descripción breve; en móvil se compactan a tres fichas.
 */
export function selectorOpcionPago(opcion = OPCION_CATALOGO) {
  const actual = normalizarOpcionPago(opcion);
  return `
    <div class="pago-opciones" data-valor="${actual}" role="radiogroup" aria-label="Opción de pago">
      ${OPCIONES_PAGO.map((o) => {
        const activa = actual === o.id;
        return `
          <button type="button" class="pago-opcion ${activa ? "activa" : ""}"
                  data-opcion-pago="${o.id}" role="radio" aria-checked="${activa}"
                  title="${escapeHtml(o.descripcion)}">
            <span class="pago-opcion-ico" aria-hidden="true">${ICONOS_OPCION[o.id](18)}</span>
            <span class="pago-opcion-texto">
              <span class="pago-opcion-titulo">
                <span class="pago-opcion-nombre pago-opcion-nombre-largo">${escapeHtml(o.nombreLargo)}</span>
                <span class="pago-opcion-nombre pago-opcion-nombre-corto">${escapeHtml(o.nombreCorto)}</span>
                <span class="pago-opcion-pista">${escapeHtml(o.pista)}</span>
              </span>
              <span class="pago-opcion-desc">${escapeHtml(o.descripcion)}</span>
            </span>
            <span class="pago-opcion-check" aria-hidden="true">${icono.check(12)}</span>
          </button>`;
      }).join("")}
    </div>`;
}

/** Marca visualmente la opción elegida sin volver a crear las tarjetas. */
export function actualizarSelectorOpcionPago(raiz, opcion) {
  const selector = raiz?.matches?.(".pago-opciones")
    ? raiz
    : raiz?.querySelector?.(".pago-opciones");
  if (!selector) return;
  const actual = normalizarOpcionPago(opcion);
  selector.dataset.valor = actual;
  selector.querySelectorAll("[data-opcion-pago]").forEach((boton) => {
    const activa = boton.dataset.opcionPago === actual;
    boton.classList.toggle("activa", activa);
    boton.setAttribute("aria-checked", activa ? "true" : "false");
  });
}

/** Conecta las tarjetas de opción de pago dentro de `raiz`. */
export function conectarSelectorOpcionPago(raiz, alCambiar) {
  const selector = raiz?.matches?.(".pago-opciones")
    ? raiz
    : raiz?.querySelector?.(".pago-opciones");
  if (!selector) return;
  selector.querySelectorAll("[data-opcion-pago]").forEach((boton) => {
    boton.onclick = () => {
      const nueva = normalizarOpcionPago(boton.dataset.opcionPago);
      if (nueva === normalizarOpcionPago(selector.dataset.valor)) return;
      actualizarSelectorOpcionPago(selector, nueva);
      alCambiar(nueva);
    };
  });
}

/**
 * Selector compacto de las tres modalidades para UNA fila de servicio.
 * Se usa cuando una cita tiene principal y adicionales con modalidades
 * distintas. En escritorio muestra icono + nombre; en móvil se compacta.
 */
export function selectorPagoLinea(
  opcion = OPCION_CATALOGO,
  { etiqueta = "servicio" } = {},
) {
  const actual = normalizarOpcionPago(opcion);
  return `
    <div class="pago-linea-opciones" data-valor="${actual}" role="radiogroup" aria-label="Pago de ${escapeHtml(etiqueta)}">
      ${OPCIONES_PAGO.map((o) => {
        const activa = actual === o.id;
        return `
          <button type="button" class="pago-linea-op ${activa ? "activa" : ""}"
                  data-opcion-pago="${o.id}" role="radio" aria-checked="${activa}"
                  title="${escapeHtml(o.descripcion)}" aria-label="${escapeHtml(o.titulo)}">
            <span class="pago-linea-ico" aria-hidden="true">${ICONOS_OPCION[o.id](14)}</span>
            <span class="pago-linea-txt">${escapeHtml(o.nombreCorto)}</span>
          </button>`;
      }).join("")}
    </div>`;
}

/** Marca visualmente la opción de una fila sin recrearla. */
export function actualizarSelectorPagoLinea(raiz, opcion) {
  const selector = raiz?.matches?.(".pago-linea-opciones")
    ? raiz
    : raiz?.querySelector?.(".pago-linea-opciones");
  if (!selector) return;
  const actual = normalizarOpcionPago(opcion);
  selector.dataset.valor = actual;
  selector.querySelectorAll("[data-opcion-pago]").forEach((boton) => {
    const activa = boton.dataset.opcionPago === actual;
    boton.classList.toggle("activa", activa);
    boton.setAttribute("aria-checked", activa ? "true" : "false");
  });
}

/** Conecta el selector compacto de una fila de servicio. */
export function conectarSelectorPagoLinea(raiz, alCambiar) {
  const selector = raiz?.matches?.(".pago-linea-opciones")
    ? raiz
    : raiz?.querySelector?.(".pago-linea-opciones");
  if (!selector) return;
  selector.querySelectorAll("[data-opcion-pago]").forEach((boton) => {
    boton.onclick = () => {
      const nueva = normalizarOpcionPago(boton.dataset.opcionPago);
      if (nueva === normalizarOpcionPago(selector.dataset.valor)) return;
      actualizarSelectorPagoLinea(selector, nueva);
      alCambiar(nueva);
    };
  });
}

/**
 * Línea "Cobro: $X USD" del encabezado del selector. Solo muestra el importe
 * real que paga la clienta; ya no repite el precio de catálogo.
 */
export function resumenCobroPago(_opciones, _precioCatalogo, precioCobroTotal) {
  const cobro = Number(precioCobroTotal || 0);
  return `<span class="opcion-pago-cobro-etq">Cobro: </span><b>${usd(cobro)} USD</b>`;
}

/** Línea breve de cobro según la modalidad elegida. */
export function resumenOpcionPago(opcion, precioCatalogo, precioCobroTotal) {
  return resumenCobroPago([opcion], precioCatalogo, precioCobroTotal);
}
