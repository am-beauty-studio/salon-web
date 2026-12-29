// Panel de control de la administración.
// Reúne los conteos del salón, la tasa de cambio y las citas completadas
// (reabrir o eliminar). El control de acceso y la zona de peligro solo se
// muestran al superadministrador.
// Equivalente a src/app/panel/index.tsx de salon_app.

import { del, get, patch, post } from "../api.js?v=49";
import { esSuperadmin, usuario as usuarioActual } from "../auth.js?v=52";
import { animarCifras } from "../contador.js?v=3";
import { icono } from "../iconos.js?v=67";
import { confirmarPeligro } from "../modal-confirmar.js?v=1";
import { montar as montarTarjetas } from "./panel-tarjetas.js?v=15";
import { montarRespaldo } from "../respaldo.js?v=1";
import { abrirFormularioReinversion } from "../modal-reinversion.js?v=7";
import { puedeEditar, puedeVer } from "../permisos.js?v=3";
import { $, $$, aviso, escapeHtml, fechaCorta, hora, importe, etiquetaMoneda, etiquetasAdicionales } from "../util.js?v=58";

const ETIQUETA_ROL = {
  superadmin: "Superadmin",
  admin: "Administrador",
  usuario: "Usuario",
};

const MESES = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];

function kpi(titulo, valor, sub, ico, destacado = false) {
  return `
    <div class="dash-kpi ${destacado ? "destacado" : ""}">
      <div class="dash-kpi-cab">
        <span class="dash-kpi-ico">${ico}</span>
        <span class="dash-kpi-titulo">${escapeHtml(titulo)}</span>
      </div>
      <div class="dash-kpi-valores">
        <strong class="dash-kpi-valor" data-contar="${escapeHtml(String(valor))}">${escapeHtml(String(valor))}</strong>
      </div>
      <span class="dash-kpi-sub">${escapeHtml(sub)}</span>
    </div>`;
}

/**
 * Redondea un importe a la misma precisión con la que `importe()` lo pinta
 * (USD con 2 decimales, CUP sin centavos) y evita el "-0" cuando un valor
 * negativo se redondea a cero.
 */
function importeVisible(valor, moneda = "USD") {
  const numero = Number(valor || 0);
  const decimales = moneda === "CUP" ? 0 : 2;
  const texto = numero.toLocaleString("en-US", {
    minimumFractionDigits: decimales,
    maximumFractionDigits: decimales,
  });
  const redondeado = Number(texto.replace(/,/g, ""));
  return redondeado === 0 ? 0 : redondeado;
}

/** Presupuesto histórico, destacado como la tarjeta de Usuarios. */
function kpiReinversion(usd, cup) {
  const usdVisible = importeVisible(usd, "USD");
  const cupVisible = importeVisible(cup, "CUP");
  const excedido = usdVisible < 0 || cupVisible < 0;
  const linea = (valor, moneda, secundaria = false) => `
    <span class="dash-kpi-moneda${secundaria ? " secundaria cup" : " usd"}">
      <strong class="dash-kpi-valor" data-contar="${escapeHtml(valor)}">${escapeHtml(valor)}</strong>
      <small>${moneda}</small>
    </span>`;
  return `
    <div class="dash-kpi destacado${excedido ? " excedido" : ""}">
      <div class="dash-kpi-cab">
        <span class="dash-kpi-ico">${icono.dolar(17)}</span>
        <span class="dash-kpi-titulo">Presupuesto de reinversión</span>
      </div>
      <div class="dash-kpi-valores">
        ${linea(importe(usdVisible, "USD"), "USD")}
        ${linea(importe(cupVisible, "CUP"), "CUP", true)}
      </div>
      <span class="dash-kpi-sub">${excedido
        ? "Presupuesto excedido · revisa las reinversiones registradas"
        : "Disponible histórico · gastos y cambios entre monedas"}</span>
    </div>`;
}

/** Tarjeta de empleadas con estado del catálogo, no solo el conteo activo. */
function kpiEmpleadas(activas, totales) {
  const activasNum = Number(activas) || 0;
  const totalesNum = Number(totales ?? activasNum) || 0;
  const inactivas = Math.max(0, totalesNum - activasNum);
  const sub = !totalesNum
    ? "Sin empleadas · añade especialistas al catálogo"
    : inactivas
      ? `${inactivas} ${inactivas === 1 ? "inactiva" : "inactivas"} · revisa disponibilidad`
      : "Todas disponibles para agendar";
  return `
    <div class="dash-kpi">
      <div class="dash-kpi-cab">
        <span class="dash-kpi-ico">${icono.usuario(17)}</span>
        <span class="dash-kpi-titulo">Empleadas</span>
      </div>
      <div class="dash-kpi-valores">
        <strong class="dash-kpi-valor" data-contar="${activasNum}">${activasNum}</strong>
      </div>
      <span class="dash-kpi-sub">${escapeHtml(sub)}</span>
    </div>`;
}

const CATEGORIAS = [
  {
    id: "completadas", etiqueta: "Completadas", vacio: "completadas",
    detalle: "Cobradas y cerradas", ico: "check",
  },
  {
    id: "canceladas", etiqueta: "Canceladas", vacio: "canceladas",
    detalle: "Fuera de la agenda", ico: "equis",
  },
  {
    id: "archivadas", etiqueta: "Archivadas", vacio: "completadas archivadas",
    detalle: "Completadas ocultas", ico: "archivo",
  },
  {
    id: "reprogramadas", etiqueta: "Reprogramadas", vacio: "completadas reprogramadas",
    detalle: "Movidas a otra fecha", ico: "repetir",
  },
];

function categoriaActual(id) {
  return CATEGORIAS.find((c) => c.id === id) || CATEGORIAS[0];
}

/** Selector visual de categoría: tarjetas de radio, no un desplegable. */
function selectorCategorias(actual) {
  return `
    <div class="panel-cats" role="radiogroup" aria-label="Categoría de citas">
      ${CATEGORIAS.map((c) => `
        <label class="panel-cat">
          <input type="radio" name="panel-categoria" value="${c.id}"
            ${c.id === actual ? "checked" : ""} />
          <span class="panel-cat-cuerpo">
            <span class="panel-cat-ico">${icono[c.ico](16)}</span>
            <span class="panel-cat-txt">
              <b>${escapeHtml(c.etiqueta)}</b>
              <small>${escapeHtml(c.detalle)}</small>
            </span>
            <span class="panel-cat-marca" aria-hidden="true">${icono.check(12)}</span>
          </span>
        </label>`).join("")}
    </div>`;
}

/** Estado vacío con icono para el buscador de citas. */
function estadoVacio(ico, titulo, detalle) {
  return `
    <div class="panel-vacio">
      <span class="panel-vacio-ico">${ico}</span>
      <b>${escapeHtml(titulo)}</b>
      <span>${escapeHtml(detalle)}</span>
    </div>`;
}

/** "hace 3 min" a partir de la hora del servidor y la de la actividad. */
function haceTiempo(iso, ahora) {
  if (!iso) return "sin actividad";
  const segundos = Math.max(0, (new Date(ahora) - new Date(iso)) / 1000);
  if (segundos < 60) return "ahora mismo";
  const minutos = Math.floor(segundos / 60);
  if (minutos < 60) return `hace ${minutos} min`;
  const horas = Math.floor(minutos / 60);
  if (horas < 24) return `hace ${horas} h`;
  return `hace ${Math.floor(horas / 24)} d`;
}

/** "hoy, 09:15" o "22/11/2026, 18:40" en la hora del dispositivo. */
function fechaHoraCorta(iso) {
  if (!iso) return "nunca";
  const fecha = new Date(iso);
  const textoHora = fecha.toLocaleTimeString("es-ES", {
    hour: "2-digit", minute: "2-digit",
  });
  if (fecha.toDateString() === new Date().toDateString()) {
    return `hoy, ${textoHora}`;
  }
  return `${fecha.toLocaleDateString("es-ES")}, ${textoHora}`;
}

function iniciales(nombre) {
  const partes = String(nombre || "?").trim().split(/\s+/).filter(Boolean);
  return partes.slice(0, 2).map((p) => p[0].toUpperCase()).join("") || "?";
}

/** Tarjeta pequeña de resumen de la sección de accesos. */
function statAcceso(ico, valor, etiqueta, clase = "") {
  return `
    <div class="acceso-stat ${clase}">
      <span class="acceso-stat-ico">${ico}</span>
      <span>
        <b>${escapeHtml(String(valor))}</b>
        <small>${escapeHtml(etiqueta)}</small>
      </span>
    </div>`;
}

/**
 * Texto del estado de una cuenta. Si nunca se registró un inicio de sesión,
 * muestra la última actividad para no confundirla con una cuenta sin uso.
 */
function detalleAcceso(u, ahora) {
  if (u.en_linea) return `Activo ${haceTiempo(u.ultima_actividad, ahora)}`;
  if (u.ultimo_acceso) {
    return `Último inicio de sesión: ${fechaHoraCorta(u.ultimo_acceso)}`;
  }
  if (u.ultima_actividad) {
    return `Sin inicio de sesión registrado · última actividad ${haceTiempo(u.ultima_actividad, ahora)}`;
  }
  return "Sin inicio de sesión registrado";
}

function filaUsuarioAcceso(u, ahora) {
  const soyYo = usuarioActual?.id === u.id;
  const detalle = detalleAcceso(u, ahora);
  return `
    <div class="acceso-fila ${u.en_linea ? "en-linea" : ""} ${u.activo ? "" : "inactiva"}">
      <span class="acceso-avatar">
        ${escapeHtml(iniciales(u.nombre))}
        <span class="acceso-punto ${u.en_linea ? "on" : ""}" aria-hidden="true"></span>
      </span>
      <span class="acceso-datos">
        <span class="acceso-nombre">
          ${escapeHtml(u.nombre)}
          ${soyYo ? `<span class="badge badge-dorado">Tú</span>` : ""}
          ${u.activo ? "" : `<span class="badge badge-rojo">Inactivo</span>`}
        </span>
        <span class="acceso-meta">
          @${escapeHtml(u.usuario || "sin usuario")} · ${escapeHtml(ETIQUETA_ROL[u.rol] || u.rol)}
        </span>
      </span>
      <span class="acceso-estado ${u.en_linea ? "on" : ""}">
        <b>${u.en_linea ? "En línea" : "Desconectado"}</b>
        <small>${escapeHtml(detalle)}</small>
      </span>
      <span class="acceso-hoy" title="Inicios de sesión hoy">
        <b>${u.accesos_hoy}</b>
        <small>${u.accesos_hoy === 1 ? "acceso hoy" : "accesos hoy"}</small>
      </span>
    </div>`;
}

// Cierra el menú de periodo si la vista se vuelve a renderizar.
let quitarCierrePicker = null;

export async function render(raiz) {
  if (quitarCierrePicker) { quitarCierrePicker(); quitarCierrePicker = null; }
  const esSuper = esSuperadmin();
  // Cada tarjeta del panel depende de una subsección de la matriz de permisos.
  const verKpis = puedeVer("panel", "resumen");
  const verRein = puedeVer("panel", "reinversion");
  const editarRein = puedeEditar("panel", "reinversion");
  const verMoneda = puedeVer("panel", "moneda");
  const editarMoneda = puedeEditar("panel", "moneda");
  const verTarjetas = puedeVer("panel", "tarjetas");
  const editarTarjetas = puedeEditar("panel", "tarjetas") && puedeEditar("personal", "tipos");
  const verRespaldo = puedeVer("panel", "respaldo");
  const verCitas = puedeVer("panel", "citas");
  const editarCitas = puedeEditar("panel", "citas");
  let resumen = null;
  let accesos = null;
  let configMoneda = null;
  let completadas = { total: 0, citas: [] };
  let filtro = "";
  let categoria = "completadas";
  let buscado = false;
  let reinversiones = null;
  let reinMes = new Date().getMonth() + 1;
  let reinAnio = new Date().getFullYear();
  let solicitudReinversiones = 0;
  let direccionCambio = "USD_CUP";

  raiz.innerHTML = `
    <div class="vista-cab">
      <span class="vista-ico">${icono.escudo(22)}</span>
      <h1 class="vista-titulo">Panel de control</h1>
      <span class="badge ${esSuper ? "badge-dorado" : "badge-azul"}">
        ${escapeHtml(ETIQUETA_ROL[usuarioActual?.rol] || "Administrador")}
      </span>
    </div>
    <p class="lista-secundario" style="margin:0 0 14px">
      ${esSuper
        ? "Control total del salón: usuarios, citas completadas y mantenimiento de la base de datos."
        : "Resumen del salón, tasa de cambio e historial de citas completadas."}
    </p>

    <div class="dash-kpis ${verKpis ? "" : "oculto"}" id="panel-kpis">
      <div class="dash-vacio">Cargando resumen…</div>
    </div>

    <div class="dash-card rein-control ${verRein ? "" : "oculto"}">
      <div class="dash-cab dash-cab-banda">
        <div class="dash-cab-titulo">
          <span class="dash-kpi-ico">${icono.dolar(19)}</span>
          <div>
            <h2>Control de reinversión</h2>
            <p>Registra los usos del presupuesto y consulta su historial mensual.</p>
          </div>
        </div>
        <button class="rein-add ${editarRein ? "" : "oculto"}" id="rein-nueva" type="button"
          aria-label="Añadir una nueva reinversión" title="Nueva reinversión">
          ${icono.mas(21)}
        </button>
      </div>
      <div class="rein-filtros">
        <div class="rein-picker" role="group" aria-label="Periodo de reinversiones">
          <button class="rein-nav" id="rein-prev" type="button"
            aria-label="Mes anterior" title="Mes anterior">
            <svg class="ico" width="18" height="18" viewBox="0 0 24 24" fill="none"
              stroke="currentColor" stroke-width="2.2" stroke-linecap="round"
              stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"/></svg>
          </button>
          <span class="rein-picker-ico" aria-hidden="true">${icono.calendario(17)}</span>
          <div class="rein-picker-campos">
            <div class="rein-campo">
              <button class="rein-campo-btn" id="rein-mes-btn" type="button"
                aria-haspopup="listbox" aria-expanded="false" aria-controls="rein-mes-pop"
                title="Elegir mes">
                <span class="rein-campo-vista"><span class="rein-campo-txt" id="rein-mes-txt">${MESES[reinMes - 1]}</span></span>
                <svg class="rein-campo-flecha" width="11" height="11" viewBox="0 0 24 24"
                  fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"
                  stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>
              </button>
              <div class="rein-pop rein-pop-mes" id="rein-mes-pop" role="listbox"
                aria-label="Elegir mes" tabindex="-1">
                <div class="rein-pop-cab">
                  <span>Elige el mes</span>
                  <button class="rein-pop-cerrar" type="button" aria-label="Cerrar">
                    ${icono.equis(16)}
                  </button>
                </div>
                <div class="rein-pop-grilla">
                  ${MESES.map((nombre, i) => `
                    <button class="rein-opcion" type="button" role="option"
                      data-mes="${i + 1}" aria-selected="${i + 1 === reinMes}">${nombre}</button>`).join("")}
                </div>
              </div>
            </div>
            <span class="rein-picker-sep" aria-hidden="true"></span>
            <div class="rein-campo">
              <button class="rein-campo-btn" id="rein-anio-btn" type="button"
                aria-haspopup="listbox" aria-expanded="false" aria-controls="rein-anio-pop"
                title="Elegir año">
                <span class="rein-campo-vista"><span class="rein-campo-txt" id="rein-anio-txt">${reinAnio}</span></span>
                <svg class="rein-campo-flecha" width="11" height="11" viewBox="0 0 24 24"
                  fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"
                  stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>
              </button>
              <div class="rein-pop rein-pop-anio" id="rein-anio-pop" role="listbox"
                aria-label="Elegir año" tabindex="-1">
                <div class="rein-pop-cab">
                  <span>Elige el año</span>
                  <button class="rein-pop-cerrar" type="button" aria-label="Cerrar">
                    ${icono.equis(16)}
                  </button>
                </div>
                <div class="rein-pop-lista" id="rein-anio-lista"></div>
              </div>
            </div>
          </div>
          <button class="rein-nav" id="rein-next" type="button"
            aria-label="Mes siguiente" title="Mes siguiente">
            <svg class="ico" width="18" height="18" viewBox="0 0 24 24" fill="none"
              stroke="currentColor" stroke-width="2.2" stroke-linecap="round"
              stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"/></svg>
          </button>
        </div>
        <div class="rein-filtros-der">
          <button class="rein-hoy" id="rein-hoy" type="button"
            aria-label="Ir al mes actual">Hoy</button>
          <div class="rein-periodo" id="rein-periodo" aria-live="polite"></div>
        </div>
      </div>
      <div id="panel-reinversiones" aria-live="polite">
        <div class="dash-vacio">Cargando reinversiones…</div>
      </div>
    </div>

    <div class="dash-card panel-moneda-card ${verMoneda || editarRein ? "" : "oculto"}">
      <div class="panel-tabs" role="tablist" aria-label="Opciones de moneda">
        <button class="panel-tab ${verMoneda ? "activo" : ""}" type="button" role="tab" data-tab-moneda="tasa"
          aria-selected="${verMoneda ? "true" : "false"}" aria-controls="panel-tab-tasa">
          ${icono.dolar(15)} Tasa de cambio
        </button>
        <button class="panel-tab ${!verMoneda && editarRein ? "activo" : ""} ${editarRein ? "" : "oculto"}"
          type="button" role="tab" data-tab-moneda="cambio"
          aria-selected="${!verMoneda && editarRein ? "true" : "false"}" aria-controls="panel-tab-cambio">
          ${icono.repetir(15)} Cambiar dinero
        </button>
      </div>

      <div id="panel-tab-tasa" class="${verMoneda ? "" : "oculto"}" role="tabpanel">
        <div class="dash-cab">
          <div>
            <h2>Tasa de cambio USD → CUP</h2>
            <p>Con esta tasa se calcula lo que paga la clienta cuando elige CUP. Cada cita guarda la tasa del momento en que se agendó o cambió de moneda.</p>
          </div>
          <span class="badge badge-dorado" id="panel-tasa-actual">Cargando…</span>
        </div>
        <form id="panel-tasa-form" style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end">
          <div class="campo" style="flex:1;min-width:190px;margin:0">
            <label class="etiqueta" for="panel-tasa">CUP por 1 USD</label>
            <input class="input" id="panel-tasa" type="number" inputmode="decimal"
              min="0.0001" step="0.0001" required />
          </div>
          <button class="btn btn-dorado ${editarMoneda ? "" : "oculto"}" id="panel-tasa-guardar" type="submit">
            ${icono.dolar(15)} Guardar tasa
          </button>
        </form>
        <p class="nota" id="panel-tasa-info" style="margin:8px 0 0">
          Ejemplo: si la tasa es 500, una cita de $10.00 USD se cobra en $5,000.00 CUP.
        </p>
      </div>

      <div id="panel-tab-cambio" class="${verMoneda ? "oculto" : ""}" role="tabpanel">
        <div class="dash-cab">
          <div>
            <h2>Cambiar dinero del presupuesto</h2>
            <p>Transfiere saldo entre USD y CUP sin contarlo como gasto. El movimiento quedará en el historial de reinversión.</p>
          </div>
          <span class="badge badge-dorado" id="panel-tasa-cambio-actual">Cargando…</span>
        </div>
        <form id="panel-cambio-form">
          <div class="campo">
            <span class="etiqueta">Dirección del cambio</span>
            <div class="segmentado cambio-direccion" role="group" aria-label="Dirección del cambio">
              <button class="segmento activo" type="button" data-direccion="USD_CUP" aria-pressed="true">USD → CUP</button>
              <button class="segmento" type="button" data-direccion="CUP_USD" aria-pressed="false">CUP → USD</button>
            </div>
          </div>
          <div class="campo">
            <label class="etiqueta" id="cambio-monto-label" for="cambio-monto">Monto en USD</label>
            <input class="input" id="cambio-monto" type="number" inputmode="decimal"
              min="0.01" step="0.01" placeholder="0.00" required />
          </div>
          <div class="cambio-preview" id="cambio-preview" aria-live="polite"></div>
          <p class="error-txt cambio-error" id="cambio-error" role="alert"></p>
          <button class="btn btn-dorado" id="cambio-guardar" type="submit">
            ${icono.repetir(15)} Cambiar dinero
          </button>
        </form>
      </div>
    </div>

    <div class="dash-card ${verTarjetas ? "" : "oculto"}">
      <div class="dash-cab dash-cab-banda">
        <div class="dash-cab-titulo">
          <span class="dash-kpi-ico">${icono.tarjeta(19)}</span>
          <div>
            <h2>Control de tarjetas de sellos</h2>
            <p>${editarTarjetas
              ? "Revisa las tarjetas de tus clientas y edita premios, sellos y catálogo."
              : "Revisa las tarjetas de tus clientas y el catálogo del salón."}</p>
          </div>
        </div>
      </div>
      <div id="panel-tarjetas"><div class="dash-vacio">Cargando tarjetas…</div></div>
    </div>

    ${verRespaldo ? `
    <div class="dash-card panel-respaldo-card">
      <div class="dash-cab dash-cab-banda">
        <div class="dash-cab-titulo">
          <span class="dash-kpi-ico">${icono.archivo(19)}</span>
          <div>
            <h2>Respaldo de la base de datos</h2>
            <p>Guarda una copia completa de los datos del salón en tu PC, con cifrado opcional por contraseña.</p>
          </div>
        </div>
      </div>
      <div id="panel-respaldo"></div>
    </div>` : ""}

    ${esSuper ? `
    <div class="dash-card panel-accesos-card">
      <div class="dash-cab dash-cab-banda">
        <div class="dash-cab-titulo">
          <span class="dash-kpi-ico">${icono.escudo(19)}</span>
          <div>
            <h2>Control de acceso</h2>
            <p>Quién está en línea y cuántas veces se ha entrado hoy. El contador se reinicia a las 0:00.</p>
          </div>
        </div>
        <div class="acceso-cab-acciones">
          <button class="btn btn-mini btn-suave" id="panel-accesos-refresh" type="button">
            ${icono.repetir(14)} Actualizar
          </button>
          <a class="btn btn-mini btn-contorno" href="#/usuarios">
            ${icono.personas(14)} Gestionar usuarios
          </a>
        </div>
      </div>
      <div id="panel-accesos">
        <div class="dash-vacio">Cargando accesos…</div>
      </div>
    </div>

    <div class="dash-card">
      <div class="dash-cab dash-cab-banda">
        <div class="dash-cab-titulo">
          <span class="dash-kpi-ico">${icono.escudo(19)}</span>
          <div>
            <h2>Permisos de secciones</h2>
            <p>Decide qué puede ver y modificar cada rol dentro de la aplicación.</p>
          </div>
        </div>
        <a class="btn btn-mini btn-contorno" href="#/permisos">
          ${icono.ajustes(14)} Configurar permisos
        </a>
      </div>
    </div>` : ""}

    <div class="dash-card ${verCitas ? "" : "oculto"}">
      <div class="dash-cab dash-cab-banda">
        <div class="dash-cab-titulo">
          <span class="dash-kpi-ico">${icono.lupa(19)}</span>
          <div>
            <h2>Buscar citas</h2>
            <p>Filtra por categoría y busca por clienta, servicio, especialista o número de cita.</p>
          </div>
        </div>
        <span class="contador" id="panel-contador" aria-live="polite"></span>
      </div>
      <form class="panel-filtro" id="panel-filtro">
        <div class="panel-cats-cab">
          <span class="panel-filtro-etq">Categoría</span>
          <span class="panel-filtro-ayuda">Elige qué citas quieres revisar</span>
        </div>
        ${selectorCategorias(categoria)}
        <div class="panel-busqueda">
          <div class="campo-ico panel-filtro-campo">
            ${icono.lupa()}
            <input class="input" id="panel-buscar" autocomplete="off"
              aria-label="Buscar citas por clienta, servicio, especialista o número de cita"
              placeholder="Clienta, servicio, especialista o n.º de cita" />
          </div>
          <div class="panel-filtro-botones">
            <button class="btn btn-dorado" id="panel-buscar-btn" type="submit">
              ${icono.lupa(16)} Buscar
            </button>
            <button class="btn btn-suave" id="panel-limpiar" type="button">Limpiar</button>
          </div>
        </div>
      </form>
      <div id="panel-citas" aria-live="polite">
        ${estadoVacio(
          icono[CATEGORIAS[0].ico](24),
          "Citas completadas",
          "Escribe una clienta, servicio, especialista o número de cita y pulsa Buscar. También puedes buscar sin escribir nada."
        )}
      </div>
    </div>

    ${esSuper ? `
    <div class="dash-card" style="border-color:rgba(190, 74, 87, .35);background:linear-gradient(0deg,rgba(190, 74, 87, .04),rgba(190, 74, 87, .04)),var(--card)">
      <div class="dash-cab">
        <div>
          <h2 style="color:var(--danger)">Zona de peligro</h2>
          <p>El borrado masivo no toca clientas, servicios, productos ni usuarios.</p>
        </div>
      </div>
      <div class="fila-btns" style="margin-top:0">
        <button class="btn btn-rojo" id="panel-borrar-todo" type="button">
          ${icono.papelera(16)} Borrar todos los datos de citas
        </button>
      </div>
    </div>` : ""}`;

  const $kpis = $("#panel-kpis");
  const $reinLista = $("#panel-reinversiones");
  const $reinMesBtn = $("#rein-mes-btn");
  const $reinMesTxt = $("#rein-mes-txt");
  const $reinMesPop = $("#rein-mes-pop");
  const $reinAnioBtn = $("#rein-anio-btn");
  const $reinAnioTxt = $("#rein-anio-txt");
  const $reinAnioPop = $("#rein-anio-pop");
  const $reinAnioLista = $("#rein-anio-lista");
  const $reinPrev = $("#rein-prev");
  const $reinNext = $("#rein-next");
  const $reinHoy = $("#rein-hoy");
  const $reinPeriodo = $("#rein-periodo");
  const $reinNueva = $("#rein-nueva");
  const $accesos = $("#panel-accesos");
  const $refrescarAccesos = $("#panel-accesos-refresh");
  const $citas = $("#panel-citas");
  const $contador = $("#panel-contador");
  const $filtro = $("#panel-filtro");
  const $categorias = $$('input[name="panel-categoria"]', $filtro);
  const $buscar = $("#panel-buscar");
  const $buscarBtn = $("#panel-buscar-btn");
  const $limpiar = $("#panel-limpiar");
  const $borrarTodo = $("#panel-borrar-todo");
  const $tasaForm = $("#panel-tasa-form");
  const $tasaInput = $("#panel-tasa");
  const $tasaActual = $("#panel-tasa-actual");
  const $tasaInfo = $("#panel-tasa-info");
  const $tasaGuardar = $("#panel-tasa-guardar");
  const $tasaCambioActual = $("#panel-tasa-cambio-actual");
  const $cambioForm = $("#panel-cambio-form");
  const $cambioMonto = $("#cambio-monto");
  const $cambioMontoLabel = $("#cambio-monto-label");
  const $cambioPreview = $("#cambio-preview");
  const $cambioError = $("#cambio-error");
  const $cambioGuardar = $("#cambio-guardar");
  const $direccionesCambio = $$("[data-direccion]");

  if (!editarMoneda) $tasaInput.disabled = true;

  // Pinta el periodo inicial (mes/año actuales) antes de que lleguen los datos.
  sincronizarPicker();

  function pintarResumen() {
    const r = resumen;
    const cup = Number(r.ingresos_completados_cup || 0);
    $kpis.innerHTML = [
      kpi("Usuarios", r.usuarios, `${r.usuarios_activos} activos`, icono.personas(17), true),
      kpi("Clientas", r.clientes, "en la base de datos", icono.personas(17)),
      kpi(
        "Citas completadas",
        r.citas_completadas,
        cup
          ? `${importe(r.ingresos_completados, "USD")} USD + ${importe(cup, "CUP")} CUP`
          : `${importe(r.ingresos_completados, "USD")} USD facturados`,
        icono.check(17),
        true
      ),
      kpi("Próximas citas", r.citas_programadas, `${r.citas_canceladas} canceladas`, icono.calendario(17)),
      kpi("Servicios", r.servicios_activos, "activos en el catálogo", icono.etiqueta(17)),
      kpi("Productos", r.productos_activos, `${r.productos_bajo_stock} con stock bajo`, icono.caja(17)),
      kpiEmpleadas(r.empleadas_activas, r.empleadas_totales),
      kpiReinversion(
        r.reinversion_disponible ?? r.reinversion_acumulada,
        r.reinversion_disponible_cup ?? r.reinversion_acumulada_cup
      ),
    ].join("");

    animarCifras($kpis);
  }

  function pintarMoneda() {
    if (!configMoneda) return;
    const tasa = Number(configMoneda.tasa_cambio_cup || 0);
    $tasaInput.value = String(tasa);
    const textoTasa = `${tasa.toLocaleString("en-US", {
      maximumFractionDigits: 4,
    })} CUP / USD`;
    $tasaActual.textContent = textoTasa;
    $tasaCambioActual.textContent = textoTasa;
    const cuando = configMoneda.actualizado_en
      ? ` Última actualización: ${fechaHoraCorta(configMoneda.actualizado_en)}${
          configMoneda.actualizado_por_nombre
            ? ` por ${configMoneda.actualizado_por_nombre}`
            : ""
        }.`
      : "";
    $tasaInfo.textContent =
      `Ejemplo: una cita de $10.00 USD se cobra en ${importe(10 * tasa, "CUP")} CUP.${cuando}`;
    pintarCambio();
  }

  function pintarCambio() {
    const origen = direccionCambio === "USD_CUP" ? "USD" : "CUP";
    const destino = origen === "USD" ? "CUP" : "USD";
    const tasa = Number(configMoneda?.tasa_cambio_cup || 0);
    const monto = Number($cambioMonto.value) || 0;
    const disponible = Number(origen === "USD"
      ? (resumen?.reinversion_disponible ?? resumen?.reinversion_acumulada ?? 0)
      : (resumen?.reinversion_disponible_cup ?? resumen?.reinversion_acumulada_cup ?? 0));
    const disponibleVisible = importeVisible(disponible, origen);
    const recibido = origen === "USD" ? monto * tasa : (tasa > 0 ? monto / tasa : 0);
    $cambioMontoLabel.textContent = `Monto en ${origen}`;
    $cambioMonto.placeholder = origen === "USD" ? "0.00" : "0";
    $cambioPreview.innerHTML = `
      <div class="cambio-disponible">
        <span>Disponible en ${origen}</span>
        <strong>${importe(disponibleVisible, origen)} ${origen}</strong>
      </div>
      <div class="cambio-equivalencia">
        <span>Entregas <b>${importe(monto, origen)} ${origen}</b></span>
        ${icono.repetir(16)}
        <span>Recibes <b>${importe(recibido, destino)} ${destino}</b></span>
      </div>
      <small>${tasa > 0
        ? `Se usará la tasa actual: 1 USD = ${tasa.toLocaleString("en-US", { maximumFractionDigits: 4 })} CUP`
        : "La tasa de cambio no está disponible"}</small>`;
  }

  async function cargarMoneda() {
    try {
      configMoneda = await get("/panel/configuracion");
      pintarMoneda();
    } catch (e) {
      $tasaActual.textContent = "No disponible";
      $tasaCambioActual.textContent = "No disponible";
      $tasaInfo.textContent = e.message || "No se pudo cargar la tasa de cambio.";
      pintarCambio();
    }
  }

  /** Desliza verticalmente el texto del periodo cuando cambia la selección. */
  function animarTextoPeriodo(elemento, nuevo, direccion = 1) {
    const anterior = elemento.textContent;
    if (anterior === nuevo) return;
    const reducir = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reducir || !elemento.animate) {
      elemento.textContent = nuevo;
      return;
    }
    const vista = elemento.parentElement;
    vista.querySelectorAll(".rein-campo-txt-salida").forEach((clon) => clon.remove());
    elemento.getAnimations?.().forEach((animacion) => animacion.cancel());
    const saliente = elemento.cloneNode(true);
    saliente.removeAttribute("id");
    saliente.classList.add("rein-campo-txt-salida");
    saliente.setAttribute("aria-hidden", "true");
    saliente.textContent = anterior;
    vista.appendChild(saliente);
    elemento.textContent = nuevo;
    const signo = direccion < 0 ? -1 : 1;
    saliente.animate([
      { transform: "translateY(0)", opacity: 1 },
      { transform: `translateY(${-110 * signo}%)`, opacity: 0 },
    ], { duration: 160, easing: "ease-in", fill: "forwards" })
      .onfinish = () => saliente.remove();
    elemento.animate([
      { transform: `translateY(${110 * signo}%)`, opacity: 0 },
      { transform: "translateY(0)", opacity: 1 },
    ], { duration: 210, easing: "cubic-bezier(.2,.75,.25,1)" });
  }

  // Mantiene el selector de periodo en sintonía con la selección actual,
  // incluso si se navega a un año que todavía no está en la lista.
  function sincronizarPicker(direccion = 0) {
    const hoy = new Date();
    const anios = [...new Set([
      ...(reinversiones?.anios_disponibles || []),
      reinAnio,
      hoy.getFullYear(),
    ].map(Number))].sort((a, b) => b - a);
    $reinAnioLista.innerHTML = anios.map((anio) =>
      `<button class="rein-opcion rein-opcion-anio" type="button" role="option"
        data-anio="${anio}" aria-selected="${anio === reinAnio}">${anio}</button>`
    ).join("");
    animarTextoPeriodo($reinMesTxt, MESES[reinMes - 1], direccion);
    animarTextoPeriodo($reinAnioTxt, String(reinAnio), direccion);
    $reinMesPop.querySelectorAll("[data-mes]").forEach((opcion) => {
      opcion.setAttribute("aria-selected", String(Number(opcion.dataset.mes) === reinMes));
    });
    const esActual = reinAnio === hoy.getFullYear() && reinMes === hoy.getMonth() + 1;
    const primerAnio = anios[anios.length - 1];
    $reinHoy.disabled = esActual;
    $reinHoy.title = esActual ? "Estás en el mes actual" : "Volver al mes actual";
    $reinNext.disabled = esActual;
    $reinNext.title = esActual ? "No hay meses posteriores al actual" : "Mes siguiente";
    $reinPrev.disabled = reinMes === 1 && reinAnio <= primerAnio;
    $reinPrev.title = $reinPrev.disabled
      ? "No hay reinversiones anteriores"
      : "Mes anterior";
  }

  function pintarReinversiones() {
    const datos = reinversiones;
    if (!datos) return;
    sincronizarPicker();
    $reinPeriodo.innerHTML = `
      <span>${datos.total} ${datos.total === 1 ? "movimiento" : "movimientos"} · gastos:</span>
      <div class="rein-periodo-montos">
        <strong class="usd">${importe(datos.total_usd, "USD")} <small>USD</small></strong>
        <strong class="cup">${importe(datos.total_cup, "CUP")} <small>CUP</small></strong>
      </div>`;

    if (!datos.reinversiones.length) {
      $reinLista.innerHTML = estadoVacio(
        icono.dolar(24),
        `Sin reinversiones en ${MESES[reinMes - 1].toLowerCase()} de ${reinAnio}`,
        "Pulsa el botón + para registrar un uso del presupuesto."
      );
      return;
    }

    $reinLista.innerHTML = `
      <div class="rein-tabla-wrap">
        <table class="rein-tabla">
          <thead>
            <tr>
              <th>Día</th>
              <th>Concepto</th>
              <th class="num">Monto</th>
              <th aria-label="Acciones"></th>
            </tr>
          </thead>
          <tbody>
            ${datos.reinversiones.map((r) => {
              const esCambio = r.tipo === "cambio";
              const detalleDestino = esCambio
                ? ` · recibió ${importe(
                    r.moneda === "USD" ? r.monto_cup : r.monto_usd,
                    r.moneda === "USD" ? "CUP" : "USD"
                  )} ${r.moneda === "USD" ? "CUP" : "USD"}`
                : "";
              const detalle = `${r.concepto} · ${esCambio ? "Cambio de presupuesto" : `Gasto en ${r.moneda}`}${detalleDestino} · registrado por ${r.creado_por_nombre || "Sin registro"}`;
              return `
              <tr class="${esCambio ? "rein-fila-cambio" : ""}">
                <td><span class="rein-fecha" title="${fechaCorta(r.fecha)}">${icono.calendario(13)}${r.fecha.slice(8, 10)}</span></td>
                <td>
                  <span class="rein-concepto" title="${escapeHtml(detalle)}">
                    <strong class="rein-nombre">${escapeHtml(r.concepto)}</strong>
                    ${esCambio ? `<span class="rein-badge">Cambio</span>` : ""}
                  </span>
                </td>
                <td class="num ${r.moneda === "USD" ? "usd" : "cup"}" title="${escapeHtml(detalle)}">
                  <strong>${esCambio ? "−" : ""}${importe(
                    r.moneda === "USD" ? r.monto_usd : r.monto_cup,
                    r.moneda
                  )}</strong><small>${r.moneda}</small>
                </td>
                <td class="accion">
                  ${editarRein ? `<button class="rein-eliminar" type="button" data-rein-eliminar="${r.id}"
                    aria-label="Eliminar ${escapeHtml(r.concepto)}" title="Eliminar movimiento">
                    ${icono.papelera(14)}
                  </button>` : ""}
                </td>
              </tr>`;
            }).join("")}
          </tbody>
        </table>
      </div>`;
    $reinLista.querySelectorAll("[data-rein-eliminar]").forEach((boton) => {
      boton.onclick = () => eliminarReinversion(Number(boton.dataset.reinEliminar));
    });
  }

  async function cargarReinversiones() {
    const solicitud = ++solicitudReinversiones;
    $reinLista.innerHTML = `<div class="dash-vacio">Cargando reinversiones…</div>`;
    try {
      const datos = await get(`/panel/reinversiones?anio=${reinAnio}&mes=${reinMes}`);
      if (solicitud !== solicitudReinversiones) return;
      reinversiones = datos;
      pintarReinversiones();
    } catch (e) {
      if (solicitud !== solicitudReinversiones) return;
      $reinPeriodo.textContent = "";
      $reinLista.innerHTML = estadoVacio(
        icono.equis(24),
        "No se pudieron cargar las reinversiones",
        e.message || "Inténtalo de nuevo en unos segundos."
      );
    }
  }

  async function eliminarReinversion(id) {
    const r = reinversiones?.reinversiones.find((x) => x.id === id);
    if (!r) return;
    const esCambio = r.tipo === "cambio";
    const ok = await confirmarPeligro({
      titulo: esCambio ? "Eliminar cambio de dinero" : "Eliminar reinversión",
      mensaje: esCambio
        ? "Se eliminará el movimiento y se revertirá el cambio entre las dos monedas."
        : "Se borrará el registro y su importe volverá al presupuesto disponible.",
      icono: icono.papelera(26),
      filas: [
        { icono: icono.calendario(15), texto: fechaCorta(r.fecha) },
        { icono: icono.etiqueta(15), texto: r.concepto },
        { icono: icono.dolar(15), texto: `${importe(r.monto_usd, "USD")} USD · ${importe(r.monto_cup, "CUP")} CUP` },
      ],
      accion: "Sí, eliminar",
      aviso: esCambio
        ? "El saldo volverá a la moneda de origen y se descontará de la moneda recibida."
        : "El presupuesto se actualizará en la moneda original del gasto.",
    });
    if (!ok) return;
    try {
      await del(`/panel/reinversiones/${id}`);
      aviso(
        esCambio
          ? "Cambio eliminado. La operación fue revertida."
          : "Reinversión eliminada. El importe volvió al presupuesto.",
        "ok"
      );
      await Promise.all([cargarResumen(), cargarReinversiones()]);
    } catch (e) {
      aviso(e.message || "No se pudo eliminar la reinversión.", "error");
    }
  }

  function pintarAccesos() {
    if (!accesos || !$accesos) return;
    $accesos.innerHTML = `
      <div class="acceso-resumen" aria-live="polite">
        ${statAcceso(icono.usuario(16), accesos.en_linea, "En línea", "en-linea")}
        ${statAcceso(icono.usuario(16), accesos.desconectados, "Desconectados", "fuera")}
        ${statAcceso(icono.reloj(16), accesos.accesos_hoy, "Accesos hoy", "total")}
      </div>
      <div class="acceso-lista">
        ${accesos.usuarios.map((u) => filaUsuarioAcceso(u, accesos.ahora)).join("")}
      </div>
      <p class="acceso-pie">
        Actualizado ${escapeHtml(fechaHoraCorta(accesos.ahora))} ·
        En línea = actividad en los últimos 5 minutos.
      </p>`;
  }

  async function cargarAccesos(silencioso = false) {
    if (!$accesos) return;
    if (!silencioso) {
      $accesos.innerHTML = `<div class="dash-vacio">Cargando accesos…</div>`;
    }
    try {
      accesos = await get("/panel/accesos");
      pintarAccesos();
    } catch (e) {
      // Una actualización automática fallida no borra los datos ya visibles.
      if (silencioso) return;
      $accesos.innerHTML = estadoVacio(
        icono.equis(24),
        "No se pudo cargar el control de acceso",
        e.message || "Inténtalo de nuevo en unos segundos."
      );
    }
  }

  function usuarioEtiqueta(c) {
    return c.completada_por_nombre || c.creado_por_nombre || "Sin registro";
  }

  function pintarCitas() {
    const cat = categoriaActual(categoria);
    if (!buscado) {
      $contador.textContent = "";
      $citas.innerHTML = estadoVacio(
        icono[cat.ico](24),
        `Citas ${cat.vacio}`,
        "Escribe una clienta, servicio, especialista o número de cita y pulsa Buscar. También puedes buscar sin escribir nada."
      );
      return;
    }

    $contador.textContent = `${completadas.total} ${
      completadas.total === 1 ? "cita" : "citas"
    } · ${cat.etiqueta}`;

    if (!completadas.citas.length) {
      $citas.innerHTML = filtro
        ? estadoVacio(
          icono.lupa(24),
          "Sin coincidencias",
          `No encontramos citas ${cat.vacio} para “${filtro}”.`
        )
        : estadoVacio(
          icono.lupa(24),
          `Sin citas ${cat.vacio}`,
          "No hay resultados en este período. Prueba con otra categoría o cambia la búsqueda."
        );
      return;
    }

    const nota = completadas.citas.length < completadas.total
      ? `<div class="dash-vacio" style="padding:0 0 8px">
          Mostrando las ${completadas.citas.length} más recientes de ${completadas.total}.
          Afina la búsqueda para ver menos resultados.
        </div>`
      : "";

    $citas.innerHTML = nota + completadas.citas.map((c) => `
      <div class="lista-fila panel-cita-fila">
        <span class="lista-principal panel-cita-info">
          <span style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            <span class="ico-lista" style="display:inline-flex">${icono.usuario()}</span>
            ${escapeHtml(c.cliente_nombre)}
            <span class="badge badge-subtipo">Cita #${escapeHtml(String(c.id))}</span>
            ${c.estado === "cancelada"
              ? `<span class="badge badge-cancelada">Cancelada</span>`
              : `<span class="badge badge-completada">Completada</span>
                 ${c.archivada ? `<span class="badge badge-gris">Archivada</span>` : ""}
                 ${c.reprogramada ? `<span class="badge badge-dorado">Reprogramada</span>` : ""}`}
          </span>
          <span class="lista-secundario" style="display:block;margin-top:4px">
            ${fechaCorta(c.inicio)} · ${hora(c.inicio)}–${hora(c.fin)} ·
            ${escapeHtml(c.servicio_nombre)}
            ${c.adicionales.length
              ? ` <span class="badge badge-subtipo">+ ${escapeHtml(etiquetasAdicionales(c).join(", "))}</span>`
              : ""}
          </span>
          <span class="lista-secundario" style="display:block">
            Con ${escapeHtml(c.empleado_nombre)} ·
            <b style="color:var(--gold-dark)">${importe(c.precio_total_moneda ?? c.precio_total, c.moneda)} ${etiquetaMoneda(c.moneda)}</b>
          </span>
          <span class="lista-secundario" style="display:block">
            Etiqueta generada por <b>${escapeHtml(usuarioEtiqueta(c))}</b>
          </span>
        </span>
        ${editarCitas ? `<span class="panel-cita-acciones">
          ${c.estado === "completada" ? `
            <button class="btn btn-mini btn-suave-ok" type="button" data-reabrir="${c.id}">
              ${icono.repetir(14)} Reabrir
            </button>` : ""}
          <button class="btn btn-mini btn-suave-peligro" type="button" data-eliminar="${c.id}">
            ${icono.papelera(14)} Eliminar
          </button>
        </span>` : ""}
      </div>`).join("");

    $citas.querySelectorAll("[data-reabrir]").forEach((boton) => {
      boton.onclick = () => reabrir(Number(boton.dataset.reabrir));
    });
    $citas.querySelectorAll("[data-eliminar]").forEach((boton) => {
      boton.onclick = () => eliminar(Number(boton.dataset.eliminar));
    });
  }

  async function cargarResumen() {
    resumen = await get("/panel/resumen");
    pintarResumen();
    pintarCambio();
  }

  async function buscarCitas() {
    const texto = filtro.trim();
    buscado = true;
    $buscarBtn.disabled = true;
    $citas.innerHTML = estadoVacio(
      icono.lupa(24),
      "Buscando citas…",
      "Espera un momento mientras revisamos el historial."
    );
    try {
      completadas = await get(
        `/panel/citas-completadas?categoria=${categoria}&limit=100&q=${encodeURIComponent(texto)}`
      );
    } catch (e) {
      completadas = { total: 0, citas: [] };
      $citas.innerHTML = estadoVacio(
        icono.equis(24),
        "No se pudieron buscar las citas",
        e.message || "Inténtalo de nuevo en unos segundos."
      );
      return;
    } finally {
      $buscarBtn.disabled = false;
    }
    pintarCitas();
  }

  async function cargar() {
    await Promise.all([
      verKpis || verRein ? cargarResumen() : null,
      verMoneda || editarRein ? cargarMoneda() : null,
      verRein ? cargarReinversiones() : null,
      esSuper ? cargarAccesos() : null,
      buscado && verCitas ? buscarCitas() : null,
    ]);
  }

  function datosCita(c) {
    return [
      { icono: icono.etiqueta(15), texto: `Cita #${c.id}` },
      { icono: icono.usuario(15), texto: c.cliente_nombre },
      { icono: icono.calendario(15), texto: `${fechaCorta(c.inicio)} · ${hora(c.inicio)}–${hora(c.fin)}` },
      { icono: icono.etiqueta(15), texto: c.servicio_nombre },
      { icono: icono.usuario(15), texto: `Con ${c.empleado_nombre}` },
      { icono: icono.dolar(15), texto: `${importe(c.precio_total_moneda ?? c.precio_total, c.moneda)} ${etiquetaMoneda(c.moneda)}` },
      { icono: icono.etiqueta(15), texto: `Etiqueta generada por ${usuarioEtiqueta(c)}` },
    ];
  }

  async function reabrir(id) {
    const c = completadas.citas.find((x) => x.id === id);
    if (!c) return;
    const ok = await confirmarPeligro({
      titulo: "Reabrir cita completada",
      mensaje: "La cita volverá a la agenda como programada y su ganancia dejará de contar.",
      icono: icono.repetir(26),
      filas: datosCita(c),
      accion: "Sí, reabrir",
      aviso: "El inventario consumido por esta cita se devolverá al stock.",
    });
    if (!ok) return;
    try {
      const r = await patch(`/panel/citas/${id}/reabrir`, {});
      aviso(
        `Cita reabierta. ${r.lineas_eliminadas} línea(s) de ganancia eliminadas y ` +
        `${r.productos_restaurados} producto(s) restaurados.`,
        "ok"
      );
      await cargar();
    } catch (e) {
      aviso(e.message || "No se pudo reabrir la cita.", "error");
    }
  }

  async function eliminar(id) {
    const c = completadas.citas.find((x) => x.id === id);
    if (!c) return;
    const cancelada = c.estado === "cancelada";
    const ok = await confirmarPeligro({
      titulo: cancelada ? "Eliminar cita cancelada" : "Eliminar cita completada",
      mensaje: cancelada
        ? "Se borrará la cita cancelada de los reportes."
        : "Se borrará la cita y su ganancia de los reportes.",
      filas: datosCita(c),
      accion: "Sí, eliminar",
      aviso: "El inventario consumido se devolverá al stock. Esta acción no se puede deshacer.",
    });
    if (!ok) return;
    try {
      const r = await del(`/panel/citas/${id}`);
      aviso(
        `Cita eliminada. ${r.productos_restaurados} producto(s) restaurados al inventario.`,
        "ok"
      );
      await cargar();
    } catch (e) {
      aviso(e.message || "No se pudo eliminar la cita.", "error");
    }
  }

  $$("[data-tab-moneda]").forEach((boton) => {
    boton.onclick = () => {
      const activa = boton.dataset.tabMoneda;
      $$("[data-tab-moneda]").forEach((tab) => {
        const seleccionada = tab.dataset.tabMoneda === activa;
        tab.classList.toggle("activo", seleccionada);
        tab.setAttribute("aria-selected", seleccionada ? "true" : "false");
      });
      $("#panel-tab-tasa").classList.toggle("oculto", activa !== "tasa");
      $("#panel-tab-cambio").classList.toggle("oculto", activa !== "cambio");
      if (activa === "cambio") {
        pintarCambio();
        $cambioMonto.focus();
      }
    };
  });

  $direccionesCambio.forEach((boton) => {
    boton.onclick = () => {
      direccionCambio = boton.dataset.direccion;
      $direccionesCambio.forEach((b) => {
        const activo = b === boton;
        b.classList.toggle("activo", activo);
        b.setAttribute("aria-pressed", activo ? "true" : "false");
      });
      $cambioError.textContent = "";
      pintarCambio();
    };
  });
  $cambioMonto.addEventListener("input", () => {
    $cambioError.textContent = "";
    pintarCambio();
  });
  $cambioForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const origen = direccionCambio === "USD_CUP" ? "USD" : "CUP";
    const destino = origen === "USD" ? "CUP" : "USD";
    const monto = Number($cambioMonto.value);
    const tasa = Number(configMoneda?.tasa_cambio_cup || 0);
    const disponible = Number(origen === "USD"
      ? (resumen?.reinversion_disponible ?? resumen?.reinversion_acumulada ?? 0)
      : (resumen?.reinversion_disponible_cup ?? resumen?.reinversion_acumulada_cup ?? 0));
    $cambioError.textContent = "";
    if (!(tasa > 0)) {
      $cambioError.textContent = "La tasa de cambio no está disponible.";
      return;
    }
    if (!Number.isFinite(monto) || monto <= 0) {
      $cambioError.textContent = "Escribe un monto mayor que cero.";
      return;
    }
    if (monto > disponible) {
      $cambioError.textContent = `Saldo insuficiente: dispones de ${importe(importeVisible(disponible, origen), origen)} ${origen}.`;
      return;
    }
    $cambioGuardar.disabled = true;
    $cambioGuardar.textContent = "Cambiando…";
    try {
      const registro = await post("/panel/reinversiones/cambio", {
        moneda_origen: origen,
        monto,
      });
      $cambioMonto.value = "";
      reinAnio = Number(registro.fecha.slice(0, 4));
      reinMes = Number(registro.fecha.slice(5, 7));
      sincronizarPicker();
      await Promise.all([cargarResumen(), cargarReinversiones()]);
      aviso(`Cambio de ${origen} a ${destino} realizado correctamente.`, "ok");
    } catch (error) {
      $cambioError.textContent = error.message || "No se pudo realizar el cambio.";
    } finally {
      $cambioGuardar.disabled = false;
      $cambioGuardar.innerHTML = `${icono.repetir(15)} Cambiar dinero`;
      pintarCambio();
    }
  });

  function irMes(delta) {
    let mes = reinMes + delta;
    let anio = reinAnio;
    if (mes < 1) { mes = 12; anio -= 1; }
    if (mes > 12) { mes = 1; anio += 1; }
    reinMes = mes;
    reinAnio = anio;
    sincronizarPicker(delta);
    cargarReinversiones();
  }

  $reinPrev.onclick = () => irMes(-1);
  $reinNext.onclick = () => irMes(1);
  $reinHoy.onclick = () => {
    const hoy = new Date();
    const nuevoMes = hoy.getMonth() + 1;
    const nuevoAnio = hoy.getFullYear();
    const delta = (nuevoAnio - reinAnio) * 12 + nuevoMes - reinMes;
    reinMes = nuevoMes;
    reinAnio = nuevoAnio;
    sincronizarPicker(delta);
    cargarReinversiones();
  };
  // Menús desplegables de mes y año.
  let popAbierto = null;
  let fondoPop = null;

  function cerrarPops({ foco = false } = {}) {
    if (!popAbierto) return;
    const { pop, btn } = popAbierto;
    pop.classList.remove("abierto");
    btn.setAttribute("aria-expanded", "false");
    popAbierto = null;
    fondoPop?.classList.remove("visible");
    document.body.classList.remove("rein-pop-bloqueo");
    if (foco) btn.focus();
  }

  function mostrarFondoPop() {
    if (!window.matchMedia("(max-width: 640px)").matches) return;
    if (!fondoPop) {
      fondoPop = document.createElement("div");
      fondoPop.className = "rein-pop-fondo";
      fondoPop.addEventListener("click", () => cerrarPops());
      document.body.appendChild(fondoPop);
    }
    fondoPop.classList.add("visible");
    document.body.classList.add("rein-pop-bloqueo");
  }

  function abrirPop(pop, btn) {
    const yaAbierto = popAbierto?.pop === pop;
    cerrarPops();
    if (yaAbierto) return;
    pop.classList.add("abierto");
    btn.setAttribute("aria-expanded", "true");
    popAbierto = { pop, btn };
    mostrarFondoPop();
    const elegido = pop.querySelector('[aria-selected="true"]');
    if (elegido) elegido.focus({ preventScroll: true });
  }

  function moverEnPop(pop, paso) {
    const opciones = [...pop.querySelectorAll(".rein-opcion")];
    if (!opciones.length) return;
    const actual = opciones.indexOf(document.activeElement);
    let siguiente = actual + paso;
    if (siguiente < 0) siguiente = opciones.length - 1;
    if (siguiente >= opciones.length) siguiente = 0;
    opciones[siguiente].focus();
  }

  function alTeclearPop(e, pop, btn) {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      cerrarPops({ foco: true });
    } else if (e.key === "ArrowDown" || e.key === "ArrowRight") {
      e.preventDefault();
      moverEnPop(pop, 1);
    } else if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
      e.preventDefault();
      moverEnPop(pop, -1);
    } else if (e.key === "Home") {
      e.preventDefault();
      pop.querySelector(".rein-opcion")?.focus();
    } else if (e.key === "End") {
      e.preventDefault();
      const opciones = pop.querySelectorAll(".rein-opcion");
      opciones[opciones.length - 1]?.focus();
    } else if (e.key === "Tab") {
      cerrarPops();
    }
  }

  $reinMesBtn.onclick = () => abrirPop($reinMesPop, $reinMesBtn);
  $reinAnioBtn.onclick = () => abrirPop($reinAnioPop, $reinAnioBtn);
  $reinMesPop.addEventListener("click", (e) => {
    const opcion = e.target.closest("[data-mes]");
    if (!opcion) return;
    const nuevoMes = Number(opcion.dataset.mes);
    const delta = nuevoMes - reinMes;
    reinMes = nuevoMes;
    cerrarPops({ foco: e.detail === 0 });
    sincronizarPicker(delta);
    cargarReinversiones();
  });
  $reinAnioPop.addEventListener("click", (e) => {
    const opcion = e.target.closest("[data-anio]");
    if (!opcion) return;
    const nuevoAnio = Number(opcion.dataset.anio);
    const delta = nuevoAnio - reinAnio;
    reinAnio = nuevoAnio;
    cerrarPops({ foco: e.detail === 0 });
    sincronizarPicker(delta);
    cargarReinversiones();
  });
  $reinMesPop.addEventListener("keydown", (e) => alTeclearPop(e, $reinMesPop, $reinMesBtn));
  $reinAnioPop.addEventListener("keydown", (e) => alTeclearPop(e, $reinAnioPop, $reinAnioBtn));
  $$(".rein-pop-cerrar").forEach((btn) => {
    btn.onclick = () => cerrarPops({ foco: true });
  });

  const alClicFuera = (e) => {
    if (!popAbierto) return;
    if (popAbierto.pop.contains(e.target) || popAbierto.btn.contains(e.target)) return;
    cerrarPops();
  };
  document.addEventListener("click", alClicFuera);
  quitarCierrePicker = () => {
    document.removeEventListener("click", alClicFuera);
    fondoPop?.remove();
    fondoPop = null;
    document.body.classList.remove("rein-pop-bloqueo");
  };
  $reinNueva.onclick = async () => {
    const tasa = Number(configMoneda?.tasa_cambio_cup || 0);
    if (!(tasa > 0)) {
      aviso("Primero debe cargarse la tasa de cambio. Inténtalo de nuevo.", "error");
      return;
    }
    if (!resumen) {
      aviso("Primero debe cargarse el presupuesto. Inténtalo de nuevo.", "error");
      return;
    }
    $reinNueva.disabled = true;
    try {
      const registro = await abrirFormularioReinversion({
        tasaCambio: tasa,
        disponibleUsd: resumen.reinversion_disponible ?? resumen.reinversion_acumulada ?? 0,
        disponibleCup: resumen.reinversion_disponible_cup ?? resumen.reinversion_acumulada_cup ?? 0,
      });
      if (!registro) return;
      reinAnio = Number(registro.fecha.slice(0, 4));
      reinMes = Number(registro.fecha.slice(5, 7));
      sincronizarPicker();
      await Promise.all([cargarResumen(), cargarReinversiones()]);
      aviso("Reinversión guardada y descontada del presupuesto.", "ok");
    } finally {
      $reinNueva.disabled = false;
    }
  };

  $tasaForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const valor = Number($tasaInput.value);
    if (!Number.isFinite(valor) || valor <= 0) {
      aviso("Escribe una tasa mayor que cero.", "error");
      return;
    }
    $tasaGuardar.disabled = true;
    try {
      configMoneda = await patch("/panel/configuracion", {
        tasa_cambio_cup: valor,
      });
      pintarMoneda();
      aviso("Tasa de cambio actualizada", "ok");
    } catch (e) {
      aviso(e.message || "No se pudo guardar la tasa.", "error");
    } finally {
      $tasaGuardar.disabled = false;
    }
  });

  $filtro.addEventListener("submit", (e) => {
    e.preventDefault();
    filtro = $buscar.value;
    buscarCitas();
  });

  $categorias.forEach((radio) => {
    radio.onchange = () => {
      if (!radio.checked) return;
      categoria = radio.value;
      // Cambiar de categoría no ejecuta la búsqueda: solo se verá al pulsar Buscar.
      completadas = { total: 0, citas: [] };
      buscado = false;
      pintarCitas();
    };
  });

  $limpiar.onclick = () => {
    filtro = "";
    $buscar.value = "";
    categoria = "completadas";
    $categorias.forEach((radio) => {
      radio.checked = radio.value === categoria;
    });
    completadas = { total: 0, citas: [] };
    buscado = false;
    pintarCitas();
    $buscar.focus();
  };

  if ($borrarTodo) $borrarTodo.onclick = async () => {
    const ok = await confirmarPeligro({
      titulo: "Borrar todos los datos de citas",
      mensaje: "Se eliminarán TODAS las citas del salón y sus datos derivados.",
      filas: [
        { icono: icono.calendario(15), texto: `${resumen?.citas ?? 0} citas en total` },
        { icono: icono.check(15), texto: `${resumen?.citas_completadas ?? 0} completadas · ${importe(resumen?.ingresos_completados ?? 0, "USD")} USD${Number(resumen?.ingresos_completados_cup || 0) ? ` + ${importe(resumen?.ingresos_completados_cup, "CUP")} CUP` : ""}` },
        { icono: icono.reloj(15), texto: `${resumen?.citas_programadas ?? 0} programadas · ${resumen?.citas_canceladas ?? 0} canceladas` },
        { icono: icono.caja(15), texto: "El inventario consumido se devuelve al stock" },
        { icono: icono.personas(15), texto: "Se conservan clientas, servicios, productos y usuarios" },
        { icono: icono.dolar(15), texto: "Las reinversiones registradas también se conservan" },
      ],
      accion: "Sí, borrar todo",
      aviso: "Esta acción no se puede deshacer. Hazlo solo si quieres empezar de cero las citas.",
    });
    if (!ok) return;
    $borrarTodo.disabled = true;
    try {
      const r = await del("/panel/citas");
      aviso(
        `Se eliminaron ${r.citas_eliminadas} citas, ${r.lineas_eliminadas} líneas de ganancia ` +
        `y ${r.notificaciones_eliminadas} avisos.`,
        "ok"
      );
      await cargar();
    } catch (e) {
      aviso(e.message || "No se pudieron borrar las citas.", "error");
    } finally {
      $borrarTodo.disabled = false;
    }
  };

  if ($refrescarAccesos) {
    $refrescarAccesos.onclick = async () => {
      $refrescarAccesos.disabled = true;
      try {
        await cargarAccesos();
      } finally {
        $refrescarAccesos.disabled = false;
      }
    };
  }

  // Mientras esta vista siga montada, actualiza presencia y accesos cada minuto.
  if ($accesos) {
    const refrescoAccesos = setInterval(() => {
      if (!document.body.contains($accesos)) {
        clearInterval(refrescoAccesos);
        return;
      }
      if (document.visibilityState === "visible") cargarAccesos(true);
    }, 60000);
  }

  try {
    await cargar();
  } catch (error) {
    // Un fallo de conexión no debe borrar todo el panel: se avisa y cada
    // tarjeta conserva su propio estado.
    aviso(error?.message || "No se pudieron cargar los datos del panel.", "error");
  }
  if (verTarjetas) montarTarjetas($("#panel-tarjetas"));
  if (verRespaldo) montarRespaldo($("#panel-respaldo"));
}
