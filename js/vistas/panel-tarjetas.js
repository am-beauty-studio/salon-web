// Panel de control · Tarjetas de sellos.
// Pestaña 1 (inicial): tarjetas de las clientas, con acceso directo a Personal
// y eliminación definitiva. Pestaña 2: editar el catálogo DIRECTAMENTE SOBRE
// cada tarjeta (nombre, sellos, premio, símbolo, cubierta y si admite nuevas
// activaciones), con la misma decoración que ve la clienta.
//
// Con solo lectura (nivel 1) la pestaña 2 se sigue mostrando, pero como vista
// previa: nombre, sellos y premio se leen como texto y las acciones de edición
// no se pintan, porque la API exige escritura en «personal/tipos».

import { del, get, patch, post } from "../api.js?v=49";
import { $, aviso, confirmar, escapeHtml } from "../util.js?v=57";
import { icono } from "../iconos.js?v=67";
import { htmlDecoracion, htmlMedallones, iconosServicio } from "../tarjeta-visual.js?v=1";
import { puedeEditar, puedeVer } from "../permisos.js?v=3";

const e = escapeHtml;

const ICONOS = [
  { clave: "check", simbolo: "✓", nombre: "Clásico" },
  { clave: "estrella", simbolo: "★", nombre: "Estrella" },
  { clave: "corazon", simbolo: "♥", nombre: "Corazón" },
];
const SIMBOLO = Object.fromEntries(ICONOS.map((i) => [i.clave, i.simbolo]));
// Cubiertas de img/sellos.webp: 3 columnas x 2 filas. Adornan los sellos
// pendientes; los conseguidos mantienen el símbolo elegido (check/estrella/corazon).
const CAPAS = [
  { clave: "confianza", nombre: "Marfil y lirios" },
  { clave: "siempre-bella", nombre: "Rosas en marfil" },
  { clave: "pasion", nombre: "Rosa y lirio" },
  { clave: "inspira", nombre: "Flores en marfil" },
  { clave: "gracias", nombre: "Rosa intenso" },
  { clave: "disfruta", nombre: "Flores y dorado" },
];
const CAPA_VALIDA = new Set(CAPAS.map((c) => c.clave));
const RETIRADOS = new Set(["manicura-spa", "pedicura-spa"]);
const ESTADOS = {
  activa: { texto: "Activa", badge: "badge-azul" },
  completa: { texto: "Completa", badge: "badge-dorado" },
  canjeada: { texto: "Canjeada", badge: "badge-gris" },
};
const TIPO_NUEVO = {
  id: "nueva", slug: "", nombre: "", meta: 8, premio: "", icono: "check", capa: null, activo: true,
};

const limitarMeta = (valor) => Math.min(20, Math.max(1, Math.round(Number(valor)) || 1));

// Seis tarjetas por página para que la lista no se alargue ni en PC ni en móvil.
const POR_PAGINA = 6;

const CHEVRON_IZQ = `<svg class="ico" width="16" height="16" viewBox="0 0 24 24" fill="none"
  stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"
  aria-hidden="true"><polyline points="15 18 9 12 15 6"/></svg>`;
const CHEVRON_DER = `<svg class="ico" width="16" height="16" viewBox="0 0 24 24" fill="none"
  stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"
  aria-hidden="true"><polyline points="9 18 15 12 9 6"/></svg>`;

export async function montar(raiz) {
  let tipos = [];
  let tarjetas = [];
  let pagina = 1;
  let ocupado = false;

  // El bloque del panel y sus acciones: «panel/tarjetas» decide si se ve y
  // «personal/*» qué se puede modificar dentro.
  const puedeTipos = puedeEditar("panel", "tarjetas") && puedeEditar("personal", "tipos");
  const puedeEliminar = puedeEditar("panel", "tarjetas") && puedeEditar("personal", "operar");
  const puedeAbrirPersonal = puedeVer("personal", "ver");

  raiz.innerHTML = `
    <div class="panel-tabs" role="tablist" aria-label="Control de tarjetas de sellos">
      <button class="panel-tab activo" type="button" role="tab" data-ptab="clientes"
              aria-selected="true" aria-controls="ptab-clientes">Clientes con tarjetas</button>
      <button class="panel-tab" type="button" role="tab" data-ptab="editar"
              aria-selected="false" aria-controls="ptab-editar">${
                puedeTipos ? "Editar mis tarjetas" : "Tarjetas de sellos"
              }</button>
    </div>
    <div id="ptab-clientes" role="tabpanel">
      <div class="pt-filtros pe-filtros">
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
    </div>
    <div id="ptab-editar" class="oculto" role="tabpanel"><div class="dash-vacio">Cargando tarjetas…</div></div>`;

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

  /** Sellos de la vista previa; el primero es uno conseguido (con el símbolo elegido).
      La última casilla es el sello de regalo, igual que en la tarjeta real. */
  function puntosVista(meta, simboloClave, capa) {
    const simbolo = SIMBOLO[simboloClave] || "✓";
    const cubierta = CAPA_VALIDA.has(capa) ? capa : "";
    const sellos = Array.from({ length: limitarMeta(meta) }, (_, i) => (i === 0
      ? `<span class="tj-sello tj-lleno" style="--i:0">${simbolo}</span>`
      : `<span class="tj-sello${cubierta ? ` tj-capa-${cubierta}` : ""}"></span>`)).join("");
    return `${sellos}<span class="tj-sello tj-sello-regalo" aria-hidden="true"></span>`;
  }

  function opcionesSimbolo(nombre, elegido) {
    return ICONOS.map((op) => `
      <label class="pe-ficha">
        <input type="radio" name="${nombre}" value="${op.clave}" ${elegido === op.clave ? "checked" : ""} />
        <span class="pe-ficha-simbolo" aria-hidden="true">${op.simbolo}</span><span>${op.nombre}</span>
      </label>`).join("");
  }

  function opcionesCubierta(nombre, elegida) {
    const muestra = (valor, clase, titulo, interior = "") => `
      <label class="pe-muestra-op" title="${e(titulo)}">
        <input type="radio" name="${nombre}" value="${valor}" ${(elegida || "") === valor ? "checked" : ""}
               aria-label="${e(titulo)}" />
        <span class="tj-sello pe-muestra ${clase}" aria-hidden="true">${interior}</span>
      </label>`;
    return muestra("", "", "Sin cubierta", "–")
      + CAPAS.map((c) => muestra(c.clave, `tj-capa-${c.clave}`, c.nombre)).join("");
  }

  /** Tarjeta-formulario: todo se edita encima de la propia tarjeta. */
  function htmlEditor(tipo, nueva = false, soloLectura = false) {
    const id = tipo.id;
    const iconos = iconosServicio(tipo);
    const meta = limitarMeta(tipo.meta);
    return `
      <form class="tj tj-adm tj-edit ${tipo.activo ? "tj-activa" : "tj-retirada"}${
              nueva ? " pe-nueva" : ""}${soloLectura ? " solo-lectura" : ""}"
            data-tipo="${id}" ${nueva ? "id=\"pe-nueva-form\" hidden" : ""} autocomplete="off">
        ${htmlDecoracion(iconos)}
        <div class="tj-cab">
          <div class="tj-titulos">
            <p class="tj-etq">${nueva ? "NUEVA TARJETA DE SELLOS" : "TARJETA DE SELLOS"}</p>
            ${soloLectura ? `
            <div class="pe-campo pe-campo-nombre">
              <span class="pe-nombre pe-nombre-texto">${e(tipo.nombre)}</span>
            </div>` : `
            <label class="pe-campo pe-campo-nombre">
              <input class="pe-nombre" name="nombre" maxlength="100" required value="${e(tipo.nombre)}"
                     placeholder="Nombre (ej.: Gel semipermanente)" aria-label="Nombre de la tarjeta" />
              ${icono.lapiz(14)}
            </label>`}
            <span class="tj-estado" data-pe="estado">${nueva ? "Nueva" : tipo.activo ? "Activa" : "Retirada"}</span>
          </div>
          <div class="tj-cab-acciones" data-pe="medallones">${htmlMedallones(iconos)}</div>
        </div>

        <div class="tj-progreso pe-progreso">
          ${soloLectura ? `
          <span class="pe-paso pe-paso-texto">${meta}</span>` : `
          <div class="pe-paso">
            <button type="button" data-paso="-1" aria-label="Un sello menos">−</button>
            <input name="meta" type="number" min="1" max="20" value="${meta}" required aria-label="Sellos necesarios" />
            <button type="button" data-paso="1" aria-label="Un sello más">+</button>
          </div>`}
          <span>sellos necesarios</span>
        </div>
        <div class="tj-sellos" data-pe="puntos" aria-hidden="true">${puntosVista(meta, tipo.icono, tipo.capa)}</div>

        <div class="tj-premio">
          <span class="tj-premio-icono" aria-hidden="true"></span>
          ${soloLectura ? `
          <div class="pe-campo pe-campo-premio">
            <span class="tj-premio-etiqueta">PREMIO</span>
            <span class="pe-premio pe-premio-texto">${e(tipo.premio)}</span>
          </div>` : `
          <label class="pe-campo pe-campo-premio">
            <span class="tj-premio-etiqueta">PREMIO</span>
            <input class="pe-premio" name="premio" maxlength="200" required value="${e(tipo.premio)}"
                   placeholder="Ej.: Diseño de uñas de regalo" aria-label="Premio" />
            ${icono.lapiz(14)}
          </label>`}
        </div>

        ${soloLectura ? "" : `
        <div class="pe-pie">
          <button class="pe-chip" type="button" data-pe-sellos aria-expanded="false">${icono.capas(15)}Sellos</button>
          <label class="pe-interruptor" title="Permitir nuevas activaciones">
            <input type="checkbox" name="activo" ${tipo.activo ? "checked" : ""}
                   ${RETIRADOS.has(tipo.slug) ? "disabled" : ""} />
            <span class="pe-interruptor-pista" aria-hidden="true"></span>
            <span class="pe-interruptor-texto">Nuevas activaciones</span>
          </label>
          <span class="pe-pie-acciones">
            ${nueva
              ? `<button class="btn btn-mini btn-contorno" type="button" data-pe-cancelar>Cancelar</button>`
              : `<button class="tj-mas pe-borrar" type="button" data-eliminar-tipo="${id}"
                         aria-label="Eliminar tarjeta" title="Eliminar tarjeta">${icono.papelera(15)}</button>`}
            <button class="btn btn-mini btn-dorado" type="submit" data-pe-guardar ${nueva ? "" : "disabled"}>
              ${nueva ? "Crear tarjeta" : "Guardar"}</button>
          </span>
        </div>

        <div class="tj-pop pe-pop" hidden role="group" aria-label="Aspecto de los sellos">
          <div class="tj-pop-cab"><strong>Aspecto de los sellos</strong>
            <button class="tj-pop-x" type="button" data-pe-cerrar aria-label="Cerrar">${icono.equis(16)}</button></div>
          <p class="pe-pop-t">Símbolo del sello conseguido</p>
          <div class="pe-fichas">${opcionesSimbolo(`pt-icono-${id}`, tipo.icono || "check")}</div>
          <p class="pe-pop-t">Cubierta de los sellos pendientes</p>
          <div class="pe-muestras">${opcionesCubierta(`pt-capa-${id}`, tipo.capa || "")}</div>
          <button class="btn btn-mini btn-contorno" type="button" data-pe-cerrar>Listo</button>
        </div>`}
      </form>`;
  }

  function pintarEditor() {
    const zona = $("#ptab-editar", raiz);
    const soloLectura = !puedeTipos;
    zona.innerHTML = `
      ${soloLectura
        ? `<p class="nota-solo-lectura">Tu cuenta puede consultar las tarjetas, pero no modificarlas.</p>`
        : ""}
      <div class="pe-barra">
        <p class="nota pe-ayuda">${soloLectura
          ? "Así ve la clienta cada tarjeta del catálogo."
          : "Edita nombre, sellos y premio directamente sobre la tarjeta. Lo que ves es lo que verá la clienta."}</p>
        ${soloLectura ? "" : `<button class="btn btn-mini btn-dorado" id="pt-nueva-abrir" type="button">${icono.mas(14)}Nueva tarjeta</button>`}
      </div>
      <div class="pe-rejilla">
        ${soloLectura ? "" : htmlEditor(TIPO_NUEVO, true)}
        ${tipos.map((tipo) => htmlEditor(tipo, false, soloLectura)).join("")}
      </div>
      ${tipos.length ? "" : `<div class="dash-vacio">No hay tipos de tarjeta configurados.</div>`}`;

    if (soloLectura) return;

    const formularioNuevo = $("#pe-nueva-form", raiz);
    $("#pt-nueva-abrir", raiz).onclick = () => {
      formularioNuevo.hidden = false;
      formularioNuevo.scrollIntoView({ behavior: "smooth", block: "nearest" });
      formularioNuevo.querySelector('input[name="nombre"]').focus({ preventScroll: true });
    };

    raiz.querySelectorAll("form[data-tipo]").forEach((formulario) => {
      const nueva = formulario.dataset.tipo === "nueva";
      enlazarEditor(formulario, nueva ? null : tipos.find((t) => String(t.id) === formulario.dataset.tipo));
    });
  }

  function enlazarEditor(formulario, tipo) {
    const nueva = !tipo;
    const id = nueva ? "nueva" : tipo.id;
    const q = (selector) => formulario.querySelector(selector);
    const pop = q(".tj-pop");
    const guardar = q("[data-pe-guardar]");
    const firma = () => JSON.stringify([...new FormData(formulario).entries()]);
    let inicial = firma();
    let ultimoPuntos = "";
    let ultimoMedallon = "";

    const refrescar = () => {
      const datos = new FormData(formulario);
      const meta = limitarMeta(datos.get("meta"));
      const simbolo = String(datos.get(`pt-icono-${id}`) || "check");
      const capa = String(datos.get(`pt-capa-${id}`) || "");
      const clavePuntos = `${meta}|${simbolo}|${capa}`;
      if (clavePuntos !== ultimoPuntos) {
        ultimoPuntos = clavePuntos;
        q('[data-pe="puntos"]').innerHTML = puntosVista(meta, simbolo, capa);
      }
      // El medallón y la marca de agua siguen al nombre (para tarjetas nuevas) o al tipo.
      const iconos = iconosServicio({ slug: tipo?.slug, nombre: String(datos.get("nombre") || "") });
      const claveMedallon = iconos.join("|");
      if (claveMedallon !== ultimoMedallon) {
        ultimoMedallon = claveMedallon;
        q('[data-pe="medallones"]').innerHTML = htmlMedallones(iconos);
        const marca = q(".tj-marca-agua");
        if (marca) marca.src = `img/ico-${iconos[0]}.webp`;
      }
      const activo = datos.get("activo") === "on";
      const estado = q('[data-pe="estado"]');
      if (!nueva) estado.textContent = activo ? "Activa" : "Retirada";
      formulario.classList.toggle("tj-retirada", !activo);
      formulario.classList.toggle("tj-activa", activo);
      if (!nueva) guardar.disabled = firma() === inicial;
    };
    ultimoPuntos = ""; ultimoMedallon = "";
    formulario.addEventListener("input", refrescar);
    formulario.addEventListener("change", refrescar);

    // Contador de sellos (− / +)
    formulario.querySelectorAll("[data-paso]").forEach((boton) => {
      boton.onclick = () => {
        const campo = q('input[name="meta"]');
        campo.value = limitarMeta(Number(campo.value) + Number(boton.dataset.paso));
        refrescar();
      };
    });

    // Panel flotante con símbolo y cubierta
    const alternar = (abrir) => {
      pop.hidden = !abrir;
      q("[data-pe-sellos]").setAttribute("aria-expanded", String(abrir));
    };
    q("[data-pe-sellos]").onclick = () => alternar(pop.hidden);
    formulario.querySelectorAll("[data-pe-cerrar]").forEach((b) => { b.onclick = () => alternar(false); });
    formulario.onkeydown = (evento) => { if (evento.key === "Escape") alternar(false); };

    if (nueva) {
      q("[data-pe-cancelar]").onclick = () => {
        formulario.hidden = true;
        formulario.reset();
        alternar(false);
        refrescar();
      };
      formulario.onsubmit = (evento) => {
        evento.preventDefault();
        const datos = new FormData(formulario);
        const cuerpo = {
          nombre: String(datos.get("nombre") || "").trim(),
          premio: String(datos.get("premio") || "").trim(),
          meta: limitarMeta(datos.get("meta")),
          icono: String(datos.get("pt-icono-nueva") || "check"),
          capa: String(datos.get("pt-capa-nueva") || "") || null,
        };
        ejecutar(async () => {
          const creado = await conReintento(() => post("/tarjetas/tipos", cuerpo));
          await cargarTipos();
          if (clientesCargadas) cargarTarjetas();
          aviso(`Tarjeta «${creado.nombre}» creada`, "ok");
        });
      };
      return;
    }

    formulario.onsubmit = (evento) => {
      evento.preventDefault();
      const tipoId = Number(tipo.id);
      const datos = new FormData(formulario);
      const cambios = {
        nombre: String(datos.get("nombre") || "").trim(),
        premio: String(datos.get("premio") || "").trim(),
        meta: limitarMeta(datos.get("meta")),
        icono: String(datos.get(`pt-icono-${tipoId}`) || "check"),
        capa: String(datos.get(`pt-capa-${tipoId}`) || "") || null,
        activo: datos.get("activo") === "on",
      };
      ejecutar(async () => {
        // Es una asignación completa: repetirla es seguro si se corta la red.
        const actualizado = await conReintento(() => patch(`/tarjetas/tipos/${tipoId}`, cambios));
        tipos = tipos.map((t) => (Number(t.id) === tipoId ? actualizado : t));
        pintarEditor();
        pintarOpcionesTipos();
        aviso("Tarjeta actualizada", "ok");
      });
    };

    q("[data-eliminar-tipo]").onclick = () => {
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
  }

  function pintarOpcionesTipos() {
    const seleccion = $("#pt-filtro-tipo", raiz);
    const actual = seleccion.value;
    seleccion.innerHTML = `<option value="">Todos los tipos</option>` + tipos
      .map((tipo) => `<option value="${e(tipo.slug)}">${e(tipo.nombre)}</option>`)
      .join("");
    seleccion.value = actual;
  }

  /** Números de página visibles: primera, última y un tramo alrededor de la actual. */
  function numerosPagina(actual, total) {
    if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
    const elegidos = [...new Set([1, total, actual - 1, actual, actual + 1])]
      .filter((n) => n >= 1 && n <= total)
      .sort((a, b) => a - b);
    return elegidos.flatMap((n, i) => (
      i && n - elegidos[i - 1] > 1 ? [null, n] : [n]
    ));
  }

  function htmlPaginacion(desde, cuantas, totalPaginas) {
    const botones = numerosPagina(pagina, totalPaginas).map((n) => (n === null
      ? `<span class="pt-pag-puntos" aria-hidden="true">…</span>`
      : `<button class="pt-pag-btn${n === pagina ? " activo" : ""}" type="button"
           data-pagina="${n}" aria-label="Página ${n}"
           ${n === pagina ? 'aria-current="page"' : ""}>${n}</button>`)).join("");
    return `
      <nav class="pt-paginacion" aria-label="Páginas de tarjetas" tabindex="-1">
        <span class="pt-pag-info">Mostrando ${desde + 1}–${desde + cuantas} de ${tarjetas.length}</span>
        <div class="pt-pag-botones">
          <button class="pt-pag-btn pt-pag-flecha" type="button" data-pagina="${pagina - 1}"
            aria-label="Página anterior" ${pagina === 1 ? "disabled" : ""}>${CHEVRON_IZQ}</button>
          <span class="pt-pag-numeros">${botones}</span>
          <span class="pt-pag-actual">${pagina} / ${totalPaginas}</span>
          <button class="pt-pag-btn pt-pag-flecha" type="button" data-pagina="${pagina + 1}"
            aria-label="Página siguiente" ${pagina === totalPaginas ? "disabled" : ""}>${CHEVRON_DER}</button>
        </div>
      </nav>`;
  }

  function pintarListado() {
    const zona = $("#pt-lista", raiz);
    if (!tarjetas.length) {
      pagina = 1;
      zona.innerHTML = `<div class="dash-vacio">No hay tarjetas con esos filtros.</div>`;
      return;
    }
    const totalPaginas = Math.ceil(tarjetas.length / POR_PAGINA);
    pagina = Math.min(Math.max(1, pagina), totalPaginas);
    const desde = (pagina - 1) * POR_PAGINA;
    const visibles = tarjetas.slice(desde, desde + POR_PAGINA);
    zona.innerHTML = `<div class="pe-listado">${visibles.map((t) => {
      const id = Number(t.id);
      const estado = ESTADOS[t.estado] || { texto: t.estado, badge: "badge-gris" };
      const telefono = t.cliente_telefono || "";
      const sellos = Math.max(0, Number(t.sellos) || 0);
      const meta = Math.max(0, Number(t.meta) || 0);
      const pct = meta ? Math.min(100, Math.round((sellos / meta) * 100)) : 0;
      const medallon = iconosServicio(t)[0];
      return `
        <article class="pe-fila tj-${e(t.estado)}">
          <img class="pe-fila-med" src="img/ico-${medallon}.webp" alt="" />
          <div class="pe-fila-info">
            <strong>${e(t.cliente_nombre)}</strong>
            <span>${e(t.nombre)} · ${e(telefono || "Sin teléfono")}</span>
            <div class="pe-fila-prog" aria-label="${sellos} de ${meta} sellos">
              <div class="tj-barra"><i style="--pct:${pct}%"></i></div><small>${sellos}/${meta}</small>
            </div>
          </div>
          <span class="badge ${estado.badge}">${e(estado.texto)}</span>
          <div class="pe-fila-acciones">
            ${telefono && puedeAbrirPersonal ? `<a class="btn btn-mini btn-contorno"
               href="#/personal?telefono=${encodeURIComponent(telefono)}">Ver tarjeta</a>` : ""}
            ${puedeEliminar ? `<button class="btn btn-mini btn-rojo-contorno" type="button"
                    data-eliminar="${id}">Eliminar</button>` : ""}
          </div>
        </article>`;
    }).join("")}</div>${totalPaginas > 1 ? htmlPaginacion(desde, visibles.length, totalPaginas) : ""}`;

    zona.querySelectorAll("[data-pagina]").forEach((boton) => {
      boton.onclick = () => {
        const destino = Number(boton.dataset.pagina);
        if (!destino || destino === pagina) return;
        pagina = destino;
        pintarListado();
        // Mantiene el foco en la paginación y sube al inicio de la lista.
        zona.querySelector(".pt-paginacion")?.focus({ preventScroll: true });
        if (zona.getBoundingClientRect().top < 56) {
          zona.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      };
    });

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

  // Pestaña inicial: clientes con tarjeta. Se pide al abrir el Panel junto con
  // los tipos del catálogo, que alimentan el filtro y el editor.
  let clientesCargadas = false;
  let tiposCargados = false;

  raiz.querySelectorAll("[data-ptab]").forEach((boton) => {
    boton.onclick = () => {
      const activa = boton.dataset.ptab;
      raiz.querySelectorAll("[data-ptab]").forEach((otro) => {
        const seleccionado = otro.dataset.ptab === activa;
        otro.classList.toggle("activo", seleccionado);
        otro.setAttribute("aria-selected", String(seleccionado));
      });
      $("#ptab-clientes", raiz).classList.toggle("oculto", activa !== "clientes");
      $("#ptab-editar", raiz).classList.toggle("oculto", activa !== "editar");
      if (activa === "clientes" && !clientesCargadas) {
        clientesCargadas = true;
        zonaCargando($("#pt-lista", raiz), "Cargando tarjetas…");
        cargarTarjetas();
      }
      if (activa === "editar" && !tiposCargados) {
        tiposCargados = true;
        zonaCargando($("#ptab-editar", raiz), "Cargando tarjetas…");
        cargarTipos();
      }
    };
  });

  // Los filtros vuelven a la primera página; "Actualizar" conserva la actual.
  const filtrarDesdeCero = () => ejecutar(() => {
    pagina = 1;
    return cargarTarjetas();
  });
  $("#pt-recargar", raiz).onclick = () => ejecutar(cargarTarjetas);
  $("#pt-filtro-tipo", raiz).onchange = filtrarDesdeCero;
  $("#pt-filtro-estado", raiz).onchange = filtrarDesdeCero;

  clientesCargadas = true;
  tiposCargados = true;
  zonaCargando($("#pt-lista", raiz), "Cargando tarjetas…");
  // El catálogo se carga siempre: en solo lectura alimenta el filtro y la
  // vista previa de las tarjetas.
  await Promise.all([cargarTarjetas(), cargarTipos()]);
}
