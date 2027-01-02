// Nueva cita / reserva: formulario en pasos + notas + resumen.
// Una misma clienta puede agendar de 1 a 3 servicios el mismo día en UNA sola
// operación. Reglas de horario (igual que la API):
// - Los servicios no se cruzan: cada uno empieza cuando termina el bloque
//   anterior (hora seguida) o más tarde, si esa hora ya está ocupada.
// - Única excepción: Pestañas se COMBINAN con Pedicura a la misma hora
//   (dos especialistas a la vez).
// Equivalente a src/app/cita/nueva.tsx.

import { get, post } from "../api.js?v=49";
import {
  $, $$, aviso, escapeHtml, aISO, etiqueta, hora, usd, importe, etiquetaMoneda,
  convertirMoneda, duracionTxt,
  compatible, combinables, textoSubtipo, mostrarCategoria, sumarDias, nombreCorto,
  compararCategorias, normalizarClave, esPorUnidad, unidadesAdicional,
  unidadesTxt, pluralUnidad, nombreAdicional,
} from "../util.js?v=58";
import { crearSelectorDia, crearHorarios, consultaDisponibilidad } from "./componentes.js?v=53";
import { icono, icoCategoria } from "../iconos.js?v=65";
import { mostrarExitoCita } from "../modal-exito.js?v=56";
import { selectorMoneda, conectarSelectorMoneda } from "../moneda-switch.js?v=2";
import {
  normalizarOpcionPago, precioCobro,
  selectorPagoLinea, conectarSelectorPagoLinea,
  resumenCobroPago, resumenPagoServicios,
} from "../opciones-pago.js?v=7";
import { puedeEditar } from "../permisos.js?v=3";
import {
  MAPPINGS, MAPPING_DEFECTO, usaMapping, textoMapping,
} from "../mapping.js?v=1";

const MAX_SERVICIOS = 3;

export async function render(raiz, _params, query) {
  // Agendar y archivar dependen de los permisos de la agenda.
  const archivar = query.get("archivar") === "1";
  if (!puedeEditar("agenda", archivar ? "archivar" : "nueva")) {
    raiz.innerHTML = `
      <div class="vista-cab"><h1 class="vista-titulo">${archivar ? "Archivar cita" : "Nueva cita"}</h1></div>
      <p class="error-txt">Tu cuenta no tiene permiso para ${archivar ? "archivar" : "agendar"} citas.</p>`;
    return;
  }
  const ayer = sumarDias(new Date(), -1);
  const [clientes, servicios, empleados, configMoneda] = await Promise.all([
    get("/clientes?limit=200"),
    get("/servicios?solo_activos=true"),
    // Al archivar también se ofrecen empleadas inactivas que sí realizaron el servicio.
    get(`/empleados?solo_activos=${archivar ? "false" : "true"}`),
    // Tasa USD → CUP. Si falla, se agenda solo en USD.
    get("/configuracion/monedas").catch(() => null),
  ]);
  const tasaCup = Number(configMoneda?.tasa_cambio_cup || 0);
  // Crear una clienta desde la agenda también depende de clientes/editar.
  const puedeCrearCliente = puedeEditar("clientes", "editar");

  let clienteId = query.get("cliente") ? Number(query.get("cliente")) : null;
  let clienteNombre = query.get("nombre") || (clienteId ? clientes.find((c) => c.id === clienteId)?.nombre : null);

  // Servicios ya sumados a la reserva (máximo 3, mismo día)
  let items = []; // {servicio, subtipo, mapping, extras:number[], extrasCantidad, empleadoId, slot}

  // Servicio en curso (el que se está configurando para sumarlo)
  let servicio = null;
  let subtipo = null;
  let mapping = null;
  let adicionales = new Set();
  // Unidades por adicional (solo los que se venden por unidad, p. ej. uñas).
  let cantidades = new Map();
  let empleadoId = null;
  let fecha = archivar ? ayer : new Date();
  let slot = null;
  let categoriaActiva = null;
  let buscarTemporizador = null;
  let agendando = false;
  // La clienta decide al final si paga en USD o en CUP. El catálogo sigue en
  // USD y la API guarda la tasa del día para calcular el importe en CUP.
  let moneda = "USD";
  // Modalidad de pago del borrador en curso: principal y cada adicional.
  let opcionPago = "catalogo";
  let extrasPago = new Map(); // servicio_id del adicional -> opción

  raiz.innerHTML = `
    <div class="vista-cab"><h1 class="vista-titulo">${archivar ? "Archivar cita" : "Nueva cita"}</h1></div>
    ${archivar ? `
      <div class="tarjeta" style="border-color:var(--gold);margin-bottom:14px">
        <div style="font-weight:700;color:var(--gold-dark)">Archivar cita ya realizada</div>
        <p class="nota" style="margin:4px 0 0">Elige un día anterior a hoy. La cita quedará completada y contará en Ganancias.</p>
      </div>` : ""}
    <div class="stepper-cita" role="list" aria-label="Pasos para agendar la cita">
      <section class="stepper-item" id="paso1" role="listitem">
        <span class="stepper-circulo" aria-hidden="true">1</span>
        <div class="stepper-cuerpo">
          <div class="stepper-etiqueta">Clienta</div>
          <div class="paso-contenido"></div>
        </div>
      </section>
      <section class="stepper-item" id="paso2" role="listitem">
        <span class="stepper-circulo" aria-hidden="true">2</span>
        <div class="stepper-cuerpo">
          <div class="stepper-etiqueta">Servicio</div>
          <div class="paso-contenido"></div>
        </div>
      </section>
      <section class="stepper-item oculto" id="paso-subtipo" role="listitem">
        <span class="stepper-circulo" aria-hidden="true">3</span>
        <div class="stepper-cuerpo">
          <div class="stepper-etiqueta">Tipo</div>
          <div class="paso-contenido"></div>
        </div>
      </section>
      <section class="stepper-item oculto" id="paso-mapping" role="listitem">
        <span class="stepper-circulo" aria-hidden="true">4</span>
        <div class="stepper-cuerpo">
          <div class="stepper-etiqueta">Mapping</div>
          <div class="paso-contenido"></div>
        </div>
      </section>
      <section class="stepper-item" id="paso3" role="listitem">
        <span class="stepper-circulo" aria-hidden="true">3</span>
        <div class="stepper-cuerpo">
          <div class="stepper-etiqueta">Adicionales <span class="stepper-nota">opcional</span></div>
          <div class="paso-contenido"></div>
        </div>
      </section>
      <section class="stepper-item" id="paso4" role="listitem">
        <span class="stepper-circulo" aria-hidden="true">4</span>
        <div class="stepper-cuerpo">
          <div class="stepper-etiqueta">Especialista</div>
          <div class="paso-contenido"></div>
        </div>
      </section>
      <section class="stepper-item" id="paso5" role="listitem">
        <span class="stepper-circulo" aria-hidden="true">5</span>
        <div class="stepper-cuerpo">
          <div class="stepper-etiqueta">Día y hora${archivar ? " (pasado)" : ""}</div>
          <div class="paso-contenido"></div>
        </div>
      </section>
      <section class="stepper-item" id="paso6" role="listitem">
        <span class="stepper-circulo" aria-hidden="true">6</span>
        <div class="stepper-cuerpo">
          <div class="stepper-etiqueta">Confirmar <span class="stepper-nota">pago, moneda y notas</span></div>
          <div class="paso-contenido">
            <div id="paso-reserva"></div>
            <div id="paso-opcion-pago"></div>
            <div id="paso-moneda"></div>
            <div id="paso-notas"></div>
            <div id="resumen-final"></div>
            <p class="error-txt oculto" id="error-cita"></p>
            <button class="btn btn-dorado btn-bloque" id="btn-agendar" type="button" disabled>${archivar ? "Archivar cita" : "Agendar cita"}</button>
          </div>
        </div>
      </section>
    </div>
    <div style="height:20px"></div>`;

  // ---------- Paso 1: clienta ----------
  function pintarPaso1() {
    const caja = $("#paso1 .paso-contenido");
    if (clienteId) {
      caja.innerHTML = `
        <div class="tarjeta" style="border-color:var(--gold);display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 12px">
          <div style="font-weight:600">${escapeHtml(clienteNombre || "Clienta")}</div>
          <button class="btn btn-contorno btn-mini" id="cambiar-clienta" type="button" style="flex:none">Cambiar</button>
        </div>`;
      $("#cambiar-clienta").onclick = () => {
        clienteId = null; clienteNombre = null; pintarPaso1(); actualizar();
      };
      return;
    }

    caja.innerHTML = `
      <div class="campo-ico">
        ${icono.lupa()}
        <input class="input" id="buscar-clienta" placeholder="Buscar por nombre o teléfono" />
      </div>
      <div id="resultados-clienta"></div>
      ${puedeCrearCliente ? `
      <button class="chip-enlace" id="nueva-clienta" type="button">＋ Crear clienta nueva</button>
      <form id="form-nueva-clienta" class="tarjeta oculto" style="margin-top:10px">
        <div class="campo">
          <label class="etiqueta">Nombre y apellido *</label>
          <div class="campo-ico">
            ${icono.usuario()}
            <input class="input" id="nc-nombre" />
          </div>
        </div>
        <div class="campo">
          <label class="etiqueta">Teléfono (opcional)</label>
          <div class="campo-ico">
            ${icono.telefono()}
            <input class="input" id="nc-telefono" placeholder="+53 5..." />
          </div>
        </div>
        <p class="error-txt oculto" id="nc-error"></p>
        <div class="fila-btns">
          <button class="btn btn-contorno" type="button" id="nc-cancelar">Volver</button>
          <button class="btn btn-dorado" type="submit">Crear</button>
        </div>
      </form>` : ""}`;

    $("#buscar-clienta").addEventListener("input", (e) => {
      clearTimeout(buscarTemporizador);
      const texto = e.target.value.trim();
      buscarTemporizador = setTimeout(() => buscarClientas(texto), 300);
    });

    if (!puedeCrearCliente) return;
    $("#nueva-clienta").onclick = () => $("#form-nueva-clienta").classList.toggle("oculto");
    $("#nc-cancelar").onclick = () => $("#form-nueva-clienta").classList.add("oculto");
    $("#form-nueva-clienta").onsubmit = async (e) => {
      e.preventDefault();
      const nombre = $("#nc-nombre").value.trim();
      const error = $("#nc-error");
      if (nombre.length < 2) {
        error.textContent = "Falta el nombre de la clienta (mínimo 2 letras).";
        error.classList.remove("oculto");
        return;
      }
      error.classList.add("oculto");
      try {
        const telefono = $("#nc-telefono").value.trim();
        const nueva = await post("/clientes", { nombre, telefono: telefono || null });
        clienteId = nueva.id;
        clienteNombre = nueva.nombre;
        aviso("Clienta creada", "ok");
        pintarPaso1(); actualizar();
      } catch (err) {
        error.textContent = err.message;
        error.classList.remove("oculto");
      }
    };

    async function buscarClientas(texto) {
      const caja = $("#resultados-clienta");
      if (!caja) return;
      if (texto.length < 2) { caja.innerHTML = ""; return; }
      const lista = await get(`/clientes?q=${encodeURIComponent(texto)}`);
      if (!caja.isConnected) return;
      caja.innerHTML = lista.length
        ? lista.map((c) => `
            <button type="button" class="lista-fila" data-id="${c.id}">
              <span class="lista-principal">${escapeHtml(c.nombre)}</span>
              <span class="lista-secundario">${escapeHtml(c.telefono || "Sin teléfono")}</span>
            </button>`).join("")
        : `<p class="nota">Sin resultados.</p>`;
      $$(".lista-fila", caja).forEach((fila) => {
        fila.onclick = () => {
          const c = lista.find((x) => x.id === Number(fila.dataset.id));
          clienteId = c.id; clienteNombre = c.nombre;
          pintarPaso1(); actualizar();
        };
      });
    }
  }

  // ---------- Servicios ya sumados a la reserva ----------
  function pintarReserva() {
    const caja = $("#paso-reserva");
    if (!items.length) { caja.innerHTML = ""; return; }
    caja.innerHTML = `
      <div class="paso-titulo">Reserva (${items.length}/${MAX_SERVICIOS})</div>
      ${items.map((it, i) => `
        <div class="tarjeta item-reserva" style="border-color:var(--gold)">
          <div>
            <div style="font-weight:600">${hora(it.slot.inicio)} · ${escapeHtml(it.servicio.nombre)}${textoSubtipo(it.subtipo) ? ` · ${escapeHtml(textoSubtipo(it.subtipo))}` : ""}${textoMapping(it.mapping) ? ` · ${escapeHtml(textoMapping(it.mapping))}` : ""}</div>
            <div class="nota">${escapeHtml(nombreEmpleado(it.empleadoId))}${etiquetasExtras(it).length ? ` + ${escapeHtml(etiquetasExtras(it).join(", "))}` : ""}</div>
          </div>
          <button class="btn btn-rojo-contorno btn-mini" data-quitar="${i}" type="button">✕</button>
        </div>`).join("")}
      ${items.length >= MAX_SERVICIOS ? `<p class="nota">Máximo ${MAX_SERVICIOS} servicios por reserva.</p>` : ""}`;
    $$("[data-quitar]", caja).forEach((btn) => {
      btn.onclick = () => {
        items.splice(Number(btn.dataset.quitar), 1);
        pintarReserva(); pintarPasosServicio(); recargarHorarios(); actualizar();
      };
    });
  }

  function nombreEmpleado(id) {
    return empleados.find((e) => e.id === id)?.nombre || "";
  }
  function etiquetaExtra(it, id) {
    const extra = servicios.find((s) => s.id === id);
    if (!extra) return "";
    if (!esPorUnidad(extra)) return extra.nombre;
    const cantidad = unidadesAdicional(extra, it.extrasCantidad?.[id]);
    return nombreAdicional(extra.nombre, cantidad, extra.unidad);
  }
  function etiquetasExtras(it) {
    return (it.extras || []).map((id) => etiquetaExtra(it, id)).filter(Boolean);
  }

  // ---------- Paso 2: servicio ----------
  function categoriasPrincipales() {
    const cats = new Set(
      servicios.filter((s) => !s.es_adicional).map((s) => s.categoria)
    );
    return [...cats].filter(Boolean).sort(compararCategorias);
  }

  function pintarPasosServicio() {
    const lleno = items.length >= MAX_SERVICIOS;
    $("#paso2 .paso-contenido").innerHTML = "";
    $("#paso-subtipo .paso-contenido").innerHTML = "";
    $("#paso-mapping .paso-contenido").innerHTML = "";
    $("#paso3 .paso-contenido").innerHTML = "";
    $("#paso4 .paso-contenido").innerHTML = "";
    $("#paso-agregar").innerHTML = "";
    // El paso 5 (día y hora) se crea una sola vez; solo se oculta si la
    // reserva ya tiene el máximo de servicios.
    cajaDia.classList.toggle("oculto", lleno);
    if (lleno) return;
    pintarPaso2(); pintarPasoSubtipo(); pintarPasoMapping(); pintarPaso3(); pintarPaso4(); pintarAgregar();
  }

  // Orden fijo de los servicios principales de la categoría Manicura al
  // agendar o archivar: Estándar, Soft Gel, Técnica Combinada y Dual System.
  const ORDEN_MANICURA = ["manicura", "manicura estandar", "soft gel", "tecnica combinada", "dual system"];
  function compararServiciosManicura(a, b) {
    const posicion = (nombre) => {
      const clave = normalizarClave(nombre);
      const i = ORDEN_MANICURA.indexOf(clave);
      return i < 0 ? ORDEN_MANICURA.length : i;
    };
    return posicion(a.nombre) - posicion(b.nombre)
      || a.nombre.localeCompare(b.nombre, "es");
  }

  function pintarPaso2() {
    const cats = categoriasPrincipales();
    // La clienta elige primero la categoría: hasta entonces no se ofrece
    // ningún servicio (igual que en la app móvil).
    if (categoriaActiva !== null && !cats.includes(categoriaActiva)) categoriaActiva = null;

    const caja = $("#paso2 .paso-contenido");
    if (!cats.length) {
      caja.innerHTML = `<div class="vacio">No hay servicios registrados.</div>`;
      return;
    }

    const deCategoria = categoriaActiva === null
      ? []
      : servicios
        .filter((s) => !s.es_adicional && s.categoria === categoriaActiva)
        .sort(normalizarClave(categoriaActiva) === "manicura"
          ? compararServiciosManicura
          : (a, b) => a.nombre.localeCompare(b.nombre, "es"));

    caja.innerHTML = `
      <div class="chips fila">
        ${cats.map((cat) => {
          const ico = icoCategoria(cat);
          return `
          <button type="button" class="chip ${cat === categoriaActiva ? "activo" : ""}" data-cat="${escapeHtml(cat)}">
            ${ico ? `<img class="cat-ico" src="${ico}" alt="" />` : ""}${escapeHtml(mostrarCategoria(cat))}
          </button>`;
        }).join("")}
      </div>
      ${categoriaActiva === null
        ? `<p class="nota">Elige una categoría.</p>`
        : `<div id="servicios-lista"></div>`}`;

    $$("#paso2 .chip").forEach((chip) => {
      chip.onclick = () => {
        const nuevaCategoria = chip.dataset.cat;
        // Al cambiar de categoría se descarta el servicio anterior para no
        // arrastrar subtipo/mapping de otra categoría (p. ej. Pestañas → Manicura).
        if (nuevaCategoria !== categoriaActiva) {
          servicio = null; subtipo = null; mapping = null;
          adicionales = new Set(); extrasPago = new Map(); cantidades = new Map();
          empleadoId = null; slot = null;
        }
        categoriaActiva = nuevaCategoria;
        pintarPaso2(); pintarPasoSubtipo(); pintarPasoMapping();
        pintarPaso3(); pintarPaso4(); pintarAgregar(); recargarHorarios(); actualizar();
      };
    });

    const lista = $("#servicios-lista");
    if (lista) {
      lista.innerHTML = deCategoria.map((s) => `
        <button type="button" class="sel-card ${servicio?.id === s.id ? "activo" : ""}" data-id="${s.id}">
          <div class="sel-titulo">${servicio?.id === s.id ? "✓ " : ""}${escapeHtml(s.nombre)}</div>
          <div class="sel-meta">${usd(s.precio)} USD · ${duracionTxt(s.duracion_min)}</div>
        </button>`).join("");

      $$("#servicios-lista .sel-card").forEach((card) => {
        card.onclick = () => {
          servicio = deCategoria.find((s) => s.id === Number(card.dataset.id));
          subtipo = null;
          mapping = usaMapping(servicio) ? MAPPING_DEFECTO : null;
          adicionales = new Set();
          extrasPago = new Map();
          cantidades = new Map();
          slot = null;
          pintarPaso2(); pintarPasoSubtipo(); pintarPasoMapping(); pintarPaso3(); pintarPaso4(); pintarAgregar(); recargarHorarios(); actualizar();
        };
      });
    }
  }

  // ---------- Paso: subtipo (solo si el servicio lo tiene) ----------
  function etiquetaSubtipo() {
    return servicio?.categoria === "Pestañas" ? "Tipo de pestaña"
      : servicio?.categoria === "Cejas" ? "Color de tinte" : "Tipo";
  }

  function pintarPasoSubtipo() {
    const caja = $("#paso-subtipo .paso-contenido");
    const etiqueta = $("#paso-subtipo .stepper-etiqueta");
    if (etiqueta) etiqueta.textContent = etiquetaSubtipo();
    if (!servicio?.subtipos?.length) { caja.innerHTML = ""; return; }
    caja.innerHTML = `
      <div class="radio-fila">
        ${servicio.subtipos.map((t) => `
          <button type="button" class="radio-op ${subtipo === t ? "activo" : ""}" data-subtipo="${escapeHtml(t)}">
            ${escapeHtml(t.length === 1 ? `Tipo ${t}` : t)}
          </button>`).join("")}
      </div>`;
    $$("#paso-subtipo .radio-op").forEach((boton) => {
      boton.onclick = () => {
        subtipo = boton.dataset.subtipo;
        $$("#paso-subtipo .radio-op").forEach((b) => b.classList.toggle("activo", b === boton));
        actualizar();
      };
    });
  }

  // ---------- Paso: mapping (solo extensiones de pestañas) ----------
  function pintarPasoMapping() {
    const caja = $("#paso-mapping .paso-contenido");
    if (!caja) return;
    if (!usaMapping(servicio)) { caja.innerHTML = ""; return; }
    if (!MAPPINGS.includes(mapping)) mapping = MAPPING_DEFECTO;
    caja.innerHTML = `
      <div class="radio-fila">
        ${MAPPINGS.map((m) => `
          <button type="button" class="radio-op ${mapping === m ? "activo" : ""}" data-mapping="${m}">
            ${m}
          </button>`).join("")}
      </div>`;
    $$("#paso-mapping .radio-op").forEach((boton) => {
      boton.onclick = () => {
        mapping = boton.dataset.mapping;
        $$("#paso-mapping .radio-op").forEach((b) => b.classList.toggle("activo", b === boton));
        actualizar();
      };
    });
  }

  // ---------- Paso 3: adicionales ----------
  function selectorCantidadAdicional(extra) {
    const min = Number(extra.cantidad_min || 1);
    const max = Number(extra.cantidad_max || min);
    const actual = unidadesAdicional(extra, cantidades.get(extra.id));
    const opciones = Array.from({ length: max - min + 1 }, (_, i) => min + i);
    const plural = pluralUnidad(extra.unidad, 2);
    return `
      <div class="cantidad-adicional">
        <div class="cantidad-adicional-titulo">¿Cuántas ${escapeHtml(plural)} adicionales?</div>
        <div class="chips cantidad-chips" role="group"
             aria-label="Cantidad de ${escapeHtml(plural)} adicionales">
          ${opciones.map((n) => `
            <button type="button" class="chip ${actual === n ? "activo" : ""}"
                    data-cantidad-extra="${n}" aria-pressed="${actual === n}">${n}</button>`).join("")}
        </div>
        <p class="nota cantidad-adicional-ayuda">Las 2 primeras ${escapeHtml(plural)} están incluidas en el servicio.</p>
        <div class="cantidad-adicional-resumen">
          ${escapeHtml(unidadesTxt(actual, extra.unidad))} ·
          +${usd(Number(extra.precio) * actual)} ·
          +${escapeHtml(duracionTxt(Number(extra.duracion_min) * actual))}
        </div>
      </div>`;
  }

  function pintarPaso3() {
    const caja = $("#paso3 .paso-contenido");
    const disponibles = servicio
      ? servicios.filter((x) => x.es_adicional && compatible(servicio, x))
      : [];
    if (!servicio || !disponibles.length) {
      caja.innerHTML = "";
      return;
    }
    caja.innerHTML = disponibles.map((a) => {
      const activo = adicionales.has(a.id);
      const porUnidad = esPorUnidad(a);
      const meta = porUnidad
        ? `+${usd(a.precio)} por ${escapeHtml(a.unidad)} · +${duracionTxt(a.duracion_min)} por ${escapeHtml(a.unidad)}`
        : `+${usd(a.precio)} · +${duracionTxt(a.duracion_min)}`;
      const nombre = activo && porUnidad
        ? nombreAdicional(a.nombre, unidadesAdicional(a, cantidades.get(a.id)), a.unidad)
        : a.nombre;
      return `
        <div class="adicional-bloque">
          <button type="button" class="sel-card ${activo ? "activo" : ""}" data-id="${a.id}"
                  data-extra-toggle="${a.id}" aria-expanded="${porUnidad && activo}">
            <div class="sel-titulo">${activo ? "✓ " : ""}${escapeHtml(nombre)}</div>
            <div class="sel-meta">${meta}</div>
          </button>
          ${activo && porUnidad ? selectorCantidadAdicional(a) : ""}
        </div>`;
    }).join("");

    $$("[data-extra-toggle]", caja).forEach((card) => {
      card.onclick = () => {
        const id = Number(card.dataset.extraToggle);
        const extra = servicios.find((x) => x.id === id);
        if (adicionales.has(id)) {
          adicionales.delete(id);
          extrasPago.delete(id);
          cantidades.delete(id);
        } else {
          adicionales.add(id);
          // Por defecto el adicional sigue la modalidad del principal; luego
          // se puede cambiar en la fila de pago del servicio.
          extrasPago.set(id, normalizarOpcionPago(opcionPago));
          // La cantidad empieza en 1: solo se cobran las uñas adicionales.
          if (esPorUnidad(extra)) cantidades.set(id, Number(extra.cantidad_min || 1));
        }
        slot = null;
        pintarPaso3(); pintarPaso4(); recargarHorarios(); actualizar();
      };
    });
    $$("[data-cantidad-extra]", caja).forEach((chip) => {
      chip.onclick = () => {
        const card = chip.closest(".adicional-bloque")?.querySelector("[data-extra-toggle]");
        const id = Number(card?.dataset.extraToggle);
        const extra = servicios.find((x) => x.id === id);
        if (!extra || !adicionales.has(id)) return;
        const min = Number(extra.cantidad_min || 1);
        const max = Number(extra.cantidad_max || min);
        const cantidad = Math.min(max, Math.max(min, Number(chip.dataset.cantidadExtra)));
        cantidades.set(id, cantidad);
        slot = null;
        pintarPaso3(); pintarPaso4(); recargarHorarios(); actualizar();
      };
    });
  }

  // ---------- Paso 4: especialista ----------
  function especialistasAptas() {
    if (!servicio) return [];
    const necesarios = new Set([servicio.id, ...adicionales]);
    return empleados.filter((emp) =>
      necesarios.size <= (emp.servicio_ids || []).filter((s) => necesarios.has(s)).length
    );
  }

  function pintarPaso4() {
    const caja = $("#paso4 .paso-contenido");
    const aptas = especialistasAptas();
    if (!servicio) { caja.innerHTML = ""; return; }
    if (!aptas.length) {
      caja.innerHTML = `
        <div class="vacio">Ninguna especialista realiza esta combinación de servicios.</div>`;
      return;
    }
    if (aptas.length === 1 && empleadoId !== aptas[0].id) {
      empleadoId = aptas[0].id; slot = null;
    } else if (empleadoId && !aptas.some((e) => e.id === empleadoId)) {
      empleadoId = null; slot = null;
    }

    caja.innerHTML = `
      <div class="chips">
        ${aptas.map((e) => `
          <button type="button" class="chip ${empleadoId === e.id ? "activo" : ""}" data-id="${e.id}">
            ${escapeHtml(nombreCorto(e.nombre))}
          </button>`).join("")}
      </div>`;
    $$("#paso4 .chip").forEach((chip) => {
      chip.onclick = () => {
        empleadoId = Number(chip.dataset.id);
        slot = null;
        pintarPaso4(); recargarHorarios(); actualizar();
      };
    });
  }

  // ---------- Paso 5: día y hora ----------
  const cajaDia = $("#paso5 .paso-contenido");
  cajaDia.innerHTML = `<div id="sel-dia"></div><p class="nota oculto" id="nota-continua"></p><div id="sel-hora" style="margin-top:6px"></div><div id="paso-agregar"></div>`;
  const selectorDia = crearSelectorDia($("#sel-dia"), fecha, (nueva) => {
    fecha = nueva; slot = null;
    selectorDia.actualizar(nueva);
    recargarHorarios(); actualizar();
  }, archivar ? { maximo: ayer } : { noRetroceder: true });
  const horarios = crearHorarios($("#sel-hora"), "Elige servicio y especialista para ver los horarios.");

  // Huecos ya elegidos por otros servicios con la MISMA especialista
  function ocupadosDraft() {
    return items
      .filter((it) => it.empleadoId === empleadoId && it.slot)
      .map((it) => ({ inicio: it.slot.inicio, fin: it.slot.fin }));
  }

  // Hora en la que continuaría la reserva: cuando termina TODO lo ya agregado.
  function finBloque() {
    if (!items.length) return null;
    return items.reduce(
      (max, it) => (new Date(it.slot.fin) > new Date(max) ? it.slot.fin : max),
      items[0].slot.fin
    );
  }

  // Arranques combinados: si el servicio en curso es Pestañas y ya hay una
  // Pedicura en la reserva (o al revés), puede ir a la misma hora que ella.
  function iniciosCombinados() {
    if (!items.length || !servicio) return [];
    return items
      .filter((it) => combinables(servicio.categoria, it.servicio.categoria))
      .map((it) => it.slot.inicio);
  }

  // Inicios exactos que se piden a la API aunque no caigan en la rejilla de
  // 15 min: el final del bloque y las horas combinadas.
  function continuaciones() {
    const fin = finBloque();
    return [...new Set([...(fin ? [fin] : []), ...iniciosCombinados()])];
  }

  function pintarNotaContinua() {
    const nota = $("#nota-continua");
    if (!nota) return;
    const fin = finBloque();
    if (!items.length || !servicio || !fin) { nota.classList.add("oculto"); return; }
    const mismoDia = aISO(fecha) === fin.slice(0, 10);
    const combinable = servicio.categoria === "Pestañas";
    nota.textContent = mismoDia
      ? `La reserva puede continuar a las ${hora(fin)} o más tarde ese mismo día${combinable ? " (o a la hora de una Pedicura ya elegida, para combinarlas)" : ""}.`
      : "La reserva debe continuar el mismo día.";
    nota.classList.remove("oculto");
  }

  function recargarHorarios() {
    if (!servicio || !empleadoId) {
      horarios.limpiar("Elige servicio y especialista para ver los horarios.");
      pintarNotaContinua();
      return;
    }
    pintarNotaContinua();
    const fin = finBloque();
    if (fin && aISO(fecha) !== fin.slice(0, 10)) {
      horarios.limpiar("La reserva debe continuar el mismo día en que empieza. Elige ese día para ver las horas.");
      return;
    }
    const adicionalIds = [...adicionales];
    const adicionalCantidades = adicionalIds.map((id) => {
      const extra = servicios.find((x) => x.id === id);
      return esPorUnidad(extra) ? unidadesAdicional(extra, cantidades.get(id)) : 1;
    });
    horarios.cargar(
      () => consultaDisponibilidad({
        empleadoId, fecha, servicioId: servicio.id,
        adicionalIds, adicionalCantidades,
        incluirPasados: archivar,
        permitirInactivo: archivar,
        continuaciones: continuaciones(),
      }),
      slot?.inicio ?? null,
      (elegido) => { slot = elegido; actualizar(); },
      { desde: fin, incluir: iniciosCombinados() }
    );
  }

  // ---------- Botón: agregar otro servicio ----------
  function pintarAgregar() {
    const caja = $("#paso-agregar");
    if (!servicio) { caja.innerHTML = ""; return; }
    const completo = draftCompleto();
    const lleno = items.length >= MAX_SERVICIOS;
    caja.innerHTML = `
      <button class="btn btn-contorno btn-bloque" id="btn-agregar" type="button" ${!completo || lleno ? "disabled" : ""}>
        ＋ Agregar otro servicio
      </button>`;
    $("#btn-agregar").onclick = agregarServicio;
  }

  function extrasCantidadDeBorrador() {
    const resultado = {};
    adicionales.forEach((id) => {
      const extra = servicios.find((x) => x.id === id);
      if (esPorUnidad(extra)) {
        resultado[id] = unidadesAdicional(extra, cantidades.get(id));
      }
    });
    return resultado;
  }

  function agregarServicio() {
    if (!servicio || !empleadoId || !slot || items.length >= MAX_SERVICIOS) return;
    const extrasPagoItem = {};
    adicionales.forEach((id) => {
      extrasPagoItem[id] = normalizarOpcionPago(extrasPago.get(id) ?? opcionPago);
    });
    items = [...items, {
      servicio, subtipo,
      mapping: usaMapping(servicio) ? (mapping || MAPPING_DEFECTO) : null,
      extras: [...adicionales], empleadoId, slot,
      extrasCantidad: extrasCantidadDeBorrador(),
      opcionPago: normalizarOpcionPago(opcionPago),
      extrasPago: extrasPagoItem,
    }];
    servicio = null; subtipo = null; mapping = null; adicionales = new Set();
    extrasPago = new Map();
    cantidades = new Map();
    opcionPago = "catalogo";
    empleadoId = null; slot = null;
    pintarReserva(); pintarPasosServicio(); recargarHorarios(); actualizar();
  }

  // ---------- Notas ----------
  $("#paso-notas").innerHTML = `
    <div class="paso-titulo">Notas (opcional)</div>
    <textarea class="input" id="notas-cita" placeholder="Ej.: diseño floral, color rosa..."></textarea>`;

  // ---------- Resumen y botón ----------
  function opcionExtra(it, id) {
    return normalizarOpcionPago(it.extrasPago?.[id] ?? it.opcionPago);
  }

  function unidadesExtraItem(it, id) {
    const extra = servicios.find((x) => x.id === id);
    return unidadesAdicional(extra, it.extrasCantidad?.[id]);
  }

  function precioItem(it) {
    const principal = precioCobro(
      it.servicio.precio, it.servicio.pct_trabajadora, it.opcionPago
    );
    const extras = it.extras.reduce((b, id) => {
      const extra = servicios.find((x) => x.id === id);
      const unidades = unidadesExtraItem(it, id);
      return b + precioCobro(
        Number(extra?.precio || 0) * unidades,
        extra?.pct_trabajadora,
        opcionExtra(it, id),
      );
    }, 0);
    return principal + extras;
  }

  function precioCatalogoItem(it) {
    return Number(it.servicio.precio || 0) + it.extras.reduce((b, id) => {
      const extra = servicios.find((x) => x.id === id);
      return b + Number(extra?.precio || 0) * unidadesExtraItem(it, id);
    }, 0);
  }

  function opcionesDeItem(it) {
    return [
      normalizarOpcionPago(it.opcionPago),
      ...it.extras.map((id) => opcionExtra(it, id)),
    ];
  }

  function adicionalesPagoPayload(it) {
    return it.extras.map((id) => ({
      servicio_id: id,
      opcion_pago: opcionExtra(it, id),
    }));
  }

  function adicionalesCantidadPayload(it) {
    return it.extras
      .map((id) => ({ id, extra: servicios.find((x) => x.id === id) }))
      .filter(({ extra }) => esPorUnidad(extra))
      .map(({ id, extra }) => ({
        servicio_id: id,
        cantidad: unidadesAdicional(extra, it.extrasCantidad?.[id]),
      }));
  }

  function serviciosPagoDeItems(todos) {
    return todos.flatMap((it) => [
      { nombre: it.servicio.nombre, opcion_pago: normalizarOpcionPago(it.opcionPago) },
      ...it.extras.map((id) => ({
        nombre: etiquetaExtra(it, id),
        opcion_pago: opcionExtra(it, id),
      })),
    ]);
  }

  function totales() {
    const todos = items.concat(draftComoItem());
    const duracion = todos.reduce((a, it) => {
      const ex = it.extras.reduce((b, id) => {
        const extra = servicios.find((x) => x.id === id);
        return b + Number(extra?.duracion_min || 0) * unidadesExtraItem(it, id);
      }, 0);
      return a + it.servicio.duracion_min + ex;
    }, 0);
    const precioCatalogo = todos.reduce((a, it) => a + precioCatalogoItem(it), 0);
    const precio = todos.reduce((a, it) => a + precioItem(it), 0);
    return {
      todos,
      duracion,
      precio: Math.round(precio * 100) / 100,
      precioCatalogo: Math.round(precioCatalogo * 100) / 100,
    };
  }

  // El borrador está completo solo si el servicio no exige subtipo o ya se
  // eligió (evita llegar al final con un 422 de la API) y cada adicional por
  // unidad tiene una cantidad válida.
  function draftCompleto() {
    const extrasCompletos = [...adicionales].every((id) => {
      const extra = servicios.find((x) => x.id === id);
      if (!esPorUnidad(extra)) return true;
      const n = Number(cantidades.get(id));
      const min = Number(extra.cantidad_min || 1);
      const max = Number(extra.cantidad_max || min);
      return Number.isInteger(n) && n >= min && n <= max;
    });
    return Boolean(
      servicio && empleadoId && slot && extrasCompletos &&
      (!servicio.subtipos?.length || subtipo)
    );
  }

  function draftComoItem() {
    if (!draftCompleto()) return [];
    const extrasPagoItem = {};
    adicionales.forEach((id) => {
      extrasPagoItem[id] = normalizarOpcionPago(extrasPago.get(id) ?? opcionPago);
    });
    return [{
      servicio, subtipo,
      mapping: usaMapping(servicio) ? (mapping || MAPPING_DEFECTO) : null,
      extras: [...adicionales], empleadoId, slot,
      extrasCantidad: extrasCantidadDeBorrador(),
      opcionPago: normalizarOpcionPago(opcionPago),
      extrasPago: extrasPagoItem,
    }];
  }

  // ---------- Pago por servicio (principal y cada adicional) ----------
  function pintarPagoServicios() {
    const caja = $("#paso-opcion-pago");
    if (!caja) return;
    const { todos, precio, precioCatalogo } = totales();
    if (!todos.length) { caja.innerHTML = ""; return; }

    const filas = [];
    todos.forEach((it, i) => {
      const esDraft = i >= items.length;
      const base = {
        tipo: esDraft ? "draft" : "item",
        indice: esDraft ? "" : String(i),
      };
      const precioPrincipal = Number(it.servicio.precio || 0);
      filas.push({
        ...base,
        extra: "",
        nombre: it.servicio.nombre,
        detalle: `Principal · ${usd(precioPrincipal)} USD`,
        opcion: normalizarOpcionPago(it.opcionPago),
      });
      it.extras.forEach((id) => {
        const extra = servicios.find((x) => x.id === id);
        if (!extra) return;
        const cantidad = unidadesAdicional(extra, it.extrasCantidad?.[id]);
        const precio = Number(extra.precio || 0) * cantidad;
        filas.push({
          ...base,
          extra: String(id),
          nombre: esPorUnidad(extra)
            ? nombreAdicional(extra.nombre, cantidad, extra.unidad)
            : extra.nombre,
          detalle: esPorUnidad(extra)
            ? `Adicional · ${unidadesTxt(cantidad, extra.unidad)} · ${usd(precio)} USD`
            : `Adicional · ${usd(precio)} USD`,
          opcion: opcionExtra(it, id),
        });
      });
    });

    const opciones = todos.flatMap(opcionesDeItem);
    caja.innerHTML = `
      <div class="opcion-pago-cab">
        <div class="paso-titulo">Pago por servicio</div>
        <span class="opcion-pago-cobro">${resumenCobroPago(opciones, precioCatalogo, precio)}</span>
      </div>
      <div class="pago-servicios">
        ${filas.map((fila) => `
          <div class="pago-linea ${fila.extra ? "pago-linea-extra" : ""}"
               data-pago-linea data-pago-tipo="${fila.tipo}"
               ${fila.tipo === "item" ? `data-pago-item="${fila.indice}"` : ""}
               ${fila.extra ? `data-pago-extra="${fila.extra}"` : ""}>
            <div class="pago-linea-info">
              <span class="pago-linea-nombre">${escapeHtml(fila.nombre)}</span>
              <span class="pago-linea-detalle">${escapeHtml(fila.detalle)}</span>
            </div>
            ${selectorPagoLinea(fila.opcion, { etiqueta: fila.nombre })}
          </div>`).join("")}
      </div>`;

    $$("[data-pago-linea]", caja).forEach((fila) => {
      conectarSelectorPagoLinea(fila, (nueva) => {
        const esDraft = fila.dataset.pagoTipo === "draft";
        const extra = fila.dataset.pagoExtra ? Number(fila.dataset.pagoExtra) : null;
        if (esDraft) {
          if (extra !== null) extrasPago.set(extra, nueva);
          else opcionPago = nueva;
        } else {
          const it = items[Number(fila.dataset.pagoItem)];
          if (!it) return;
          if (extra !== null) it.extrasPago = { ...(it.extrasPago || {}), [extra]: nueva };
          else it.opcionPago = nueva;
        }
        actualizar();
      });
    });
  }

  // ---------- Moneda de cobro ----------
  function pintarMoneda() {
    const caja = $("#paso-moneda");
    if (!caja) return;
    if (tasaCup <= 0 && moneda === "CUP") moneda = "USD";
    const { precio } = totales();
    // Solo se desactiva la moneda cuando el total real es $0 (todos los
    // servicios por la casa). Un principal "casa" con adicional cobrado sí
    // necesita moneda.
    const sinCobro = precio === 0;
    const totalCobro = convertirMoneda(precio, moneda, tasaCup);
    caja.innerHTML = `
      <div class="paso-titulo">Moneda de cobro</div>
      <div class="selector-moneda-bicolor">
        ${selectorMoneda(moneda, {
          cupDeshabilitada: tasaCup <= 0,
          deshabilitada: sinCobro,
        })}
      </div>
      <p class="nota" style="margin:8px 0 0">
        ${sinCobro
          ? "No aplica: el total a cobrar es <b>$0.00</b>."
          : `${moneda === "CUP"
              ? `Se cobrará en CUP con la tasa 1 USD = ${tasaCup.toLocaleString("en-US", {
                  maximumFractionDigits: 4,
                })} CUP: <b>${importe(totalCobro, "CUP")} CUP</b> (${usd(precio)} USD).`
              : `Se cobrará en USD: <b>${importe(totalCobro, "USD")} USD</b>.`}
            ${tasaCup <= 0
              ? `<br/>El administrador aún no configuró la tasa del CUP.`
              : `<br/>La tasa la configura el administrador en el Panel de control.`}`}
      </p>`;
    conectarSelectorMoneda(caja, (nuevaMoneda) => {
      moneda = nuevaMoneda;
      pintarMoneda();
      actualizar();
    });
  }

  // ---------- Stepper vertical ----------
  // Cada item del stepper ES el paso del formulario: el círculo y la etiqueta
  // quedan junto a su contenido, unidos por una línea vertical. Se marca como
  // completado, activo o pendiente según el estado de la reserva.
  function pintarStepper() {
    const sinAdicionales = !servicio || !servicios.some(
      (x) => x.es_adicional && compatible(servicio, x)
    );
    // El paso de subtipo solo existe cuando el servicio elegido lo requiere.
    const conSubtipos = Boolean(servicio?.subtipos?.length);
    const seccionSubtipo = $("#paso-subtipo");
    seccionSubtipo.classList.toggle("oculto", !conSubtipos);
    if (!conSubtipos) {
      seccionSubtipo.classList.remove("hecho", "activo");
      seccionSubtipo.removeAttribute("aria-current");
    }
    // El paso de mapping solo existe en extensiones de pestañas.
    const conMapping = usaMapping(servicio);
    const seccionMapping = $("#paso-mapping");
    seccionMapping.classList.toggle("oculto", !conMapping);
    if (!conMapping) {
      seccionMapping.classList.remove("hecho", "activo");
      seccionMapping.removeAttribute("aria-current");
    }

    const pasos = [
      { el: $("#paso1"), hecho: Boolean(clienteId) },
      { el: $("#paso2"), hecho: Boolean(servicio) },
    ];
    if (conSubtipos) {
      pasos.push({ el: seccionSubtipo, hecho: Boolean(subtipo) });
    }
    if (conMapping) {
      pasos.push({ el: seccionMapping, hecho: Boolean(mapping) });
    }
    pasos.push(
      // Los adicionales son opcionales: listos al elegir especialista (o de
      // entrada si el servicio no tiene adicionales compatibles).
      { el: $("#paso3"), hecho: Boolean(servicio && (sinAdicionales || empleadoId)) },
      { el: $("#paso4"), hecho: Boolean(servicio && empleadoId) },
      { el: $("#paso5"), hecho: Boolean(slot) },
      { el: $("#paso6"), hecho: Boolean(clienteId && (items.length > 0 || draftCompleto())) },
    );
    let activo = pasos.findIndex((p) => !p.hecho);
    if (activo < 0) activo = pasos.length - 1;
    // Si ya hay servicios en la reserva y el borrador está vacío, el paso
    // siguiente es confirmar (o elegir otro servicio para seguir agregando).
    if (items.length > 0 && !servicio && !empleadoId && !slot) {
      activo = pasos.length - 1;
    }

    pasos.forEach((p, i) => {
      if (!p.el) return;
      p.el.classList.toggle("hecho", p.hecho);
      p.el.classList.toggle("activo", i === activo);
      const circulo = $(".stepper-circulo", p.el);
      if (circulo) circulo.textContent = p.hecho ? "✓" : String(i + 1);
      if (i === activo) p.el.setAttribute("aria-current", "step");
      else p.el.removeAttribute("aria-current");
    });
  }

  function actualizar() {
    const { todos, duracion, precio, precioCatalogo } = totales();
    pintarStepper();

    // El botón de agregar otro servicio habilita solo con el borrador completo
    // (servicio + especialista + hora) y si la reserva aún no está llena.
    const btnAgregar = $("#btn-agregar");
    if (btnAgregar) {
      btnAgregar.disabled = !draftCompleto() || items.length >= MAX_SERVICIOS;
    }

    const partes = todos.map((it) => {
      const ex = etiquetasExtras(it);
      const mappingTxt = textoMapping(it.mapping);
      return `<div class="linea">${hora(it.slot.inicio)} · ${escapeHtml(it.servicio.nombre)}${textoSubtipo(it.subtipo) ? ` (${escapeHtml(textoSubtipo(it.subtipo))})` : ""}${mappingTxt ? ` · ${escapeHtml(mappingTxt)}` : ""}${ex.length ? ` + ${escapeHtml(ex.join(", "))}` : ""} — ${escapeHtml(nombreEmpleado(it.empleadoId))}</div>`;
    });
    if (todos.length) {
      const totalCobro = convertirMoneda(precio, moneda, tasaCup);
      const pagoTexto = resumenPagoServicios(serviciosPagoDeItems(todos));
      partes.push(`<div class="linea"><b>Total:</b> ${duracionTxt(duracion)} · ${importe(totalCobro, moneda)} ${etiquetaMoneda(moneda)}</div>`);
      if (pagoTexto) partes.push(`<div class="linea">${escapeHtml(pagoTexto)}</div>`);
      partes.push(`<div class="linea"><b>Fecha:</b> ${escapeHtml(etiqueta(fecha))}</div>`);
    }
    $("#resumen-final").innerHTML = partes.length
      ? `<div class="resumen-caja">${partes.join("")}</div>` : "";

    pintarPagoServicios();
    pintarMoneda();

    $("#btn-agendar").disabled = agendando || !(clienteId && todos.length > 0);
    $("#btn-agendar").textContent = agendando
      ? (archivar ? "Archivando…" : "Agendando…")
      : archivar
        ? (todos.length > 1 ? `Archivar reserva (${todos.length} servicios)` : "Archivar cita")
        : todos.length > 1 ? `Agendar reserva (${todos.length} servicios)` : "Agendar cita";
  }

  $("#btn-agendar").onclick = async () => {
    if (agendando) return;
    const { todos, duracion, precio, precioCatalogo } = totales();
    if (!clienteId || !todos.length) return;
    const error = $("#error-cita");
    error.classList.add("oculto");
    agendando = true;
    actualizar();
    const notas = $("#notas-cita").value.trim() || null;
    try {
      if (archivar) {
        await post("/citas/archivar", {
          cliente_id: clienteId,
          opcion_pago: normalizarOpcionPago(todos[0]?.opcionPago || opcionPago),
          notas,
          items: todos.map((it) => ({
            empleado_id: it.empleadoId,
            servicio_id: it.servicio.id,
            adicional_ids: it.extras,
            adicionales_pago: adicionalesPagoPayload(it),
            adicionales_cantidad: adicionalesCantidadPayload(it),
            opcion_pago: normalizarOpcionPago(it.opcionPago),
            subtipo: it.subtipo || null,
            mapping: it.mapping || null,
            inicio: it.slot.inicio,
            moneda,
          })),
        });
      } else if (todos.length === 1) {
        const it = todos[0];
        await post("/citas", {
          cliente_id: clienteId,
          empleado_id: it.empleadoId,
          servicio_id: it.servicio.id,
          adicional_ids: it.extras,
          adicionales_pago: adicionalesPagoPayload(it),
          adicionales_cantidad: adicionalesCantidadPayload(it),
          subtipo: it.subtipo || null,
          mapping: it.mapping || null,
          inicio: it.slot.inicio,
          moneda,
          opcion_pago: normalizarOpcionPago(it.opcionPago),
          notas,
        });
      } else {
        await post("/citas/grupo", {
          cliente_id: clienteId,
          opcion_pago: normalizarOpcionPago(todos[0]?.opcionPago || opcionPago),
          notas,
          items: todos.map((it) => ({
            empleado_id: it.empleadoId,
            servicio_id: it.servicio.id,
            adicional_ids: it.extras,
            adicionales_pago: adicionalesPagoPayload(it),
            adicionales_cantidad: adicionalesCantidadPayload(it),
            opcion_pago: normalizarOpcionPago(it.opcionPago),
            subtipo: it.subtipo || null,
            mapping: it.mapping || null,
            inicio: it.slot.inicio,
            moneda,
          })),
        });
      }
      const titulo = archivar
        ? (todos.length > 1 ? "Reserva archivada" : "Cita archivada")
        : todos.length > 1 ? "Reserva agendada" : "Cita agendada";

      await mostrarExitoCita({
        titulo,
        cliente: clienteNombre || "Clienta",
        fecha: etiqueta(fecha),
        items: todos.map((it) => {
          const extras = etiquetasExtras(it);
          const detalle = [
            nombreCorto(nombreEmpleado(it.empleadoId)),
            textoSubtipo(it.subtipo),
            textoMapping(it.mapping),
            extras.length ? `+ ${extras.join(", ")}` : "",
          ].filter(Boolean).join(" · ");
          return {
            hora: hora(it.slot.inicio),
            servicio: it.servicio.nombre,
            detalle,
          };
        }),
        duracion: duracionTxt(duracion),
        total: precio,
        totalMoneda: convertirMoneda(precio, moneda, tasaCup),
        moneda,
        opcionPago: normalizarOpcionPago(todos[0]?.opcionPago || opcionPago),
        serviciosPago: serviciosPagoDeItems(todos),
        archivada: archivar,
      });
      location.hash = "#/agenda";
    } catch (e) {
      error.textContent = `${archivar ? "No se pudo archivar" : "No se pudo agendar"}: ${e.message}`;
      error.classList.remove("oculto");
      agendando = false;
      actualizar();
      recargarHorarios();
    }
  };

  pintarPaso1();
  pintarReserva();
  pintarPasosServicio();
  pintarNotaContinua();
  actualizar();
}
