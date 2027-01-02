// Detalle de cita: ver, editar servicio/horario, completar o cancelar.
// Equivalente a src/app/cita/[id].tsx.

import { get, patch } from "../api.js?v=49";
import {
  $, $$, aviso, confirmar, desdeISO, escapeHtml, etiqueta, hora, usd, importe,
  etiquetaMoneda, normalizarMoneda, convertirMoneda,
  badgeCita, textoSubtipo, marcarReprogramadas, nombreCorto, esReprogramada,
  combinables, compatible, duracionTxt, mostrarCategoria, normalizarClave,
  esPorUnidad, unidadesTxt, pluralUnidad, nombreAdicional,
  etiquetasAdicionales,
} from "../util.js?v=58";
import { puedeEditar } from "../permisos.js?v=3";
import { icono, icoCategoria } from "../iconos.js?v=65";
import { crearSelectorDia, crearHorarios, consultaDisponibilidad } from "./componentes.js?v=53";
import { mostrarExitoReprogramar } from "../modal-exito.js?v=56";
import { selectorMoneda, conectarSelectorMoneda } from "../moneda-switch.js?v=2";
import {
  etiquetaOpcionPago, normalizarOpcionPago, precioCobro, textoPagoCita,
  selectorPagoLinea, conectarSelectorPagoLinea, resumenCobroPago,
  resumenPagoServicios,
} from "../opciones-pago.js?v=7";
import {
  MAPPINGS, MAPPING_DEFECTO, usaMapping, normalizarMapping, textoMapping,
} from "../mapping.js?v=1";

export async function render(raiz, params, query) {
  // Día desde el que se abrió la cita. Se propaga en los enlaces internos para
  // que «Volver» regrese a la agenda exactamente al mismo día. Si se abre la
  // cita directamente, se usa la fecha de la propia cita como referencia.
  const fechaParam = query?.get("fecha");
  const fechaParamValida = /^\d{4}-\d{2}-\d{2}$/.test(fechaParam || "") ? fechaParam : "";

  let cita = await get(`/citas/${params.id}`);
  const fechaOrigen = fechaParamValida || String(cita.inicio || "").slice(0, 10);
  const sufijoFecha = /^\d{4}-\d{2}-\d{2}$/.test(fechaOrigen)
    ? `?fecha=${encodeURIComponent(fechaOrigen)}`
    : "";
  const volver = sufijoFecha ? `#/agenda${sufijoFecha}` : "#/agenda";
  let grupo = null;
  if (cita.grupo_id) {
    try {
      grupo = await get(`/citas?grupo_id=${encodeURIComponent(cita.grupo_id)}`);
    } catch { /* seguimos sin la reserva */ }
  }
  let servicio = null;
  let empleados = [];
  let todosServicios = [];
  // La tasa del Panel se usa al previsualizar el cambio de USD a CUP. Las
  // citas antiguas conservan tasa 1 porque la migración las creó en USD.
  const [configMoneda, catalogoEmpleados, catalogoServicios] = await Promise.allSettled([
    get("/configuracion/monedas"),
    get("/empleados?solo_activos=true"),
    get("/servicios?solo_activos=false"),
  ]);
  const tasaCup = configMoneda.status === "fulfilled"
    ? Number(configMoneda.value?.tasa_cambio_cup || 0)
    : 0;
  if (catalogoEmpleados.status === "fulfilled") {
    empleados = catalogoEmpleados.value;
  }
  if (catalogoServicios.status === "fulfilled") {
    // El catálogo completo incluye el servicio de la cita (aunque esté dado
    // de baja), así que no hace falta pedirlo dos veces.
    todosServicios = catalogoServicios.value;
    servicio = todosServicios.find((s) => s.id === cita.servicio_id) || null;
  }

  let reprogramando = false;
  let guardandoEdicion = false;
  let servicioNuevo = servicio;
  let subtipoNuevo = cita.subtipo;
  let mappingNuevo = normalizarMapping(servicio, cita.mapping);
  let adicionalesNuevos = new Set(cita.adicional_ids || []);
  let empleadoNuevo = cita.empleado_id;
  let monedaEditada = normalizarMoneda(cita.moneda);
  // Si el administrador acciona el interruptor durante la edición, al volver a
  // CUP se usa la tasa vigente del Panel en lugar de la tasa guardada antigua.
  let monedaTocada = false;
  let opcionPagoEditada = normalizarOpcionPago(cita.opcion_pago);
  // Modalidad de pago de cada adicional seleccionado en la edición.
  let adicionalesPagoEditados = {};
  // Cantidad elegida por adicional (solo los vendidos por unidad). Una cita
  // antigua puede no tener cantidad guardada: se pide al editar.
  let adicionalesCantidades = {};
  // Clienta seleccionada durante la edición y estado del buscador.
  let clienteNuevo = cita.cliente_id;
  let clienteNombreNuevo = cita.cliente_nombre;
  let buscandoCliente = false;
  let consultaCliente = "";
  let resultadosCliente = [];
  let temporizadorCliente = null;
  let busquedaClienteSeq = 0;

  function guardarOpcionesAdicionales(deCita) {
    const mapa = {};
    const cantidades = {};
    (deCita.adicionales_detalle || []).forEach((d) => {
      mapa[d.servicio_id] = normalizarOpcionPago(d.opcion_pago);
      if (d.cantidad != null) cantidades[d.servicio_id] = Number(d.cantidad);
    });
    (deCita.adicional_ids || []).forEach((id) => {
      if (!(id in mapa)) mapa[id] = normalizarOpcionPago(deCita.opcion_pago);
    });
    adicionalesPagoEditados = mapa;
    adicionalesCantidades = cantidades;
    opcionPagoEditada = normalizarOpcionPago(deCita.opcion_pago);
  }

  function cantidadAdicional(id) {
    const valor = Number(adicionalesCantidades[id]);
    return Number.isFinite(valor) && valor >= 1 ? valor : null;
  }

  function unidadesExtra(s) {
    if (!esPorUnidad(s)) return 1;
    return cantidadAdicional(s.id) ?? Number(s.cantidad_min || 1);
  }

  function faltaCantidadAdicional(s) {
    return esPorUnidad(s) && cantidadAdicional(s.id) === null;
  }

  function nombreExtraEdicion(s) {
    if (!esPorUnidad(s)) return s.nombre;
    const cantidad = cantidadAdicional(s.id);
    return cantidad == null
      ? s.nombre
      : nombreAdicional(s.nombre, cantidad, s.unidad);
  }

  function selectorCantidadEdicion(s) {
    const min = Number(s.cantidad_min || 1);
    const max = Number(s.cantidad_max || min);
    const actual = cantidadAdicional(s.id);
    const opciones = Array.from({ length: max - min + 1 }, (_, i) => min + i);
    const plural = pluralUnidad(s.unidad, 2);
    return `
      <div class="cantidad-adicional ${actual == null ? "cantidad-pendiente" : ""}">
        <div class="cantidad-adicional-titulo">Cantidad de ${escapeHtml(plural)} adicionales</div>
        <div class="chips cantidad-chips" role="group"
             aria-label="Cantidad de ${escapeHtml(plural)} adicionales">
          ${opciones.map((n) => `
            <button type="button" class="chip ${actual === n ? "activo" : ""}"
                    data-edit-cantidad="${s.id}" data-valor="${n}"
                    aria-pressed="${actual === n}">${n}</button>`).join("")}
        </div>
        <p class="nota cantidad-adicional-ayuda">Las 2 primeras ${escapeHtml(plural)} están incluidas en el servicio.</p>
        ${actual == null
          ? `<p class="error-txt cantidad-adicional-falta">Elige cuántas ${escapeHtml(plural)} adicionales para esta cita.</p>`
          : `<div class="cantidad-adicional-resumen">
              ${escapeHtml(unidadesTxt(actual, s.unidad))} ·
              +${usd(Number(s.precio) * actual)} ·
              +${escapeHtml(duracionTxt(Number(s.duracion_min) * actual))}
            </div>`}
      </div>`;
  }

  function opcionAdicionalEditada(id) {
    return normalizarOpcionPago(adicionalesPagoEditados[id] ?? opcionPagoEditada);
  }
  // Tasa de la previsualización: una cita que ya se cobra en CUP conserva la
  // tasa acordada; si el administrador vuelve a elegir CUP en la edición, se
  // usa la tasa vigente del Panel. Al pasar de USD a CUP también se usa la
  // tasa vigente.
  function tasaCobroVista() {
    if (monedaEditada !== "CUP") return 1;
    if (monedaTocada && tasaCup > 0) return tasaCup;
    const guardada = Number(cita.tasa_cambio);
    if (normalizarMoneda(cita.moneda) === "CUP" && guardada > 0) return guardada;
    return tasaCup;
  }
  const cupDisponible = () =>
    tasaCup > 0 || normalizarMoneda(cita.moneda) === "CUP";
  let fecha = desdeISO(cita.inicio);
  let slot = null;
  // Aviso bajo el horario cuando el tiempo elegido deja de ser posible.
  let notaHora = "";
  // Se descarta la respuesta de una comprobación de horario ya reemplazada.
  let solicitudHorarios = 0;
  let verificandoHorario = false;
  // El rol `usuario` solo puede consultar la cita: sin reprogramar, completar,
  // cancelar ni modificar sus servicios adicionales.
  const puedeEditarCita = puedeEditar("agenda", "editar");

  // ---------- Catálogo permitido en la edición ----------
  // La categoría de la cita queda fijada: solo se ofrecen servicios
  // principales de esa misma categoría (y el actual, aunque esté inactivo).
  function serviciosDeCategoria() {
    const categoria = servicioNuevo?.categoria || servicio?.categoria || "";
    return todosServicios
      .filter((s) =>
        !s.es_adicional &&
        normalizarClave(s.categoria) === normalizarClave(categoria) &&
        (s.activo || s.id === cita.servicio_id || s.id === servicioNuevo?.id)
      )
      .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  }

  function adicionalesDisponibles(principal) {
    if (!principal) return [];
    return todosServicios
      .filter((s) =>
        s.es_adicional && compatible(principal, s) &&
        (s.activo || adicionalesNuevos.has(s.id))
      )
      .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  }

  function specialistsAptas(principal = servicio, extras = cita.adicional_ids || []) {
    if (!principal) return [];
    const necesarios = new Set([principal.id, ...extras]);
    return empleados.filter((emp) =>
      [...necesarios].every((id) => (emp.servicio_ids || []).includes(id))
    );
  }

  function nombreEmpleado(id) {
    return empleados.find((e) => e.id === id)?.nombre || "";
  }

  function pintar() {
    const extras = etiquetasAdicionales(cita).join(", ");
    const subtipoTxt = textoSubtipo(cita.subtipo);
    const mappingTxt = textoMapping(cita.mapping);
    const pagoTxt = textoPagoCita(cita);
    const reprogCita = cita.estado === "programada" && (cita.reprogramada || esReprogramada(cita.id));
    // Una reserva enlazada solo lo es con dos o más citas. Si se eliminó una
    // compañera, la cita se trata como individual y no se pintan los botones
    // de reserva (antes se intentaban conectar y el elemento no existía).
    const enReserva = Boolean(grupo && grupo.length > 1);

    raiz.innerHTML = `
      <div class="vista-cab">
        <span class="vista-ico">${icono.calendario(22)}</span>
        <h1 class="vista-titulo">Detalles de la Cita</h1>
        <a class="detalle-volver" href="${volver}" aria-label="Volver a la agenda"><span class="flecha" aria-hidden="true">←</span> Volver</a>
      </div>

      <div class="cita-card cita-detalle">
        <div class="cita-cab">
          <span class="cita-hora">${icono.reloj(15)}${hora(cita.inicio)}–${hora(cita.fin)}</span>
          <span class="cita-etiquetas">
            ${cita.archivada ? `<span class="badge badge-dorado">Archivada</span>` : enReserva ? `<span class="badge badge-dorado">Enlazada</span>` : ""}
            ${reprogCita
              ? `<span class="badge badge-reprogramada">Reprogramada</span>`
              : badgeCita(cita)}
          </span>
        </div>
        <div class="cita-principal">
          <a class="cita-cliente" href="#/clientes/${cita.cliente_id}">${icono.personas(16)}${escapeHtml(cita.cliente_nombre)}</a>
          <span class="cita-precio">${importe(cita.precio_total_moneda ?? cita.precio_total, cita.moneda)}<small>${etiquetaMoneda(cita.moneda)}</small></span>
        </div>
        <div class="cita-info">
          <span class="cita-linea">${icono.calendario(14)}<span>${escapeHtml(etiqueta(desdeISO(cita.inicio)))}</span></span>
          <span class="cita-linea">${icono.etiqueta(14)}<span>${escapeHtml(cita.servicio_nombre)}</span></span>
          ${subtipoTxt ? `<span class="cita-linea cita-subtipo">${icono.capas(14)}<span>${escapeHtml(subtipoTxt)}</span></span>` : ""}
          ${mappingTxt ? `<span class="cita-linea cita-mapping">${icono.capas(14)}<span>${escapeHtml(mappingTxt)}</span></span>` : ""}
          ${extras ? `<span class="cita-linea cita-adicional">${icono.mas(14)}<span>${escapeHtml(extras)}</span></span>` : ""}
          <span class="cita-linea">${icono.usuario(14)}<span>Con ${escapeHtml(cita.empleado_nombre)}</span></span>
          ${pagoTxt ? `<span class="cita-linea cita-opcion">${icono.dolar(14)}<span>${escapeHtml(pagoTxt)}</span></span>` : ""}
          ${normalizarMoneda(cita.moneda) === "CUP" ? `
            <span class="cita-linea">${icono.dolar(14)}<span>
              Tasa 1 USD = ${Number(cita.tasa_cambio).toLocaleString("en-US", { maximumFractionDigits: 4 })} CUP
              · equivale a ${usd(cita.precio_total)} USD
            </span></span>` : ""}
        </div>
        ${cita.notas ? `<div class="cita-nota">“${escapeHtml(cita.notas)}”</div>` : ""}
      </div>

      ${enReserva ? `
        <section class="form-seccion reserva-grupo">
          <div class="form-seccion-cab">
            <span class="form-seccion-ico">${icono.lista(17)}</span>
            <div class="form-seccion-textos">
              <p class="form-seccion-titulo">${cita.archivada ? "Reserva archivada" : "Reserva enlazada"} (${grupo.length} servicios)</p>
              <p class="form-seccion-sub">Los servicios se gestionan juntos.</p>
            </div>
          </div>
          <div class="reserva-lista">
            ${grupo.map((g) => `
              <a class="reserva-item ${g.id === cita.id ? "propia" : ""}" href="#/cita/${g.id}${sufijoFecha}">
                <span class="reserva-hora">${icono.reloj(14)}${hora(g.inicio)}</span>
                <span class="reserva-datos">
                  <span class="reserva-servicio">${escapeHtml(g.servicio_nombre)}${textoSubtipo(g.subtipo) ? ` · ${escapeHtml(textoSubtipo(g.subtipo))}` : ""}${textoMapping(g.mapping) ? ` · ${escapeHtml(textoMapping(g.mapping))}` : ""}</span>
                  <span class="reserva-sub">${escapeHtml(g.empleado_nombre)}${normalizarOpcionPago(g.opcion_pago) !== "catalogo" ? ` · ${escapeHtml(etiquetaOpcionPago(g.opcion_pago))}` : ""}</span>
                </span>
                ${g.id === cita.id ? `<span class="reserva-aqui">Esta</span>` : badgeCita(g)}
              </a>`).join("")}
          </div>
          ${puedeEditarCita && grupo.some((g) => g.estado === "programada") ? `
            <div class="fila-btns reserva-acciones">
              <button class="btn btn-suave-ok" id="btn-completar-reserva" type="button">${icono.check(15)}Completar reserva</button>
              <button class="btn btn-suave-peligro" id="btn-cancelar-reserva" type="button">${icono.equis(15)}Cancelar reserva</button>
            </div>` : ""}
        </section>` : ""}

      <div class="fila-btns detalle-ficha">
        <a class="btn btn-suave btn-bloque" href="#/clientes/${cita.cliente_id}">${icono.personas(15)}Ver ficha de la clienta</a>
      </div>

      ${cita.estado === "programada" && puedeEditarCita ? `
        <div class="detalle-acciones">
          <button class="btn btn-suave-dorado btn-bloque" id="btn-reprogramar" type="button"
                  aria-expanded="${reprogramando}">
            ${icono.lapiz(15)}${reprogramando ? "Cerrar edición" : "Editar cita"}
          </button>
          <div class="fila-btns">
            <button class="btn btn-suave-ok" id="btn-completar" type="button">${icono.check(15)}Completar cita</button>
            <button class="btn btn-suave-peligro" id="btn-cancelar" type="button">${icono.equis(15)}Cancelar cita</button>
          </div>
        </div>` : ""}

      <div id="zona-reprogramar"></div>`;

    // Acciones sobre TODA la reserva enlazada
    if (puedeEditarCita && enReserva && grupo.some((g) => g.estado === "programada")) {
      const pendientes = grupo.filter((g) => g.estado === "programada").length;
      $("#btn-completar-reserva").onclick = async () => {
        if (!(await confirmar("Completar reserva",
          `Se completarán las ${pendientes} cita${pendientes === 1 ? "" : "s"} programadas de ${cita.cliente_nombre}.`,
          "Sí, completar todo"))) return;
        try {
          grupo = await patch(`/citas/grupo/${cita.grupo_id}/completar`);
          cita = grupo.find((g) => g.id === cita.id) || cita;
          aviso("Reserva completada", "ok");
          pintar();
        } catch (e) { aviso(e.message, "error"); }
      };
      $("#btn-cancelar-reserva").onclick = async () => {
        if (!(await confirmar("Cancelar reserva",
          `Se cancelarán las ${pendientes} cita${pendientes === 1 ? "" : "s"} programadas de ${cita.cliente_nombre}.`,
          "Sí, cancelar todo"))) return;
        try {
          grupo = await patch(`/citas/grupo/${cita.grupo_id}/cancelar`);
          cita = grupo.find((g) => g.id === cita.id) || cita;
          aviso("Reserva cancelada", "ok");
          pintar();
        } catch (e) { aviso(e.message, "error"); }
      };
    }

    if (puedeEditarCita && cita.estado === "programada") {
      $("#btn-completar").onclick = async () => {
        if (await confirmar("Completar cita",
          `${cita.cliente_nombre} · ${hora(cita.inicio)}`, "Sí, completar")) {
          try {
            await patch(`/citas/${cita.id}/completar`);
            aviso("Cita completada", "ok");
            location.hash = "#/agenda";
          } catch (e) { aviso(e.message, "error"); }
        }
      };
      $("#btn-cancelar").onclick = async () => {
        if (await confirmar("Cancelar cita",
          `${cita.cliente_nombre} · ${hora(cita.inicio)}`, "Sí, cancelar")) {
          try {
            await patch(`/citas/${cita.id}/cancelar`);
            aviso("Cita cancelada", "ok");
            location.hash = "#/agenda";
          } catch (e) { aviso(e.message, "error"); }
        }
      };
      $("#btn-reprogramar").onclick = () => {
        reprogramando = !reprogramando;
        notaHora = "";
        if (reprogramando) {
          monedaEditada = normalizarMoneda(cita.moneda);
          monedaTocada = false;
          guardarOpcionesAdicionales(cita);
          servicioNuevo = todosServicios.find((s) => s.id === cita.servicio_id) || servicio;
          subtipoNuevo = cita.subtipo;
          mappingNuevo = normalizarMapping(servicioNuevo, cita.mapping);
          adicionalesNuevos = new Set(cita.adicional_ids || []);
          empleadoNuevo = cita.empleado_id;
          clienteNuevo = cita.cliente_id;
          clienteNombreNuevo = cita.cliente_nombre;
          buscandoCliente = false;
          consultaCliente = "";
          resultadosCliente = [];
          clearTimeout(temporizadorCliente);
          fecha = desdeISO(cita.inicio);
          // Mantener la hora actual permite corregir solo el servicio sin
          // tener que volver a elegir día y hora, aunque la cita ya haya
          // empezado (se corrige lo que realmente se hizo).
          slot = { inicio: cita.inicio, fin: cita.fin };
        } else {
          slot = null;
        }
        pintar();
        if (reprogramando) {
          requestAnimationFrame(() => $("#zona-reprogramar")?.scrollIntoView({
            behavior: "smooth", block: "start",
          }));
        }
      };
      if (reprogramando) pintarReprogramar();
    }
  }

  function actualizarNotaHora() {
    const nota = $("#nota-hora");
    if (!nota) return;
    nota.textContent = notaHora;
    nota.classList.toggle("oculto", !notaHora);
  }

  function pintarReprogramar() {
    const caja = $("#zona-reprogramar");
    if (!caja) return;
    // Al repintar, cualquier comprobación de horario anterior queda obsoleta.
    solicitudHorarios += 1;
    verificandoHorario = false;

    if (!servicioNuevo) {
      caja.innerHTML = `
        <div class="tarjeta detalle-reprogramar">
          <div class="paso-titulo" style="margin-top:0">Editar cita</div>
          <p class="error-txt">No se pudo cargar el servicio de esta cita. Actualiza la página e inténtalo de nuevo.</p>
          <div class="fila-btns">
            <button class="btn btn-suave" id="btn-deshacer" type="button">Cerrar</button>
          </div>
        </div>`;
      $("#btn-deshacer").onclick = () => {
        reprogramando = false;
        slot = null;
        pintar();
      };
      return;
    }

    const categoria = servicioNuevo.categoria || "";
    const yaEmpezo = new Date(cita.inicio).getTime() < Date.now() - 15 * 60 * 1000;
    const listaServicios = serviciosDeCategoria();
    const extrasDisponibles = adicionalesDisponibles(servicioNuevo);
    const aptas = specialistsAptas(servicioNuevo, [...adicionalesNuevos]);
    if (!aptas.some((e) => e.id === empleadoNuevo)) {
      empleadoNuevo = aptas.length === 1 ? aptas[0].id : null;
      // Con una sola especialista se conserva la hora para comprobarla con ella;
      // si hay varias, hay que elegir y el horario se vuelve a calcular.
      if (!empleadoNuevo) slot = null;
    }
    const extrasElegidos = extrasDisponibles.filter((s) => adicionalesNuevos.has(s.id));
    const totalDuracion = (servicioNuevo.duracion_min || 0) +
      extrasElegidos.reduce((n, s) => n + Number(s.duracion_min || 0) * unidadesExtra(s), 0);
    const opcionPago = normalizarOpcionPago(opcionPagoEditada);
    const opcionDeExtra = (s) => opcionAdicionalEditada(s.id);
    const totalCatalogo = Number(servicioNuevo.precio || 0) +
      extrasElegidos.reduce((n, s) => n + Number(s.precio || 0) * unidadesExtra(s), 0);
    const totalPrecio = Math.round(
      (precioCobro(servicioNuevo.precio, servicioNuevo.pct_trabajadora, opcionPago) +
        extrasElegidos.reduce(
          (n, s) => n + precioCobro(
            Number(s.precio || 0) * unidadesExtra(s),
            s.pct_trabajadora,
            opcionDeExtra(s),
          ), 0
        )) * 100
    ) / 100;
    const opcionesTodas = [opcionPago, ...extrasElegidos.map((s) => opcionDeExtra(s))];
    const pagoTextoEdicion = resumenPagoServicios([
      { nombre: servicioNuevo.nombre, opcion_pago: opcionPago },
      ...extrasElegidos.map((s) => ({ nombre: nombreExtraEdicion(s), opcion_pago: opcionDeExtra(s) })),
    ]);
    // Solo se desactiva la moneda cuando el total real es $0.
    const sinCobro = totalPrecio === 0;
    const subtipos = servicioNuevo.subtipos || [];
    const etiquetaSubtipo = categoria === "Pestañas"
      ? "Tipo de pestaña"
      : categoria === "Cejas" ? "Color de tinte" : "Tipo";
    const conMapping = usaMapping(servicioNuevo);
    if (conMapping && !MAPPINGS.includes(mappingNuevo)) mappingNuevo = MAPPING_DEFECTO;
    const iconoCat = icoCategoria(categoria);

    caja.innerHTML = `
      <div class="form-vista detalle-reprogramar">
        <div class="reprog-cab">
          <span class="form-seccion-ico">${icono.lapiz(17)}</span>
          <div class="form-seccion-textos">
            <p class="form-seccion-titulo">Editar cita</p>
            <p class="form-seccion-sub">${yaEmpezo
              ? "Cita ya iniciada: puedes corregir la clienta y los servicios; la hora se mantiene."
              : "Cambia la clienta, el servicio, los adicionales, la especialista o el horario."}</p>
          </div>
        </div>

        <section class="form-seccion">
          <div class="form-seccion-cab">
            <span class="form-seccion-ico">${icono.personas(17)}</span>
            <div class="form-seccion-textos">
              <p class="form-seccion-titulo">Clienta</p>
              <p class="form-seccion-sub">${grupo && grupo.length > 1
                ? "Si la cambias, se aplica a las citas programadas de esta reserva."
                : "Puedes cambiarla si la cita se agendó a nombre de otra persona."}</p>
            </div>
            <button class="btn btn-contorno btn-mini" id="btn-cambiar-cliente" type="button">
              ${buscandoCliente ? "Cerrar" : "Cambiar"}
            </button>
          </div>
          <div class="tarjeta" style="border-color:var(--gold);display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 12px;margin-top:8px">
            <div style="font-weight:600">${escapeHtml(clienteNombreNuevo || "Clienta")}</div>
            ${clienteNuevo !== cita.cliente_id
              ? `<span class="badge badge-dorado">Cambiada</span>`
              : ""}
          </div>
          ${buscandoCliente ? `
            <div class="campo-ico" style="margin-top:10px">
              ${icono.lupa()}
              <input class="input" id="editar-buscar-cliente" autocomplete="off"
                     placeholder="Buscar por nombre o teléfono"
                     value="${escapeHtml(consultaCliente)}" />
            </div>
            <div id="editar-resultados-cliente" style="margin-top:6px"></div>` : ""}
        </section>

        <section class="form-seccion">
          <div class="form-seccion-cab">
            <span class="form-seccion-ico">
              ${iconoCat ? `<img class="reprog-cat-ico" src="${iconoCat}" alt="" />` : icono.etiqueta(17)}
            </span>
            <div class="form-seccion-textos">
              <p class="form-seccion-titulo">Servicio</p>
              <p class="form-seccion-sub">Solo puedes cambiar de servicio dentro de esta categoría.</p>
            </div>
            <span class="reprog-candado" title="La categoría no se puede cambiar">
              ${icono.candado(12)}${escapeHtml(mostrarCategoria(categoria) || "Sin categoría")}
            </span>
          </div>

          <div class="servicios-lista" role="radiogroup" aria-label="Servicio de la cita">
            ${listaServicios.map((s) => {
              const actual = servicioNuevo.id === s.id;
              return `
                <button type="button" class="sel-card reprog-servicio ${actual ? "activo" : ""}"
                        data-servicio="${s.id}" role="radio" aria-checked="${actual}">
                  <span class="reprog-servicio-cab">
                    <span class="sel-titulo">${escapeHtml(s.nombre)}${s.activo ? "" : " (inactivo)"}</span>
                    ${actual ? `<span class="reprog-marca">${icono.check(12)}Actual</span>` : ""}
                  </span>
                  <span class="sel-meta">${usd(s.precio)} USD · ${duracionTxt(s.duracion_min)}</span>
                </button>`;
            }).join("")}
          </div>

          ${subtipos.length ? `
            <div class="paso-titulo">${etiquetaSubtipo}</div>
            <div class="radio-fila">
              ${subtipos.map((t) => `
                <button type="button" class="radio-op ${subtipoNuevo === t ? "activo" : ""}" data-edit-subtipo="${escapeHtml(t)}">
                  ${escapeHtml(t.length === 1 ? `Tipo ${t}` : t)}
                </button>`).join("")}
            </div>` : ""}
          ${conMapping ? `
            <div class="paso-titulo">Mapping</div>
            <div class="radio-fila">
              ${MAPPINGS.map((m) => `
                <button type="button" class="radio-op ${mappingNuevo === m ? "activo" : ""}" data-edit-mapping="${m}">
                  ${m}
                </button>`).join("")}
            </div>` : ""}
        </section>

        ${extrasDisponibles.length ? `
          <section class="form-seccion">
            <div class="form-seccion-cab">
              <span class="form-seccion-ico">${icono.mas(17)}</span>
              <div class="form-seccion-textos">
                <p class="form-seccion-titulo">Adicionales</p>
                <p class="form-seccion-sub">Opcional. Se suman al servicio y al total.</p>
              </div>
            </div>
            <div class="adicionales-lista">
              ${extrasDisponibles.map((s) => {
                const elegido = adicionalesNuevos.has(s.id);
                const porUnidad = esPorUnidad(s);
                const meta = porUnidad
                  ? `+${duracionTxt(s.duracion_min)} por ${escapeHtml(s.unidad)} · ${usd(s.precio)} por ${escapeHtml(s.unidad)}`
                  : `+${duracionTxt(s.duracion_min)} · ${usd(s.precio)}`;
                const nombre = elegido && porUnidad && cantidadAdicional(s.id) != null
                  ? nombreAdicional(s.nombre, cantidadAdicional(s.id), s.unidad)
                  : s.nombre;
                return `
                  <div class="adicional-bloque">
                    <label class="adicional-op ${elegido ? "activo" : ""}">
                      <input type="checkbox" data-edit-adicional="${s.id}" ${elegido ? "checked" : ""}>
                      <span class="adicional-datos">
                        <span class="adicional-nombre">${escapeHtml(nombre)}${s.activo ? "" : " (inactivo)"}</span>
                        <span class="adicional-meta">${meta}</span>
                      </span>
                    </label>
                    ${elegido && porUnidad ? selectorCantidadEdicion(s) : ""}
                  </div>`;
              }).join("")}
            </div>
          </section>` : ""}

        <section class="form-seccion">
          <div class="form-seccion-cab">
            <span class="form-seccion-ico">${icono.usuario(17)}</span>
            <div class="form-seccion-textos">
              <p class="form-seccion-titulo">Especialista</p>
              <p class="form-seccion-sub">Solo aparecen quienes realizan esta combinación.</p>
            </div>
          </div>
          ${aptas.length ? `
            <div class="chips" id="chips-repro">
              ${aptas.map((e) => `
                <button type="button" class="chip ${empleadoNuevo === e.id ? "activo" : ""}" data-id="${e.id}">
                  ${escapeHtml(nombreCorto(e.nombre))}
                </button>`).join("")}
            </div>` : `<div class="vacio">Ninguna especialista realiza esta combinación de servicios.</div>`}
        </section>

        <section class="form-seccion">
          <div class="form-seccion-cab">
            <span class="form-seccion-ico">${icono.porcentaje(17)}</span>
            <div class="form-seccion-textos">
              <p class="form-seccion-titulo">Pago por servicio</p>
              <p class="form-seccion-sub">El principal y cada adicional pueden tener su propia modalidad.${grupo && grupo.length > 1
                ? " El principal se aplica a las citas programadas de la reserva."
                : ""}</p>
            </div>
            <span class="opcion-pago-cobro">${resumenCobroPago(opcionesTodas, totalCatalogo, totalPrecio)}</span>
          </div>
          <div class="pago-servicios">
            <div class="pago-linea" data-pago-linea data-pago-tipo="principal">
              <div class="pago-linea-info">
                <span class="pago-linea-nombre">${escapeHtml(servicioNuevo.nombre)}</span>
                <span class="pago-linea-detalle">Principal · ${usd(servicioNuevo.precio)} USD</span>
              </div>
              ${selectorPagoLinea(opcionPago, { etiqueta: servicioNuevo.nombre })}
            </div>
            ${extrasElegidos.map((s) => {
              const cantidad = unidadesExtra(s);
              const precio = Number(s.precio || 0) * cantidad;
              const nombre = nombreExtraEdicion(s);
              const detalle = esPorUnidad(s)
                ? `Adicional · ${unidadesTxt(cantidad, s.unidad)} · ${usd(precio)} USD`
                : `Adicional · ${usd(precio)} USD`;
              return `
              <div class="pago-linea pago-linea-extra" data-pago-linea data-pago-tipo="extra" data-pago-extra="${s.id}">
                <div class="pago-linea-info">
                  <span class="pago-linea-nombre">${escapeHtml(nombre)}</span>
                  <span class="pago-linea-detalle">${escapeHtml(detalle)}</span>
                </div>
                ${selectorPagoLinea(opcionDeExtra(s), { etiqueta: nombre })}
              </div>`;
            }).join("")}
          </div>
        </section>

        <section class="form-seccion moneda-cobro">
          <div class="form-seccion-cab">
            <span class="form-seccion-ico">${icono.dolar(17)}</span>
            <div class="form-seccion-textos">
              <p class="form-seccion-titulo">Moneda de cobro</p>
              <p class="form-seccion-sub">${sinCobro
                ? "No aplica: el total a cobrar es $0.00."
                : "La clienta puede pagar en USD o en CUP. El catálogo sigue en USD."}</p>
            </div>
          </div>
          <div class="selector-moneda-bicolor">
            ${selectorMoneda(monedaEditada, {
              cupDeshabilitada: !cupDisponible(),
              deshabilitada: sinCobro,
            })}
          </div>
          ${sinCobro
            ? `<p class="nota" style="margin:8px 0 0">No aplica: el total a cobrar es <b>$0.00</b>.</p>`
            : `<p class="nota" style="margin:8px 0 0">
                Se cobrará <b>${importe(convertirMoneda(totalPrecio, monedaEditada, tasaCobroVista()), monedaEditada)} ${etiquetaMoneda(monedaEditada)}</b>
                (${usd(totalPrecio)} USD)
                ${monedaEditada === "CUP"
                  ? ` · tasa 1 USD = ${tasaCobroVista().toLocaleString("en-US", { maximumFractionDigits: 4 })} CUP`
                  : ""}.
                ${grupo && grupo.length > 1
                  ? " El cambio se aplica a las citas programadas de esta reserva."
                  : ""}
              </p>
              ${!cupDisponible() ? `
                <p class="nota" style="margin:4px 0 0;color:var(--danger)">
                  No se pudo cargar la tasa de cambio del Panel. Por ahora solo se puede cobrar en USD.
                </p>` : ""}`}
        </section>

        <section class="form-seccion">
          <div class="form-seccion-cab">
            <span class="form-seccion-ico">${icono.reloj(17)}</span>
            <div class="form-seccion-textos">
              <p class="form-seccion-titulo">Día y hora</p>
              <p class="form-seccion-sub">Se comprueba la disponibilidad al cambiar el servicio.</p>
            </div>
          </div>
          <p class="reprog-hora-actual">${icono.reloj(13)} Hora actual de la cita: <b>${hora(cita.inicio)}</b></p>
          ${empleadoNuevo
            ? `<div id="sel-dia" style="margin-top:8px"></div>
               <p class="reprog-aviso ${notaHora ? "" : "oculto"}" id="nota-hora" role="status">${escapeHtml(notaHora)}</p>
               <div id="sel-hora" style="margin-top:8px"></div>`
            : `<p class="nota">Elige una especialista para ver los horarios.</p>`}
        </section>

        <div class="resumen-caja reprog-resumen">
          <div class="linea"><b>Total:</b> ${importe(convertirMoneda(totalPrecio, monedaEditada, tasaCobroVista()), monedaEditada)} ${etiquetaMoneda(monedaEditada)} · ${duracionTxt(totalDuracion)}</div>
          ${pagoTextoEdicion ? `<div class="linea">${escapeHtml(pagoTextoEdicion)}</div>` : ""}
          ${!sinCobro && monedaEditada === "CUP"
            ? `<div class="linea"><b>Equivalente:</b> ${usd(totalPrecio)} USD · tasa 1 USD = ${tasaCobroVista().toLocaleString("en-US", { maximumFractionDigits: 4 })} CUP</div>`
            : ""}
          <div class="linea"><b>Servicio:</b> ${escapeHtml(servicioNuevo.nombre)}${textoSubtipo(subtipoNuevo) ? ` · ${escapeHtml(textoSubtipo(subtipoNuevo))}` : ""}${conMapping && textoMapping(mappingNuevo) ? ` · ${escapeHtml(textoMapping(mappingNuevo))}` : ""}</div>
          ${extrasElegidos.length ? `<div class="linea"><b>Adicionales:</b> ${escapeHtml(extrasElegidos.map((s) => nombreExtraEdicion(s)).join(", "))}</div>` : ""}
          ${empleadoNuevo ? `<div class="linea"><b>Especialista:</b> ${escapeHtml(nombreEmpleado(empleadoNuevo))}</div>` : ""}
        </div>

        <p class="error-txt oculto" id="error-editar"></p>
        <div class="fila-btns">
          <button class="btn btn-suave" id="btn-deshacer" type="button">Cancelar</button>
          <button class="btn btn-dorado" id="btn-confirmar" type="button" disabled>Guardar cambios</button>
        </div>
      </div>`;

    conectarSelectorMoneda(caja, (nueva) => {
      monedaEditada = normalizarMoneda(nueva);
      monedaTocada = true;
      pintarReprogramar();
    });
    $$("[data-pago-linea]", caja).forEach((fila) => {
      conectarSelectorPagoLinea(fila, (nueva) => {
        if (fila.dataset.pagoExtra) {
          adicionalesPagoEditados[Number(fila.dataset.pagoExtra)] = nueva;
        } else {
          opcionPagoEditada = nueva;
        }
        pintarReprogramar();
      });
    });

    function actualizarConfirmar() {
      const btn = $("#btn-confirmar");
      if (!btn) return;
      const faltaTipo = Boolean(servicioNuevo?.subtipos?.length && !subtipoNuevo);
      const faltaCantidad = extrasElegidos.some((s) => faltaCantidadAdicional(s));
      btn.disabled = guardandoEdicion || verificandoHorario || !slot ||
        !empleadoNuevo || faltaTipo || faltaCantidad;
      btn.title = faltaCantidad
        ? "Elige la cantidad de cada adicional por unidad"
        : "";
      btn.textContent = guardandoEdicion
        ? "Guardando…"
        : verificandoHorario ? "Comprobando horario…" : "Guardar cambios";
    }

    // ---------- Cambiar de servicio (misma categoría) ----------
    $$("[data-servicio]", caja).forEach((boton) => {
      boton.onclick = () => {
        const id = Number(boton.dataset.servicio);
        if (id === servicioNuevo?.id) return;
        servicioNuevo = todosServicios.find((s) => s.id === id) || null;
        const permitidos = servicioNuevo?.subtipos || [];
        subtipoNuevo = permitidos.length === 1
          ? permitidos[0]
          : permitidos.includes(subtipoNuevo) ? subtipoNuevo : null;
        mappingNuevo = normalizarMapping(servicioNuevo, mappingNuevo);
        // No conservar adicionales que la API rechazaría con el nuevo servicio.
        adicionalesNuevos = new Set(
          [...adicionalesNuevos].filter((adicionalId) => {
            const extra = todosServicios.find((s) => s.id === adicionalId);
            return extra && servicioNuevo && compatible(servicioNuevo, extra);
          })
        );
        // Se conserva la hora elegida: al pintar se comprueba si sigue siendo
        // posible y, si no, se limpia y se muestran las horas alternativas.
        notaHora = "";
        pintar();
      };
    });

    $$("[data-edit-subtipo]", caja).forEach((boton) => {
      boton.onclick = () => {
        subtipoNuevo = boton.dataset.editSubtipo;
        $$("[data-edit-subtipo]", caja).forEach((b) =>
          b.classList.toggle("activo", b === boton)
        );
        actualizarConfirmar();
      };
    });

    $$("[data-edit-mapping]", caja).forEach((boton) => {
      boton.onclick = () => {
        mappingNuevo = boton.dataset.editMapping;
        $$("[data-edit-mapping]", caja).forEach((b) =>
          b.classList.toggle("activo", b === boton)
        );
        actualizarConfirmar();
      };
    });

    $$("[data-edit-adicional]", caja).forEach((input) => {
      input.onchange = () => {
        const id = Number(input.dataset.editAdicional);
        const extra = todosServicios.find((s) => s.id === id);
        if (input.checked) {
          adicionalesNuevos.add(id);
          if (!(id in adicionalesPagoEditados)) {
            adicionalesPagoEditados[id] = normalizarOpcionPago(opcionPagoEditada);
          }
          if (esPorUnidad(extra) && cantidadAdicional(id) === null) {
            adicionalesCantidades[id] = Number(extra.cantidad_min || 1);
          }
        } else {
          adicionalesNuevos.delete(id);
          delete adicionalesPagoEditados[id];
          delete adicionalesCantidades[id];
        }
        // Cambia la duración total: se vuelve a comprobar la hora elegida.
        pintar();
      };
    });

    $$("[data-edit-cantidad]", caja).forEach((chip) => {
      chip.onclick = () => {
        const id = Number(chip.dataset.editCantidad);
        const extra = todosServicios.find((s) => s.id === id);
        const valor = Number(chip.dataset.valor);
        if (!extra || !adicionalesNuevos.has(id) || !Number.isFinite(valor)) return;
        const min = Number(extra.cantidad_min || 1);
        const max = Number(extra.cantidad_max || min);
        adicionalesCantidades[id] = Math.min(max, Math.max(min, valor));
        // Cambia la duración total: se vuelve a comprobar la hora elegida.
        pintar();
      };
    });

    $$("#chips-repro .chip").forEach((chip) => {
      chip.onclick = () => {
        empleadoNuevo = Number(chip.dataset.id);
        // Se mantiene la hora elegida para comprobarla con la nueva especialista.
        notaHora = "";
        pintar();
      };
    });

    // ---------- Cambiar de clienta ----------
    function pintarResultadosClientes() {
      const cajaResultados = $("#editar-resultados-cliente");
      if (!cajaResultados) return;
      const texto = consultaCliente.trim();
      if (!texto) { cajaResultados.innerHTML = ""; return; }
      if (texto.length < 2) {
        cajaResultados.innerHTML = `<p class="nota">Escribe al menos 2 letras.</p>`;
        return;
      }
      cajaResultados.innerHTML = resultadosCliente.length
        ? resultadosCliente.map((c) => `
            <button type="button" class="lista-fila" data-cliente="${c.id}">
              <span class="lista-principal">${escapeHtml(c.nombre)}</span>
              <span class="lista-secundario">${escapeHtml(c.telefono || "Sin teléfono")}</span>
            </button>`).join("")
        : `<p class="nota">Sin resultados.</p>`;
      $$("[data-cliente]", cajaResultados).forEach((fila) => {
        fila.onclick = () => {
          const c = resultadosCliente.find((x) => x.id === Number(fila.dataset.cliente));
          if (!c) return;
          clienteNuevo = c.id;
          clienteNombreNuevo = c.nombre;
          buscandoCliente = false;
          consultaCliente = "";
          resultadosCliente = [];
          clearTimeout(temporizadorCliente);
          pintarReprogramar();
        };
      });
    }

    async function buscarClientesEdicion(texto) {
      if (!buscandoCliente) return;
      if (texto.length < 2) {
        resultadosCliente = [];
        pintarResultadosClientes();
        return;
      }
      const secuencia = ++busquedaClienteSeq;
      try {
        const lista = await get(`/clientes?q=${encodeURIComponent(texto)}`);
        if (secuencia !== busquedaClienteSeq || !buscandoCliente
            || consultaCliente.trim() !== texto) return;
        resultadosCliente = lista;
        pintarResultadosClientes();
      } catch (e) {
        if (secuencia !== busquedaClienteSeq || !buscandoCliente) return;
        const cajaResultados = $("#editar-resultados-cliente");
        if (cajaResultados) {
          cajaResultados.innerHTML = `<p class="nota">${escapeHtml(
            e.message || "No se pudo buscar la clienta."
          )}</p>`;
        }
      }
    }

    $("#btn-cambiar-cliente").onclick = () => {
      buscandoCliente = !buscandoCliente;
      if (buscandoCliente) {
        consultaCliente = "";
        resultadosCliente = [];
      }
      clearTimeout(temporizadorCliente);
      pintarReprogramar();
      if (buscandoCliente) {
        requestAnimationFrame(() => $("#editar-buscar-cliente")?.focus());
      }
    };
    const inputCliente = $("#editar-buscar-cliente");
    if (inputCliente) {
      inputCliente.oninput = (e) => {
        consultaCliente = e.target.value;
        clearTimeout(temporizadorCliente);
        temporizadorCliente = setTimeout(
          () => buscarClientesEdicion(consultaCliente.trim()), 300
        );
      };
      if (consultaCliente.trim()) {
        pintarResultadosClientes();
        if (consultaCliente.trim().length >= 2) {
          buscarClientesEdicion(consultaCliente.trim());
        }
      }
    }

    // ---------- Horarios ----------
    let recargarHorarios = async () => {};
    if (empleadoNuevo && servicioNuevo) {
      const selectorDia = crearSelectorDia($("#sel-dia"), fecha, (nueva) => {
        fecha = nueva;
        slot = null;
        notaHora = "";
        selectorDia.actualizar(nueva);
        actualizarNotaHora();
        recargarHorarios();
        actualizarConfirmar();
      }, { noRetroceder: true });
      const horarios = crearHorarios($("#sel-hora"), "Elige una hora disponible.");
      recargarHorarios = async () => {
        const solicitud = ++solicitudHorarios;
        const hermanas = (grupo || []).filter((g) => g.id !== cita.id && g.estado !== "cancelada");
        const excluir = hermanas.map((g) => ({ inicio: g.inicio, fin: g.fin }));
        const incluir = hermanas
          .filter((g) => {
            const otra = todosServicios.find((s) => s.id === g.servicio_id);
            return combinables(servicioNuevo.categoria, otra?.categoria || "");
          })
          .map((g) => g.inicio);
        // Si se intenta conservar una hora, se pide a la API como inicio exacto
        // (puede no caer en la rejilla de 15 min) para comprobar que cabe.
        const horaElegida = slot?.inicio ?? null;
        const continuaciones = [...new Set([
          ...incluir,
          ...(horaElegida ? [horaElegida] : []),
        ])];
        const adicionalIds = [...adicionalesNuevos];
        const adicionalCantidades = adicionalIds.map((id) => {
          const extra = todosServicios.find((s) => s.id === id);
          return esPorUnidad(extra) ? unidadesExtra(extra) : 1;
        });
        verificandoHorario = true;
        actualizarConfirmar();
        const resultado = await horarios.cargar(
          () => consultaDisponibilidad({
            empleadoId: empleadoNuevo,
            fecha,
            servicioId: servicioNuevo.id,
            adicionalIds,
            adicionalCantidades,
            excluirCitaId: cita.id,
            continuaciones,
          }),
          horaElegida,
          (elegido) => {
            slot = elegido;
            notaHora = "";
            actualizarNotaHora();
            actualizarConfirmar();
          },
          { excluir, incluir }
        );
        if (solicitud !== solicitudHorarios) return; // ya hay otra comprobación
        verificandoHorario = false;
        const mantieneOriginal = yaEmpezo &&
          horaElegida === cita.inicio && empleadoNuevo === cita.empleado_id;
        if (resultado && horaElegida &&
            !resultado.slots.some((s) => s.inicio === horaElegida)) {
          if (mantieneOriginal) {
            // La cita ya se hizo con esa hora: se conserva aunque la agenda de
            // hoy ya no la ofrezca. La API valida los cruces reales.
            notaHora = "";
            actualizarNotaHora();
            if (!resultado.slots.length) {
              horarios.limpiar(
                `Se mantiene la hora original de la cita (${hora(horaElegida)}).`
              );
            }
          } else {
            slot = null;
            const motivo = cita.inicio === horaElegida && cita.empleado_id === empleadoNuevo
              ? `La nueva duración no cabe a las ${hora(horaElegida)} con esta especialista.`
              : `Las ${hora(horaElegida)} ya no están disponibles con estos cambios.`;
            notaHora = `${motivo} No se movió ninguna otra cita. Elige otra hora u otro día, prueba otra especialista, o reduce la cantidad / quita el adicional.`;
            actualizarNotaHora();
            requestAnimationFrame(() => $("#nota-hora")?.scrollIntoView({
              behavior: "smooth", block: "nearest",
            }));
          }
        }
        actualizarConfirmar();
      };
      recargarHorarios();
    }

    $("#btn-deshacer").onclick = () => {
      reprogramando = false;
      guardandoEdicion = false;
      buscandoCliente = false;
      consultaCliente = "";
      resultadosCliente = [];
      clearTimeout(temporizadorCliente);
      slot = null;
      notaHora = "";
      pintar();
    };

    $("#btn-confirmar").onclick = async () => {
      if (guardandoEdicion || !slot || !empleadoNuevo || !servicioNuevo) return;
      const antes = {
        inicio: cita.inicio,
        empleadoId: cita.empleado_id,
        empleada: cita.empleado_nombre,
        adicionales: new Set(cita.adicional_ids || []),
        cantidades: { ...adicionalesCantidades },
      };
      const clienteCambiada = clienteNuevo !== cita.cliente_id;
      const servicioGuardado = servicioNuevo;
      const pagoNuevo = normalizarOpcionPago(opcionPagoEditada);
      const pagoPrincipalCambiado = pagoNuevo !== normalizarOpcionPago(cita.opcion_pago);
      const opcionesOriginales = {};
      (cita.adicionales_detalle || []).forEach((d) => {
        opcionesOriginales[d.servicio_id] = normalizarOpcionPago(d.opcion_pago);
      });
      const extrasElegidosGuardar = adicionalesDisponibles(servicioGuardado)
        .filter((s) => adicionalesNuevos.has(s.id));
      if (extrasElegidosGuardar.some((s) => faltaCantidadAdicional(s))) return;
      const adicionalesPagoNuevos = extrasElegidosGuardar.map((s) => ({
        servicio_id: s.id,
        opcion_pago: opcionAdicionalEditada(s.id),
      }));
      const adicionalesCantidadNuevas = extrasElegidosGuardar
        .filter((s) => esPorUnidad(s))
        .map((s) => ({
          servicio_id: s.id,
          cantidad: cantidadAdicional(s.id),
        }));
      const extrasPagoCambiados = extrasElegidosGuardar.some((s) => {
        const original = opcionesOriginales[s.id]
          ?? normalizarOpcionPago(cita.opcion_pago);
        return opcionAdicionalEditada(s.id) !== original;
      });
      const pagoCambiado = pagoPrincipalCambiado || extrasPagoCambiados;
      guardandoEdicion = true;
      actualizarConfirmar();
      try {
        cita = await patch(`/citas/${cita.id}`, {
          cliente_id: clienteNuevo,
          servicio_id: servicioGuardado.id,
          adicional_ids: [...adicionalesNuevos],
          adicionales_cantidad: adicionalesCantidadNuevas,
          subtipo: subtipoNuevo || null,
          mapping: usaMapping(servicioGuardado)
            ? (mappingNuevo || MAPPING_DEFECTO)
            : null,
          inicio: slot.inicio,
          empleado_id: empleadoNuevo,
        });
        const monedaCambiada = monedaEditada !== normalizarMoneda(cita.moneda);
        const tasaVigente = monedaEditada === "CUP" && tasaCup > 0
          && Number(cita.tasa_cambio) !== tasaCup;
        const actualizarMoneda = monedaCambiada || (monedaTocada && tasaVigente);
        if (actualizarMoneda) {
          cita = await patch(`/citas/${cita.id}/moneda`, {
            moneda: monedaEditada,
            aplicar_grupo: Boolean(cita.grupo_id),
          });
        }
        if (pagoCambiado) {
          const cuerpoPago = { aplicar_grupo: Boolean(cita.grupo_id) };
          if (pagoPrincipalCambiado) cuerpoPago.opcion_pago = pagoNuevo;
          if (extrasPagoCambiados) cuerpoPago.adicionales_pago = adicionalesPagoNuevos;
          cita = await patch(`/citas/${cita.id}/opcion-pago`, cuerpoPago);
        }
        if ((actualizarMoneda || pagoCambiado || clienteCambiada) && cita.grupo_id) {
          try {
            grupo = await get(`/citas?grupo_id=${encodeURIComponent(cita.grupo_id)}`);
          } catch { /* se mantiene la reserva ya cargada */ }
        }
        guardarOpcionesAdicionales(cita);
        monedaTocada = false;
        clienteNuevo = cita.cliente_id;
        clienteNombreNuevo = cita.cliente_nombre;
        buscandoCliente = false;
        consultaCliente = "";
        resultadosCliente = [];
        clearTimeout(temporizadorCliente);
        const movida = antes.inicio !== cita.inicio;
        const adicionalesCambiados =
          adicionalesNuevos.size !== antes.adicionales.size
          || [...adicionalesNuevos].some((id) => !antes.adicionales.has(id))
          || extrasElegidosGuardar.some((s) =>
            esPorUnidad(s) && Number(antes.cantidades[s.id] ?? null) !== Number(cantidadAdicional(s.id))
          );
        servicio = todosServicios.find((s) => s.id === cita.servicio_id) || servicioGuardado;
        servicioNuevo = servicio;
        subtipoNuevo = cita.subtipo;
        mappingNuevo = normalizarMapping(servicio, cita.mapping);
        adicionalesNuevos = new Set(cita.adicional_ids || []);
        empleadoNuevo = cita.empleado_id;
        fecha = desdeISO(cita.inicio);
        if (grupo) grupo = grupo.map((g) => g.id === cita.id ? cita : g);
        if (movida) marcarReprogramadas([cita.id]);
        reprogramando = false;
        guardandoEdicion = false;
        slot = null;
        notaHora = "";
        pintar();
        if (movida) {
          await mostrarExitoReprogramar({
            cliente: cita.cliente_nombre,
            servicio: [cita.servicio_nombre, ...etiquetasAdicionales(cita)].join(" · "),
            antes: {
              fecha: etiqueta(desdeISO(antes.inicio)),
              hora: hora(antes.inicio),
              empleada: antes.empleada,
            },
            ahora: {
              fecha: etiqueta(desdeISO(cita.inicio)),
              hora: hora(cita.inicio),
              empleada: cita.empleado_nombre,
            },
          });
        } else if (adicionalesCambiados) {
          aviso(clienteCambiada
            ? "Cita actualizada: clienta y servicios adicionales"
            : "Servicios adicionales actualizados", "ok");
        } else {
          const cambios = [];
          if (clienteCambiada) cambios.push("clienta");
          if (pagoCambiado) cambios.push("opción de pago");
          if (monedaCambiada) cambios.push(`moneda (${monedaEditada})`);
          else if (actualizarMoneda) {
            cambios.push(`tasa 1 USD = ${tasaCobroVista().toLocaleString("en-US", { maximumFractionDigits: 4 })} CUP`);
          }
          aviso(cambios.length ? `Cita actualizada: ${cambios.join(" y ")}` : "Cita actualizada", "ok");
        }
      } catch (e) {
        guardandoEdicion = false;
        const error = $("#error-editar");
        if (error) {
          const mensaje = e.message || "No se pudo actualizar la cita.";
          const choqueNuevaClienta = e.status === 409 && clienteCambiada;
          error.textContent = e.status === 409
            ? choqueNuevaClienta
              ? `${mensaje} No se guardó el cambio; elige otra clienta u horario.`
              : `${mensaje} No se guardó el cambio ni se movió la otra cita. Elige otro horario o día, prueba otra especialista, reduce la cantidad o quita el adicional.`
            : mensaje;
          error.classList.remove("oculto");
        }
        actualizarConfirmar();
        recargarHorarios();
      }
    };
    actualizarConfirmar();
  }

  pintar();
}
