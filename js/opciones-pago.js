// Opciones de pago de una cita:
// - catalogo: se cobra el precio completo del catálogo (100 %).
// - empleada: solo se cobra la comisión configurada de la especialista.
// - casa: la cita queda en $0, sin ganancias para la empleada ni para la casa.
// El importe real y su distribución los confirma la API; aquí solo se
// anticipa el cobro para el resumen en vivo del formulario.

import { escapeHtml, usd } from "./util.js?v=57";

export const OPCION_CATALOGO = "catalogo";
export const OPCION_EMPLEADA = "empleada";
export const OPCION_CASA = "casa";

export const OPCIONES_PAGO = [
  {
    id: OPCION_CATALOGO,
    titulo: "Catálogo (100 %)",
    descripcion: "Se cobra el precio completo del servicio.",
  },
  {
    id: OPCION_EMPLEADA,
    titulo: "Solo empleada",
    descripcion:
      "Solo se cobra la comisión configurada de la especialista; la casa no factura ganancia.",
  },
  {
    id: OPCION_CASA,
    titulo: "Por la casa (0 %)",
    descripcion:
      "La cita se registra en $0: sin ganancia para la especialista ni para la casa.",
  },
];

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

/** HTML de las tres opciones de pago como tarjetas seleccionables. */
export function selectorOpcionPago(opcion = OPCION_CATALOGO) {
  const actual = normalizarOpcionPago(opcion);
  return `
    <div class="opciones-pago" role="radiogroup" aria-label="Opción de pago">
      ${OPCIONES_PAGO.map((o) => {
        const activa = actual === o.id;
        return `
          <button type="button" class="sel-card opcion-pago ${activa ? "activo" : ""}"
                  data-opcion-pago="${o.id}" role="radio" aria-checked="${activa}">
            <span class="opcion-pago-cab">
              <span class="sel-titulo">${activa ? "✓ " : ""}${escapeHtml(o.titulo)}</span>
              ${activa ? `<span class="opcion-pago-marca">Elegida</span>` : ""}
            </span>
            <span class="sel-meta">${escapeHtml(o.descripcion)}</span>
          </button>`;
      }).join("")}
    </div>`;
}

/** Conecta las tarjetas de opción de pago dentro de `raiz`. */
export function conectarSelectorOpcionPago(raiz, alCambiar) {
  if (!raiz) return;
  raiz.querySelectorAll("[data-opcion-pago]").forEach((boton) => {
    boton.onclick = () => {
      const nueva = normalizarOpcionPago(boton.dataset.opcionPago);
      const actual = normalizarOpcionPago(
        raiz.querySelector("[data-opcion-pago].activo")?.dataset.opcionPago
      );
      if (nueva === actual) return;
      alCambiar(nueva);
    };
  });
}

/** Resumen en vivo del cobro según la modalidad elegida. */
export function resumenOpcionPago(opcion, precioCatalogo, precioCobroTotal) {
  const id = normalizarOpcionPago(opcion);
  const catalogo = Number(precioCatalogo || 0);
  const cobro = Number(precioCobroTotal || 0);
  if (id === OPCION_EMPLEADA) {
    return `Solo se cobra la comisión de la especialista: <b>${usd(cobro)} USD</b> de ${usd(catalogo)} USD de catálogo.`;
  }
  if (id === OPCION_CASA) {
    return `Cita por la casa: <b>${usd(0)} USD</b> (catálogo ${usd(catalogo)} USD). Sin ganancias para la especialista ni para la casa.`;
  }
  return `Se cobra el catálogo completo: <b>${usd(cobro)} USD</b>.`;
}

/** Aviso común sobre el inventario, que no depende de la modalidad de pago. */
export const NOTA_INVENTARIO_OPCION_PAGO =
  "Los productos usados en la cita se rebajan del inventario al completarla o archivarla, sea cual sea la opción.";
