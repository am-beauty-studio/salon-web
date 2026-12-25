// Administración de tarjetas de sellos: busca clientas existentes y registra
// activaciones, sellos, canjes y anulaciones sin crear fichas de clientas.

import { del, get, patch, post } from "../api.js?v=49";
import { apiUrl } from "../config.js?v=50";
import { $, aviso, confirmar, escapeHtml, normalizarClave } from "../util.js?v=57";
import { icono } from "../iconos.js?v=67";
import {
  CAPAS_SELLO, htmlConfeti, htmlDecoracion, htmlMedallones, iconosServicio,
} from "../tarjeta-visual.js?v=1";
import { puedeEditar } from "../permisos.js?v=3";
import {
  compartirImagen, crearImagenTarjeta, descargarImagen, enviarNotificacionWhatsApp, liberarImagen,
} from "../tarjeta-imagen.js?v=9";

const CATEGORIAS_POR_TIPO = {
  manicura: new Set(["manicura", "manicura spa"]),
  pedicura: new Set(["pedicura", "pedicura spa", "full pedicura"]),
  "cejas-pestanas": new Set(["cejas", "pestanas"]),
  "full-service": new Set(["full service"]),
  "manicura-spa": new Set(["manicura spa"]),
  "pedicura-spa": new Set(["pedicura spa", "full pedicura"]),
};

const ESTADOS = {
  activa: "Activa",
  completa: "Completa",
  canjeada: "Canjeada",
};

const e = escapeHtml;

// Iconos propios de esta vista, con el mismo trazo que js/iconos.js.
function icoQr(t = 16) {
  return `<svg class="ico" width="${t}" height="${t}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1.4"/><rect x="14" y="3" width="7" height="7" rx="1.4"/><rect x="3" y="14" width="7" height="7" rx="1.4"/><path d="M14 14h3v3h-3zM20 14v.01M20 17v.01M14 20v.01M17 20h4"/></svg>`;
}

function icoAmpliar(t = 16) {
  return `<svg class="ico" width="${t}" height="${t}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M16 3h3a2 2 0 0 1 2 2v3"/><path d="M21 16v3a2 2 0 0 1-2 2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/></svg>`;
}

/** Iniciales para el avatar de una solicitud (máximo dos letras). */
function iniciales(nombre) {
  const partes = String(nombre || "").trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return "?";
  return partes.slice(0, 2).map((parte) => parte[0]).join("").toUpperCase();
}

function fechaHora(iso) {
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) return String(iso || "—");
  return fecha.toLocaleString("es-ES", {
    day: "2-digit", month: "2-digit", year: "numeric",
    hour: "2-digit", minute: "2-digit",
  });
}

function enlaceSeguro(valor, soloWhatsapp = false) {
  if (!valor) return "";
  try {
    const url = new URL(valor);
    const protocoloValido = soloWhatsapp
      ? url.protocol === "https:"
      : url.protocol === "https:" || url.protocol === "http:";
    const hostValido = !soloWhatsapp || ["wa.me", "api.whatsapp.com"].includes(url.hostname);
    return protocoloValido && hostValido ? url.href : "";
  } catch {
    return "";
  }
}

/** Enlace público sin el código personal, para imprimirlo en la foto. */
function urlPublica(enlace) {
  try {
    const url = new URL(enlace);
    return `${url.host}${url.pathname}`;
  } catch {
    return "tarjeta.html";
  }
}

function citasElegibles(tarjeta, citas) {
  const categorias = CATEGORIAS_POR_TIPO[tarjeta.slug] || new Set();
  return citas.filter((cita) =>
    !cita.ya_sellada && categorias.has(normalizarClave(cita.categoria))
  );
}

export async function render(raiz, params, query) {
  const tipos = await get("/tarjetas/tipos");
  // Acciones sobre las tarjetas según la matriz de permisos.
  const puedeOperar = puedeEditar("personal", "operar");
  const puedeSolicitudes = puedeEditar("personal", "solicitudes");
  let datos = null;
  let telefono = "";
  // Cuando se llega desde un aviso de sello automático se busca por cita.
  let citaActual = null;
  let ocupado = false;
  let avisoSello = null;
  // El UUID sobrevive a un fallo y solo se reutiliza si cita y motivo no cambian.
  const operaciones = new Map();
  let solicitudes = [];
  let avisoActivacion = null;
  // Fotos de las tarjetas completadas, generadas al pintar para poder compartirlas.
  let imagenesCompletadas = new Map();
  // Tras una búsqueda, la vista salta a la tarjeta activa o a "Activar una tarjeta".
  let destinoAlCargar = false;

  raiz.innerHTML = `
    <div class="vista-cab">
      <span class="vista-ico">${icono.tarjeta(22)}</span>
      <div class="vista-cab-texto">
        <h1 class="vista-titulo">Tarjetas de sellos</h1>
        <p class="vista-sub">Busca una clienta ya registrada para gestionar sus sellos y premios.</p>
      </div>
    </div>
    <section class="sellos-filtros" aria-labelledby="sellos-filtros-titulo">
      <div class="sellos-panel-cab">
        <span class="sellos-panel-ico">${icono.lupa(20)}</span>
        <div class="sellos-filtros-titulo">
          <span class="sellos-eyebrow">Tarjetas de sellos</span>
          <h2 id="sellos-filtros-titulo">Buscar clienta</h2>
          <p>Por nombre o por teléfono. Abriremos su tarjeta activa o, si no tiene, la opción de activarla.</p>
        </div>
      </div>
      <div class="sellos-filtros-campos">
        <div class="sellos-nombre">
          <label class="etiqueta" for="sellos-nombre">Nombre</label>
          <div class="campo-ico">
            ${icono.lupa()}
            <input class="input" id="sellos-nombre" type="search" autocomplete="off"
                   placeholder="Nombre de la clienta" aria-label="Buscar clienta por nombre" />
          </div>
          <div class="sellos-sugerencias" id="sellos-sugerencias"
               role="listbox" aria-label="Clientas encontradas" hidden></div>
        </div>
        <form class="sellos-buscador" id="sellos-form-buscar">
          <label class="etiqueta" for="sellos-telefono">Teléfono</label>
          <div class="sellos-buscador-linea">
            <div class="campo-ico">
              ${icono.telefono()}
              <input class="input" id="sellos-telefono" type="tel" autocomplete="tel"
                     placeholder="Teléfono de la clienta" aria-label="Teléfono de la clienta" required />
            </div>
            <button class="btn btn-dorado" id="sellos-buscar" type="submit">${icono.lupa(15)} Buscar</button>
          </div>
        </form>
      </div>
      <div class="sellos-alerta-zona" id="sellos-error" role="alert"></div>
      <p class="sellos-filtros-pie">${icono.usuario(13)} Elige una sugerencia del nombre para abrir la tarjeta al instante.</p>
    </section>

    <div id="sellos-aviso-sello"></div>

    <div id="sellos-contenido">
      <div class="sellos-vacio">
        <span class="sellos-vacio-ico">${icono.lupa(20)}</span>
        <p>Busca una clienta para empezar</p>
        <span class="sellos-vacio-texto">Escribe su nombre o teléfono y abriremos su tarjeta.</span>
        <div class="sellos-vacio-pistas">
          <span>${icono.usuario(13)} Por nombre</span>
          <span>${icono.telefono(13)} Por teléfono</span>
        </div>
      </div>
    </div>

    <div class="sellos-herramientas">
      <section class="sellos-panel" aria-labelledby="sellos-estudio-titulo">
        <div class="sellos-panel-cab">
          <span class="sellos-panel-ico">${icoQr(20)}</span>
          <div>
            <span class="sellos-eyebrow">Para compartir</span>
            <h2 id="sellos-estudio-titulo">QR del estudio</h2>
            <p>Las clientas lo escanean para solicitar su tarjeta.</p>
          </div>
        </div>
        <div class="sellos-estudio-cuerpo">
          <button class="sellos-qr-marco" type="button" id="sellos-qr-ampliar"
                  aria-label="Ampliar el QR del estudio" title="Ampliar el QR">
            <img id="sellos-qr-estudio" src="" width="150" height="150"
                 alt="QR para solicitar tarjetas de sellos" loading="lazy" />
            <span class="sellos-qr-lupa">${icoAmpliar(12)} Ampliar</span>
          </button>
          <ol class="sellos-pasos">
            <li><span>1</span>La clienta escanea el QR.</li>
            <li><span>2</span>Elige su tarjeta y deja nombre y teléfono.</li>
            <li><span>3</span>Tú apruebas la solicitud aquí al lado.</li>
          </ol>
        </div>
        <a class="btn btn-contorno btn-mini sellos-enlace-estudio" id="sellos-enlace-estudio" href="#"
           target="_blank" rel="noopener noreferrer">${icono.ojo(14)} Abrir formulario</a>
      </section>

      <section class="sellos-panel" id="sellos-pendientes" tabindex="-1"
               aria-labelledby="sellos-pendientes-titulo">
        <div class="sellos-panel-cab">
          <span class="sellos-panel-ico">${icono.campana(20)}</span>
          <div>
            <span class="sellos-eyebrow">Bandeja de entrada</span>
            <h2 id="sellos-pendientes-titulo">Solicitudes pendientes <span class="sellos-contador" id="sellos-solicitudes-total"></span></h2>
            <p>Aprueba o rechaza lo que llega desde el QR.</p>
          </div>
        </div>
        <div id="sellos-solicitudes"><div class="vacio">Cargando solicitudes…</div></div>
      </section>
    </div>

    <div class="sellos-modal" id="sellos-qr-modal" hidden role="dialog" aria-modal="true"
         aria-labelledby="sellos-qr-modal-titulo">
      <button class="sellos-modal-fondo" type="button" data-cerrar-qr aria-label="Cerrar el QR ampliado"></button>
      <div class="sellos-modal-caja">
        <div class="sellos-modal-deco" aria-hidden="true">
          <span class="sellos-modal-flor sellos-modal-flor-1"></span>
          <span class="sellos-modal-flor sellos-modal-flor-2"></span>
          <span class="sellos-modal-chispa sellos-modal-chispa-1"></span>
          <span class="sellos-modal-chispa sellos-modal-chispa-2"></span>
          <span class="sellos-modal-petalo sellos-modal-petalo-1"></span>
          <span class="sellos-modal-petalo sellos-modal-petalo-2"></span>
        </div>
        <div class="sellos-modal-cab">
          <span class="sellos-modal-ico" aria-hidden="true">${icoQr(21)}</span>
          <div class="sellos-modal-titulo">
            <span class="sellos-modal-eyebrow">Tarjetas de sellos</span>
            <h2 id="sellos-qr-modal-titulo">QR del estudio</h2>
          </div>
          <button class="sellos-modal-x" type="button" data-cerrar-qr aria-label="Cerrar">${icono.equis(18)}</button>
        </div>
        <span class="sellos-modal-filigrana" aria-hidden="true"></span>
        <div class="sellos-qr-lienzo">
          <span class="sellos-qr-esquina sellos-qr-esquina-1" aria-hidden="true"></span>
          <span class="sellos-qr-esquina sellos-qr-esquina-2" aria-hidden="true"></span>
          <span class="sellos-qr-esquina sellos-qr-esquina-3" aria-hidden="true"></span>
          <span class="sellos-qr-esquina sellos-qr-esquina-4" aria-hidden="true"></span>
          <img id="sellos-qr-grande" alt="QR ampliado para solicitar tarjetas de sellos" />
        </div>
        <p class="sellos-modal-nota">${icono.camara(15)} Acerca la cámara del teléfono al código.</p>
        <p class="sellos-modal-texto">Muéstralo o compártelo: la clienta escanea, elige su tarjeta y tú apruebas la solicitud.</p>
        <a class="btn btn-contorno sellos-modal-enlace" id="sellos-enlace-grande" href="#" target="_blank"
           rel="noopener noreferrer">${icono.ojo(15)} Abrir formulario</a>
        <span class="sellos-modal-filigrana sellos-modal-filigrana-pie" aria-hidden="true"></span>
      </div>
    </div>`;

  function actualizarBotones() {
    raiz.querySelectorAll("button").forEach((boton) => {
      boton.disabled = ocupado || boton.dataset.deshabilitado === "true";
    });
    raiz.setAttribute("aria-busy", String(ocupado));
  }

  function marcarCampoTelefono(invalido) {
    const campo = $("#sellos-telefono", raiz);
    if (!campo) return;
    if (invalido) campo.setAttribute("aria-invalid", "true");
    else campo.removeAttribute("aria-invalid");
    campo.closest(".campo-ico")?.classList.toggle("campo-error", Boolean(invalido));
  }

  function limpiarError() {
    $("#sellos-error", raiz).innerHTML = "";
    marcarCampoTelefono(false);
  }

  // Traduce el error de la API o de la validación local en un aviso con
  // título, explicación, sugerencia y, si aplica, una acción útil.
  function describirError(error) {
    const mensaje = String(error?.message || "No se pudo completar la operación.").trim();
    const estado = Number(error?.status) || 0;
    const clave = normalizarClave(mensaje);

    if (clave.includes("no hay una clienta con ese telefono")) {
      return {
        tono: "error",
        titulo: "Clienta no encontrada",
        texto: "No hay una clienta con ese teléfono en el sistema.",
        pista: "Revisa el número o búscala por su nombre.",
        accion: { etiqueta: "Buscar por nombre", tipo: "nombre" },
        campoTelefono: true,
      };
    }
    if (clave.includes("no tiene telefono registrado")) {
      return {
        tono: "aviso",
        titulo: "Clienta sin teléfono",
        texto: "Esa clienta no tiene un teléfono guardado en su ficha.",
        pista: "Añádelo en su ficha para buscarla por teléfono.",
      };
    }
    if (clave.includes("escribe el telefono")) {
      return {
        tono: "aviso",
        titulo: "Falta el teléfono",
        texto: "Escribe el teléfono de la clienta para buscarla.",
        pista: "También puedes buscarla por su nombre.",
        accion: { etiqueta: "Buscar por nombre", tipo: "nombre" },
        campoTelefono: true,
      };
    }
    if (clave.includes("formato de cuba") || clave.includes("telefono debe")) {
      return {
        tono: "error",
        titulo: "Teléfono no válido",
        texto: mensaje,
        pista: "Puedes escribirlo sin +53; solo los 8 dígitos.",
        campoTelefono: true,
      };
    }
    if (clave === "cita no encontrada") {
      return {
        tono: "aviso",
        titulo: "Cita no encontrada",
        texto: "La cita ya no está disponible.",
        pista: "Ábrela de nuevo desde Agenda o Notificaciones.",
      };
    }
    if (clave.includes("cita no tiene una clienta registrada")) {
      return {
        tono: "aviso",
        titulo: "Cita sin clienta",
        texto: "Esta cita no tiene una clienta registrada.",
        pista: "Asígnala en la cita para abrir su tarjeta.",
      };
    }
    if (estado === 0 || clave.includes("no se pudo conectar")) {
      return {
        tono: "error",
        titulo: "Sin conexión",
        texto: "No se pudo conectar con el servidor.",
        pista: "Revisa tu conexión e inténtalo de nuevo.",
      };
    }
    if (estado === 401) {
      return { tono: "error", titulo: "Sesión expirada", texto: mensaje };
    }
    if (estado === 403) {
      return { tono: "error", titulo: "Sin permiso", texto: mensaje };
    }
    if (estado === 404) {
      return { tono: "error", titulo: "No encontrado", texto: mensaje };
    }
    if (estado === 409) {
      return { tono: "aviso", titulo: "No se puede completar", texto: mensaje };
    }
    if (estado === 422 || /^(indica|escribe|elige)\b/i.test(mensaje)) {
      return { tono: "aviso", titulo: "Revisa los datos", texto: mensaje };
    }
    return { tono: "error", titulo: "No se pudo completar", texto: mensaje };
  }

  function mostrarError(error) {
    const datos = describirError(error);
    const zona = $("#sellos-error", raiz);
    marcarCampoTelefono(Boolean(datos.campoTelefono));
    zona.innerHTML = `
      <div class="sellos-alerta sellos-alerta-${datos.tono}">
        <span class="sellos-alerta-ico" aria-hidden="true">${icono.alerta(18)}</span>
        <div class="sellos-alerta-cuerpo">
          <strong class="sellos-alerta-titulo">${e(datos.titulo)}</strong>
          <p class="sellos-alerta-texto">${e(datos.texto)}</p>
          ${datos.pista ? `<p class="sellos-alerta-pista">${e(datos.pista)}</p>` : ""}
          ${datos.accion ? `<button class="sellos-alerta-accion" type="button" data-alerta-accion="${e(datos.accion.tipo)}">${icono.lupa(13)} ${e(datos.accion.etiqueta)}</button>` : ""}
        </div>
        <button class="sellos-alerta-cerrar" type="button" data-alerta-cerrar aria-label="Cerrar aviso">${icono.equis(15)}</button>
      </div>`;
    zona.querySelector("[data-alerta-cerrar]")?.addEventListener("click", limpiarError);
    zona.querySelector('[data-alerta-accion="nombre"]')?.addEventListener("click", () => {
      limpiarError();
      const entrada = $("#sellos-nombre", raiz);
      entrada?.scrollIntoView({ block: "nearest" });
      entrada?.focus();
    });
  }

  async function ejecutar(accion, alFallar = null) {
    if (ocupado) return;
    ocupado = true;
    limpiarError();
    actualizarBotones();
    try {
      await accion();
    } catch (error) {
      if (alFallar) alFallar(error);
      mostrarError(error);
    } finally {
      ocupado = false;
      actualizarBotones();
    }
  }

  function pintarAvisoSello() {
    const zona = $("#sellos-aviso-sello", raiz);
    if (!avisoSello) {
      zona.innerHTML = "";
      return;
    }
    const whatsapp = enlaceSeguro(avisoSello.whatsapp, true);
    zona.innerHTML = `
      <div class="sellos-aviso ${avisoSello.completa ? "sellos-aviso-premio" : ""}">
        <strong>${avisoSello.completa ? "¡Tarjeta completa!" : "Sello registrado"}</strong>
        ${whatsapp
          ? `<a class="btn btn-verde btn-mini" href="${e(whatsapp)}" target="_blank" rel="noopener noreferrer">Avisar sello/premio por WhatsApp</a>`
          : `<span>No hay un número de WhatsApp disponible.</span>`}
      </div>`;
  }

  async function recargar() {
    const url = citaActual
      ? `/tarjetas/staff/buscar?cita_id=${encodeURIComponent(citaActual)}`
      : `/tarjetas/staff/buscar?telefono=${encodeURIComponent(telefono)}`;
    datos = await get(url);
    pintar();
  }

  // Lleva la vista a la tarjeta activa de la clienta o, si no tiene, a activar una.
  function irAlDestino() {
    if (!destinoAlCargar) return;
    destinoAlCargar = false;
    const contenido = $("#sellos-contenido", raiz);
    const tarjetas = Array.isArray(datos?.tarjetas) ? datos.tarjetas : [];
    const activa = tarjetas.find((tarjeta) => tarjeta.estado !== "canjeada");
    const destino = activa
      ? contenido.querySelector(`.tj-adm[data-tj="${Number(activa.id)}"]`)
      : $("#sellos-activar", raiz);
    if (!destino) return;
    const reducido = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    destino.classList.add("sellos-destino");
    destino.setAttribute("tabindex", "-1");
    destino.scrollIntoView({ behavior: reducido ? "auto" : "smooth", block: "start" });
    destino.focus({ preventScroll: true });
    window.setTimeout(() => destino.classList.remove("sellos-destino"), 2600);
  }

  // Llega desde un aviso de solicitud: baja directo a la bandeja de pendientes.
  function irASolicitudes() {
    const bandeja = $("#sellos-pendientes", raiz);
    if (!bandeja) return;
    const reducido = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    bandeja.classList.add("sellos-destino");
    bandeja.scrollIntoView({ behavior: reducido ? "auto" : "smooth", block: "start" });
    bandeja.focus({ preventScroll: true });
    window.setTimeout(() => bandeja.classList.remove("sellos-destino"), 2600);
  }

  async function cargarEstudio() {
    $("#sellos-qr-estudio", raiz).src = `${apiUrl()}/tarjetas/studio/qr`;
    $("#sellos-qr-grande", raiz).src = `${apiUrl()}/tarjetas/studio/qr`;
    try {
      const estudio = await get("/tarjetas/studio/enlace");
      const enlaceEstudio = enlaceSeguro(estudio.enlace);
      const boton = $("#sellos-enlace-estudio", raiz);
      const botonGrande = $("#sellos-enlace-grande", raiz);
      if (enlaceEstudio) {
        boton.href = enlaceEstudio;
        botonGrande.href = enlaceEstudio;
      } else {
        boton.hidden = true;
        botonGrande.hidden = true;
      }
    } catch {
      $("#sellos-enlace-estudio", raiz).hidden = true;
      $("#sellos-enlace-grande", raiz).hidden = true;
    }
  }

  function enlazarAvisoActivacion(zona) {
    const botonCompartir = zona.querySelector("[data-compartir-tarjeta]");
    if (botonCompartir) {
      botonCompartir.onclick = async () => {
        const imagen = avisoActivacion?.imagen;
        if (!imagen) return;
        botonCompartir.disabled = true;
        try {
          const resultado = await compartirImagen(
            imagen,
            avisoActivacion.mensaje || "",
            enlaceSeguro(avisoActivacion.whatsapp, true),
          );
          if (resultado === "descargada") {
            aviso("Descargamos la foto. Adjúntala en WhatsApp: el mensaje ya lleva el enlace.", "ok");
          } else if (resultado === "sin-whatsapp") {
            aviso("Foto descargada. Compártela con la clienta.", "ok");
          } else if (resultado === "whatsapp-bloqueado") {
            aviso("El bloqueador de ventanas impidió abrir WhatsApp. Por favor, permite pop-ups para este sitio o haz clic en el enlace de WhatsApp manualmente.", "warning");
          }
        } catch (error) {
          mostrarError(error);
        } finally {
          botonCompartir.disabled = false;
        }
      };
    }
    const botonDescargar = zona.querySelector("[data-descargar-tarjeta]");
    if (botonDescargar) {
      botonDescargar.onclick = () => {
        if (avisoActivacion?.imagen) descargarImagen(avisoActivacion.imagen);
      };
    }
  }

  function pintarSolicitudes() {
    const zona = $("#sellos-solicitudes", raiz);
    $("#sellos-solicitudes-total", raiz).textContent = solicitudes.length
      ? String(solicitudes.length) : "";
    const whatsapp = avisoActivacion ? enlaceSeguro(avisoActivacion.whatsapp, true) : "";
    const enlace = avisoActivacion ? enlaceSeguro(avisoActivacion.enlace) : "";
    const imagen = avisoActivacion?.imagen?.url || "";
    const avisoHtml = avisoActivacion ? `
      <div class="sellos-aviso sellos-aviso-premio sellos-aviso-tarjeta">
        <div class="sellos-aviso-cab">
          <div class="sellos-aviso-texto">
            <strong>${icono.check(16)} Tarjeta activada para ${e(avisoActivacion.nombre)}</strong>
            <span>La foto de su tarjeta está lista para enviarla con el mensaje y el enlace.</span>
          </div>
          ${imagen ? `<img class="sellos-aviso-mini" src="${e(imagen)}" width="180" height="116"
                       alt="Vista previa de la tarjeta de ${e(avisoActivacion.nombre)}" />` : ""}
        </div>
        <div class="fila-btns sellos-aviso-acciones">
          ${imagen && whatsapp ? `<button class="btn btn-verde btn-mini sellos-aviso-ancho" type="button" data-compartir-tarjeta>${icono.telefono(14)} Enviar tarjeta por WhatsApp</button>` : ""}
          ${whatsapp ? `<a class="btn ${imagen ? "btn-contorno" : "btn-verde"} btn-mini" href="${e(whatsapp)}" target="_blank" rel="noopener noreferrer">Solo el enlace</a>` : ""}
          ${imagen ? `<button class="btn btn-contorno btn-mini" type="button" data-descargar-tarjeta>${icono.camara(14)} Descargar foto</button>` : ""}
          ${enlace ? `<a class="btn btn-contorno btn-mini sellos-aviso-ancho" href="${e(enlace)}" target="_blank" rel="noopener noreferrer">Abrir tarjeta</a>` : ""}
        </div>
        ${imagen ? `<span class="nota">Si el navegador no abre la hoja de compartir, se descargará la foto para adjuntarla en WhatsApp.</span>` : ""}
      </div>` : "";
    if (!solicitudes.length) {
      zona.innerHTML = `${avisoHtml}
        <div class="sellos-vacio">
          <span class="sellos-vacio-ico">${icono.check(20)}</span>
          <p>No hay solicitudes pendientes</p>
          <span class="sellos-vacio-texto">Cuando una clienta escanee el QR aparecerá aquí.</span>
        </div>`;
      enlazarAvisoActivacion(zona);
      return;
    }
    zona.innerHTML = `${avisoHtml}<div class="sellos-solicitudes-lista">${solicitudes.map((s) => {
      const id = Number(s.id);
      return `
        <article class="sellos-solicitud">
          <div class="sellos-solicitud-cab">
            <span class="sellos-avatar" aria-hidden="true">${e(iniciales(s.cliente_nombre))}</span>
            <div class="sellos-solicitud-info">
              <div class="sellos-solicitud-titulo">
                <strong>${e(s.cliente_nombre)}</strong>
                <span class="sellos-solicitud-tipo">${icono.tarjeta(13)}${e(s.tipo_nombre)}</span>
              </div>
              <span class="sellos-solicitud-meta">${icono.telefono(13)}${e(s.cliente_telefono || "Sin teléfono")}</span>
              <span class="sellos-solicitud-meta">${icono.reloj(13)}${e(fechaHora(s.creada_en))}</span>
            </div>
          </div>
          ${puedeSolicitudes ? `
          <div class="sellos-solicitud-acciones">
            <button class="btn btn-mini btn-dorado" type="button" data-aprobar="${id}">${icono.check(14)} Activar tarjeta</button>
            <div class="sellos-solicitud-rechazo">
              <input class="input" id="sellos-motivo-rechazo-${id}" maxlength="300"
                     aria-label="Motivo de rechazo" placeholder="Motivo de rechazo" />
              <button class="btn btn-mini btn-rojo-contorno" type="button" data-rechazar="${id}">${icono.equis(14)} Rechazar</button>
            </div>
          </div>` : ""}
        </article>`;
    }).join("")}</div>`;
    enlazarAvisoActivacion(zona);

    zona.querySelectorAll("[data-aprobar]").forEach((boton) => {
      boton.onclick = async () => {
        const id = Number(boton.dataset.aprobar);
        const solicitud = solicitudes.find((s) => Number(s.id) === id);
        if (!(await confirmar("Activar tarjeta",
          `Se activará la tarjeta ${solicitud?.tipo_nombre || ""} para ${solicitud?.cliente_nombre || "la clienta"}.`,
          "Sí, activar"))) return;
        ejecutar(async () => {
          const respuesta = await post(`/tarjetas/staff/solicitudes/${id}/activar`);
          const tarjeta = respuesta.tarjeta || {};
          const nombreClienta = respuesta.cliente_nombre
            || solicitud?.cliente_nombre || "la clienta";
          let imagen = null;
          try {
            imagen = await crearImagenTarjeta({
              cliente: nombreClienta,
              telefono: respuesta.cliente_telefono || solicitud?.cliente_telefono || "",
              nombre: tarjeta.nombre || solicitud?.tipo_nombre || "Tarjeta de sellos",
              slug: tarjeta.slug || solicitud?.tipo || "",
              meta: tarjeta.meta,
              premio: tarjeta.premio || "",
              icono: tarjeta.icono || "check",
              capa: tarjeta.capa || "",
              sellos: tarjeta.sellos || 0,
              urlPublica: urlPublica(respuesta.enlace || ""),
            });
          } catch {
            imagen = null;
          }
          liberarImagen(avisoActivacion?.imagen);
          avisoActivacion = {
            nombre: nombreClienta,
            whatsapp: respuesta.whatsapp,
            enlace: respuesta.enlace,
            mensaje: respuesta.mensaje || "",
            imagen,
          };
          await cargarSolicitudes();
          if (datos) await recargar();
          aviso(
            imagen
              ? "Tarjeta activada. La foto está lista para enviarla por WhatsApp."
              : "Tarjeta activada. Envía el acceso por WhatsApp.",
            "ok",
          );
        });
      };
    });

    zona.querySelectorAll("[data-rechazar]").forEach((boton) => {
      boton.onclick = async () => {
        const id = Number(boton.dataset.rechazar);
        const motivo = $(`#sellos-motivo-rechazo-${id}`, raiz).value.trim();
        if (motivo.length < 3) {
          mostrarError({ message: "Indica un motivo de al menos 3 caracteres para rechazar." });
          return;
        }
        if (!(await confirmar("Rechazar solicitud",
          "La solicitud quedará rechazada y no se activará ninguna tarjeta.",
          "Sí, rechazar"))) return;
        ejecutar(async () => {
          await post(`/tarjetas/staff/solicitudes/${id}/rechazar`, { motivo });
          avisoActivacion = null;
          await cargarSolicitudes();
          aviso("Solicitud rechazada", "ok");
        });
      };
    });
  }

  async function cargarSolicitudes() {
    try {
      solicitudes = await get("/tarjetas/staff/solicitudes?estado=pendiente");
    } catch (error) {
      solicitudes = [];
      $("#sellos-solicitudes", raiz).innerHTML =
        `<p class="error-txt">${e(error?.message || "No se pudieron cargar las solicitudes.")}</p>`;
      return;
    }
    pintarSolicitudes();
  }

  // Tarjeta visual: los sellos son botones; todo se edita en un panel encima de ella.
  function htmlTarjeta(tarjeta) {
    const id = Number(tarjeta.id);
    const meta = Math.max(0, Number(tarjeta.meta) || 0);
    const sellos = Math.max(0, Number(tarjeta.sellos) || 0);
    const clave = ["activa", "completa", "canjeada"].includes(tarjeta.estado) ? tarjeta.estado : "activa";
    const estado = ESTADOS[tarjeta.estado] || String(tarjeta.estado || "Sin estado");
    const detalles = Array.isArray(tarjeta.sellos_detalle) ? tarjeta.sellos_detalle : [];
    const activos = detalles.filter((sello) => !sello.anulado_en);
    const iconos = iconosServicio(tarjeta);
    const capa = CAPAS_SELLO.has(tarjeta.capa) ? tarjeta.capa : "";
    const pct = meta ? Math.min(100, Math.round((sellos / meta) * 100)) : 0;

    const sellosHtml = Array.from({ length: meta }, (_, i) => {
      if (i < sellos) {
        const sello = activos[i];
        const ultimo = i === sellos - 1 && clave === "activa";
        return `<button class="tj-sello tj-lleno${ultimo ? " tj-ultimo" : ""}" type="button" style="--i:${i}"
                  data-tj-sello="${i}" ${sello ? `data-sello-id="${Number(sello.id)}"` : ""}
                  aria-label="Sello ${i + 1}: ver detalle o anular">✓</button>`;
      }
      if (i === sellos && clave === "activa") {
        return puedeOperar
          ? `<button class="tj-sello tj-siguiente" type="button" data-tj-nuevo
                  aria-label="Añadir sello">${icono.mas(18)}</button>`
          : `<span class="tj-sello${capa ? ` tj-capa-${capa}` : ""}" aria-hidden="true"></span>`;
      }
      return `<span class="tj-sello${capa ? ` tj-capa-${capa}` : ""}" aria-hidden="true"></span>`;
    }).join("");

    // Sello de regalo: siempre tras el último sello. Solo actúa al completar la meta;
    // mientras tanto es decorativo (sin foco ni acción).
    const regaloHtml = clave === "completa" && puedeOperar
      ? `<button class="tj-sello tj-sello-regalo tj-regalo-listo" type="button" data-tj-canjear
                 aria-label="Canjear el premio" title="Canjear el premio"></button>`
      : `<span class="tj-sello tj-sello-regalo${clave === "canjeada" ? " tj-regalo-hecho" : ""}"
               aria-hidden="true"></span>`;

    const premioInterior = `
      <span class="tj-premio-icono" aria-hidden="true"></span>
      <span class="tj-premio-textos">
        <span class="tj-premio-etiqueta">${clave === "canjeada"
          ? "PREMIO CANJEADO"
          : tarjeta.premio_personalizado ? "PREMIO PERSONALIZADO" : "PREMIO"}</span>
        <strong class="tj-premio-nombre">${e(tarjeta.premio)}</strong>
      </span>
      ${clave === "canjeada" || !puedeOperar ? "" : `
        <button class="tj-premio-editar" type="button" data-tj-premio
                aria-label="Cambiar el premio de esta tarjeta" title="Cambiar premio">${icono.lapiz(14)}</button>`}`;
    const premioHtml = clave === "canjeada" && puedeOperar
      ? `<button class="tj-premio" type="button" data-tj-anular-canje>${premioInterior}<span class="tj-premio-accion">Anular canje</span></button>`
      : `<div class="tj-premio">${premioInterior}</div>`;

    const ayuda = clave === "activa"
      ? "Toca + para añadir un sello"
      : clave === "completa" ? "Toca el regalo para canjear" : "sellos";

    return `
      <article class="tj tj-adm tj-${clave}" data-tj="${id}">
        ${htmlDecoracion(iconos)}
        ${clave === "completa" ? htmlConfeti() : ""}
        <div class="tj-cab">
          <div class="tj-titulos">
            <p class="tj-etq">TARJETA DE SELLOS</p>
            <h3 class="tj-nombre">${e(tarjeta.nombre)}</h3>
            <p class="tj-sub">${e(sellos)} de ${e(meta)} sellos${!tarjeta.tipo_activo ? " · Tipo retirado" : ""}</p>
            <span class="tj-estado" style="margin-top:8px">${e(estado)}</span>
          </div>
          <div class="tj-cab-acciones">
            ${puedeOperar || detalles.length ? `<button class="tj-mas" type="button" data-tj-menu aria-label="Más opciones de la tarjeta">${icono.ajustes(16)}</button>` : ""}
            ${htmlMedallones(iconos)}
          </div>
        </div>
        <div class="tj-progreso"><strong>${e(sellos)}/${e(meta)}</strong><span>${ayuda}</span></div>
        <div class="tj-barra" aria-hidden="true"><i style="--pct:${pct}%"></i></div>
        <div class="tj-sellos" role="group" aria-label="${e(sellos)} de ${e(meta)} sellos">${sellosHtml}${regaloHtml}</div>
        ${premioHtml}
        <p class="tj-pie-fechas">Creada: ${e(fechaHora(tarjeta.creada_en))}${tarjeta.canjeada_en ? ` · Canjeada: ${e(fechaHora(tarjeta.canjeada_en))}` : ""}</p>
        <div class="tj-pop" hidden role="dialog" aria-label="Editar tarjeta"></div>
      </article>`;
  }

  // Edición sobre la tarjeta: un único panel flotante por tarjeta (sin formularios largos).
  function enlazarTarjetas(contenido, tarjetas) {
    const cerrarTodos = () => contenido.querySelectorAll(".tj-pop").forEach((panel) => {
      panel.hidden = true;
      panel.innerHTML = "";
      panel.closest(".tj")?.classList.remove("tj-editando");
    });

    contenido.querySelectorAll(".tj-adm").forEach((art) => {
      const tarjetaId = Number(art.dataset.tj);
      const tarjeta = tarjetas.find((item) => Number(item.id) === tarjetaId);
      if (!tarjeta) return;
      const pop = art.querySelector(".tj-pop");
      const detalles = Array.isArray(tarjeta.sellos_detalle) ? tarjeta.sellos_detalle : [];
      const q = (selector) => pop.querySelector(selector);

      const abrir = (titulo, cuerpo) => {
        cerrarTodos();
        pop.innerHTML = `
          <div class="tj-pop-cab"><strong>${titulo}</strong>
            <button class="tj-pop-x" type="button" data-tj-cerrar aria-label="Cerrar">${icono.equis(16)}</button>
          </div>${cuerpo}`;
        pop.hidden = false;
        art.classList.add("tj-editando");
        q("[data-tj-cerrar]").onclick = cerrarTodos;
        actualizarBotones();
        const primero = q("select, input:not([hidden]), textarea");
        if (primero) primero.focus({ preventScroll: true });
      };
      art.onkeydown = (evento) => { if (evento.key === "Escape") cerrarTodos(); };

      // Premio propio de esta tarjeta (por ejemplo, para una clienta VIP).
      const abrirPremio = () => {
        const personalizado = Boolean(tarjeta.premio_personalizado);
        abrir("Cambiar premio", `
          <p class="nota">Premio general del tipo: <strong>${e(tarjeta.premio_tipo || "")}</strong></p>
          <label class="etiqueta" for="tj-premio-${tarjetaId}">Premio para esta clienta</label>
          <input class="input" id="tj-premio-${tarjetaId}" maxlength="200"
                 value="${e(tarjeta.premio || "")}" placeholder="Ej.: Keratina de regalo" />
          <button class="btn btn-dorado" type="button" data-tj-guardar-premio>Guardar premio</button>
          ${personalizado ? `
            <button class="btn btn-contorno" type="button" data-tj-premio-general>Usar el premio general</button>` : ""}`);
        const entrada = q(`#tj-premio-${tarjetaId}`);
        const guardar = (valor) => ejecutar(async () => {
          await patch(`/tarjetas/${tarjetaId}/premio`, { premio: valor });
          await recargar();
          aviso(valor ? "Premio actualizado" : "Premio general restaurado", "ok");
        });
        q("[data-tj-guardar-premio]").onclick = () => {
          const valor = entrada.value.trim();
          if (valor.length < 3) {
            mostrarError({ message: "Escribe un premio de al menos 3 caracteres o usa el premio general." });
            return;
          }
          guardar(valor);
        };
        const general = q("[data-tj-premio-general]");
        if (general) general.onclick = () => guardar(null);
      };

      const botonPremio = art.querySelector("[data-tj-premio]");
      if (botonPremio) botonPremio.onclick = abrirPremio;

      // + Añadir sello (siguiente casilla)
      const botonNuevo = art.querySelector("[data-tj-nuevo]");
      if (botonNuevo) {
        botonNuevo.onclick = () => {
          const elegibles = citasElegibles(tarjeta, datos.citas || []);
          abrir("Añadir sello", `
            <label class="etiqueta" for="tj-cita-${tarjetaId}">Cita que se sella</label>
            <select class="input" id="tj-cita-${tarjetaId}">
              <option value="">Elige una cita elegible…</option>
              ${elegibles.map((cita) => `
                <option value="${e(cita.id)}">${e(fechaHora(cita.inicio))} · ${e(cita.servicio_nombre)} · ${e(cita.categoria)}</option>`).join("")}
              <option value="excepcional" ${elegibles.length ? "" : "selected"}>Sello excepcional, sin cita</option>
            </select>
            ${!elegibles.length ? `<p class="nota">No hay citas elegibles sin sellar para esta tarjeta.</p>` : ""}
            <input class="input" id="tj-motivo-${tarjetaId}" maxlength="300"
                   placeholder="Motivo del sello excepcional (obligatorio)" ${elegibles.length ? "hidden" : ""} />
            <button class="btn btn-dorado" type="button" data-tj-sellar>${icono.mas(15)}Añadir sello</button>`);
          const seleccionar = q("select");
          const motivoEntrada = q(`#tj-motivo-${tarjetaId}`);
          seleccionar.onchange = () => {
            motivoEntrada.hidden = seleccionar.value !== "excepcional";
            if (!motivoEntrada.hidden) motivoEntrada.focus({ preventScroll: true });
          };
          q("[data-tj-sellar]").onclick = () => {
            const seleccion = seleccionar.value;
            const motivo = motivoEntrada.value.trim();
            const citaId = seleccion && seleccion !== "excepcional" ? Number(seleccion) : null;
            if (!citaId && !(seleccion === "excepcional" && motivo)) {
              mostrarError({ message: "Elige una cita elegible o indica el motivo del sello excepcional." });
              return;
            }
            const motivoFinal = citaId ? null : motivo;
            const huella = JSON.stringify([citaId, motivoFinal]);
            let operacion = operaciones.get(tarjetaId);
            if (!operacion || operacion.huella !== huella) {
              operacion = { huella, uuid: crypto.randomUUID() };
              operaciones.set(tarjetaId, operacion);
            }
            ejecutar(async () => {
              const respuesta = await post(`/tarjetas/${tarjetaId}/sello`, {
                cita_id: citaId,
                operacion_id: operacion.uuid,
                motivo: motivoFinal,
              });
              avisoSello = { tarjetaId, completa: Boolean(respuesta.completa), whatsapp: respuesta.whatsapp };
              pintarAvisoSello();
              await recargar();
              operaciones.delete(tarjetaId);
              aviso(respuesta.completa ? "¡Tarjeta completa!" : "Sello añadido", "ok");
            });
          };
        };
      }

      // Tocar un sello conseguido: ver detalle y anularlo
      art.querySelectorAll("[data-tj-sello]").forEach((boton) => {
        boton.onclick = () => {
          const selloId = Number(boton.dataset.selloId) || 0;
          const numero = Number(boton.dataset.tjSello) + 1;
          const sello = detalles.find((item) => Number(item.id) === selloId);
          const puedeAnular = selloId && tarjeta.estado !== "canjeada" && puedeOperar;
          abrir(`Sello ${numero}`, `
            <div class="tj-pop-dato">
              <strong>${sello ? e(fechaHora(sello.fecha)) : "Sello conseguido"}</strong>
              <span>${sello?.cita_id ? `Cita #${e(sello.cita_id)}` : "Sello excepcional"}${sello?.motivo ? ` · ${e(sello.motivo)}` : ""}</span>
            </div>
            ${puedeAnular ? `
              <input class="input" id="tj-motivo-sello-${selloId}" maxlength="300"
                     placeholder="Motivo para anular este sello" aria-label="Motivo para anular el sello" />
              <button class="btn btn-rojo-contorno" type="button" data-tj-anular>Anular sello</button>`
              : `<p class="nota">${tarjeta.estado === "canjeada" ? "Para anular un sello, primero anula el canje del premio." : "Este sello no se puede anular."}</p>`}`);
          const anular = q("[data-tj-anular]");
          if (!anular) return;
          anular.onclick = async () => {
            const motivo = q(`#tj-motivo-sello-${selloId}`).value.trim();
            if (motivo.length < 3) {
              mostrarError({ message: "Indica un motivo de al menos 3 caracteres para anular el sello." });
              return;
            }
            if (!(await confirmar("Anular sello", "Se restará este sello del progreso de la tarjeta.", "Sí, anular sello"))) return;
            ejecutar(async () => {
              await post(`/tarjetas/${tarjetaId}/sellos/${selloId}/anular`, { motivo });
              avisoSello = null;
              pintarAvisoSello();
              await recargar();
              aviso("Sello anulado", "ok");
            });
          };
        };
      });

      // Premio: canjear (completa) o anular el canje (canjeada)
      const botonCanjear = art.querySelector("[data-tj-canjear]");
      if (botonCanjear) {
        botonCanjear.onclick = async () => {
          if (!(await confirmar("Canjear premio",
            `Se entregará el premio de ${tarjeta.nombre || "la tarjeta"}: ${tarjeta.premio || ""}.`, "Sí, canjear"))) return;
          ejecutar(async () => {
            await post(`/tarjetas/${tarjetaId}/canjear`);
            avisoSello = null;
            pintarAvisoSello();
            await recargar();
            aviso("Premio canjeado", "ok");
          });
        };
      }
      const botonAnularCanje = art.querySelector("[data-tj-anular-canje]");
      if (botonAnularCanje) {
        botonAnularCanje.onclick = () => {
          abrir("Anular canje", `
            <p class="nota">La tarjeta volverá a «Completa» y el premio quedará pendiente de canje.</p>
            <input class="input" id="tj-motivo-canje-${tarjetaId}" maxlength="300" placeholder="Motivo para anular el canje" />
            <button class="btn btn-suave-peligro" type="button" data-tj-confirmar-canje>Anular canje</button>`);
          q("[data-tj-confirmar-canje]").onclick = async () => {
            const motivo = q(`#tj-motivo-canje-${tarjetaId}`).value.trim();
            if (motivo.length < 3) {
              mostrarError({ message: "Indica un motivo de al menos 3 caracteres para anular el canje." });
              return;
            }
            if (!(await confirmar("Anular canje",
              "La tarjeta volverá al estado completa y el premio quedará pendiente de canje.", "Sí, anular canje"))) return;
            ejecutar(async () => {
              await post(`/tarjetas/${tarjetaId}/canje/anular`, { motivo });
              avisoSello = null;
              pintarAvisoSello();
              await recargar();
              aviso("Canje anulado", "ok");
            });
          };
        };
      }

      // ⋯ Opciones: historial y eliminar. En solo lectura el menú queda solo
      // con el historial, que es una consulta.
      const botonMenu = art.querySelector("[data-tj-menu]");
      if (botonMenu) botonMenu.onclick = () => {
        abrir("Opciones", `
          <div class="tj-pop-menu">
            ${!puedeOperar || tarjeta.estado === "canjeada" ? "" : `
              <button class="btn btn-contorno" type="button" data-tj-cambiar-premio>${icono.lapiz(15)}Cambiar premio</button>`}
            <button class="btn btn-contorno" type="button" data-tj-historial ${detalles.length ? "" : "disabled data-deshabilitado=\"true\""}>${icono.reloj(15)}Historial de sellos (${e(detalles.length)})</button>
            ${puedeOperar ? `
              <button class="btn btn-rojo-contorno" type="button" data-tj-eliminar>${icono.papelera(15)}Eliminar tarjeta</button>` : ""}
          </div>`);
        const cambiarPremio = q("[data-tj-cambiar-premio]");
        if (cambiarPremio) cambiarPremio.onclick = abrirPremio;
        const historial = q("[data-tj-historial]");
        if (historial) {
          historial.onclick = () => abrir("Historial de sellos", `
            <div class="tj-pop-lista">${detalles.map((sello) => `
              <div class="tj-pop-mov ${sello.anulado_en ? "anulado" : ""}">
                <strong>${e(fechaHora(sello.fecha))} · ${sello.cita_id ? `Cita #${e(sello.cita_id)}` : "Sello excepcional"}</strong>
                ${sello.motivo ? `<span>Motivo: ${e(sello.motivo)}</span>` : ""}
                ${sello.anulado_en ? `<span>Anulado: ${e(fechaHora(sello.anulado_en))}${sello.motivo_anulacion ? ` · ${e(sello.motivo_anulacion)}` : ""}</span>` : ""}
              </div>`).join("")}</div>`);
        }
        const eliminar = q("[data-tj-eliminar]");
        if (!eliminar) return;
        eliminar.onclick = async () => {
          const sellos = Math.max(0, Number(tarjeta.sellos) || 0);
          if (!(await confirmar("Eliminar tarjeta",
            `Se borrarán definitivamente «${tarjeta.nombre || "esta tarjeta"}» y sus ${sellos} sello(s), junto con su historial. Esta acción no se puede deshacer.`,
            "Sí, eliminar"))) return;
          ejecutar(async () => {
            await del(`/tarjetas/${tarjetaId}`);
            avisoSello = null;
            pintarAvisoSello();
            operaciones.delete(tarjetaId);
            await recargar();
            aviso("Tarjeta eliminada", "ok");
          });
        };
      };
    });
  }

  // Foto de una tarjeta completada: se genera una vez por tarjeta y se reutiliza.
  function liberarCompletadas() {
    imagenesCompletadas.forEach((promesa) => {
      promesa.then((imagen) => liberarImagen(imagen)).catch(() => {});
    });
    imagenesCompletadas = new Map();
  }

  function imagenCompletada(tarjeta) {
    const id = Number(tarjeta.id);
    if (!imagenesCompletadas.has(id)) {
      const clienta = datos?.cliente || {};
      const promesa = crearImagenTarjeta({
        cliente: clienta.nombre || "Clienta",
        telefono: clienta.telefono || "",
        nombre: tarjeta.nombre || "Tarjeta de sellos",
        slug: tarjeta.slug || "",
        meta: tarjeta.meta,
        premio: tarjeta.premio || "",
        icono: tarjeta.icono || "check",
        capa: tarjeta.capa || "",
        sellos: tarjeta.sellos || 0,
        urlPublica: urlPublica(datos?.enlace || ""),
      });
      imagenesCompletadas.set(id, promesa);
      promesa.catch(() => imagenesCompletadas.delete(id));
    }
    return imagenesCompletadas.get(id);
  }

  // Aviso bajo la tarjeta ya completada: premio listo y envío al WhatsApp.
  function htmlCompletada(tarjeta) {
    if (tarjeta.estado !== "completa") return "";
    const id = Number(tarjeta.id);
    const whatsapp = enlaceSeguro(datos?.whatsapp, true);
    return `
      <div class="sellos-aviso sellos-aviso-premio sellos-aviso-tarjeta sellos-completada" data-completada="${id}">
        <div class="sellos-aviso-texto">
          <strong>${icono.check(16)} ¡Tarjeta completa!</strong>
          <span>Abre el WhatsApp de la clienta con la foto de su tarjeta y el mensaje del premio.</span>
        </div>
        <div class="fila-btns sellos-aviso-acciones">
          ${whatsapp ? `<button class="btn btn-verde btn-mini sellos-aviso-ancho" type="button"
                                data-compartir-completada="${id}" disabled>${icono.telefono(14)} Enviar notificación por WhatsApp</button>` : ""}
          <button class="btn btn-contorno btn-mini" type="button"
                  data-descargar-completada="${id}" disabled>${icono.camara(14)} Descargar foto</button>
        </div>
      </div>`;
  }

  /** Mensaje de la notificación: el mismo tono que usa la API al completar. */
  function mensajeTarjetaCompleta(tarjeta) {
    const nombre = String(datos?.cliente?.nombre || "").trim().split(/\s+/)[0] || "Clienta";
    const premio = tarjeta.premio || "tu premio";
    const enlace = enlaceSeguro(datos?.enlace);
    const base = `¡Felicidades ${nombre}! 💖 Completaste tu tarjeta de ${tarjeta.nombre || "sellos"} `
      + `en AM Luxury Beauty Studio. Tu premio: ${premio}. `
      + "Muéstranos este mensaje en tu próxima cita.";
    return enlace ? `${base}\nTu tarjeta: ${enlace}` : base;
  }

  /** Usa el enlace de WhatsApp de la clienta y le cambia el texto. */
  function whatsappConMensaje(texto) {
    const base = enlaceSeguro(datos?.whatsapp, true);
    if (!base) return "";
    try {
      const url = new URL(base);
      url.searchParams.set("text", texto);
      return url.href;
    } catch {
      return "";
    }
  }

  function enlazarCompletadas(contenido, tarjetas) {
    contenido.querySelectorAll("[data-completada]").forEach((bloque) => {
      const id = Number(bloque.dataset.completada);
      const tarjeta = tarjetas.find((item) => Number(item.id) === id);
      if (!tarjeta) return;
      const botonCompartir = bloque.querySelector(`[data-compartir-completada="${id}"]`);
      const botonDescargar = bloque.querySelector(`[data-descargar-completada="${id}"]`);
      let imagenLista = null;
      imagenCompletada(tarjeta).then((imagen) => {
        imagenLista = imagen;
        if (botonCompartir) botonCompartir.disabled = false;
        if (botonDescargar) botonDescargar.disabled = false;
      }).catch(() => {});
      if (botonCompartir) {
        botonCompartir.onclick = async () => {
          if (!imagenLista) return;
          const mensaje = mensajeTarjetaCompleta(tarjeta);
          try {
            const resultado = await enviarNotificacionWhatsApp(
              imagenLista,
              mensaje,
              whatsappConMensaje(mensaje),
            );
            if (resultado === "descargada") {
              aviso("Abrimos el WhatsApp de la clienta con el mensaje. Adjunta la foto descargada y envíala.", "ok");
            } else if (resultado === "sin-whatsapp") {
              aviso("No pudimos abrir WhatsApp. La foto quedó descargada.", "warning");
            } else if (resultado === "whatsapp-bloqueado") {
              aviso("El bloqueador de ventanas impidió abrir WhatsApp. Permite pop-ups o comparte la foto descargada.", "warning");
            }
          } catch (error) {
            mostrarError(error);
          }
        };
      }
      if (botonDescargar) {
        botonDescargar.onclick = () => {
          if (imagenLista) descargarImagen(imagenLista);
        };
      }
    });
  }

  function pintar() {
    liberarCompletadas();
    const contenido = $("#sellos-contenido", raiz);
    if (!datos) {
      contenido.innerHTML = `
        <div class="sellos-vacio">
          <span class="sellos-vacio-ico">${icono.lupa(20)}</span>
          <p>Busca una clienta para empezar</p>
          <span class="sellos-vacio-texto">Escribe su nombre o teléfono y abriremos su tarjeta.</span>
        </div>`;
      return;
    }
    const clienteId = Number(datos.cliente.id);
    const tarjetas = Array.isArray(datos.tarjetas) ? datos.tarjetas : [];
    const enlace = enlaceSeguro(datos.enlace);
    const whatsapp = enlaceSeguro(datos.whatsapp, true);
    const qr = `${apiUrl()}/tarjetas/qr/${encodeURIComponent(datos.codigo)}`;
    const activas = tarjetas.filter((tarjeta) => tarjeta.estado !== "canjeada");

    contenido.innerHTML = `
      <section class="sellos-clienta">
        <span class="sellos-clienta-avatar" aria-hidden="true">${e(iniciales(datos.cliente.nombre))}</span>
        <div class="sellos-clienta-datos">
          <span class="sellos-eyebrow">Ficha de clienta</span>
          <h2>${e(datos.cliente.nombre)}</h2>
          <p class="sellos-clienta-meta">${icono.telefono(13)}${e(datos.cliente.telefono || "Sin teléfono")}</p>
          <div class="sellos-clienta-chips">
            <span class="sellos-chip">${icono.tarjeta(12)} ${tarjetas.length} ${tarjetas.length === 1 ? "tarjeta" : "tarjetas"}</span>
            ${activas.length
              ? `<span class="sellos-chip sellos-chip-ok">${icono.check(12)} ${activas.length} activa${activas.length === 1 ? "" : "s"}</span>`
              : `<span class="sellos-chip sellos-chip-gris">Sin tarjeta activa</span>`}
          </div>
        </div>
        <a class="btn btn-mini btn-contorno sellos-clienta-ficha" href="#/clientes/${clienteId}">${icono.usuario(14)} Ver ficha</a>
      </section>

      <section class="sellos-acceso">
        <div class="sellos-acceso-cab">
          <div>
            <span class="sellos-eyebrow">Acceso privado</span>
            <h2 class="sellos-h2"><span class="sellos-h2-ico">${icono.candado(15)}</span>Acceso de la clienta</h2>
            <p>Puede abrir su tarjeta con este enlace privado o escaneando el QR.</p>
          </div>
          <span class="sellos-acceso-badge">${icono.escudo(13)} Solo para ella</span>
        </div>
        <div class="sellos-acceso-cuerpo">
          <div class="sellos-qr">
            <img src="${e(qr)}" width="190" height="190" alt="Código QR de la tarjeta de ${e(datos.cliente.nombre)}" loading="lazy" />
            <span class="sellos-qr-codigo">Código <code>${e(datos.codigo)}</code></span>
          </div>
          <div class="sellos-acceso-datos">
            <div class="sellos-acceso-acciones">
              ${whatsapp ? `<a class="btn btn-verde" href="${e(whatsapp)}" target="_blank" rel="noopener noreferrer">${icono.telefono(15)} Enviar por WhatsApp</a>` : ""}
              ${enlace ? `<a class="btn btn-contorno" href="${e(enlace)}" target="_blank" rel="noopener noreferrer">${icono.ojo(15)} Abrir tarjeta pública</a>` : ""}
            </div>
            ${!whatsapp ? `<p class="nota">No hay un número de WhatsApp disponible para esta clienta.</p>` : ""}
            ${puedeOperar ? `
            <details class="sellos-regenerar">
              <summary>${icono.repetir(14)} Regenerar código de acceso</summary>
              <div class="sellos-regenerar-cuerpo">
                <label class="etiqueta" for="sellos-motivo-regenerar">Motivo</label>
                <input class="input" id="sellos-motivo-regenerar" maxlength="300"
                       placeholder="Por ejemplo: enlace compartido por error" />
                <button class="btn btn-mini btn-rojo-contorno" id="sellos-regenerar" type="button">${icono.repetir(14)} Regenerar código</button>
                <p class="nota">El código y el QR anteriores dejarán de funcionar.</p>
              </div>
            </details>` : ""}
          </div>
        </div>
      </section>

      <section class="sellos-seccion" id="sellos-activar">
        <div class="sellos-seccion-cab">
          <h2 class="sellos-h2"><span class="sellos-h2-ico">${icono.mas(15)}</span>Activar una tarjeta</h2>
          <span class="sellos-seccion-cuenta">${tipos.length} ${tipos.length === 1 ? "tipo" : "tipos"}</span>
        </div>
        <div class="sellos-tipos">
          ${tipos.map((tipo) => {
            const enCurso = tarjetas.some((tarjeta) => tarjeta.slug === tipo.slug && tarjeta.estado !== "canjeada");
            const medallon = iconosServicio({ slug: tipo.slug, nombre: tipo.nombre })[0];
            return `
              <article class="sellos-tipo${enCurso ? " sellos-tipo-curso" : ""}">
                <div class="sellos-tipo-cab">
                  <img class="sellos-tipo-ico" src="img/ico-${e(medallon)}.webp" alt="" width="46" height="46" loading="lazy" />
                  <div class="sellos-tipo-datos">
                    <strong>${e(tipo.nombre)}</strong>
                    <span class="sellos-tipo-meta">${icono.tarjeta(12)} ${e(tipo.meta)} sellos</span>
                  </div>
                </div>
                <p class="sellos-tipo-premio">${icono.etiqueta(13)} ${e(tipo.premio)}</p>
                <div class="sellos-tipo-pie">
                  ${enCurso
                    ? `<span class="sellos-tipo-estado">${icono.check(12)} Tarjeta en curso</span>`
                    : puedeOperar
                      ? `<button class="btn btn-dorado btn-mini sellos-tipo-btn" type="button" data-activar="${e(tipo.slug)}">${icono.mas(14)} Activar tarjeta</button>`
                      : ""}
                </div>
              </article>`;
          }).join("")}
        </div>
      </section>

      <section class="sellos-seccion" id="sellos-tarjetas">
        <div class="sellos-seccion-cab">
          <h2 class="sellos-h2"><span class="sellos-h2-ico">${icono.tarjeta(15)}</span>Tarjetas de la clienta</h2>
          <span class="sellos-seccion-cuenta">${tarjetas.length} ${tarjetas.length === 1 ? "tarjeta" : "tarjetas"}</span>
        </div>
        ${tarjetas.length
          ? `<div class="sellos-lista">${tarjetas.map((tarjeta) => `<div class="tj-bloque">${htmlTarjeta(tarjeta)}${htmlCompletada(tarjeta)}</div>`).join("")}</div>`
          : `<div class="sellos-vacio">
               <span class="sellos-vacio-ico">${icono.tarjeta(20)}</span>
               <p>Todavía no tiene tarjetas</p>
               <span class="sellos-vacio-texto">Activa un tipo arriba para empezar.</span>
             </div>`}
      </section>`;

    contenido.querySelectorAll("[data-activar]").forEach((boton) => {
      boton.onclick = () => ejecutar(async () => {
        const tipo = boton.dataset.activar;
        await post("/tarjetas/staff/activar", { cliente_id: clienteId, tipo });
        avisoSello = null;
        pintarAvisoSello();
        await recargar();
        aviso("Tarjeta activada", "ok");
      });
    });

    enlazarTarjetas(contenido, tarjetas);
    enlazarCompletadas(contenido, tarjetas);

    const regenerar = $("#sellos-regenerar", raiz);
    if (regenerar) regenerar.onclick = async () => {
      const motivo = $("#sellos-motivo-regenerar", raiz).value.trim();
      if (motivo.length < 3) {
        mostrarError({ message: "Indica un motivo de al menos 3 caracteres para regenerar el código." });
        return;
      }
      if (!(await confirmar("Regenerar código",
        "El enlace y el QR anteriores dejarán de funcionar. Después deberás enviar el nuevo acceso.",
        "Sí, regenerar"))) return;
      ejecutar(async () => {
        await post(`/tarjetas/staff/acceso/${clienteId}/regenerar`, { motivo });
        avisoSello = null;
        pintarAvisoSello();
        await recargar();
        aviso("Código regenerado. Envía el nuevo acceso a la clienta.", "ok");
      });
    };

    actualizarBotones();
  }

  let temporizadorNombre = null;
  let turnoNombre = 0;

  function cerrarSugerencias() {
    turnoNombre += 1;
    const zona = $("#sellos-sugerencias", raiz);
    zona.hidden = true;
    zona.innerHTML = "";
  }

  function buscarPorTelefono(valor) {
    if (ocupado) return;
    const numero = String(valor || "").trim();
    if (!numero) {
      mostrarError({ message: "Escribe el teléfono de una clienta registrada." });
      return;
    }
    citaActual = null;
    telefono = numero;
    datos = null;
    avisoSello = null;
    operaciones.clear();
    pintarAvisoSello();
    pintar();
    destinoAlCargar = true;
    ejecutar(async () => {
      await recargar();
      irAlDestino();
    }, () => {
      destinoAlCargar = false;
      datos = null;
      pintar();
    });
  }

  // Llega desde un aviso de sello automático: abre la clienta de esa cita.
  function buscarPorCita(valor) {
    if (ocupado) return;
    const id = Number(valor) || 0;
    if (!id) return;
    citaActual = id;
    datos = null;
    avisoSello = null;
    operaciones.clear();
    pintarAvisoSello();
    pintar();
    destinoAlCargar = true;
    ejecutar(async () => {
      await recargar();
      telefono = datos?.cliente?.telefono || "";
      if (telefono) $("#sellos-telefono", raiz).value = telefono;
      irAlDestino();
    }, () => {
      destinoAlCargar = false;
      datos = null;
      citaActual = null;
      pintar();
    });
  }

  function elegirClienta(nombre, numero) {
    $("#sellos-nombre", raiz).value = nombre;
    cerrarSugerencias();
    if (!numero) {
      mostrarError({
        message: "Esa clienta no tiene teléfono registrado. Añádelo en su ficha para buscarla aquí.",
      });
      return;
    }
    // Al elegir por nombre se abre su tarjeta sin pasar por el botón de buscar.
    $("#sellos-telefono", raiz).value = numero;
    limpiarError();
    buscarPorTelefono(numero);
  }

  async function sugerirClientas(texto) {
    const consulta = texto.trim();
    const zona = $("#sellos-sugerencias", raiz);
    if (consulta.length < 2) {
      cerrarSugerencias();
      return;
    }
    const turno = ++turnoNombre;
    try {
      const lista = await get(`/clientes?q=${encodeURIComponent(consulta)}&limit=8`);
      if (turno !== turnoNombre) return;
      zona.hidden = false;
      if (!Array.isArray(lista) || !lista.length) {
        zona.innerHTML = `<p class="nota sellos-sin-resultados">No hay clientas con ese nombre.</p>`;
        return;
      }
      zona.innerHTML = lista.map((clienta) => `
        <button class="sellos-sugerencia" type="button" role="option"
                data-nombre="${e(clienta.nombre)}" data-telefono="${e(clienta.telefono || "")}">
          <span class="sellos-sugerencia-ico" aria-hidden="true">${icono.usuario(15)}</span>
          <span class="sellos-sugerencia-texto">
            <strong>${e(clienta.nombre)}</strong>
            <span>${e(clienta.telefono || "Sin teléfono")}</span>
          </span>
        </button>`).join("");
      zona.querySelectorAll("[data-nombre]").forEach((boton) => {
        boton.onclick = () => elegirClienta(boton.dataset.nombre, boton.dataset.telefono);
      });
    } catch (error) {
      if (turno === turnoNombre) {
        cerrarSugerencias();
        mostrarError(error);
      }
    }
  }

  const entradaNombre = $("#sellos-nombre", raiz);
  entradaNombre.oninput = () => {
    if ($("#sellos-error", raiz).childElementCount) limpiarError();
    clearTimeout(temporizadorNombre);
    const texto = entradaNombre.value;
    if (texto.trim().length < 2) {
      cerrarSugerencias();
      return;
    }
    temporizadorNombre = setTimeout(() => sugerirClientas(texto), 250);
  };
  entradaNombre.onkeydown = (evento) => {
    if (evento.key === "Escape") {
      cerrarSugerencias();
      return;
    }
    // Con una única coincidencia, Enter abre su tarjeta directamente.
    if (evento.key === "Enter") {
      const opciones = $("#sellos-sugerencias", raiz).querySelectorAll("[data-nombre]");
      if (opciones.length === 1) {
        evento.preventDefault();
        opciones[0].click();
      }
    }
  };

  $("#sellos-form-buscar", raiz).onsubmit = (evento) => {
    evento.preventDefault();
    buscarPorTelefono($("#sellos-telefono", raiz).value);
  };
  $("#sellos-telefono", raiz).addEventListener("input", () => {
    if ($("#sellos-error", raiz).childElementCount) limpiarError();
  });

  // Lupa del QR del estudio: se abre en grande para escanear desde lejos.
  const modalQr = $("#sellos-qr-modal", raiz);
  let focoAntesQr = null;

  function abrirQr() {
    focoAntesQr = document.activeElement;
    modalQr.hidden = false;
    modalQr.querySelector(".sellos-modal-x")?.focus();
  }

  function cerrarQr() {
    if (modalQr.hidden) return;
    modalQr.hidden = true;
    const anterior = focoAntesQr && document.contains(focoAntesQr)
      ? focoAntesQr
      : $("#sellos-qr-ampliar", raiz);
    anterior?.focus({ preventScroll: true });
  }

  $("#sellos-qr-ampliar", raiz).onclick = abrirQr;
  modalQr.querySelectorAll("[data-cerrar-qr]").forEach((boton) => {
    boton.onclick = cerrarQr;
  });
  modalQr.onkeydown = (evento) => {
    if (evento.key === "Escape") {
      evento.preventDefault();
      cerrarQr();
    }
  };

  cargarEstudio();
  const cargaSolicitudes = cargarSolicitudes();
  // Desde el Panel se puede llegar con el teléfono ya elegido; desde un aviso
  // de sello automático se llega con la cita para abrir la clienta.
  const citaInicial = query?.get("cita") || "";
  const telefonoInicial = query?.get("telefono") || "";
  const solicitudesInicial = query?.get("solicitudes") === "1";
  if (citaInicial) {
    buscarPorCita(citaInicial);
  } else if (telefonoInicial) {
    $("#sellos-telefono", raiz).value = telefonoInicial;
    buscarPorTelefono(telefonoInicial);
  }
  // Desde un aviso de solicitud: esperar la bandeja y bajarla a la vista.
  if (solicitudesInicial) {
    await cargaSolicitudes;
    irASolicitudes();
  }
  actualizarBotones();
}
