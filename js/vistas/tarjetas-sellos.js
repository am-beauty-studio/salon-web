// Administración de tarjetas de sellos: busca clientas existentes y registra
// activaciones, sellos, canjes y anulaciones sin crear fichas de clientas.

import { del, get, post } from "../api.js?v=49";
import { apiUrl } from "../config.js?v=50";
import { $, aviso, confirmar, escapeHtml, normalizarClave } from "../util.js?v=57";
import { icono } from "../iconos.js?v=66";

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

function citasElegibles(tarjeta, citas) {
  const categorias = CATEGORIAS_POR_TIPO[tarjeta.slug] || new Set();
  return citas.filter((cita) =>
    !cita.ya_sellada && categorias.has(normalizarClave(cita.categoria))
  );
}

export async function render(raiz, params, query) {
  const tipos = await get("/tarjetas/tipos");
  let datos = null;
  let telefono = "";
  let ocupado = false;
  let avisoSello = null;
  // El UUID sobrevive a un fallo y solo se reutiliza si cita y motivo no cambian.
  const operaciones = new Map();
  let solicitudes = [];
  let avisoActivacion = null;

  raiz.innerHTML = `
    <div class="vista-cab">
      <span class="vista-ico">${icono.tarjeta(22)}</span>
      <div class="vista-cab-texto">
        <h1 class="vista-titulo">Tarjetas de sellos</h1>
        <p class="vista-sub">Busca una clienta ya registrada para gestionar sus sellos y premios.</p>
      </div>
    </div>
    <div class="sellos-nombre">
      <label class="etiqueta" for="sellos-nombre">Filtrar por nombre</label>
      <div class="campo-ico">
        ${icono.lupa()}
        <input class="input" id="sellos-nombre" type="search" autocomplete="off"
               placeholder="Nombre de la clienta" aria-label="Buscar clienta por nombre" />
      </div>
      <div class="sellos-sugerencias" id="sellos-sugerencias"
           role="listbox" aria-label="Clientas encontradas" hidden></div>
    </div>
    <form class="sellos-buscador" id="sellos-form-buscar">
      <div class="campo-ico">
        ${icono.lupa()}
        <input class="input" id="sellos-telefono" type="tel" autocomplete="tel"
               placeholder="Teléfono de la clienta" aria-label="Teléfono de la clienta" required />
      </div>
      <button class="btn btn-dorado" id="sellos-buscar" type="submit">Buscar clienta</button>
    </form>
    <p class="nota sellos-nota-buscar">Elige una clienta por su nombre para rellenar el teléfono, o escríbelo directamente. La búsqueda no crea clientas nuevas.</p>
    <p class="error-txt sellos-error" id="sellos-error" role="alert"></p>
    <div id="sellos-aviso-sello"></div>
    <section class="sellos-seccion sellos-estudio">
      <h2>QR del estudio</h2>
      <p class="nota">Las clientas lo escanean para solicitar su tarjeta. La activación la haces tú desde esta página.</p>
      <div class="sellos-estudio-cuerpo">
        <img id="sellos-qr-estudio" src="" width="150" height="150"
             alt="QR para solicitar tarjetas de sellos" loading="lazy" />
        <a class="btn btn-contorno btn-mini" id="sellos-enlace-estudio" href="#"
           target="_blank" rel="noopener noreferrer">Abrir formulario</a>
      </div>
    </section>
    <section class="sellos-seccion">
      <h2>Solicitudes pendientes <span id="sellos-solicitudes-total"></span></h2>
      <div id="sellos-solicitudes"><div class="vacio">Cargando solicitudes…</div></div>
    </section>
    <div id="sellos-contenido">
      <div class="vacio">Introduce un teléfono para consultar sus tarjetas.</div>
    </div>`;

  function actualizarBotones() {
    raiz.querySelectorAll("button").forEach((boton) => {
      boton.disabled = ocupado || boton.dataset.deshabilitado === "true";
    });
    raiz.setAttribute("aria-busy", String(ocupado));
  }

  function mostrarError(error) {
    $("#sellos-error", raiz).textContent = error?.message || "No se pudo completar la operación.";
  }

  function limpiarError() {
    $("#sellos-error", raiz).textContent = "";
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
    datos = await get(`/tarjetas/staff/buscar?telefono=${encodeURIComponent(telefono)}`);
    pintar();
  }

  async function cargarEstudio() {
    $("#sellos-qr-estudio", raiz).src = `${apiUrl()}/tarjetas/studio/qr`;
    try {
      const estudio = await get("/tarjetas/studio/enlace");
      const enlaceEstudio = enlaceSeguro(estudio.enlace);
      const boton = $("#sellos-enlace-estudio", raiz);
      if (enlaceEstudio) {
        boton.href = enlaceEstudio;
      } else {
        boton.hidden = true;
      }
    } catch {
      $("#sellos-enlace-estudio", raiz).hidden = true;
    }
  }

  function pintarSolicitudes() {
    const zona = $("#sellos-solicitudes", raiz);
    $("#sellos-solicitudes-total", raiz).textContent = solicitudes.length
      ? `(${solicitudes.length})` : "";
    const whatsapp = avisoActivacion ? enlaceSeguro(avisoActivacion.whatsapp, true) : "";
    const enlace = avisoActivacion ? enlaceSeguro(avisoActivacion.enlace) : "";
    const avisoHtml = avisoActivacion ? `
      <div class="sellos-aviso sellos-aviso-premio">
        <strong>Tarjeta activada para ${e(avisoActivacion.nombre)}</strong>
        <span class="fila-btns">
          ${whatsapp ? `<a class="btn btn-verde btn-mini" href="${e(whatsapp)}" target="_blank" rel="noopener noreferrer">Enviar acceso por WhatsApp</a>` : ""}
          ${enlace ? `<a class="btn btn-contorno btn-mini" href="${e(enlace)}" target="_blank" rel="noopener noreferrer">Abrir tarjeta</a>` : ""}
        </span>
      </div>` : "";
    if (!solicitudes.length) {
      zona.innerHTML = `${avisoHtml}<div class="vacio">No hay solicitudes pendientes.</div>`;
      return;
    }
    zona.innerHTML = `${avisoHtml}<div class="sellos-solicitudes-lista">${solicitudes.map((s) => {
      const id = Number(s.id);
      return `
        <article class="sellos-solicitud">
          <div class="sellos-solicitud-info">
            <strong>${e(s.cliente_nombre)}</strong>
            <span>${e(s.tipo_nombre)} · ${e(s.cliente_telefono || "Sin teléfono")}</span>
            <span>${e(fechaHora(s.creada_en))}</span>
          </div>
          <div class="sellos-solicitud-acciones">
            <button class="btn btn-mini btn-dorado" type="button" data-aprobar="${id}">Activar tarjeta</button>
            <input class="input" id="sellos-motivo-rechazo-${id}" maxlength="300"
                   aria-label="Motivo de rechazo" placeholder="Motivo de rechazo" />
            <button class="btn btn-mini btn-rojo-contorno" type="button" data-rechazar="${id}">Rechazar</button>
          </div>
        </article>`;
    }).join("")}</div>`;

    zona.querySelectorAll("[data-aprobar]").forEach((boton) => {
      boton.onclick = async () => {
        const id = Number(boton.dataset.aprobar);
        const solicitud = solicitudes.find((s) => Number(s.id) === id);
        if (!(await confirmar("Activar tarjeta",
          `Se activará la tarjeta ${solicitud?.tipo_nombre || ""} para ${solicitud?.cliente_nombre || "la clienta"}.`,
          "Sí, activar"))) return;
        ejecutar(async () => {
          const respuesta = await post(`/tarjetas/staff/solicitudes/${id}/activar`);
          avisoActivacion = {
            nombre: solicitud?.cliente_nombre || "la clienta",
            whatsapp: respuesta.whatsapp,
            enlace: respuesta.enlace,
          };
          await cargarSolicitudes();
          if (datos) await recargar();
          aviso("Tarjeta activada. Envía el acceso por WhatsApp.", "ok");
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

  function htmlTarjeta(tarjeta) {
    const id = Number(tarjeta.id);
    const meta = Math.max(0, Number(tarjeta.meta) || 0);
    const sellos = Math.max(0, Number(tarjeta.sellos) || 0);
    const elegibles = citasElegibles(tarjeta, datos.citas || []);
    const estado = ESTADOS[tarjeta.estado] || String(tarjeta.estado || "Sin estado");
    const detalles = Array.isArray(tarjeta.sellos_detalle) ? tarjeta.sellos_detalle : [];
    return `
      <article class="sellos-tarjeta sellos-estado-${e(tarjeta.estado)}">
        <div class="sellos-tarjeta-cab">
          <div>
            <h3>${e(tarjeta.nombre)}</h3>
            <p>${e(sellos)} de ${e(meta)} sellos · Premio: <strong>${e(tarjeta.premio)}</strong></p>
          </div>
          <div class="sellos-badges">
            <span class="badge ${tarjeta.estado === "activa" ? "badge-azul" : tarjeta.estado === "canjeada" ? "badge-gris" : "badge-dorado"}">${e(estado)}</span>
            ${!tarjeta.tipo_activo ? `<span class="badge badge-gris">Tipo retirado</span>` : ""}
          </div>
        </div>
        <div class="sellos-progreso" aria-label="${e(sellos)} de ${e(meta)} sellos">
          ${Array.from({ length: meta }, (_, indice) =>
            `<span class="sellos-punto ${indice < sellos ? "sellos-punto-lleno" : ""}">${indice < sellos ? "✓" : ""}</span>`
          ).join("")}
        </div>
        <p class="sellos-fechas">Creada: ${e(fechaHora(tarjeta.creada_en))}${tarjeta.canjeada_en ? ` · Canjeada: ${e(fechaHora(tarjeta.canjeada_en))}` : ""}</p>

        ${tarjeta.estado === "activa" ? `
          <div class="sellos-sellar">
            <label class="etiqueta" for="sellos-cita-${id}">Añadir sello</label>
            <select class="input" id="sellos-cita-${id}">
              <option value="">Elige una cita elegible…</option>
              ${elegibles.map((cita) => `
                <option value="${e(cita.id)}">${e(fechaHora(cita.inicio))} · ${e(cita.servicio_nombre)} · ${e(cita.categoria)}</option>
              `).join("")}
              <option value="excepcional">Sello excepcional, sin cita</option>
            </select>
            ${!elegibles.length ? `<p class="nota">No hay citas elegibles sin sellar para esta tarjeta.</p>` : ""}
            <label class="etiqueta" for="sellos-motivo-${id}">Motivo excepcional (obligatorio sin cita)</label>
            <textarea class="input" id="sellos-motivo-${id}" maxlength="300"
                      placeholder="Motivo del sello manual"></textarea>
            <button class="btn btn-suave-dorado" type="button" data-sellar="${id}">${icono.mas(15)}Añadir sello</button>
          </div>` : ""}

        ${tarjeta.estado === "completa" ? `
          <button class="btn btn-verde sellos-canje" type="button" data-canjear="${id}">${icono.check(15)}Canjear premio</button>` : ""}
        ${tarjeta.estado === "canjeada" ? `
          <div class="sellos-anulacion">
            <label class="etiqueta" for="sellos-motivo-canje-${id}">Motivo para anular el canje</label>
            <input class="input" id="sellos-motivo-canje-${id}" maxlength="300" />
            <button class="btn btn-suave-peligro" type="button" data-anular-canje="${id}">Anular canje</button>
          </div>` : ""}

        <details class="sellos-detalle" ${detalles.length ? "" : "hidden"}>
          <summary>Historial de sellos (${e(detalles.length)})</summary>
          <div class="sellos-historial">
            ${detalles.map((sello) => {
              const selloId = Number(sello.id);
              return `
                <div class="sellos-movimiento ${sello.anulado_en ? "sellos-movimiento-anulado" : ""}">
                  <div class="sellos-movimiento-info">
                    <strong>${e(fechaHora(sello.fecha))} · ${sello.cita_id ? `Cita #${e(sello.cita_id)}` : "Sello excepcional"}</strong>
                    ${sello.motivo ? `<span>Motivo: ${e(sello.motivo)}</span>` : ""}
                    ${sello.anulado_en ? `<span>Anulado: ${e(fechaHora(sello.anulado_en))}${sello.motivo_anulacion ? ` · ${e(sello.motivo_anulacion)}` : ""}</span>` : ""}
                  </div>
                  ${!sello.anulado_en && tarjeta.estado !== "canjeada" ? `
                    <div class="sellos-anular-sello">
                      <input class="input" id="sellos-motivo-sello-${selloId}" maxlength="300"
                             aria-label="Motivo para anular el sello ${e(selloId)}" placeholder="Motivo de anulación" />
                      <button class="btn btn-mini btn-rojo-contorno" type="button"
                              data-anular-sello="${selloId}" data-tarjeta="${id}">Anular sello</button>
                    </div>` : ""}
                </div>`;
            }).join("")}
          </div>
        </details>

        <div class="sellos-eliminar">
          <button class="btn btn-mini btn-rojo-contorno" type="button"
                  data-eliminar="${id}">${icono.papelera(14)}Eliminar tarjeta</button>
        </div>
      </article>`;
  }

  function pintar() {
    const contenido = $("#sellos-contenido", raiz);
    if (!datos) {
      contenido.innerHTML = `<div class="vacio">Introduce un teléfono para consultar sus tarjetas.</div>`;
      return;
    }
    const clienteId = Number(datos.cliente.id);
    const tarjetas = Array.isArray(datos.tarjetas) ? datos.tarjetas : [];
    const enlace = enlaceSeguro(datos.enlace);
    const whatsapp = enlaceSeguro(datos.whatsapp, true);
    const qr = `${apiUrl()}/tarjetas/qr/${encodeURIComponent(datos.codigo)}`;

    contenido.innerHTML = `
      <section class="sellos-clienta">
        <div class="sellos-clienta-icono">${icono.usuario(23)}</div>
        <div>
          <h2>${e(datos.cliente.nombre)}</h2>
          <p>${e(datos.cliente.telefono || "Sin teléfono")}</p>
        </div>
        <a class="btn btn-mini btn-contorno" href="#/clientes/${clienteId}">Ver ficha</a>
      </section>

      <section class="sellos-acceso">
        <div class="sellos-qr">
          <img src="${e(qr)}" width="180" height="180" alt="Código QR de la tarjeta de ${e(datos.cliente.nombre)}" loading="lazy" />
          <span>Código: <code>${e(datos.codigo)}</code></span>
        </div>
        <div class="sellos-acceso-datos">
          <h2>Acceso de la clienta</h2>
          <p>Puede abrir su tarjeta con este enlace privado o escaneando el QR.</p>
          <div class="fila-btns">
            ${enlace ? `<a class="btn btn-contorno" href="${e(enlace)}" target="_blank" rel="noopener noreferrer">Abrir tarjeta pública</a>` : ""}
            ${whatsapp ? `<a class="btn btn-verde" href="${e(whatsapp)}" target="_blank" rel="noopener noreferrer">Enviar su tarjeta por WhatsApp</a>` : `<span class="nota">No hay WhatsApp disponible.</span>`}
          </div>
          <div class="sellos-regenerar">
            <label class="etiqueta" for="sellos-motivo-regenerar">Motivo para regenerar el código</label>
            <input class="input" id="sellos-motivo-regenerar" maxlength="300"
                   placeholder="Por ejemplo: enlace compartido por error" />
            <button class="btn btn-mini btn-rojo-contorno" id="sellos-regenerar" type="button">Regenerar código</button>
            <p class="nota">El código y el QR anteriores dejarán de funcionar.</p>
          </div>
        </div>
      </section>

      <section class="sellos-seccion">
        <h2>Activar una tarjeta</h2>
        <div class="sellos-tipos">
          ${tipos.map((tipo) => {
            const enCurso = tarjetas.some((tarjeta) => tarjeta.slug === tipo.slug && tarjeta.estado !== "canjeada");
            return `
              <div class="sellos-tipo">
                <div><strong>${e(tipo.nombre)}</strong><span>${e(tipo.meta)} sellos · ${e(tipo.premio)}</span></div>
                <button class="btn btn-mini ${enCurso ? "btn-contorno" : "btn-dorado"}" type="button"
                        data-activar="${e(tipo.slug)}" data-deshabilitado="${enCurso}" ${enCurso ? "disabled" : ""}>${enCurso ? "En curso" : "Activar"}</button>
              </div>`;
          }).join("")}
        </div>
      </section>

      <section class="sellos-seccion">
        <h2>Tarjetas de la clienta</h2>
        ${tarjetas.length
          ? `<div class="sellos-lista">${tarjetas.map(htmlTarjeta).join("")}</div>`
          : `<div class="vacio">Todavía no tiene tarjetas. Activa un tipo para empezar.</div>`}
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

    contenido.querySelectorAll("[data-sellar]").forEach((boton) => {
      boton.onclick = () => {
        const tarjetaId = Number(boton.dataset.sellar);
        const seleccion = $(`#sellos-cita-${tarjetaId}`, raiz).value;
        const motivo = $(`#sellos-motivo-${tarjetaId}`, raiz).value.trim();
        const citaId = seleccion && seleccion !== "excepcional" ? Number(seleccion) : null;
        if (!citaId && !motivo) {
          mostrarError({ message: "Elige una cita elegible o indica el motivo del sello excepcional." });
          return;
        }
        const huella = JSON.stringify([citaId, motivo || null]);
        let operacion = operaciones.get(tarjetaId);
        if (!operacion || operacion.huella !== huella) {
          operacion = { huella, uuid: crypto.randomUUID() };
          operaciones.set(tarjetaId, operacion);
        }
        ejecutar(async () => {
          const respuesta = await post(`/tarjetas/${tarjetaId}/sello`, {
            cita_id: citaId,
            operacion_id: operacion.uuid,
            motivo: motivo || null,
          });
          avisoSello = {
            tarjetaId,
            completa: Boolean(respuesta.completa),
            whatsapp: respuesta.whatsapp,
          };
          pintarAvisoSello();
          await recargar();
          operaciones.delete(tarjetaId);
          aviso(respuesta.completa ? "¡Tarjeta completa!" : "Sello añadido", "ok");
        });
      };
    });

    contenido.querySelectorAll("[data-canjear]").forEach((boton) => {
      boton.onclick = async () => {
        const tarjetaId = Number(boton.dataset.canjear);
        const tarjeta = tarjetas.find((item) => Number(item.id) === tarjetaId);
        if (!(await confirmar("Canjear premio",
          `Se entregará el premio de ${tarjeta?.nombre || "la tarjeta"}: ${tarjeta?.premio || ""}.`,
          "Sí, canjear"))) return;
        ejecutar(async () => {
          await post(`/tarjetas/${tarjetaId}/canjear`);
          avisoSello = null;
          pintarAvisoSello();
          await recargar();
          aviso("Premio canjeado", "ok");
        });
      };
    });

    contenido.querySelectorAll("[data-anular-canje]").forEach((boton) => {
      boton.onclick = async () => {
        const tarjetaId = Number(boton.dataset.anularCanje);
        const motivo = $(`#sellos-motivo-canje-${tarjetaId}`, raiz).value.trim();
        if (motivo.length < 3) {
          mostrarError({ message: "Indica un motivo de al menos 3 caracteres para anular el canje." });
          return;
        }
        if (!(await confirmar("Anular canje",
          "La tarjeta volverá al estado completa y el premio quedará pendiente de canje.",
          "Sí, anular canje"))) return;
        ejecutar(async () => {
          await post(`/tarjetas/${tarjetaId}/canje/anular`, { motivo });
          avisoSello = null;
          pintarAvisoSello();
          await recargar();
          aviso("Canje anulado", "ok");
        });
      };
    });

    contenido.querySelectorAll("[data-anular-sello]").forEach((boton) => {
      boton.onclick = async () => {
        const selloId = Number(boton.dataset.anularSello);
        const tarjetaId = Number(boton.dataset.tarjeta);
        const motivo = $(`#sellos-motivo-sello-${selloId}`, raiz).value.trim();
        if (motivo.length < 3) {
          mostrarError({ message: "Indica un motivo de al menos 3 caracteres para anular el sello." });
          return;
        }
        if (!(await confirmar("Anular sello",
          "Se restará este sello del progreso de la tarjeta.", "Sí, anular sello"))) return;
        ejecutar(async () => {
          await post(`/tarjetas/${tarjetaId}/sellos/${selloId}/anular`, { motivo });
          avisoSello = null;
          pintarAvisoSello();
          await recargar();
          aviso("Sello anulado", "ok");
        });
      };
    });

    contenido.querySelectorAll("[data-eliminar]").forEach((boton) => {
      boton.onclick = async () => {
        const tarjetaId = Number(boton.dataset.eliminar);
        const tarjeta = tarjetas.find((item) => Number(item.id) === tarjetaId);
        const nombre = tarjeta?.nombre || "esta tarjeta";
        const sellos = Math.max(0, Number(tarjeta?.sellos) || 0);
        if (!(await confirmar("Eliminar tarjeta",
          `Se borrarán definitivamente «${nombre}» y sus ${sellos} sello(s), junto con su historial. Esta acción no se puede deshacer.`,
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
    });

    $("#sellos-regenerar", raiz).onclick = async () => {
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
    telefono = numero;
    datos = null;
    avisoSello = null;
    operaciones.clear();
    pintarAvisoSello();
    pintar();
    ejecutar(recargar, () => { datos = null; pintar(); });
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
    // Solo se rellena el teléfono: la búsqueda se hace al pulsar el botón.
    $("#sellos-telefono", raiz).value = numero;
    limpiarError();
    $("#sellos-telefono", raiz).focus();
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
          <strong>${e(clienta.nombre)}</strong>
          <span>${e(clienta.telefono || "Sin teléfono")}</span>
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
    clearTimeout(temporizadorNombre);
    const texto = entradaNombre.value;
    if (texto.trim().length < 2) {
      cerrarSugerencias();
      return;
    }
    temporizadorNombre = setTimeout(() => sugerirClientas(texto), 250);
  };
  entradaNombre.onkeydown = (evento) => {
    if (evento.key === "Escape") cerrarSugerencias();
  };

  $("#sellos-form-buscar", raiz).onsubmit = (evento) => {
    evento.preventDefault();
    buscarPorTelefono($("#sellos-telefono", raiz).value);
  };

  cargarEstudio();
  cargarSolicitudes();
  // Desde el Panel se puede llegar con el teléfono ya elegido.
  const telefonoInicial = query?.get("telefono") || "";
  if (telefonoInicial) {
    $("#sellos-telefono", raiz).value = telefonoInicial;
    buscarPorTelefono(telefonoInicial);
  }
  actualizarBotones();
}
