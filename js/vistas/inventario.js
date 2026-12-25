// Inventario del salón: resumen, productos, movimientos (kardex), consumos y
// compras/proveedores. Sustituye a la antigua vista Productos.
//
// Los importes del catálogo y los costos se guardan en USD; una compra puede
// registrarse en USD o CUP con su tasa histórica y el backend guarda el
// equivalente en USD para valorizar el stock y estimar consumos.

import { get, post, patch, del } from "../api.js?v=49";
import {
  $, $$, aviso, confirmar, escapeHtml, importe, aISO, lunesDe,
  fechaCorta, mostrarCategoria, compararCategorias, colorCategoria,
  colorCategoriaCabecera,
} from "../util.js?v=57";
import { icono, icoCategoria } from "../iconos.js?v=67";
import { puedeEditar } from "../permisos.js?v=3";
import { activarFabAlDesplazar } from "../fab-flotante.js?v=1";
import { abrirCalendario } from "./componentes.js?v=52";

const e = escapeHtml;

export const TIPOS_MOV = {
  consumo: { texto: "Consumo", ico: () => icono.repetir(13) },
  entrada: { texto: "Entrada", ico: () => icono.mas(13) },
  salida: { texto: "Salida", ico: () => icono.salida(13) },
  merma: { texto: "Merma", ico: () => icono.equis(13) },
  ajuste: { texto: "Ajuste", ico: () => icono.ajustes(13) },
};

const TIPOS_MANUALES = ["entrada", "salida", "merma", "ajuste"];

/** Número corto para cantidades (hasta 3 decimales, sin ceros sobrantes). */
function num(valor) {
  const n = Number(valor);
  if (!Number.isFinite(n)) return "0";
  return String(Number(n.toFixed(3)));
}

function limpiar(valor) {
  return String(valor ?? "").trim();
}

/** Texto -> número (acepta coma decimal). NaN si está vacío o no es número. */
function aNumero(valor) {
  const texto = limpiar(valor).replace(",", ".");
  if (!texto) return NaN;
  const n = Number(texto);
  return Number.isFinite(n) ? n : NaN;
}

function plural(unidad, cantidad) {
  const u = limpiar(unidad) || "unidad";
  if (Number(cantidad) === 1) return u;
  return /[aeiouáéíóú]$/i.test(u) ? `${u}s` : `${u}es`;
}

/** Input/select con icono a la izquierda, como en el resto de formularios. */
function conIcono(ico, interior) {
  return `<div class="campo-ico inv-campo-ico">${ico}${interior}</div>`;
}

const dosDigitos = (n) => String(n).padStart(2, "0");

/** "2026-12-09" -> "09/12/2026" (formato visible tipo PC). */
function isoATextoFecha(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso || ""))) return "";
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
}

/** Deja solo dígitos y arma la máscara dd/mm/aaaa mientras se escribe. */
function formatearFechaTexto(texto) {
  const digitos = String(texto || "").replace(/\D/g, "").slice(0, 8);
  if (digitos.length <= 2) return digitos;
  if (digitos.length <= 4) return `${digitos.slice(0, 2)}/${digitos.slice(2)}`;
  return `${digitos.slice(0, 2)}/${digitos.slice(2, 4)}/${digitos.slice(4)}`;
}

/** "dd/mm/aaaa" -> "aaaa-mm-dd"; devuelve "" si la fecha no es válida. */
function fechaTextoAIso(texto) {
  const coincide = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(limpiar(texto));
  if (!coincide) return "";
  const dia = Number(coincide[1]);
  const mes = Number(coincide[2]);
  const anio = Number(coincide[3]);
  if (anio < 1900 || mes < 1 || mes > 12 || dia < 1) return "";
  const ultimoDia = new Date(anio, mes, 0).getDate();
  if (dia > ultimoDia) return "";
  return `${anio}-${dosDigitos(mes)}-${dosDigitos(dia)}`;
}

/** Campo de fecha visible editable (dd/mm/aaaa) + botón de calendario. */
function campoFechaHTML({ id, etiqueta }) {
  return `
    <div class="inv-campo inv-campo-fecha">
      <label class="etiqueta" for="${id}">${e(etiqueta)}</label>
      <div class="campo-ico inv-fecha">
        <button class="inv-fecha-btn" type="button"
                aria-label="Elegir ${e(etiqueta)} en el calendario"
                title="Elegir en el calendario">${icono.calendario(16)}</button>
        <input class="input" type="text" id="${id}" inputmode="numeric" maxlength="10"
               placeholder="dd/mm/aaaa" autocomplete="off" spellcheck="false" />
      </div>
    </div>`;
}

/** Campo de filtro con etiqueta, icono a la izquierda y el control dentro. */
function campoFiltroHTML({ id, etiqueta, ico, interior, clase = "" }) {
  return `
    <div class="inv-campo${clase ? ` ${clase}` : ""}">
      <label class="etiqueta" for="${id}">${e(etiqueta)}</label>
      ${conIcono(ico, interior)}
    </div>`;
}

/**
 * Conecta un campo de fecha de texto: máscara dd/mm/aaaa, validación,
 * calendario flotante y llamada a `alCambiar(iso)` solo cuando cambia el ISO.
 */
function conectarFecha(input, alCambiar) {
  if (!input) return { set() {}, get: () => "" };
  input.dataset.iso = "";

  function limpiarMarca() {
    input.classList.remove("invalido");
    input.removeAttribute("aria-invalid");
    input.title = "";
  }

  function aplicar({ avisarError = false } = {}) {
    const texto = limpiar(input.value);
    if (!texto) {
      limpiarMarca();
      if (input.dataset.iso !== "") {
        input.dataset.iso = "";
        alCambiar("");
      }
      return true;
    }
    const iso = fechaTextoAIso(texto);
    if (!iso) {
      input.classList.add("invalido");
      input.setAttribute("aria-invalid", "true");
      input.title = "Fecha no válida. Usa dd/mm/aaaa.";
      if (avisarError) {
        aviso("Fecha no válida. Escríbela como dd/mm/aaaa o elige en el calendario.", "error");
      }
      return false;
    }
    limpiarMarca();
    if (input.dataset.iso !== iso) {
      input.dataset.iso = iso;
      alCambiar(iso);
    }
    return true;
  }

  input.addEventListener("input", () => {
    const formateado = formatearFechaTexto(input.value);
    if (formateado !== input.value) input.value = formateado;
    if (!input.value.trim()) {
      limpiarMarca();
      aplicar();
      return;
    }
    if (input.value.length === 10) {
      const iso = fechaTextoAIso(input.value);
      if (iso) aplicar();
    }
  });
  input.addEventListener("change", () => aplicar({ avisarError: true }));
  input.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter") {
      ev.preventDefault();
      if (aplicar({ avisarError: true })) input.blur();
    }
  });

  const zona = input.closest(".inv-fecha");
  const boton = zona?.querySelector(".inv-fecha-btn");
  if (boton) {
    boton.onclick = () => {
      const actual = fechaTextoAIso(input.value) || aISO(new Date());
      const [anio, mes, dia] = actual.split("-").map(Number);
      abrirCalendario({
        fecha: new Date(anio, mes - 1, dia),
        onElegir: (nueva) => {
          input.value = isoATextoFecha(aISO(nueva));
          limpiarMarca();
          aplicar();
        },
      });
    };
  }

  return {
    set(iso) {
      input.value = iso ? isoATextoFecha(iso) : "";
      input.dataset.iso = iso || "";
      limpiarMarca();
    },
    get() {
      return fechaTextoAIso(input.value) || "";
    },
  };
}

function rangoDeFechasInvalido(desde, hasta) {
  return Boolean(desde && hasta && desde > hasta);
}

function marcarRangoInvalido(desdeInput, hastaInput, invalido) {
  [desdeInput, hastaInput].forEach((input) => {
    if (input) input.classList.toggle("rango-invalido", Boolean(invalido));
  });
}

function fechaHora(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const dos = (n) => String(n).padStart(2, "0");
  const dd = dos(d.getDate());
  const mm = dos(d.getMonth() + 1);
  const aa = String(d.getFullYear()).slice(-2);
  const hh = dos(d.getHours());
  const mi = dos(d.getMinutes());
  return `${dd}/${mm}/${aa} · ${hh}:${mi}`;
}

function descripcionEsDeCita(texto) {
  return /^Cita\s*#\d+\s*·/i.test(limpiar(texto));
}

function badgeTipo(tipo) {
  const clave = TIPOS_MOV[tipo] ? tipo : "ajuste";
  const meta = TIPOS_MOV[clave];
  return `<span class="inv-tipo inv-tipo-${clave}">${meta.ico()}${e(meta.texto)}</span>`;
}

function kpi(titulo, valor, sub, ico, destacado = false) {
  return `
    <div class="dash-kpi${destacado ? " destacado" : ""}">
      <div class="dash-kpi-cab">
        <span class="dash-kpi-ico">${ico}</span>
        <span class="dash-kpi-titulo">${e(titulo)}</span>
      </div>
      <div class="dash-kpi-valores">
        <span class="dash-kpi-valor">${valor}</span>
      </div>
      <div class="dash-kpi-sub">${sub}</div>
    </div>`;
}

function paginador(caja, total, limit, offset, alCambiar) {
  if (!caja) return;
  if (total <= limit) {
    caja.innerHTML = "";
    return;
  }
  const ini = Math.min(offset + 1, total);
  const fin = Math.min(offset + limit, total);
  caja.innerHTML = `
    <div class="inv-paginador">
      <button class="btn btn-mini btn-contorno" type="button" data-pag="prev"
              ${offset <= 0 ? "disabled" : ""}>‹ Anterior</button>
      <span class="inv-pag-info">${ini}–${fin} de ${total}</span>
      <button class="btn btn-mini btn-contorno" type="button" data-pag="next"
              ${fin >= total ? "disabled" : ""}>Siguiente ›</button>
    </div>`;
  let ocupado = false;
  async function cambiar(nuevo) {
    if (ocupado) return;
    ocupado = true;
    $$("[data-pag]", caja).forEach((boton) => { boton.disabled = true; });
    try {
      await alCambiar(nuevo);
    } finally {
      ocupado = false;
      // Si la lista no se volvió a pintar (por ejemplo, un error de red),
      // restaura el estado original de los botones.
      if (caja.isConnected) {
        $$("[data-pag]", caja).forEach((boton) => {
          boton.disabled = boton.dataset.pag === "prev" ? offset <= 0 : fin >= total;
        });
      }
    }
  }
  $("[data-pag='prev']", caja).onclick = () => {
    if (offset > 0) cambiar(Math.max(0, offset - limit));
  };
  $("[data-pag='next']", caja).onclick = () => {
    if (fin < total) cambiar(offset + limit);
  };
}

/** Desplaza la vista al encabezado de una lista, dejándolo visible bajo la cabecera fija. */
function desplazarAlEncabezado(elemento) {
  if (!elemento) return;
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      if (!elemento.isConnected) return;
      const cabecera = document.querySelector(".cabecera");
      const altura = cabecera ? cabecera.getBoundingClientRect().height : 0;
      const top = elemento.getBoundingClientRect().top + window.scrollY - altura - 12;
      window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
    });
  });
}

function costoMovimientoHtml(m, cantidad) {
  const abs = Math.abs(Number(cantidad) || 0);
  const unitario = m.costo_unitario == null ? null : Number(m.costo_unitario);
  const costoUsd = m.costo_usd == null ? null : Number(m.costo_usd);
  if (unitario != null && Number.isFinite(unitario) && unitario > 0) {
    const moneda = String(m.costo_moneda || "USD").toUpperCase() === "CUP" ? "CUP" : "USD";
    const total = abs * unitario;
    let texto = `Costo: ${importe(total, moneda)} ${moneda}`;
    if (moneda === "CUP" && costoUsd != null && Number.isFinite(costoUsd)) {
      texto += ` · ${importe(abs * costoUsd, "USD")} USD`;
    }
    return texto;
  }
  if (costoUsd != null && Number.isFinite(costoUsd) && costoUsd > 0) {
    return `Costo estimado: ${importe(abs * costoUsd, "USD")} USD`;
  }
  return "";
}

/**
 * Tarjeta de un movimiento de inventario (kardex, compras y ficha de producto).
 * `permitirEliminar` pinta el botón con `data-mov-eliminar`; el llamador
 * conecta el clic.
 */
export function tarjetaMovimiento(
  m,
  { mostrarProducto = true, permitirEliminar = false, unidadFija = null } = {}
) {
  const tipo = m.tipo || (m.cita_id ? "consumo" : "ajuste");
  const meta = TIPOS_MOV[tipo] || TIPOS_MOV.ajuste;
  const cantidad = Number(m.cantidad) || 0;
  const signo = cantidad >= 0 ? "+" : "−";
  const clase = cantidad >= 0 ? "entrada" : "consumo";
  const unidad = unidadFija || limpiar(m.producto_unidad) || "unidad";
  const cantidadTexto = `${signo}${num(Math.abs(cantidad))} ${plural(unidad, Math.abs(cantidad))}`;
  const fecha = fechaHora(m.cita_inicio || m.creado_en);
  const descripcion = limpiar(m.descripcion);
  const empaques = Number(m.empaques);
  const factorEmpaque = Number(m.unidades_por_paquete);
  const detalleEmpaque = Number.isFinite(empaques) && empaques > 0
    && Number.isFinite(factorEmpaque) && factorEmpaque > 0
    ? `${num(empaques)} ${empaques === 1 ? "paquete" : "paquetes"} × ${num(factorEmpaque)} ${plural(unidad, factorEmpaque)}`
    : "";

  let titulo;
  const sub = [];
  if (mostrarProducto) {
    titulo = limpiar(m.producto_nombre) || `Producto #${m.producto_id}`;
    if (m.servicio_nombre) sub.push(m.servicio_nombre);
    if (m.cliente_nombre) sub.push(m.cliente_nombre);
    if (descripcion && !descripcionEsDeCita(descripcion)) sub.push(descripcion);
    if (m.proveedor_nombre) sub.push(`Proveedor: ${m.proveedor_nombre}`);
  } else {
    titulo = limpiar(m.servicio_nombre)
      || (m.cita_id ? "Consumo de cita" : meta.texto);
    if (m.cliente_nombre) sub.push(m.cliente_nombre);
    if (descripcion && !descripcionEsDeCita(descripcion)) sub.push(descripcion);
    if (m.proveedor_nombre) sub.push(`Proveedor: ${m.proveedor_nombre}`);
  }

  const costo = costoMovimientoHtml(m, cantidad);
  const eliminar = permitirEliminar
    ? `<button class="prod-mov-eliminar" type="button" data-mov-eliminar="${m.id}"
               aria-label="Eliminar movimiento de ${e(titulo)}"
               title="Eliminar movimiento y reponer stock">${icono.papelera(15)}</button>`
    : "";

  return `
    <article class="prod-mov">
      <div class="prod-mov-principal">
        <span class="prod-mov-marca ${clase}" aria-hidden="true">${signo}</span>
        <div class="prod-mov-textos">
          <div class="inv-mov-cab">
            <p class="prod-mov-servicio">${e(titulo)}</p>
            ${badgeTipo(tipo)}
          </div>
          ${sub.length ? `<p class="prod-mov-cliente">${e(sub.join(" · "))}</p>` : ""}
          <p class="prod-mov-meta">
            <span>${e(fecha)}</span>
            ${detalleEmpaque ? `<span class="inv-mov-empaque">${icono.caja(12)} ${e(detalleEmpaque)}</span>` : ""}
            ${m.cita_id ? `<span>Cita #${e(m.cita_id)}</span>` : ""}
            ${m.referencia ? `<span>Ref. ${e(m.referencia)}</span>` : ""}
            ${m.usuario_nombre ? `<span>${e(m.usuario_nombre)}</span>` : ""}
          </p>
          ${costo ? `<p class="inv-mov-costo">${e(costo)}</p>` : ""}
        </div>
        <div class="prod-mov-cifras">
          <span class="prod-mov-cant ${clase}">${e(cantidadTexto)}</span>
          <span class="prod-mov-stock">Stock ${num(m.stock_anterior)} → ${num(m.stock_nuevo)} ${e(unidad)}</span>
        </div>
        ${eliminar}
      </div>
    </article>`;
}

// ---------------------------------------------------------------------------
// Modales (movimiento y proveedor)
// ---------------------------------------------------------------------------

function crearModal(tituloId, htmlInterno) {
  const zona = $("#modal-zona");
  const anterior = document.activeElement;
  zona.innerHTML = `
    <div class="modal-fondo inv-modal-fondo">
      <div class="modal-caja inv-modal" role="dialog" aria-modal="true"
           aria-labelledby="${tituloId}">
        ${htmlInterno}
      </div>
    </div>`;
  const fondo = $(".inv-modal-fondo", zona);
  const caja = $(".inv-modal", zona);
  let cerrado = false;

  function alTecla(ev) {
    if (ev.key === "Escape") cerrar();
  }

  function cerrar() {
    if (cerrado) return;
    cerrado = true;
    document.removeEventListener("keydown", alTecla);
    if (zona.contains(fondo)) zona.innerHTML = "";
    if (anterior && typeof anterior.focus === "function") {
      try { anterior.focus(); } catch { /* elemento ya no visible */ }
    }
  }

  document.addEventListener("keydown", alTecla);
  fondo.addEventListener("mousedown", (ev) => {
    if (ev.target === fondo) cerrar();
  });
  return { caja, cerrar };
}

/**
 * Abre el formulario de un movimiento manual: entrada, salida, merma o ajuste
 * por conteo físico. Si se pasa `producto`, queda fijo; si no, se elige en el
 * desplegable. Al guardar llama a `alGuardar(movimiento)`.
 */
export async function abrirModalMovimiento({
  producto = null,
  tipo = "entrada",
  alGuardar = null,
  productos = null,
  proveedores = null,
} = {}) {
  let listaProductos = productos;
  let listaProveedores = proveedores;
  let monedas = null;
  try {
    [listaProductos, listaProveedores, monedas] = await Promise.all([
      listaProductos ? Promise.resolve(listaProductos) : get("/productos?solo_activos=false"),
      listaProveedores ? Promise.resolve(listaProveedores) : get("/proveedores?solo_activos=true").catch(() => []),
      get("/monedas").catch(() => null),
    ]);
  } catch (err) {
    aviso(err?.message || "No se pudieron cargar los datos del inventario.", "error");
    return;
  }
  if (!listaProductos.length) {
    aviso("No hay productos creados. Crea un producto antes de registrar movimientos.", "error");
    return;
  }
  const activos = (listaProveedores || []).filter((p) => p.activo !== false);
  const tasaActual = Number(monedas?.tasa_cambio_cup || 0) || null;

  let tipoActual = TIPOS_MANUALES.includes(tipo) ? tipo : "entrada";
  const inicial = producto
    ? listaProductos.find((p) => Number(p.id) === Number(producto.id)) || producto
    : listaProductos.find((p) => p.activo !== false) || listaProductos[0];
  let productoActual = inicial;

  const opcionesProductos = listaProductos
    .slice()
    .sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), "es"))
    .map((p) => {
      const porPaquete = Number(p.unidades_por_paquete) || 1;
      const paqueteTxt = porPaquete > 1
        ? ` · paquete de ${num(porPaquete)} ${plural(p.unidad, porPaquete)}`
        : "";
      return `
      <option value="${p.id}">
        ${e(p.nombre)} — stock ${num(p.cantidad)} ${e(plural(p.unidad, p.cantidad))}${paqueteTxt}${p.activo === false ? " (inactivo)" : ""}
      </option>`;
    }).join("");

  const opcionesProveedores = `
    <option value="">Sin proveedor</option>
    ${activos
      .slice()
      .sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), "es"))
      .map((p) => `<option value="${p.id}">${e(p.nombre)}</option>`)
      .join("")}`;

  const html = `
    <button class="modal-cerrar" type="button" id="mov-cerrar" aria-label="Cerrar">
      ${icono.equis(18)}
    </button>
    <div class="inv-modal-cab">
      <span class="inv-modal-ico">${icono.repetir(18)}</span>
      <div>
        <div class="modal-titulo" id="mov-titulo">Registrar movimiento</div>
        <p class="modal-sub">${e(producto ? producto.nombre : "Elige el producto y el tipo de movimiento.")}</p>
      </div>
    </div>
    <form id="mov-form" class="inv-form" autocomplete="off" novalidate>
      <div class="campo" id="mov-campo-producto">
        <label class="etiqueta" for="mov-producto">Producto *</label>
        ${producto
          ? `<div class="inv-producto-fijo">${icono.caja(16)}<span>${e(producto.nombre || producto.producto_nombre || "")}</span></div>`
          : conIcono(icono.caja(16), `<select class="input" id="mov-producto">${opcionesProductos}</select>`)}
      </div>

      <div class="campo">
        <span class="etiqueta">Tipo de movimiento *</span>
        <div class="chips inv-tipo-chips" role="radiogroup" aria-label="Tipo de movimiento">
          ${TIPOS_MANUALES.map((t) => `
            <button class="chip inv-tipo-chip" type="button" role="radio"
                    data-mov-tipo="${t}" aria-checked="false">
              ${TIPOS_MOV[t].ico()} ${e(TIPOS_MOV[t].texto)}
            </button>`).join("")}
        </div>
      </div>

      <div class="campo oculto" id="mov-campo-presentacion">
        <span class="etiqueta">Presentación de la entrada *</span>
        <div class="chips inv-tipo-chips" role="radiogroup" aria-label="Presentación de la entrada">
          <button class="chip inv-tipo-chip" type="button" role="radio"
                  data-mov-presentacion="unidad" aria-checked="false">
            ${icono.caja(13)} Por unidad
          </button>
          <button class="chip inv-tipo-chip" type="button" role="radio"
                  data-mov-presentacion="paquete" aria-checked="false">
            ${icono.capas(13)} Por paquete
          </button>
        </div>
      </div>

      <div class="inv-stock-info" id="mov-stock-info" role="status"></div>

      <div class="inv-cantidades" id="mov-cantidades">
        <div class="campo" id="mov-campo-cantidad">
          <label class="etiqueta" for="mov-cantidad" id="mov-cantidad-label">Cantidad *</label>
          ${conIcono(icono.caja(16), `<input class="input" id="mov-cantidad" type="number" min="0.0001" step="0.0001"
                 inputmode="decimal" placeholder="0" />`)}
        </div>

        <div class="campo oculto" id="mov-campo-empaque">
          <label class="etiqueta" for="mov-empaque">Unidades por paquete *</label>
          ${conIcono(icono.capas(16), `<input class="input" id="mov-empaque" type="number" min="1" step="0.0001"
                 inputmode="decimal" placeholder="Ej.: 12" />`)}
          <p class="nota" id="mov-empaque-nota"></p>
        </div>
      </div>

      <div class="campo oculto" id="mov-campo-contado">
        <label class="etiqueta" for="mov-contado">Stock contado (conteo físico) *</label>
        ${conIcono(icono.ajustes(16), `<input class="input" id="mov-contado" type="number" min="0" step="0.0001"
               inputmode="decimal" placeholder="0" />`)}
        <p class="nota">Escribe la cantidad real que hay en el salón. La diferencia se registra como ajuste.</p>
      </div>

      <div class="oculto" id="mov-campos-entrada">
        <div class="campo">
          <label class="etiqueta" for="mov-proveedor">Proveedor</label>
          ${conIcono(icono.etiqueta(16), `<select class="input" id="mov-proveedor">${opcionesProveedores}</select>`)}
        </div>
        <div class="form-grid">
          <div class="campo">
            <label class="etiqueta" for="mov-costo" id="mov-costo-label">Costo unitario</label>
            ${conIcono(icono.dolar(16), `<input class="input" id="mov-costo" type="number" min="0" step="0.0001"
                   inputmode="decimal" placeholder="Opcional" />`)}
            <p class="nota" id="mov-costo-nota"></p>
          </div>
          <div class="campo">
            <label class="etiqueta" for="mov-moneda">Moneda del costo</label>
            ${conIcono(icono.dolar(16), `<select class="input" id="mov-moneda">
              <option value="USD">USD</option>
              <option value="CUP">CUP</option>
            </select>`)}
          </div>
        </div>
        <div class="campo oculto" id="mov-tasa-campo">
          <label class="etiqueta" for="mov-tasa">Tasa CUP por 1 USD</label>
          ${conIcono(icono.repetir(16), `<input class="input" id="mov-tasa" type="number" min="0.0001" step="0.0001"
                 inputmode="decimal" placeholder="${tasaActual ? num(tasaActual) : "Ej.: 500"}" />`)}
          <p class="nota" id="mov-tasa-nota">${tasaActual
            ? `Si la dejas vacía se usa la tasa actual (${num(tasaActual)} CUP por USD).`
            : "Si la dejas vacía se usa la tasa actual del salón."}</p>
        </div>
        <div class="campo">
          <label class="etiqueta" for="mov-referencia">Referencia (opcional)</label>
          ${conIcono(icono.notas(16), `<input class="input" id="mov-referencia" type="text" maxlength="80"
                 placeholder="Factura, recibo, número de compra…" />`)}
        </div>
      </div>

      <div class="campo">
        <label class="etiqueta" for="mov-descripcion">Descripción (opcional)</label>
        ${conIcono(icono.notas(16), `<input class="input" id="mov-descripcion" type="text" maxlength="200" />`)}
      </div>

      <p class="nota" id="mov-ayuda"></p>
      <p class="error-txt oculto" id="mov-error"></p>

      <div class="fila-btns">
        <button class="btn btn-contorno" type="button" id="mov-cancelar">Cancelar</button>
        <button class="btn btn-dorado" type="submit" id="mov-guardar">Registrar</button>
      </div>
    </form>`;

  const { caja, cerrar } = crearModal("mov-titulo", html);
  const $movProducto = $("#mov-producto", caja);
  const $stockInfo = $("#mov-stock-info", caja);
  const $cantidad = $("#mov-cantidad", caja);
  const $contado = $("#mov-contado", caja);
  const $empaque = $("#mov-empaque", caja);
  const $empaqueNota = $("#mov-empaque-nota", caja);
  const $cantidades = $("#mov-cantidades", caja);
  const $descripcion = $("#mov-descripcion", caja);
  const $ayuda = $("#mov-ayuda", caja);
  const $error = $("#mov-error", caja);
  const $costo = $("#mov-costo", caja);
  const $costoLabel = $("#mov-costo-label", caja);
  const $costoNota = $("#mov-costo-nota", caja);
  const $moneda = $("#mov-moneda", caja);
  const $tasa = $("#mov-tasa", caja);
  const $proveedor = $("#mov-proveedor", caja);
  const $referencia = $("#mov-referencia", caja);
  const $guardar = $("#mov-guardar", caja);

  let presentacionActual = "unidad";

  if ($movProducto) $movProducto.value = String(productoActual.id);
  if (productoActual.proveedor_id && $proveedor) {
    const existe = activos.some((p) => Number(p.id) === Number(productoActual.proveedor_id));
    if (existe) $proveedor.value = String(productoActual.proveedor_id);
  }

  function factorConfigurado() {
    const valor = Number(productoActual?.unidades_por_paquete);
    return Number.isFinite(valor) && valor >= 1 ? valor : 1;
  }

  function sincronizarEmpaque() {
    $empaque.value = num(factorConfigurado());
  }

  function actualizarNotaEmpaque() {
    const unidad = limpiar(productoActual?.unidad) || "unidad";
    const configurado = factorConfigurado();
    $empaqueNota.textContent =
      `El producto tiene ${num(configurado)} ${plural(unidad, configurado)} por paquete. Se puede ajustar para esta entrada.`;
  }

  function actualizarNotaCosto() {
    const moneda = $moneda.value === "CUP" ? "CUP" : "USD";
    const unidad = limpiar(productoActual?.unidad) || "unidad";
    if (tipoActual === "entrada" && presentacionActual === "paquete") {
      const costo = aNumero($costo.value);
      const factor = aNumero($empaque.value);
      if (Number.isFinite(costo) && costo > 0 && Number.isFinite(factor) && factor >= 1) {
        const unitario = costo / factor;
        $costoNota.textContent =
          `Equivale a ${importe(unitario, moneda)} ${moneda} por unidad (${num(costo)} ${moneda} ÷ ${num(factor)} ${plural(unidad, factor)}).`;
      } else {
        $costoNota.textContent = "Indica el costo de cada paquete completo; se convierte a costo por unidad.";
      }
      return;
    }
    $costoNota.textContent = "Costo de una unidad. Si lo indicas, actualiza el costo promedio del producto.";
  }

  function revisionTexto() {
    const stock = Number(productoActual?.cantidad) || 0;
    const unidad = limpiar(productoActual?.unidad) || "unidad";
    const actual = `${num(stock)} ${plural(unidad, stock)}`;
    if (tipoActual === "ajuste") {
      const contado = aNumero($contado.value);
      if (Number.isFinite(contado)) {
        const dif = Number((contado - stock).toFixed(4));
        const signo = dif > 0 ? "+" : dif < 0 ? "−" : "";
        return `Stock actual: ${actual} · Queda: ${num(contado)} ${plural(unidad, contado)} (${signo}${num(Math.abs(dif))})`;
      }
      return `Stock actual: ${actual}`;
    }
    const cantidad = aNumero($cantidad.value);
    if (Number.isFinite(cantidad) && cantidad > 0) {
      if (tipoActual === "entrada" && presentacionActual === "paquete") {
        const factor = aNumero($empaque.value);
        if (!Number.isFinite(factor) || factor < 1) {
          return `Stock actual: ${actual} · Indica las unidades por paquete.`;
        }
        const suma = Number((cantidad * factor).toFixed(4));
        const queda = Number((stock + suma).toFixed(4));
        const detalle = `${num(cantidad)} ${cantidad === 1 ? "paquete" : "paquetes"} × ${num(factor)} ${plural(unidad, factor)}`;
        return `Stock actual: ${actual} · Queda: ${num(queda)} ${plural(unidad, queda)} (+${num(suma)} · ${detalle})`;
      }
      const queda = tipoActual === "entrada" ? stock + cantidad : stock - cantidad;
      return `Stock actual: ${actual} · Queda: ${num(queda)} ${plural(unidad, queda)}`;
    }
    return `Stock actual: ${actual}`;
  }

  function actualizar() {
    $$("[data-mov-tipo]", caja).forEach((boton) => {
      const activo = boton.dataset.movTipo === tipoActual;
      boton.classList.toggle("activo", activo);
      boton.setAttribute("aria-checked", activo ? "true" : "false");
    });
    const esAjuste = tipoActual === "ajuste";
    const esEntrada = tipoActual === "entrada";
    const esPaquete = esEntrada && presentacionActual === "paquete";
    $$("[data-mov-presentacion]", caja).forEach((boton) => {
      const activo = boton.dataset.movPresentacion === presentacionActual;
      boton.classList.toggle("activo", activo);
      boton.setAttribute("aria-checked", activo ? "true" : "false");
    });
    $("#mov-campo-presentacion", caja).classList.toggle("oculto", !esEntrada);
    $("#mov-campo-cantidad", caja).classList.toggle("oculto", esAjuste);
    $("#mov-campo-contado", caja).classList.toggle("oculto", !esAjuste);
    $("#mov-campo-empaque", caja).classList.toggle("oculto", !esPaquete);
    $cantidades.classList.toggle("doble", esPaquete);
    $("#mov-campos-entrada", caja).classList.toggle("oculto", !esEntrada);

    const etiqueta = esAjuste
      ? "Cantidad *"
      : esPaquete
        ? "Cantidad de paquetes *"
        : ({
          entrada: "Cantidad que entra *",
          salida: "Cantidad que sale *",
          merma: "Cantidad perdida *",
        }[tipoActual] || "Cantidad *");
    $("#mov-cantidad-label", caja).textContent = etiqueta;
    $cantidad.placeholder = esPaquete ? "Ej.: 2" : "0";

    $costoLabel.textContent = esPaquete ? "Costo por paquete" : "Costo unitario";
    $costo.placeholder = esPaquete ? "Costo del paquete" : "Opcional";

    $descripcion.placeholder = {
      entrada: "Compra semanal, reposición…",
      salida: "Uso interno, venta, préstamo…",
      merma: "Producto roto, vencido, derramado…",
      ajuste: "Conteo físico mensual…",
    }[tipoActual];

    let ayuda = {
      entrada: "Suma stock y actualiza el costo promedio ponderado si indicas costo unitario.",
      salida: "Descuenta stock por uso interno o venta. No permite stock negativo.",
      merma: "Descuenta stock por pérdida, rotura o vencimiento. No permite stock negativo.",
      ajuste: "Deja el stock en el conteo real. La diferencia queda registrada como ajuste.",
    }[tipoActual];
    if (esPaquete) {
      ayuda = "Compra por paquete: el stock suma las unidades de cada paquete y el costo se guarda por unidad para el promedio ponderado.";
    }
    $ayuda.textContent = ayuda;

    const esCup = $moneda.value === "CUP";
    $("#mov-tasa-campo", caja).classList.toggle("oculto", !esEntrada || !esCup);
    actualizarNotaEmpaque();
    actualizarNotaCosto();
    $stockInfo.textContent = revisionTexto();
    $error.classList.add("oculto");
  }

  function elegirTipo(nuevoTipo) {
    tipoActual = nuevoTipo;
    if (tipoActual !== "entrada") presentacionActual = "unidad";
    if (tipoActual === "ajuste" && !limpiar($contado.value)) {
      $contado.value = num(Number(productoActual?.cantidad) || 0);
    }
    actualizar();
    if (tipoActual === "ajuste") $contado.focus();
    else $cantidad.focus();
  }

  $$("[data-mov-tipo]", caja).forEach((boton) => {
    boton.onclick = () => elegirTipo(boton.dataset.movTipo);
  });
  $$("[data-mov-presentacion]", caja).forEach((boton) => {
    boton.onclick = () => {
      presentacionActual = boton.dataset.movPresentacion === "paquete" ? "paquete" : "unidad";
      $error.classList.add("oculto");
      actualizar();
      $cantidad.focus();
    };
  });

  if ($movProducto) {
    $movProducto.onchange = () => {
      const elegido = listaProductos.find((p) => Number(p.id) === Number($movProducto.value));
      if (elegido) productoActual = elegido;
      presentacionActual = "unidad";
      sincronizarEmpaque();
      if ($proveedor) {
        const coincide = activos.some((p) => Number(p.id) === Number(productoActual.proveedor_id));
        $proveedor.value = coincide ? String(productoActual.proveedor_id) : "";
      }
      $contado.value = tipoActual === "ajuste"
        ? num(Number(productoActual.cantidad) || 0)
        : "";
      actualizar();
    };
  }
  $moneda.onchange = actualizar;
  [$cantidad, $contado, $empaque, $costo].forEach((campo) => campo.addEventListener("input", () => {
    $error.classList.add("oculto");
    actualizar();
  }));
  $("#mov-cerrar", caja).onclick = cerrar;
  $("#mov-cancelar", caja).onclick = cerrar;

  if ($contado) $contado.value = "";
  sincronizarEmpaque();
  actualizar();
  if (tipoActual === "ajuste") $contado.value = num(Number(productoActual?.cantidad) || 0);
  actualizar();
  setTimeout(() => {
    if (!caja.isConnected) return;
    ($movProducto || $cantidad).focus();
  }, 30);

  $("#mov-form", caja).addEventListener("submit", async (ev) => {
    ev.preventDefault();
    if ($guardar.disabled) return;
    $error.classList.add("oculto");
    const fallo = (mensaje) => {
      $error.textContent = mensaje;
      $error.classList.remove("oculto");
    };
    if (!productoActual?.id) return fallo("Elige un producto.");

    const payload = {
      tipo: tipoActual,
      descripcion: limpiar($descripcion.value) || null,
    };

    if (tipoActual === "ajuste") {
      const contado = aNumero($contado.value);
      if (!Number.isFinite(contado) || contado < 0) {
        return fallo("Escribe el stock contado (un número igual o mayor que 0).");
      }
      if (Math.abs(contado - (Number(productoActual.cantidad) || 0)) < 1e-9) {
        return fallo("El stock contado coincide con el stock actual. Cambia el valor para ajustar.");
      }
      payload.stock_contado = contado.toFixed(4);
    } else {
      const esPaquete = tipoActual === "entrada" && presentacionActual === "paquete";
      const cantidad = aNumero($cantidad.value);
      if (!Number.isFinite(cantidad) || cantidad <= 0) {
        return fallo(esPaquete
          ? "La cantidad de paquetes debe ser un número mayor que 0."
          : "La cantidad debe ser un número mayor que 0.");
      }
      const stock = Number(productoActual.cantidad) || 0;
      if ((tipoActual === "salida" || tipoActual === "merma") && cantidad > stock + 1e-9) {
        return fallo(`No hay stock suficiente. Disponible: ${num(stock)} ${plural(productoActual.unidad, stock)}.`);
      }
      payload.cantidad = cantidad.toFixed(4);
    }

    if (tipoActual === "entrada") {
      const esPaquete = presentacionActual === "paquete";
      if (esPaquete) {
        const factor = aNumero($empaque.value);
        if (!Number.isFinite(factor) || factor < 1) {
          return fallo("Las unidades por paquete deben ser un número mayor o igual que 1.");
        }
        payload.presentacion = "paquete";
        payload.unidades_por_paquete = factor.toFixed(4);
      } else {
        payload.presentacion = "unidad";
      }
      if ($proveedor.value) payload.proveedor_id = Number($proveedor.value);
      if (limpiar($referencia.value)) payload.referencia = limpiar($referencia.value);
      const costo = aNumero($costo.value);
      const costoEtiqueta = esPaquete ? "El costo por paquete" : "El costo unitario";
      if (limpiar($costo.value) && (!Number.isFinite(costo) || costo < 0)) {
        return fallo(`${costoEtiqueta} debe ser un número igual o mayor que 0.`);
      }
      if (Number.isFinite(costo) && costo > 0) {
        // El backend interpreta el costo como costo del paquete cuando la
        // presentación es "paquete" y lo convierte a costo por unidad.
        payload.costo_unitario = costo.toFixed(4);
        payload.costo_moneda = $moneda.value === "CUP" ? "CUP" : "USD";
        if (payload.costo_moneda === "CUP" && limpiar($tasa.value)) {
          const tasa = aNumero($tasa.value);
          if (!Number.isFinite(tasa) || tasa <= 0) {
            return fallo("La tasa de cambio debe ser un número mayor que 0.");
          }
          payload.tasa_cambio = tasa.toFixed(4);
        }
      }
    }

    $guardar.disabled = true;
    try {
      const respuesta = await post(`/productos/${productoActual.id}/movimientos`, payload);
      cerrar();
      aviso("Movimiento registrado.", "ok");
      if (typeof alGuardar === "function") await alGuardar(respuesta);
    } catch (err) {
      $guardar.disabled = false;
      fallo(err?.message || "No se pudo registrar el movimiento.");
    }
  });
}

/**
 * Formulario para crear o editar un proveedor.
 */
export function abrirModalProveedor({ proveedor = null, alGuardar = null } = {}) {
  const editando = Boolean(proveedor);
  const html = `
    <button class="modal-cerrar" type="button" id="prov-cerrar" aria-label="Cerrar">
      ${icono.equis(18)}
    </button>
    <div class="inv-modal-cab">
      <span class="inv-modal-ico">${icono.usuario(18)}</span>
      <div>
        <div class="modal-titulo" id="prov-titulo">${editando ? "Editar proveedor" : "Nuevo proveedor"}</div>
        <p class="modal-sub">Datos de contacto para compras y reposiciones.</p>
      </div>
    </div>
    <form id="prov-form" class="inv-form" autocomplete="off" novalidate>
      <div class="campo">
        <label class="etiqueta" for="prov-nombre">Nombre *</label>
        ${conIcono(icono.etiqueta(16), `<input class="input" id="prov-nombre" type="text" maxlength="120"
               value="${e(proveedor?.nombre || "")}" placeholder="Ej.: Distribuidora Bella" />`)}
      </div>
      <div class="form-grid">
        <div class="campo">
          <label class="etiqueta" for="prov-contacto">Contacto</label>
          ${conIcono(icono.usuario(16), `<input class="input" id="prov-contacto" type="text" maxlength="120"
                 value="${e(proveedor?.contacto || "")}" placeholder="Nombre de la persona" />`)}
        </div>
        <div class="campo">
          <label class="etiqueta" for="prov-telefono">Teléfono</label>
          <div class="campo-ico">
            ${icono.telefono(16)}
            <input class="input" id="prov-telefono" type="tel" maxlength="40"
                   value="${e(proveedor?.telefono || "")}" placeholder="555-0101" />
          </div>
        </div>
      </div>
      <div class="campo">
        <label class="etiqueta" for="prov-notas">Notas</label>
        <div class="campo-ico campo-ico-arriba">
          ${icono.notas(16)}
          <textarea class="input" id="prov-notas" maxlength="500"
                    placeholder="Días de entrega, condiciones…">${e(proveedor?.notas || "")}</textarea>
        </div>
      </div>
      ${editando ? `
        <div class="switch-fila">
          <input type="checkbox" id="prov-activo" ${proveedor.activo ? "checked" : ""} />
          <label class="switch-texto" for="prov-activo">
            <span class="switch-titulo">Proveedor activo</span>
            <span class="switch-sub">Los inactivos no aparecen al registrar compras nuevas.</span>
          </label>
        </div>` : ""}
      <p class="error-txt oculto" id="prov-error"></p>
      <div class="fila-btns">
        <button class="btn btn-contorno" type="button" id="prov-cancelar">Cancelar</button>
        <button class="btn btn-dorado" type="submit" id="prov-guardar">Guardar</button>
      </div>
    </form>`;

  const { caja, cerrar } = crearModal("prov-titulo", html);
  const $nombre = $("#prov-nombre", caja);
  const $contacto = $("#prov-contacto", caja);
  const $telefono = $("#prov-telefono", caja);
  const $notas = $("#prov-notas", caja);
  const $error = $("#prov-error", caja);
  const $guardar = $("#prov-guardar", caja);

  $("#prov-cerrar", caja).onclick = cerrar;
  $("#prov-cancelar", caja).onclick = cerrar;
  setTimeout(() => { if (caja.isConnected) $nombre.focus(); }, 30);

  $("#prov-form", caja).addEventListener("submit", async (ev) => {
    ev.preventDefault();
    if ($guardar.disabled) return;
    $error.classList.add("oculto");
    const fallo = (mensaje) => {
      $error.textContent = mensaje;
      $error.classList.remove("oculto");
    };
    const nombre = limpiar($nombre.value);
    if (nombre.length < 2) return fallo("Escribe el nombre del proveedor (mínimo 2 letras).");

    const payload = {
      nombre,
      contacto: limpiar($contacto.value) || null,
      telefono: limpiar($telefono.value) || null,
      notas: limpiar($notas.value) || null,
    };
    if (editando) {
      payload.activo = $("#prov-activo", caja).checked;
    }
    $guardar.disabled = true;
    try {
      const respuesta = editando
        ? await patch(`/proveedores/${proveedor.id}`, payload)
        : await post("/proveedores", payload);
      cerrar();
      aviso(editando ? "Proveedor actualizado." : "Proveedor creado.", "ok");
      if (typeof alGuardar === "function") await alGuardar(respuesta);
    } catch (err) {
      $guardar.disabled = false;
      fallo(err?.message || "No se pudo guardar el proveedor.");
    }
  });
}

// ---------------------------------------------------------------------------
// Vista principal
// ---------------------------------------------------------------------------

export async function render(raiz, _params, query) {
  const editable = puedeEditar("productos", "editar");
  const tabs = [
    { clave: "resumen", texto: "Resumen", ico: icono.grafico(15) },
    { clave: "productos", texto: "Productos", ico: icono.caja(15) },
    { clave: "movimientos", texto: "Movimientos", ico: icono.repetir(15) },
    { clave: "consumos", texto: "Consumos", ico: icono.estadisticas(15) },
    { clave: "compras", texto: "Compras", ico: icono.dolar(15) },
  ];
  let tab = limpiar(query?.get("tab")).toLowerCase();
  if (!tabs.some((t) => t.clave === tab)) tab = "resumen";

  const estado = {
    productos: null,
    proveedores: null,
    servicios: null,
  };

  async function productosActuales(forzar = false) {
    if (!estado.productos || forzar) {
      estado.productos = await get("/productos?solo_activos=false");
    }
    return estado.productos;
  }

  async function proveedoresActuales(forzar = false) {
    if (!estado.proveedores || forzar) {
      estado.proveedores = await get("/proveedores?solo_activos=false");
    }
    return estado.proveedores;
  }

  async function serviciosActuales(forzar = false) {
    if (!estado.servicios || forzar) {
      estado.servicios = await get("/servicios?solo_activos=false");
    }
    return estado.servicios;
  }

  raiz.innerHTML = `
    <div class="vista-cab inv-vista-cab">
      <span class="vista-ico">${icono.caja(22)}</span>
      <div class="vista-cab-texto">
        <span class="inv-eyebrow">Gestión del salón</span>
        <h1 class="vista-titulo">Inventario</h1>
        <p class="form-sub">Stock, movimientos, consumos y compras del salón.</p>
      </div>
      ${editable ? `<a class="chip-enlace inv-nuevo-producto" id="inv-nuevo-producto" href="#/productos/nuevo">
        ${icono.mas(15)} Nuevo producto</a>` : ""}
    </div>
    <nav class="inv-tabs" role="tablist" aria-label="Secciones del inventario">
      ${tabs.map((t) => `
        <button class="inv-tab" type="button" role="tab" data-inv-tab="${t.clave}"
                aria-selected="false">${t.ico}<span>${e(t.texto)}</span></button>`).join("")}
    </nav>
    <div id="inv-panel" role="tabpanel"></div>`;

  const $panel = $("#inv-panel", raiz);

  function actualizarTabs() {
    $$("[data-inv-tab]", raiz).forEach((boton) => {
      const activo = boton.dataset.invTab === tab;
      boton.classList.toggle("activo", activo);
      boton.setAttribute("aria-selected", activo ? "true" : "false");
    });
  }

  function activarTab(nueva) {
    if (!tabs.some((t) => t.clave === nueva)) return;
    tab = nueva;
    try {
      const destino = nueva === "resumen"
        ? "#/inventario"
        : `#/inventario?tab=${nueva}`;
      history.replaceState(null, "", destino);
    } catch { /* sin History API */ }
    actualizarTabs();
    pintarTab();
  }

  $$("[data-inv-tab]", raiz).forEach((boton) => {
    boton.onclick = () => activarTab(boton.dataset.invTab);
  });

  async function pintarTab() {
    const actual = tab;
    $panel.innerHTML = `<p class="vacio">Cargando inventario…</p>`;
    try {
      if (actual === "resumen") await pintarResumen($panel);
      else if (actual === "productos") await pintarProductos($panel);
      else if (actual === "movimientos") await pintarMovimientos($panel);
      else if (actual === "consumos") await pintarConsumos($panel);
      else if (actual === "compras") await pintarCompras($panel);
    } catch (err) {
      if (tab !== actual) return;
      $panel.innerHTML = `
        <div class="tarjeta">
          <p class="error-txt">${e(err?.message || "No se pudo cargar el inventario.")}</p>
        </div>`;
    }
  }

  // ---------- Resumen ----------
  let rangoResumen = "30";
  const filtrosMov = {
    producto_id: "", tipo: "", proveedor_id: "", desde: "", hasta: "", q: "",
    limit: 30, offset: 0,
  };
  const filtrosCon = {
    periodo: "mes", desde: "", hasta: "", producto_id: "", servicio_id: "",
    limit: 30, offset: 0,
  };
  const filtrosCom = {
    proveedor_id: "", producto_id: "", desde: "", hasta: "", q: "",
    limit: 20, offset: 0,
  };

  function rangoResumenFechas(clave) {
    const hoy = new Date();
    if (clave === "hoy") {
      const iso = aISO(hoy);
      return { desde: iso, hasta: iso };
    }
    if (clave === "semana") {
      return { desde: aISO(lunesDe(hoy)), hasta: aISO(hoy) };
    }
    if (clave === "mes") {
      const primero = new Date(hoy.getFullYear(), hoy.getMonth(), 1);
      return { desde: aISO(primero), hasta: aISO(hoy) };
    }
    return { desde: "", hasta: "" };
  }

  async function pintarResumen(panel) {
    if (tab !== "resumen") return;
    panel.innerHTML = `
      <div class="inv-filtros">
        <div class="inv-filtros-cab">
          <span class="inv-filtros-ico">${icono.calendario(15)}</span>
          <span class="inv-filtros-titulo">Período del resumen</span>
          ${editable ? `<button class="btn btn-mini btn-dorado" type="button" id="inv-res-mov">
            ${icono.mas(14)} Registrar movimiento</button>` : ""}
        </div>
        <div class="chips inv-chips-periodo" id="inv-res-chips" role="group" aria-label="Período del resumen">
          <button class="chip" type="button" data-rango="30">Últimos 30 días</button>
          <button class="chip" type="button" data-rango="hoy">Hoy</button>
          <button class="chip" type="button" data-rango="semana">Esta semana</button>
          <button class="chip" type="button" data-rango="mes">Este mes</button>
        </div>
        <p class="inv-rango-txt" id="inv-res-rango"></p>
      </div>
      <div id="inv-res-contenido"><p class="vacio">Cargando resumen…</p></div>`;

    const $contenido = $("#inv-res-contenido", panel);

    function pintarChips() {
      $$("[data-rango]", panel).forEach((chip) => {
        chip.classList.toggle("activo", chip.dataset.rango === rangoResumen);
      });
    }

    async function cargar() {
      if (tab !== "resumen" || !panel.isConnected) return;
      const { desde, hasta } = rangoResumenFechas(rangoResumen);
      const params = new URLSearchParams();
      if (desde) params.set("desde", desde);
      if (hasta) params.set("hasta", hasta);
      const qs = params.toString();
      const datos = await get(`/inventario/resumen${qs ? `?${qs}` : ""}`);
      if (tab !== "resumen" || !panel.isConnected) return;
      const con = datos.consumo_periodo;
      const $rango = $("#inv-res-rango", panel);
      if ($rango) {
        $rango.textContent = `Consumo contado del ${fechaCorta(con.desde)} al ${fechaCorta(con.hasta)}.`;
      }
      const alertas = datos.alertas || [];
      const ultimos = datos.ultimos_movimientos || [];
      $contenido.innerHTML = `
        <div class="dash-kpis">
          ${kpi(
            "Valor del inventario",
            `${importe(datos.valor_inventario_usd, "USD")} <small>USD</small>`,
            `${datos.productos_activos} productos activos · ${datos.productos_sin_costo} sin costo`,
            icono.dolar(17),
            true
          )}
          ${kpi(
            "Stock bajo o agotado",
            `${Number(datos.productos_stock_bajo || 0) + Number(datos.productos_agotados || 0)}`,
            `${datos.productos_agotados} agotados · ${datos.productos_stock_bajo} por reponer`,
            icono.campana(17)
          )}
          ${kpi(
            "Consumo del período",
            `${importe(con.costo_usd, "USD")} <small>USD</small>`,
            `${con.movimientos} movimientos · ${con.productos} productos`,
            icono.repetir(17)
          )}
          ${kpi(
            "Movimientos registrados",
            `${Number(datos.total_movimientos || 0)}`,
            `${datos.total_proveedores} proveedores activos · ${datos.productos_inactivos} productos inactivos`,
            icono.lista(17)
          )}
        </div>

        <section class="inv-bloque">
          <div class="inv-bloque-cab">
            <span class="inv-bloque-ico">${icono.campana(16)}</span>
            <div class="inv-bloque-textos">
              <h2 class="inv-bloque-titulo">Alertas de stock</h2>
              <p class="inv-bloque-sub">Productos agotados o en su mínimo.</p>
            </div>
            <span class="inv-cuenta">${alertas.length}</span>
          </div>
          ${alertas.length ? `
            <div class="inv-lista">
              ${alertas.map((a) => `
                <div class="inv-fila">
                  <div class="inv-fila-principal">
                    <a class="inv-fila-nombre inv-enlace" href="#/productos/${a.producto_id}">
                      ${e(a.nombre)}
                    </a>
                    <span class="inv-fila-sub">
                      ${e(a.categoria)} · Mínimo ${num(a.stock_minimo)} ${e(plural(a.unidad, a.stock_minimo))}
                    </span>
                  </div>
                  <div class="inv-fila-cifras">
                    <span class="inv-fila-cant${a.agotado ? " peligro" : ""}">
                      ${num(a.cantidad)} ${e(plural(a.unidad, a.cantidad))}
                    </span>
                    <span class="badge ${a.agotado ? "badge-rojo" : "badge-aviso"}">
                      ${a.agotado ? "Agotado" : "Stock bajo"}
                    </span>
                  </div>
                  ${editable ? `
                    <button class="btn btn-mini btn-contorno" type="button"
                            data-res-reponer="${a.producto_id}">Reponer</button>` : ""}
                </div>`).join("")}
            </div>` : `<p class="vacio">Todo el stock está por encima del mínimo.</p>`}
        </section>

        <section class="inv-bloque">
          <div class="inv-bloque-cab">
            <span class="inv-bloque-ico">${icono.lista(16)}</span>
            <div class="inv-bloque-textos">
              <h2 class="inv-bloque-titulo">Últimos movimientos</h2>
              <p class="inv-bloque-sub">Entradas, salidas, mermas, ajustes y consumos recientes.</p>
            </div>
            <button class="chip-enlace" type="button" id="inv-res-ver-movs">Ver todos</button>
          </div>
          <div class="prod-movs">
            ${ultimos.length
              ? ultimos.map((m) => tarjetaMovimiento(m)).join("")
              : `<p class="prod-movs-vacio">Sin movimientos registrados.</p>`}
          </div>
        </section>`;

      $("#inv-res-ver-movs", panel).onclick = () => activarTab("movimientos");

      $$("[data-res-reponer]", panel).forEach((boton) => {
        boton.onclick = () => {
          const alerta = alertas.find((a) => Number(a.producto_id) === Number(boton.dataset.resReponer));
          if (!alerta) return;
          abrirModalMovimiento({
            producto: {
              id: alerta.producto_id,
              nombre: alerta.nombre,
              cantidad: alerta.cantidad,
              unidad: alerta.unidad,
              stock_minimo: alerta.stock_minimo,
              activo: true,
            },
            tipo: "entrada",
            alGuardar: async () => {
              estado.productos = null;
              if (tab === "resumen") await cargar();
              else await pintarTab();
            },
          });
        };
      });
    }

    $$("[data-rango]", panel).forEach((chip) => {
      chip.onclick = () => {
        rangoResumen = chip.dataset.rango;
        pintarChips();
        cargar().catch((err) => aviso(err?.message || "No se pudo cargar el resumen.", "error"));
      };
    });
    const $nuevoMov = $("#inv-res-mov", panel);
    if ($nuevoMov) {
      $nuevoMov.onclick = () => {
        abrirModalMovimiento({
          tipo: "entrada",
          alGuardar: async () => {
            estado.productos = null;
            estado.proveedores = null;
            if (tab === "resumen") await cargar();
            else await pintarTab();
          },
        });
      };
    }
    pintarChips();
    await cargar();
  }

  // ---------- Productos ----------
  async function pintarProductos(panel) {
    if (tab !== "productos") return;
    const productos = await productosActuales(true);
    if (tab !== "productos") return;
    let mostrarInactivos = query?.get("inactivos") === "1";
    let textoBusqueda = "";

    panel.innerHTML = `
      <div class="inv-filtros inv-prod-filtros">
        <div class="inv-buscador">
          <div class="campo-ico inv-buscador-campo">
            ${icono.lupa(16)}
            <input class="input" id="inv-prod-buscar" type="search"
                   placeholder="Buscar por producto, categoría, servicio o proveedor" />
          </div>
          <div class="inv-acciones-botones">
            <button class="btn btn-mini btn-contorno" type="button" id="inv-prod-limpiar">
              ${icono.equis(14)} Limpiar
            </button>
            ${editable ? `<button class="btn btn-mini btn-dorado" type="button" id="inv-prod-mov">
              ${icono.mas(14)} Movimiento</button>` : ""}
          </div>
        </div>
        <div class="inv-prod-resumen">
          <button class="chip${mostrarInactivos ? " activo" : ""}" id="inv-prod-inactivos" type="button">
            Mostrar inactivos
          </button>
          <span class="contador" id="inv-prod-contador"></span>
        </div>
      </div>
      <div id="inv-prod-lista"></div>
      ${editable ? `<a class="fab-nueva" id="fab-nuevo-producto" href="#/productos/nuevo"
         aria-label="Nuevo producto" title="Nuevo producto">${icono.mas(24)}</a>` : ""}`;

    const $buscar = $("#inv-prod-buscar", panel);
    const $inactivos = $("#inv-prod-inactivos", panel);
    const $limpiar = $("#inv-prod-limpiar", panel);
    const $contador = $("#inv-prod-contador", panel);
    const $lista = $("#inv-prod-lista", panel);

    $inactivos.onclick = () => {
      mostrarInactivos = !mostrarInactivos;
      $inactivos.classList.toggle("activo", mostrarInactivos);
      pintar();
    };
    $limpiar.onclick = () => {
      textoBusqueda = "";
      mostrarInactivos = false;
      $buscar.value = "";
      $inactivos.classList.remove("activo");
      pintar();
    };
    $buscar.addEventListener("input", () => {
      textoBusqueda = $buscar.value.trim().toLowerCase();
      pintar();
    });

    const $btnMov = $("#inv-prod-mov", panel);
    if ($btnMov) {
      $btnMov.onclick = () => {
        abrirModalMovimiento({
          tipo: "entrada",
          alGuardar: async () => {
            estado.productos = null;
            estado.proveedores = null;
            await pintarTab();
          },
        });
      };
    }

    function pintar() {
      const visibles = productos.filter((p) => {
        if (!mostrarInactivos && !p.activo) return false;
        if (!textoBusqueda) return true;
        const campos = [
          p.nombre, p.unidad, p.servicio_nombre, p.subtipo, p.notas,
          p.proveedor_nombre,
          ...(p.categorias || [p.categoria]),
        ];
        return campos
          .filter(Boolean)
          .some((valor) => String(valor).toLowerCase().includes(textoBusqueda));
      });

      $contador.textContent =
        `${visibles.length} producto${visibles.length === 1 ? "" : "s"}`;

      const grupos = new Map();
      visibles.forEach((p) => {
        (p.categorias?.length ? p.categorias : [p.categoria]).forEach((cat) => {
          const grupo = mostrarCategoria(cat);
          if (!grupos.has(grupo)) grupos.set(grupo, []);
          grupos.get(grupo).push(p);
        });
      });

      if (!visibles.length) {
        $lista.innerHTML = `<div class="vacio">Sin resultados.</div>`;
        return;
      }

      $lista.innerHTML = [...grupos.entries()]
        .sort((a, b) => compararCategorias(a[0], b[0]))
        .map(([cat, lista]) => {
          const ico = icoCategoria(cat);
          const fondo = colorCategoria(cat);
          const fondoOscuro = colorCategoriaCabecera(cat);
          return `
          <div class="tarjeta-grupo-cat" style="background:${fondo}">
            <div class="grupo-cat-cab" style="background:${fondoOscuro}">
              ${ico ? `<img class="cat-ico" src="${ico}" alt="" />` : ""}
              <span class="grupo-cat-titulo">${e(mostrarCategoria(cat))}</span>
              ${editable ? `<a class="grupo-cat-add" href="#/productos/nuevo?categoria=${encodeURIComponent(cat)}"
                 title="Añadir producto a ${e(mostrarCategoria(cat))}"
                 aria-label="Añadir producto a ${e(mostrarCategoria(cat))}">${icono.mas(14)}</a>` : ""}
              <span class="grupo-cat-chip">${lista.length}</span>
            </div>
            <div class="cat-cuerpo-lista">
            ${[...lista].sort((a, b) => a.nombre.localeCompare(b.nombre, "es"))
              .map((p) => {
                const sinStock = Number(p.cantidad) <= 0;
                const stockBajo = Number(p.cantidad) <= Number(p.stock_minimo);
                const costo = Number(p.costo_usd) || 0;
                const valor = Number(p.valor_stock_usd) || 0;
                return `
                <a class="lista-fila ${p.activo ? "" : "opaca"}" href="#/productos/${p.id}">
                  <span class="prod-principal">
                    <span class="prod-nombre">
                      <span class="prod-nombre-txt" title="${e(p.nombre)}">${e(p.nombre)}</span>
                      ${!p.activo ? `<span class="badge badge-gris">Inactivo</span>` : ""}
                      ${stockBajo ? `<span class="badge ${sinStock ? "badge-rojo" : "badge-aviso"}">${sinStock ? "Agotado" : "Stock bajo"}</span>` : ""}
                    </span>
                    ${p.servicio_nombre || p.proveedor_nombre ? `
                      <span class="prod-servicio">
                        ${icono.etiqueta(12)}
                        <span class="prod-servicio-txt">${e([p.servicio_nombre, p.proveedor_nombre].filter(Boolean).join(" · "))}</span>
                      </span>` : ""}
                    ${Number(p.unidades_por_paquete) > 1 ? `
                      <span class="prod-consumo inv-prod-paquete">
                        ${icono.capas(12)}
                        <span class="prod-consumo-txt">Paquete de ${num(p.unidades_por_paquete)} ${e(plural(p.unidad, p.unidades_por_paquete))}</span>
                      </span>` : ""}
                    <span class="prod-consumo">
                      ${icono.repetir(12)}
                      <span class="prod-consumo-txt">${e(consumoTxt(p))}</span>
                    </span>
                    <span class="prod-consumo inv-prod-costo">
                      ${icono.dolar(12)}
                      <span class="prod-consumo-txt">${costo > 0
                        ? `Costo ${importe(costo, "USD")} USD · Valor ${importe(valor, "USD")} USD`
                        : "Sin costo definido"}</span>
                    </span>
                  </span>
                  <span class="prod-derecha">
                    <span class="prod-cantidad${sinStock ? " sin-stock" : ""}">${num(p.cantidad)} <small>${e(plural(p.unidad, p.cantidad))}</small></span>
                    <span class="prod-citas ${sinStock ? "sin-stock" : ""}">${e(coberturaTxt(p))}</span>
                  </span>
                </a>`;
              }).join("")}
            </div>
          </div>`;
        })
        .join("");
    }

    pintar();
    activarFabAlDesplazar(
      $("#inv-nuevo-producto", raiz),
      $("#fab-nuevo-producto", panel),
      document.querySelector(".cabecera")
    );
  }

  /** "1 flor por cita" / "7 unidades cada 20 citas". */
  function consumoTxt(p) {
    const cantidad = Number(p.consumo_cantidad);
    const citas = Number(p.consumo_citas);
    if (!cantidad || !citas) return "Sin consumo definido";
    const unidad = plural(p.unidad, cantidad);
    if (citas === 1) return `${num(cantidad)} ${unidad} por cita`;
    return `${num(cantidad)} ${unidad} cada ${citas} citas`;
  }

  function coberturaTxt(p) {
    if (Number(p.cantidad) <= 0) return "Sin stock";
    if (p.citas_restantes === null || p.citas_restantes === undefined) {
      return "Sin consumo";
    }
    return p.citas_restantes === 1 ? "≈ 1 cita" : `≈ ${p.citas_restantes} citas`;
  }

  // ---------- Movimientos (kardex global) ----------
  async function pintarMovimientos(panel) {
    if (tab !== "movimientos") return;
    const [productos, proveedores] = await Promise.all([
      productosActuales(true),
      proveedoresActuales(true),
    ]);
    if (tab !== "movimientos") return;

    const productosOrden = [...productos].sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
    panel.innerHTML = `
      <div class="inv-filtros">
        <div class="inv-filtros-cab">
          <span class="inv-filtros-ico">${icono.ajustes(15)}</span>
          <span class="inv-filtros-titulo">Filtrar movimientos</span>
        </div>
        <div class="inv-filtros-grid">
          ${campoFiltroHTML({
            id: "inv-mov-fproducto",
            etiqueta: "Producto",
            ico: icono.caja(16),
            interior: `<select class="input" id="inv-mov-fproducto">
              <option value="">Todos los productos</option>
              ${productosOrden.map((p) => `<option value="${p.id}">${e(p.nombre)}</option>`).join("")}
            </select>`,
          })}
          ${campoFiltroHTML({
            id: "inv-mov-ftipo",
            etiqueta: "Tipo",
            ico: icono.repetir(16),
            interior: `<select class="input" id="inv-mov-ftipo">
              <option value="">Todos los tipos</option>
              ${Object.entries(TIPOS_MOV).map(([clave, meta]) => `
                <option value="${clave}">${e(meta.texto)}</option>`).join("")}
            </select>`,
          })}
          ${campoFiltroHTML({
            id: "inv-mov-fproveedor",
            etiqueta: "Proveedor",
            ico: icono.etiqueta(16),
            interior: `<select class="input" id="inv-mov-fproveedor">
              <option value="">Todos los proveedores</option>
              ${proveedores.map((p) => `<option value="${p.id}">${e(p.nombre)}</option>`).join("")}
            </select>`,
          })}
          <div class="inv-fechas">
            ${campoFechaHTML({ id: "inv-mov-fdesde", etiqueta: "Desde" })}
            ${campoFechaHTML({ id: "inv-mov-fhasta", etiqueta: "Hasta" })}
          </div>
          ${campoFiltroHTML({
            id: "inv-mov-fq",
            etiqueta: "Buscar",
            ico: icono.lupa(16),
            clase: "inv-campo-ancho",
            interior: `<input class="input" type="search" id="inv-mov-fq"
              placeholder="Producto, referencia, clienta, servicio, proveedor…" />`,
          })}
        </div>
        <div class="inv-acciones-fila">
          <button class="btn btn-mini btn-contorno" type="button" id="inv-mov-limpiar">
            ${icono.equis(14)} Limpiar filtros
          </button>
          ${editable ? `<button class="btn btn-mini btn-dorado" type="button" id="inv-mov-nuevo">
            ${icono.mas(14)} Registrar movimiento</button>` : ""}
        </div>
      </div>
      <div id="inv-mov-res"></div>`;

    const $res = $("#inv-mov-res", panel);
    const $fProducto = $("#inv-mov-fproducto", panel);
    const $fTipo = $("#inv-mov-ftipo", panel);
    const $fProveedor = $("#inv-mov-fproveedor", panel);
    const $fDesde = $("#inv-mov-fdesde", panel);
    const $fHasta = $("#inv-mov-fhasta", panel);
    const $fQ = $("#inv-mov-fq", panel);

    $fProducto.value = filtrosMov.producto_id;
    $fTipo.value = filtrosMov.tipo;
    $fProveedor.value = filtrosMov.proveedor_id;
    $fQ.value = filtrosMov.q;
    const fechaDesde = conectarFecha($fDesde, leerFiltros);
    const fechaHasta = conectarFecha($fHasta, leerFiltros);
    fechaDesde.set(filtrosMov.desde);
    fechaHasta.set(filtrosMov.hasta);

    let ultimosItems = [];
    let temporizador = 0;
    let cambiandoPagina = false;

    async function cargar() {
      if (tab !== "movimientos" || !panel.isConnected) return;
      const rangoInvalido = rangoDeFechasInvalido(filtrosMov.desde, filtrosMov.hasta);
      marcarRangoInvalido($fDesde, $fHasta, rangoInvalido);
      if (rangoInvalido) {
        aviso("La fecha «Desde» no puede ser posterior a «Hasta».", "error");
        return;
      }
      const params = new URLSearchParams();
      if (filtrosMov.producto_id) params.set("producto_id", filtrosMov.producto_id);
      if (filtrosMov.tipo) params.set("tipo", filtrosMov.tipo);
      if (filtrosMov.proveedor_id) params.set("proveedor_id", filtrosMov.proveedor_id);
      if (filtrosMov.desde) params.set("desde", filtrosMov.desde);
      if (filtrosMov.hasta) params.set("hasta", filtrosMov.hasta);
      if (filtrosMov.q) params.set("q", filtrosMov.q);
      params.set("limit", String(filtrosMov.limit));
      params.set("offset", String(filtrosMov.offset));
      if (!cambiandoPagina) $res.innerHTML = `<p class="vacio">Cargando movimientos…</p>`;
      let datos;
      try {
        datos = await get(`/inventario/movimientos?${params.toString()}`);
      } catch (err) {
        $res.innerHTML = `<div class="tarjeta"><p class="error-txt">${e(err?.message || "No se pudieron cargar los movimientos.")}</p></div>`;
        return;
      }
      if (tab !== "movimientos" || !panel.isConnected) return;
      ultimosItems = datos.items || [];
      $res.innerHTML = `
        <p class="inv-resultado-txt" id="inv-mov-res-cab">${datos.total} movimiento${datos.total === 1 ? "" : "s"}</p>
        <div class="prod-movs">
          ${ultimosItems.length
            ? ultimosItems.map((m) => tarjetaMovimiento(m, { permitirEliminar: editable })).join("")
            : `<p class="prod-movs-vacio">Sin movimientos con esos filtros.</p>`}
        </div>
        <div id="inv-mov-pag"></div>`;
      paginador($("#inv-mov-pag", $res), datos.total, datos.limit, datos.offset, async (nuevo) => {
        filtrosMov.offset = nuevo;
        cambiandoPagina = true;
        try {
          await cargar();
        } finally {
          cambiandoPagina = false;
        }
        desplazarAlEncabezado($("#inv-mov-res-cab", $res));
      });
      $$("[data-mov-eliminar]", $res).forEach((boton) => {
        boton.onclick = () => eliminarMovimiento(Number(boton.dataset.movEliminar), boton);
      });
    }

    async function eliminarMovimiento(id, boton) {
      const mov = ultimosItems.find((m) => Number(m.id) === id);
      if (!mov) return;
      const restaurada = -(Number(mov.cantidad) || 0);
      const unidad = mov.producto_unidad || "unidad";
      const cantidad = `${num(Math.abs(restaurada))} ${plural(unidad, Math.abs(restaurada))}`;
      const efecto = restaurada >= 0
        ? `Se repondrán ${cantidad} al stock.`
        : `Se descontarán ${cantidad} del stock.`;
      const tipo = (TIPOS_MOV[mov.tipo] || TIPOS_MOV.ajuste).texto;
      if (!(await confirmar(
        "Eliminar movimiento",
        `¿Eliminar este movimiento de ${tipo.toLowerCase()} de «${mov.producto_nombre || "producto"}»? ${efecto} Esta acción no se puede deshacer.`,
        "Sí, eliminar",
      ))) return;
      boton.disabled = true;
      try {
        const respuesta = await del(`/productos/${mov.producto_id}/movimientos/${id}`);
        estado.productos = null;
        const restauradaApi = Number(respuesta?.cantidad_restaurada ?? restaurada);
        const stockNuevo = Number(respuesta?.stock_nuevo);
        const texto = `${num(Math.abs(restauradaApi))} ${plural(unidad, Math.abs(restauradaApi))}`;
        const stockTxt = Number.isFinite(stockNuevo) ? ` Stock actual: ${num(stockNuevo)} ${unidad}.` : "";
        aviso(
          restauradaApi >= 0
            ? `Movimiento eliminado. Se repusieron ${texto}.${stockTxt}`
            : `Movimiento eliminado.${stockTxt}`,
          "ok"
        );
        await cargar();
      } catch (err) {
        boton.disabled = false;
        aviso(err?.message || "No se pudo eliminar el movimiento.", "error");
      }
    }

    function leerFiltros() {
      filtrosMov.producto_id = $fProducto.value;
      filtrosMov.tipo = $fTipo.value;
      filtrosMov.proveedor_id = $fProveedor.value;
      filtrosMov.desde = fechaDesde.get();
      filtrosMov.hasta = fechaHasta.get();
      filtrosMov.q = $fQ.value.trim();
      filtrosMov.offset = 0;
      cargar();
    }

    [$fProducto, $fTipo, $fProveedor].forEach((campo) => {
      campo.addEventListener("change", leerFiltros);
    });
    $fQ.addEventListener("input", () => {
      clearTimeout(temporizador);
      temporizador = setTimeout(leerFiltros, 350);
    });
    $("#inv-mov-limpiar", panel).onclick = () => {
      filtrosMov.producto_id = "";
      filtrosMov.tipo = "";
      filtrosMov.proveedor_id = "";
      filtrosMov.desde = "";
      filtrosMov.hasta = "";
      filtrosMov.q = "";
      filtrosMov.offset = 0;
      $fProducto.value = "";
      $fTipo.value = "";
      $fProveedor.value = "";
      fechaDesde.set("");
      fechaHasta.set("");
      $fQ.value = "";
      cargar();
    };
    const $btnNuevo = $("#inv-mov-nuevo", panel);
    if ($btnNuevo) {
      $btnNuevo.onclick = () => {
        abrirModalMovimiento({
          tipo: "entrada",
          productos,
          proveedores,
          alGuardar: async () => {
            estado.productos = null;
            estado.proveedores = null;
            filtrosMov.offset = 0;
            await cargar();
          },
        });
      };
    }
    await cargar();
  }

  // ---------- Consumos ----------
  async function pintarConsumos(panel) {
    if (tab !== "consumos") return;
    const [productos, servicios] = await Promise.all([
      productosActuales(true),
      serviciosActuales(true),
    ]);
    if (tab !== "consumos") return;

    panel.innerHTML = `
      <div class="inv-filtros">
        <div class="inv-filtros-cab">
          <span class="inv-filtros-ico">${icono.calendario(15)}</span>
          <span class="inv-filtros-titulo">Período de consumos</span>
          <span class="inv-rango-txt" id="inv-con-rango"></span>
        </div>
        <div class="chips inv-chips-periodo" id="inv-con-periodos" role="group" aria-label="Período de consumos">
          <button class="chip" type="button" data-periodo="hoy">Hoy</button>
          <button class="chip" type="button" data-periodo="semana">Esta semana</button>
          <button class="chip" type="button" data-periodo="mes">Este mes</button>
        </div>
        <div class="inv-filtros-grid">
          <div class="inv-fechas">
            ${campoFechaHTML({ id: "inv-con-desde", etiqueta: "Desde" })}
            ${campoFechaHTML({ id: "inv-con-hasta", etiqueta: "Hasta" })}
          </div>
          ${campoFiltroHTML({
            id: "inv-con-producto",
            etiqueta: "Producto",
            ico: icono.caja(16),
            interior: `<select class="input" id="inv-con-producto">
              <option value="">Todos los productos</option>
              ${productos.slice().sort((a, b) => a.nombre.localeCompare(b.nombre, "es"))
                .map((p) => `<option value="${p.id}">${e(p.nombre)}</option>`).join("")}
            </select>`,
          })}
          ${campoFiltroHTML({
            id: "inv-con-servicio",
            etiqueta: "Servicio",
            ico: icono.tijeras(16),
            interior: `<select class="input" id="inv-con-servicio">
              <option value="">Todos los servicios</option>
              ${servicios.slice().sort((a, b) => a.nombre.localeCompare(b.nombre, "es"))
                .map((s) => `<option value="${s.id}">${e(s.nombre)}</option>`).join("")}
            </select>`,
          })}
        </div>
        <div class="inv-acciones-fila">
          <button class="btn btn-mini btn-contorno" type="button" id="inv-con-limpiar">
            ${icono.equis(14)} Limpiar filtros
          </button>
          <span class="inv-filtros-pista">Los períodos son atajos de «Desde» y «Hasta».</span>
        </div>
      </div>
      <div id="inv-con-res"></div>`;

    const $res = $("#inv-con-res", panel);
    const $desde = $("#inv-con-desde", panel);
    const $hasta = $("#inv-con-hasta", panel);
    const $producto = $("#inv-con-producto", panel);
    const $servicio = $("#inv-con-servicio", panel);
    const $rango = $("#inv-con-rango", panel);

    $producto.value = filtrosCon.producto_id;
    $servicio.value = filtrosCon.servicio_id;
    const fechaDesde = conectarFecha($desde, cambiarFechas);
    const fechaHasta = conectarFecha($hasta, cambiarFechas);
    fechaDesde.set(filtrosCon.desde);
    fechaHasta.set(filtrosCon.hasta);

    function pintarPeriodos() {
      $$("[data-periodo]", panel).forEach((chip) => {
        chip.classList.toggle("activo", chip.dataset.periodo === filtrosCon.periodo);
      });
    }

    let cambiandoPagina = false;

    async function cargar() {
      if (tab !== "consumos" || !panel.isConnected) return;
      const rangoInvalido = rangoDeFechasInvalido(filtrosCon.desde, filtrosCon.hasta);
      marcarRangoInvalido($desde, $hasta, rangoInvalido);
      if (rangoInvalido) {
        aviso("La fecha «Desde» no puede ser posterior a «Hasta».", "error");
        return;
      }
      const params = new URLSearchParams();
      if (filtrosCon.periodo) params.set("periodo", filtrosCon.periodo);
      if (filtrosCon.desde) params.set("desde", filtrosCon.desde);
      if (filtrosCon.hasta) params.set("hasta", filtrosCon.hasta);
      if (filtrosCon.producto_id) params.set("producto_id", filtrosCon.producto_id);
      if (filtrosCon.servicio_id) params.set("servicio_id", filtrosCon.servicio_id);
      params.set("limit", String(filtrosCon.limit));
      params.set("offset", String(filtrosCon.offset));
      if (!cambiandoPagina) $res.innerHTML = `<p class="vacio">Cargando consumos…</p>`;
      let datos;
      try {
        datos = await get(`/inventario/consumos?${params.toString()}`);
      } catch (err) {
        $res.innerHTML = `<div class="tarjeta"><p class="error-txt">${e(err?.message || "No se pudieron cargar los consumos.")}</p></div>`;
        return;
      }
      if (tab !== "consumos" || !panel.isConnected) return;

      const rangoTexto = datos.desde && datos.hasta
        ? `Del ${fechaCorta(datos.desde)} al ${fechaCorta(datos.hasta)}`
        : "Período seleccionado";
      $rango.textContent = rangoTexto;
      const porProducto = datos.por_producto || [];
      const porServicio = datos.por_servicio || [];
      const detalle = datos.detalle || [];

      $res.innerHTML = `
        <div class="dash-kpis">
          ${kpi(
            "Costo estimado de consumos",
            `${importe(datos.total_costo_usd, "USD")} <small>USD</small>`,
            rangoTexto,
            icono.dolar(17),
            true
          )}
          ${kpi(
            "Movimientos de consumo",
            `${Number(datos.total_movimientos || 0)}`,
            `${porProducto.length} productos distintos`,
            icono.repetir(17)
          )}
          ${kpi(
            "Servicios con consumo",
            `${porServicio.length}`,
            "Según los productos descontados en citas",
            icono.tijeras(17)
          )}
        </div>

        <section class="inv-bloque">
          <div class="inv-bloque-cab">
            <span class="inv-bloque-ico">${icono.caja(16)}</span>
            <div class="inv-bloque-textos">
              <h2 class="inv-bloque-titulo">Por producto</h2>
              <p class="inv-bloque-sub">Cantidad total descontada y costo estimado.</p>
            </div>
            <span class="inv-cuenta">${porProducto.length}</span>
          </div>
          ${porProducto.length ? `
            <div class="inv-lista">
              ${porProducto.map((p) => `
                <div class="inv-fila">
                  <div class="inv-fila-principal">
                    <span class="inv-fila-nombre">${e(p.producto_nombre)}</span>
                    <span class="inv-fila-sub">${p.movimientos} movimiento${p.movimientos === 1 ? "" : "s"}</span>
                  </div>
                  <div class="inv-fila-cifras">
                    <span class="inv-fila-cant">${num(p.cantidad)} ${e(plural(p.unidad, p.cantidad))}</span>
                    <span class="inv-fila-costo">${importe(p.costo_usd, "USD")} USD</span>
                  </div>
                </div>`).join("")}
            </div>` : `<p class="vacio">Sin consumos en el período seleccionado.</p>`}
        </section>

        <section class="inv-bloque">
          <div class="inv-bloque-cab">
            <span class="inv-bloque-ico">${icono.tijeras(16)}</span>
            <div class="inv-bloque-textos">
              <h2 class="inv-bloque-titulo">Por servicio</h2>
              <p class="inv-bloque-sub">Toca un servicio para ver sus productos.</p>
            </div>
            <span class="inv-cuenta">${porServicio.length}</span>
          </div>
          ${porServicio.length ? `
            <div class="inv-lista">
              ${porServicio.map((s) => `
                <details class="acordeon inv-acordeon">
                  <summary>
                    <span class="acordeon-flecha">›</span>
                    <span class="acordeon-titulo inv-acordeon-titulo">
                      <span>${e(s.servicio_nombre)}</span>
                      <span class="inv-fila-sub">${s.movimientos} movimiento${s.movimientos === 1 ? "" : "s"}</span>
                    </span>
                    <span class="acordeon-monto">${importe(s.costo_usd, "USD")} USD</span>
                  </summary>
                  <div class="acordeon-cuerpo inv-acordeon-cuerpo">
                    ${(s.productos || []).map((p) => `
                      <div class="inv-fila inv-fila-plana">
                        <div class="inv-fila-principal">
                          <span class="inv-fila-nombre">${e(p.producto_nombre)}</span>
                          <span class="inv-fila-sub">${p.movimientos} movimiento${p.movimientos === 1 ? "" : "s"}</span>
                        </div>
                        <div class="inv-fila-cifras">
                          <span class="inv-fila-cant">${num(p.cantidad)} ${e(plural(p.unidad, p.cantidad))}</span>
                          <span class="inv-fila-costo">${importe(p.costo_usd, "USD")} USD</span>
                        </div>
                      </div>`).join("") || `<p class="nota">Sin productos.</p>`}
                  </div>
                </details>`).join("")}
            </div>` : `<p class="vacio">Sin consumos por servicio en el período.</p>`}
        </section>

        <section class="inv-bloque" id="inv-con-detalle">
          <div class="inv-bloque-cab" id="inv-con-detalle-cab">
            <span class="inv-bloque-ico">${icono.archivo(16)}</span>
            <div class="inv-bloque-textos">
              <h2 class="inv-bloque-titulo">Detalle de consumos</h2>
              <p class="inv-bloque-sub">Clienta, servicio y fecha de cada descuento.</p>
            </div>
            <span class="inv-cuenta">${Number(datos.total_detalle || 0)}</span>
          </div>
          ${detalle.length ? `
            <div class="inv-lista">
              ${detalle.map((d) => `
                <div class="inv-fila">
                  <div class="inv-fila-principal">
                    <span class="inv-fila-nombre">${e(d.producto_nombre)}</span>
                    <span class="inv-fila-sub">
                      ${e(d.cliente_nombre || "Sin clienta")} · ${e(d.servicio_nombre || "Sin servicio")} ·
                      ${e(fechaHora(d.cita_inicio || d.creado_en))}
                    </span>
                  </div>
                  <div class="inv-fila-cifras">
                    <span class="inv-fila-cant">${num(d.cantidad)} ${e(plural(d.unidad, d.cantidad))}</span>
                    <span class="inv-fila-costo">${importe(d.costo_usd, "USD")} USD</span>
                  </div>
                </div>`).join("")}
            </div>` : `<p class="vacio">Sin consumos registrados en el período.</p>`}
          <div id="inv-con-pag"></div>
        </section>`;

      paginador($("#inv-con-pag", $res), datos.total_detalle, datos.limit, datos.offset, async (nuevo) => {
        filtrosCon.offset = nuevo;
        cambiandoPagina = true;
        try {
          await cargar();
        } finally {
          cambiandoPagina = false;
        }
        desplazarAlEncabezado($("#inv-con-detalle-cab", $res));
      });
    }

    $$("[data-periodo]", panel).forEach((chip) => {
      chip.onclick = () => {
        filtrosCon.periodo = chip.dataset.periodo;
        filtrosCon.desde = "";
        filtrosCon.hasta = "";
        filtrosCon.offset = 0;
        fechaDesde.set("");
        fechaHasta.set("");
        pintarPeriodos();
        cargar();
      };
    });
    function cambiarFechas() {
      const desde = fechaDesde.get();
      const hasta = fechaHasta.get();
      filtrosCon.desde = desde;
      filtrosCon.hasta = hasta;
      if (desde || hasta) filtrosCon.periodo = "";
      else filtrosCon.periodo = "mes";
      filtrosCon.offset = 0;
      pintarPeriodos();
      cargar();
    }
    $("#inv-con-limpiar", panel).onclick = () => {
      filtrosCon.periodo = "mes";
      filtrosCon.desde = "";
      filtrosCon.hasta = "";
      filtrosCon.producto_id = "";
      filtrosCon.servicio_id = "";
      filtrosCon.offset = 0;
      fechaDesde.set("");
      fechaHasta.set("");
      $producto.value = "";
      $servicio.value = "";
      pintarPeriodos();
      cargar();
    };
    $producto.addEventListener("change", () => {
      filtrosCon.producto_id = $producto.value;
      filtrosCon.offset = 0;
      cargar();
    });
    $servicio.addEventListener("change", () => {
      filtrosCon.servicio_id = $servicio.value;
      filtrosCon.offset = 0;
      cargar();
    });
    pintarPeriodos();
    await cargar();
  }

  // ---------- Compras y proveedores ----------
  async function pintarCompras(panel) {
    if (tab !== "compras") return;
    const [productos, proveedores] = await Promise.all([
      productosActuales(true),
      proveedoresActuales(true),
    ]);
    if (tab !== "compras") return;

    panel.innerHTML = `
      <div class="inv-filtros">
        <div class="inv-filtros-cab">
          <span class="inv-filtros-ico">${icono.ajustes(15)}</span>
          <span class="inv-filtros-titulo">Filtrar compras</span>
        </div>
        <div class="inv-filtros-grid">
          ${campoFiltroHTML({
            id: "inv-com-fproveedor",
            etiqueta: "Proveedor",
            ico: icono.etiqueta(16),
            interior: `<select class="input" id="inv-com-fproveedor">
              <option value="">Todos los proveedores</option>
              ${proveedores.map((p) => `<option value="${p.id}">${e(p.nombre)}${p.activo ? "" : " (inactivo)"}</option>`).join("")}
            </select>`,
          })}
          ${campoFiltroHTML({
            id: "inv-com-fproducto",
            etiqueta: "Producto",
            ico: icono.caja(16),
            interior: `<select class="input" id="inv-com-fproducto">
              <option value="">Todos los productos</option>
              ${productos.slice().sort((a, b) => a.nombre.localeCompare(b.nombre, "es"))
                .map((p) => `<option value="${p.id}">${e(p.nombre)}</option>`).join("")}
            </select>`,
          })}
          <div class="inv-fechas">
            ${campoFechaHTML({ id: "inv-com-fdesde", etiqueta: "Desde" })}
            ${campoFechaHTML({ id: "inv-com-fhasta", etiqueta: "Hasta" })}
          </div>
          ${campoFiltroHTML({
            id: "inv-com-fq",
            etiqueta: "Buscar",
            ico: icono.lupa(16),
            clase: "inv-campo-ancho",
            interior: `<input class="input" type="search" id="inv-com-fq"
              placeholder="Producto, proveedor, referencia…" />`,
          })}
        </div>
        <div class="inv-acciones-fila">
          <button class="btn btn-mini btn-contorno" type="button" id="inv-com-limpiar">
            ${icono.equis(14)} Limpiar filtros
          </button>
          ${editable ? `<button class="btn btn-mini btn-dorado" type="button" id="inv-com-nueva">
            ${icono.mas(14)} Registrar compra</button>` : ""}
        </div>
      </div>
      <div id="inv-com-res"></div>

      <section class="inv-bloque" id="inv-prov-bloque">
        <div class="inv-bloque-cab">
          <span class="inv-bloque-ico">${icono.personas(16)}</span>
          <div class="inv-bloque-textos">
            <h2 class="inv-bloque-titulo">Proveedores</h2>
            <p class="inv-bloque-sub">Contactos para registrar compras y reposiciones.</p>
          </div>
          ${editable ? `<button class="btn btn-mini btn-dorado" type="button" id="inv-prov-nuevo">
            ${icono.mas(14)} Nuevo proveedor</button>` : ""}
        </div>
        <div id="inv-prov-lista"></div>
      </section>`;

    const $res = $("#inv-com-res", panel);
    const $provLista = $("#inv-prov-lista", panel);
    const $fProveedor = $("#inv-com-fproveedor", panel);
    const $fProducto = $("#inv-com-fproducto", panel);
    const $fDesde = $("#inv-com-fdesde", panel);
    const $fHasta = $("#inv-com-fhasta", panel);
    const $fQ = $("#inv-com-fq", panel);

    $fProveedor.value = filtrosCom.proveedor_id;
    $fProducto.value = filtrosCom.producto_id;
    $fQ.value = filtrosCom.q;
    const fechaDesde = conectarFecha($fDesde, leerFiltros);
    const fechaHasta = conectarFecha($fHasta, leerFiltros);
    fechaDesde.set(filtrosCom.desde);
    fechaHasta.set(filtrosCom.hasta);

    let temporizador = 0;
    let cambiandoPagina = false;

    async function cargar() {
      if (tab !== "compras" || !panel.isConnected) return;
      const rangoInvalido = rangoDeFechasInvalido(filtrosCom.desde, filtrosCom.hasta);
      marcarRangoInvalido($fDesde, $fHasta, rangoInvalido);
      if (rangoInvalido) {
        aviso("La fecha «Desde» no puede ser posterior a «Hasta».", "error");
        return;
      }
      const params = new URLSearchParams();
      if (filtrosCom.proveedor_id) params.set("proveedor_id", filtrosCom.proveedor_id);
      if (filtrosCom.producto_id) params.set("producto_id", filtrosCom.producto_id);
      if (filtrosCom.desde) params.set("desde", filtrosCom.desde);
      if (filtrosCom.hasta) params.set("hasta", filtrosCom.hasta);
      if (filtrosCom.q) params.set("q", filtrosCom.q);
      params.set("limit", String(filtrosCom.limit));
      params.set("offset", String(filtrosCom.offset));
      if (!cambiandoPagina) $res.innerHTML = `<p class="vacio">Cargando compras…</p>`;
      let datos;
      try {
        datos = await get(`/inventario/compras?${params.toString()}`);
      } catch (err) {
        $res.innerHTML = `<div class="tarjeta"><p class="error-txt">${e(err?.message || "No se pudieron cargar las compras.")}</p></div>`;
        return;
      }
      if (tab !== "compras" || !panel.isConnected) return;
      const totales = Object.fromEntries(
        (datos.totales || []).map((t) => [String(t.moneda).toUpperCase(), t.total])
      );
      const items = datos.items || [];
      $res.innerHTML = `
        <div class="dash-kpis inv-kpis-2">
          <div class="dash-kpi destacado">
            <div class="dash-kpi-cab">
              <span class="dash-kpi-ico">${icono.dolar(17)}</span>
              <span class="dash-kpi-titulo">Compras en USD</span>
            </div>
            <div class="dash-kpi-valores">
              <span class="dash-kpi-valor inv-monto-usd">${importe(totales.USD ?? 0, "USD")} <small>USD</small></span>
            </div>
            <div class="dash-kpi-sub">${datos.total} compra${datos.total === 1 ? "" : "s"} en el filtro</div>
          </div>
          <div class="dash-kpi">
            <div class="dash-kpi-cab">
              <span class="dash-kpi-ico inv-ico-cup">${icono.dolar(17)}</span>
              <span class="dash-kpi-titulo">Compras en CUP</span>
            </div>
            <div class="dash-kpi-valores">
              <span class="dash-kpi-valor inv-monto-cup">${importe(totales.CUP ?? 0, "CUP")} <small>CUP</small></span>
            </div>
            <div class="dash-kpi-sub">Convertidas a USD con su tasa histórica en cada compra</div>
          </div>
        </div>
        <section class="inv-bloque" id="inv-com-lista">
          <div class="inv-bloque-cab" id="inv-com-lista-cab">
            <span class="inv-bloque-ico">${icono.caja(16)}</span>
            <div class="inv-bloque-textos">
              <h2 class="inv-bloque-titulo">Compras registradas</h2>
              <p class="inv-bloque-sub">Entradas de stock con proveedor, costo y desglose por paquete.</p>
            </div>
            <span class="inv-cuenta">${Number(datos.total || 0)}</span>
          </div>
          <div class="prod-movs">
            ${items.length
              ? items.map((m) => tarjetaMovimiento(m)).join("")
              : `<p class="prod-movs-vacio">Sin compras registradas con esos filtros.</p>`}
          </div>
          <div id="inv-com-pag"></div>
        </section>`;
      paginador($("#inv-com-pag", $res), datos.total, datos.limit, datos.offset, async (nuevo) => {
        filtrosCom.offset = nuevo;
        cambiandoPagina = true;
        try {
          await cargar();
        } finally {
          cambiandoPagina = false;
        }
        desplazarAlEncabezado($("#inv-com-lista-cab", $res));
      });
    }

    function pintarProveedores() {
      if (!proveedores.length) {
        $provLista.innerHTML = `<p class="vacio">Sin proveedores registrados.</p>`;
        return;
      }
      $provLista.innerHTML = `
        <div class="inv-lista">
          ${proveedores.map((p) => {
            const detalle = [p.contacto, p.telefono].filter(Boolean).join(" · ");
            return `
              <div class="inv-fila${p.activo ? "" : " opaca"}">
                <div class="inv-fila-principal">
                  <span class="inv-fila-nombre">
                    ${e(p.nombre)}
                    ${p.activo ? "" : `<span class="badge badge-gris">Inactivo</span>`}
                  </span>
                  <span class="inv-fila-sub">${e(detalle || "Sin datos de contacto")}${p.notas ? ` · ${e(p.notas)}` : ""}</span>
                </div>
                ${editable ? `
                  <div class="inv-prov-acciones">
                    <button class="inv-ico-btn" type="button" data-prov-editar="${p.id}"
                            title="Editar proveedor" aria-label="Editar proveedor ${e(p.nombre)}">
                      ${icono.lapiz(15)}
                    </button>
                    <button class="inv-ico-btn peligro" type="button" data-prov-eliminar="${p.id}"
                            title="Eliminar proveedor" aria-label="Eliminar proveedor ${e(p.nombre)}">
                      ${icono.papelera(15)}
                    </button>
                  </div>` : ""}
              </div>`;
          }).join("")}
        </div>`;
      $$("[data-prov-editar]", $provLista).forEach((boton) => {
        boton.onclick = () => {
          const proveedor = proveedores.find((p) => Number(p.id) === Number(boton.dataset.provEditar));
          if (!proveedor) return;
          abrirModalProveedor({
            proveedor,
            alGuardar: async () => {
              estado.proveedores = null;
              await pintarTab();
            },
          });
        };
      });
      $$("[data-prov-eliminar]", $provLista).forEach((boton) => {
        boton.onclick = async () => {
          const proveedor = proveedores.find((p) => Number(p.id) === Number(boton.dataset.provEliminar));
          if (!proveedor) return;
          if (!(await confirmar(
            "Eliminar proveedor",
            `¿Borrar definitivamente «${proveedor.nombre}»? Si tiene productos o compras asociadas no se podrá eliminar.`,
            "Sí, eliminar",
          ))) return;
          boton.disabled = true;
          try {
            await del(`/proveedores/${proveedor.id}`);
            estado.proveedores = null;
            aviso("Proveedor eliminado.", "ok");
            await pintarTab();
          } catch (err) {
            boton.disabled = false;
            aviso(err?.message || "No se pudo eliminar el proveedor.", "error");
          }
        };
      });
    }

    function leerFiltros() {
      filtrosCom.proveedor_id = $fProveedor.value;
      filtrosCom.producto_id = $fProducto.value;
      filtrosCom.desde = fechaDesde.get();
      filtrosCom.hasta = fechaHasta.get();
      filtrosCom.q = $fQ.value.trim();
      filtrosCom.offset = 0;
      cargar();
    }

    [$fProveedor, $fProducto].forEach((campo) => {
      campo.addEventListener("change", leerFiltros);
    });
    $fQ.addEventListener("input", () => {
      clearTimeout(temporizador);
      temporizador = setTimeout(leerFiltros, 350);
    });
    $("#inv-com-limpiar", panel).onclick = () => {
      filtrosCom.proveedor_id = "";
      filtrosCom.producto_id = "";
      filtrosCom.desde = "";
      filtrosCom.hasta = "";
      filtrosCom.q = "";
      filtrosCom.offset = 0;
      $fProveedor.value = "";
      $fProducto.value = "";
      fechaDesde.set("");
      fechaHasta.set("");
      $fQ.value = "";
      cargar();
    };
    const $btnCompra = $("#inv-com-nueva", panel);
    if ($btnCompra) {
      $btnCompra.onclick = () => {
        abrirModalMovimiento({
          tipo: "entrada",
          productos,
          proveedores: proveedores.filter((p) => p.activo),
          alGuardar: async () => {
            estado.productos = null;
            estado.proveedores = null;
            filtrosCom.offset = 0;
            await pintarTab();
          },
        });
      };
    }
    const $btnProv = $("#inv-prov-nuevo", panel);
    if ($btnProv) {
      $btnProv.onclick = () => {
        abrirModalProveedor({
          alGuardar: async () => {
            estado.proveedores = null;
            await pintarTab();
          },
        });
      };
    }
    pintarProveedores();
    await cargar();
  }

  actualizarTabs();
  await pintarTab();
}
