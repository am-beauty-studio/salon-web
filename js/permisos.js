// Permisos efectivos de la sesión actual.
//
// El superadministrador decide, desde #/permisos, qué puede ver y modificar
// cada rol (admin y usuario). Esta copia se consulta a /permisos/mios al
// entrar y al recargar; no se guarda en el token, así que un cambio de
// permisos se nota al volver a la pestaña o al recargar la página.
//
// Niveles: 0 = sin acceso · 1 = solo lectura · 2 = lectura y escritura.

import { get } from "./api.js?v=49";
import { esSuperadmin, token, usuario } from "./auth.js?v=52";

export const NINGUNO = 0;
export const LECTURA = 1;
export const ESCRITURA = 2;

// Valores equivalentes a los que siembra la API la primera vez. Se usan solo
// si /permisos/mios no responde (API antigua o sin conexión) para no dejar la
// aplicación sin menús.
const POR_DEFECTO = {
  superadmin: null,
  admin: {
    agenda: { ver: 2, nueva: 2, editar: 2, archivar: 2 },
    clientes: { ver: 2, editar: 2 },
    servicios: { ver: 2, editar: 2 },
    productos: { ver: 2, editar: 2 },
    empleadas: { ver: 2, editar: 2 },
    ganancias: { ver: 2 },
    estadisticas: { ver: 2 },
    cierre: { ver: 2 },
    panel: { resumen: 2, reinversion: 2, moneda: 2, citas: 2, tarjetas: 2, accesos: 0, peligro: 0 },
    personal: { ver: 2, operar: 2, tipos: 2, solicitudes: 2 },
    notificaciones: {
      ver: 2, gestionar: 2, cita_nueva: 2, cita_cambio: 2, cita_cancelacion: 2,
      cita_archivada: 2, cita_adicional: 2, cita_pendiente: 2,
      tarjeta_solicitud: 2, tarjeta_sello: 2, tarjeta_completa: 2, stock_bajo: 2,
    },
  },
  usuario: {
    agenda: { ver: 1, nueva: 0, editar: 0, archivar: 0 },
    clientes: { ver: 1, editar: 0 },
    servicios: { ver: 0, editar: 0 },
    productos: { ver: 0, editar: 0 },
    empleadas: { ver: 0, editar: 0 },
    ganancias: { ver: 0 },
    estadisticas: { ver: 0 },
    cierre: { ver: 0 },
    panel: { resumen: 0, reinversion: 0, moneda: 0, citas: 0, tarjetas: 0, accesos: 0, peligro: 0 },
    personal: { ver: 0, operar: 0, tipos: 0, solicitudes: 0 },
    notificaciones: {
      ver: 1, gestionar: 0, cita_nueva: 2, cita_cambio: 2, cita_cancelacion: 2,
      cita_archivada: 2, cita_adicional: 2, cita_pendiente: 0,
      tarjeta_solicitud: 0, tarjeta_sello: 0, tarjeta_completa: 0, stock_bajo: 0,
    },
  },
};

// Orden en que se busca la primera sección permitida al entrar sin agenda.
const ORDEN_INICIO = [
  ["agenda", "#/agenda"],
  ["clientes", "#/clientes"],
  ["notificaciones", "#/notificaciones"],
  ["servicios", "#/servicios"],
  ["productos", "#/inventario"],
  ["empleadas", "#/empleadas"],
  ["ganancias", "#/ganancias"],
  ["estadisticas", "#/estadisticas"],
  ["cierre", "#/cierre"],
  ["panel", "#/panel"],
  ["personal", "#/personal"],
];

let cache = null;
let tokenCache = null;
let enCurso = null;

function datos() {
  const actual = token();
  if (cache && tokenCache === actual) return cache;
  return POR_DEFECTO[usuario?.rol] || {};
}

/** Descarga (o reutiliza) los permisos de la sesión actual. */
export async function cargarPermisos() {
  const actual = token();
  if (!actual) {
    cache = null;
    tokenCache = null;
    return {};
  }
  if (cache && tokenCache === actual) return cache;
  if (enCurso) return enCurso;

  enCurso = (async () => {
    try {
      const respuesta = await get("/permisos/mios");
      cache = respuesta?.secciones || null;
      tokenCache = actual;
      return cache || {};
    } catch {
      // API antigua o caída: se conservan los valores por rol de siempre.
      cache = POR_DEFECTO[usuario?.rol] || {};
      tokenCache = actual;
      return cache;
    } finally {
      enCurso = null;
    }
  })();
  return enCurso;
}

/** Nivel de la cuenta en una sección/subsección (0, 1 o 2). */
export function nivel(seccion, subseccion) {
  if (esSuperadmin()) return ESCRITURA;
  const valor = datos()?.[seccion]?.[subseccion];
  const n = Number(valor);
  return Number.isFinite(n) ? n : NINGUNO;
}

/** True si la cuenta puede consultar esa sección/subsección. */
export function puedeVer(seccion, subseccion) {
  return nivel(seccion, subseccion) >= LECTURA;
}

/** True si la cuenta puede crear, editar o eliminar en esa subsección. */
export function puedeEditar(seccion, subseccion) {
  return nivel(seccion, subseccion) >= ESCRITURA;
}

/** True si al menos una subsección de la sección es visible. */
export function verSeccion(seccion) {
  if (esSuperadmin()) return true;
  const valores = datos()?.[seccion];
  if (!valores) return false;
  return Object.values(valores).some((valor) => Number(valor) >= LECTURA);
}

/** Primera pantalla permitida, o null si la cuenta no tiene ninguna. */
export function primeraRuta() {
  for (const [seccion, ruta] of ORDEN_INICIO) {
    // Tarjetas de sellos necesita «ver tarjetas» para cargar la pantalla; el
    // panel, en cambio, se arma con la subsección que tenga la cuenta.
    const visible = seccion === "personal"
      ? puedeVer("personal", "ver")
      : verSeccion(seccion);
    if (visible) return ruta;
  }
  return null;
}

/**
 * Deja un formulario ya pintado en modo solo lectura.
 *
 * Se usa en las vistas de edición cuando la cuenta puede ver la sección pero
 * no modificarla: los campos quedan deshabilitados y los botones de guardar o
 * eliminar se ocultan, sin tocar la estructura de cada formulario.
 */
export function marcarSoloLectura(raiz, texto = "Tu cuenta puede consultar esta sección, pero no modificarla.") {
  if (!raiz) return;
  raiz.classList.add("solo-lectura");
  raiz.querySelectorAll("input, select, textarea").forEach((campo) => {
    campo.disabled = true;
  });
  raiz.querySelectorAll(
    "#btn-guardar, #btn-eliminar, " +
    ".form-acciones .btn-dorado, .form-acciones .btn-verde, " +
    ".form-acciones .btn-rojo, .form-acciones .btn-rojo-contorno, " +
    ".fila-btns .btn-dorado, .fila-btns .btn-rojo-contorno, " +
    ".zona-peligro, form [type='submit'], form .btn-dorado"
  ).forEach((boton) => {
    boton.classList.add("oculto");
  });
  const aviso = document.createElement("p");
  aviso.className = "nota-solo-lectura";
  aviso.textContent = texto;
  raiz.prepend(aviso);
}
