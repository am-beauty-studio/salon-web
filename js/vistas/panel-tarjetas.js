// Panel de control · Tarjetas de sellos.
// Pestaña 1: editar el catálogo (nombre, premio, meta, imagen del sello y si
// admite nuevas activaciones). Pestaña 2: tarjetas de las clientas, con acceso
// directo a Personal y eliminación definitiva.

import { del, get, patch, post } from "../api.js?v=49";
import { $, aviso, confirmar, escapeHtml } from "../util.js?v=57";

const e = escapeHtml;

const ICONOS = [
  { clave: "check", simbolo: "✓", nombre: "Clásico" },
  { clave: "estrella", simbolo: "★", nombre: "Estrella" },
  { clave: "corazon", simbolo: "♥", nombre: "Corazón" },
];
const RETIRADOS = new Set(["manicura-spa", "pedicura-spa"]);
const ESTADOS = {
  activa: { texto: "Activa", badge: "badge-azul" },
  completa: { texto: "Completa", badge: "badge-dorado" },
  canjeada: { texto: "Canjeada", badge: "badge-gris" },
};

export async function montar(raiz) {
  let tipos = [];
  let tarjetas = [];
  let ocupado = false;

  raiz.innerHTML = `
    <div class="panel-tabs" role="tablist" aria-label="Control de tarjetas de sellos">
      <button class="panel-tab activo" type="button" role="tab" data-ptab="editar"
              aria-selected="true" aria-controls="ptab-editar">Editar mis tarjetas</button>
      <button class="panel-tab" type="button" role="tab" data-ptab="clientes"
              aria-selected="false" aria-controls="ptab-clientes">Clientes con tarjetas</button>
    </div>
    <div id="ptab-editar" role="tabpanel"><div class="dash-vacio">Cargando tarjetas…</div></div>
    <div id="ptab-clientes" class="oculto" role="tabpanel">
      <div class="pt-filtros">
        <select class="input" id="pt-filtro-tipo" aria-label="Filtrar por tipo">
          <option value="">Todos los tipos</option>
        </select>
        <select class="input" id="pt-filtro-estado" aria-label="Filtrar por estado">
          <option value="">Todos los estados</option>
          <option value="activa">Activas</option>
          <option value="completa">Completas</option>
          <option value="canjeada">Canjeadas</option>
        </select>
        <button class="btn btn-mini btn-contorno" id="pt-recargar" type="button">Actualizar</button>
      </div>
      <div id="pt-lista"><div class="dash-vacio">Cargando tarjetas…</div></div>
    </div>`;

  async function ejecutar(accion) {
    if (ocupado) return;
    ocupado = true;
    try {
      await accion();
    } catch (error) {
      aviso(mensajeError(error), "error");
    } finally {
      ocupado = false;
    }
  }

  function opcionesIcono(nombre, seleccionado) {
    return ICONOS.map((opcion) => `
      <label class="pt-icono">
        <input type="radio" name="${nombre}" value="${opcion.clave}"
               ${seleccionado === opcion.clave ? "checked" : ""} />
        <span class="pt-icono-simbolo" aria-hidden="true">${opcion.simbolo}</span>
        <span>${opcion.nombre}</span>
      </label>`).join("");
  }

  function formularioNueva() {
    return `
      <form class="pt-tipo pt-nueva oculto" id="pt-nueva-form">
        <div class="pt-tipo-cab"><strong>Nueva tarjeta</strong></div>
        <div class="pt-campos">
          <label class="etiqueta">Nombre
            <input class="input" name="nombre" maxlength="100" required
                   placeholder="Ej.: Gel semipermanente" />
          </label>
          <label class="etiqueta">Sellos necesarios
            <input class="input" name="meta" type="number" min="1" max="20"
                   value="8" required />
          </label>
          <label class="etiqueta pt-premio">Premio
            <input class="input" name="premio" maxlength="200" required
                   placeholder="Ej.: Diseño de uñas de regalo" />
          </label>
        </div>
        <fieldset class="pt-iconos">
          <legend class="etiqueta">Imagen del sello</legend>
          ${opcionesIcono("pt-nueva-icono", "check")}
        </fieldset>
        <div class="fila-btns">
          <button class="btn btn-mini btn-dorado" type="submit">Crear tarjeta</button>
          <button class="btn btn-mini btn-contorno" id="pt-nueva-cancelar"
                  type="button">Cancelar</button>
        </div>
      </form>`;
  }

  function pintarEditor() {
    const zona = $("#ptab-editar", raiz);
    zona.innerHTML = `
      <div class="pt-nueva-cab">
        <button class="btn btn-mini btn-dorado" id="pt-nueva-abrir" type="button">
          + Nueva tarjeta
        </button>
      </div>
      ${formularioNueva()}
      ${tipos.length
        ? `<div class="pt-tipos">${tipos.map((tipo) => `
          <form class="pt-tipo" data-tipo="${tipo.id}">
            <div class="pt-tipo-cab">
              <strong>${e(tipo.nombre)}</strong>
              <span class="badge ${tipo.activo ? "badge-azul" : "badge-gris"}">
                ${tipo.activo ? "Activa" : "Retirada"}
              </span>
            </div>
            <div class="pt-campos">
              <label class="etiqueta">Nombre
                <input class="input" name="nombre" maxlength="100" value="${e(tipo.nombre)}" required />
              </label>
              <label class="etiqueta">Sellos necesarios
                <input class="input" name="meta" type="number" min="1" max="20"
                       value="${Number(tipo.meta) || 1}" required />
              </label>
              <label class="etiqueta pt-premio">Premio
                <input class="input" name="premio" maxlength="200" value="${e(tipo.premio)}" required />
              </label>
            </div>
            <fieldset class="pt-iconos">
              <legend class="etiqueta">Imagen del sello</legend>
              ${opcionesIcono(`pt-icono-${tipo.id}`, tipo.icono)}
            </fieldset>
            <label class="pt-activo">
              <input type="checkbox" name="activo" ${tipo.activo ? "checked" : ""}
                     ${RETIRADOS.has(tipo.slug) ? "disabled" : ""} />
              Permitir nuevas activaciones
            </label>
            <div class="fila-btns">
              <button class="btn btn-mini btn-dorado" type="submit">Guardar cambios</button>
              <button class="btn btn-mini btn-rojo-contorno" type="button"
                      data-eliminar-tipo="${tipo.id}">Eliminar</button>
            </div>
          </form>`).join("")}</div>`
        : `<div class="dash-vacio">No hay tipos de tarjeta configurados.</div>`}`;

    const formularioNuevo = $("#pt-nueva-form", raiz);
    $("#pt-nueva-abrir", raiz).onclick = () => {
      formularioNuevo.classList.remove("oculto");
      formularioNuevo.querySelector('input[name="nombre"]').focus();
    };
    $("#pt-nueva-cancelar", raiz).onclick = () => {
      formularioNuevo.classList.add("oculto");
      formularioNuevo.reset();
    };
    formularioNuevo.onsubmit = (evento) => {
      evento.preventDefault();
      const datos = new FormData(formularioNuevo);
      const cuerpo = {
        nombre: String(datos.get("nombre") || "").trim(),
        premio: String(datos.get("premio") || "").trim(),
        meta: Number(datos.get("meta")),
        icono: String(datos.get("pt-nueva-icono") || "check"),
      };
      ejecutar(async () => {
        const creado = await conReintento(() => post("/tarjetas/tipos", cuerpo));
        await cargarTipos();
        if (clientesCargadas) cargarTarjetas();
        aviso(`Tarjeta «${creado.nombre}» creada`, "ok");
      });
    };

    raiz.querySelectorAll("[data-eliminar-tipo]").forEach((boton) => {
      boton.onclick = () => {
        const tipo = tipos.find(
          (t) => Number(t.id) === Number(boton.dataset.eliminarTipo)
        );
        if (!tipo) return;
        ejecutar(async () => {
          // Antes de borrar se comprueba si alguna clienta la está usando.
          const enUso = await conReintento(() => get(
            `/tarjetas/staff/tarjetas?slug=${encodeURIComponent(tipo.slug)}`
          ));
          if (enUso.length) {
            const abiertas = enUso.filter((t) => t.estado !== "canjeada").length;
            aviso(
              `«${tipo.nombre}» la usan ${enUso.length} clientas ` +
              `(${abiertas} con la tarjeta abierta). No se puede eliminar: ` +
              "desactívala para que no se creen más y conservar el historial.",
              "error"
            );
            return;
          }
          const seguro = await confirmar(
            "Eliminar tarjeta",
            `Se eliminará «${tipo.nombre}» del catálogo. Ninguna clienta la está ` +
            "usando. Esta acción no se puede deshacer.",
            "Sí, eliminar"
          );
          if (!seguro) return;
          await conReintento(() => del(`/tarjetas/tipos/${tipo.id}`));
          await cargarTipos();
          if (clientesCargadas) cargarTarjetas();
          aviso(`Se eliminó «${tipo.nombre}».`, "ok");
        });
      };
    });

    raiz.querySelectorAll("[data-tipo]").forEach((formulario) => {
      formulario.onsubmit = (evento) => {
        evento.preventDefault();
        const tipoId = Number(formulario.dataset.tipo);
        const datos = new FormData(formulario);
        const cambios = {
          nombre: String(datos.get("nombre") || "").trim(),
          premio: String(datos.get("premio") || "").trim(),
          meta: Number(datos.get("meta")),
          icono: String(datos.get(`pt-icono-${tipoId}`) || "check"),
          activo: datos.get("activo") === "on",
        };
        ejecutar(async () => {
          // Es una asignación completa: repetirla es seguro si se corta la red.
          const actualizado = await conReintento(
            () => patch(`/tarjetas/tipos/${tipoId}`, cambios)
          );
          tipos = tipos.map((t) => (Number(t.id) === tipoId ? actualizado : t));
          pintarEditor();
          pintarOpcionesTipos();
          aviso("Tarjeta actualizada", "ok");
        });
      };
    });
  }

  function pintarOpcionesTipos() {
    const seleccion = $("#pt-filtro-tipo", raiz);
    const actual = seleccion.value;
    seleccion.innerHTML = `<option value="">Todos los tipos</option>` + tipos
      .map((tipo) => `<option value="${e(tipo.slug)}">${e(tipo.nombre)}</option>`)
      .join("");
    seleccion.value = actual;
  }

  function pintarListado() {
    const zona = $("#pt-lista", raiz);
    if (!tarjetas.length) {
      zona.innerHTML = `<div class="dash-vacio">No hay tarjetas con esos filtros.</div>`;
      return;
    }
    zona.innerHTML = `<div class="pt-listado">${tarjetas.map((t) => {
      const id = Number(t.id);
      const estado = ESTADOS[t.estado] || { texto: t.estado, badge: "badge-gris" };
      const telefono = t.cliente_telefono || "";
      return `
        <article class="pt-fila">
          <div class="pt-fila-info">
            <strong>${e(t.cliente_nombre)}</strong>
            <span>${e(t.nombre)} · ${Number(t.sellos) || 0}/${Number(t.meta) || 0} sellos</span>
            <span>${e(telefono || "Sin teléfono")}</span>
          </div>
          <span class="badge ${estado.badge}">${e(estado.texto)}</span>
          <div class="pt-fila-acciones">
            ${telefono ? `<a class="btn btn-mini btn-contorno"
               href="#/personal?telefono=${encodeURIComponent(telefono)}">Ver tarjeta</a>` : ""}
            <button class="btn btn-mini btn-rojo-contorno" type="button"
                    data-eliminar="${id}">Eliminar</button>
          </div>
        </article>`;
    }).join("")}</div>`;

    zona.querySelectorAll("[data-eliminar]").forEach((boton) => {
      boton.onclick = async () => {
        const id = Number(boton.dataset.eliminar);
        const tarjeta = tarjetas.find((t) => Number(t.id) === id);
        if (!(await confirmar("Eliminar tarjeta",
          `Se borrarán definitivamente la tarjeta de ${tarjeta?.cliente_nombre || "la clienta"} y sus sellos. Esta acción no se puede deshacer.`,
          "Sí, eliminar"))) return;
        ejecutar(async () => {
          await del(`/tarjetas/${id}`);
          await cargarTarjetas();
          aviso("Tarjeta eliminada", "ok");
        });
      };
    });
  }

  /**
   * Repite una lectura cuando la petición se queda sin respuesta (Render
   * despertando o red lenta). `api.js` ya reintenta los errores de red, pero no
   * los tiempos de espera agotados, que es el fallo más habitual aquí.
   */
  async function conReintento(accion, intentos = 2) {
    let ultimo = null;
    for (let i = 0; i < intentos; i += 1) {
      try {
        return await accion();
      } catch (error) {
        ultimo = error;
        if (error?.status !== 0) throw error;
        if (i < intentos - 1) await new Promise((listo) => setTimeout(listo, 2000));
      }
    }
    throw ultimo;
  }

  function mensajeError(error) {
    if (error?.status === 404) {
      return "Esta sección necesita la versión nueva de la API. Actualiza el servidor y vuelve a intentarlo.";
    }
    if (error?.status === 0) {
      return "El servidor no respondió. A veces tarda en despertar; espera unos segundos y pulsa Reintentar.";
    }
    return error?.message || "No se pudo cargar el control de tarjetas.";
  }

  function pintarError(zona, error, reintentar) {
    zona.innerHTML = `
      <div class="dash-vacio pt-error">
        <p>${e(mensajeError(error))}</p>
        <button class="btn btn-mini btn-contorno" type="button">Reintentar</button>
      </div>`;
    zona.querySelector("button").onclick = reintentar;
  }

  function zonaCargando(zona, texto) {
    zona.innerHTML = `<div class="dash-vacio">${e(texto)}</div>`;
  }

  async function cargarTipos() {
    const zona = $("#ptab-editar", raiz);
    try {
      tipos = await conReintento(() => get("/tarjetas/tipos?todas=true"));
    } catch (error) {
      pintarError(zona, error, () => {
        zonaCargando(zona, "Cargando tarjetas…");
        cargarTipos();
      });
      return;
    }
    pintarEditor();
    pintarOpcionesTipos();
  }

  async function cargarTarjetas() {
    const zona = $("#pt-lista", raiz);
    const parametros = new URLSearchParams();
    const slug = $("#pt-filtro-tipo", raiz).value;
    const estado = $("#pt-filtro-estado", raiz).value;
    if (slug) parametros.set("slug", slug);
    if (estado) parametros.set("estado", estado);
    const sufijo = parametros.toString() ? `?${parametros}` : "";
    try {
      tarjetas = await conReintento(() => get(`/tarjetas/staff/tarjetas${sufijo}`));
    } catch (error) {
      pintarError(zona, error, () => {
        zonaCargando(zona, "Cargando tarjetas…");
        cargarTarjetas();
      });
      return;
    }
    pintarListado();
  }

  // La pestaña de clientas se carga la primera vez que se abre, para que el
  // Panel no dispare todas las peticiones a la vez.
  let clientesCargadas = false;

  raiz.querySelectorAll("[data-ptab]").forEach((boton) => {
    boton.onclick = () => {
      const activa = boton.dataset.ptab;
      raiz.querySelectorAll("[data-ptab]").forEach((otro) => {
        const seleccionado = otro.dataset.ptab === activa;
        otro.classList.toggle("activo", seleccionado);
        otro.setAttribute("aria-selected", String(seleccionado));
      });
      $("#ptab-editar", raiz).classList.toggle("oculto", activa !== "editar");
      $("#ptab-clientes", raiz).classList.toggle("oculto", activa !== "clientes");
      if (activa === "clientes" && !clientesCargadas) {
        clientesCargadas = true;
        zonaCargando($("#pt-lista", raiz), "Cargando tarjetas…");
        cargarTarjetas();
      }
    };
  });

  $("#pt-recargar", raiz).onclick = () => ejecutar(cargarTarjetas);
  $("#pt-filtro-tipo", raiz).onchange = () => ejecutar(cargarTarjetas);
  $("#pt-filtro-estado", raiz).onchange = () => ejecutar(cargarTarjetas);

  await cargarTipos();
}
