// Opciones de pago de una cita:
// - catalogo: se cobra el precio completo del catálogo (100 %).
// - empleada: solo se cobra la comisión configurada de la especialista.
// - casa: la cita queda en $0, sin ganancias para la empleada ni para la casa.
// El importe real y su distribución los confirma la API; aquí solo se
// anticipa el cobro para el resumen en vivo del formulario.

import { escapeHtml, usd } from "./util.js?v=57";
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

/** Texto breve para tarjetas, fichas y detalle: "Pago: Solo empleada · catálogo $15.00 USD". */
export function textoPagoCita(cita, { incluirCatalogo = true } = {}) {
  const opcion = normalizarOpcionPago(cita?.opcion_pago);
  const base = `Pago: ${etiquetaOpcionPago(opcion)}`;
  const catalogo = Number(cita?.precio_catalogo || 0);
  if (incluirCatalogo && opcion !== OPCION_CATALOGO && catalogo > 0) {
    return `${base} · catálogo ${usd(catalogo)} USD`;
  }
  return base;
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

/** Línea breve de cobro según la modalidad elegida. */
export function resumenOpcionPago(opcion, precioCatalogo, precioCobroTotal) {
  const id = normalizarOpcionPago(opcion);
  const catalogo = Number(precioCatalogo || 0);
  const cobro = Number(precioCobroTotal || 0);
  const prefijo = `<span class="opcion-pago-cobro-etq">Cobro: </span>`;
  const total = `${prefijo}<b>${usd(cobro)} USD</b>`;
  if (id !== OPCION_CATALOGO && catalogo > 0) {
    return `${total} <span class="opcion-pago-catalogo">· catálogo ${usd(catalogo)}</span>`;
  }
  return total;
}
