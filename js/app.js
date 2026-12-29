// Enrutador principal (equivalente al Stack de Expo Router en salon_app).
// Rutas por hash: #/agenda, #/cita/nueva, #/clientes/3, etc.

import { $, aviso, esperar, soltar } from "./util.js?v=58";
import {
  haySesion, esSuperadmin, usuario, cerrarSesion, restaurarSesion,
  iniciarPresencia,
} from "./auth.js?v=52";
import { cargarPermisos, nivel, primeraRuta, verSeccion } from "./permisos.js?v=3";
import { icono } from "./iconos.js?v=67";
import { cerrarCuenta, marcarMenuInferior, pintarMenuInferior } from "./menu-inferior.js?v=62";
import { iniciarDespertar, terminarDespertar } from "./espera.js?v=1";
import { apiUrl } from "./config.js?v=50";

import { render as vistaLogin } from "./vistas/login.js?v=64";
import { render as vistaAgenda } from "./vistas/agenda.js?v=73";
import { render as vistaCitaNueva } from "./vistas/cita-nueva.js?v=73";
import { render as vistaCitaDetalle } from "./vistas/cita-detalle.js?v=96";
import { render as vistaClientes } from "./vistas/clientes.js?v=54";
import { render as vistaClienteFicha } from "./vistas/cliente-ficha.js?v=73";
import { render as vistaServicios } from "./vistas/servicios.js?v=66";
import { render as vistaServicioForm } from "./vistas/servicio-form.js?v=56";
import { render as vistaInventario } from "./vistas/inventario.js?v=3";
import { render as vistaProductoForm } from "./vistas/producto-form.js?v=85";
import { render as vistaEmpleadas } from "./vistas/empleadas.js?v=57";
import { render as vistaEmpleadaForm } from "./vistas/empleada-form.js?v=54";
import { render as vistaGanancias } from "./vistas/ganancias.js?v=87";
import { render as vistaCierre } from "./vistas/cierre.js?v=8";
import { render as vistaEstadisticas } from "./vistas/estadisticas.js?v=86";
import { render as vistaUsuarios } from "./vistas/usuarios.js?v=53";
import { render as vistaUsuarioForm } from "./vistas/usuario-form.js?v=54";
import { render as vistaPanel } from "./vistas/panel.js?v=52";
import { render as vistaPermisos } from "./vistas/permisos.js?v=3";
import { render as vistaNotificaciones } from "./vistas/notificaciones.js?v=76";
import { render as vistaTarjetasSellos } from "./vistas/tarjetas-sellos.js?v=28";

// Versión del bundle cargado (la misma que muestra el login como "web vNN").
const VERSION_WEB = new URL(import.meta.url).searchParams.get("v") || "";

const RUTAS = [
  { patron: /^\/login$/, vista: vistaLogin, publica: true, sinCabecera: true },
  // "/" y "/agenda" son la misma pantalla (la principal).
  { patron: /^\/(agenda)?$/, vista: vistaAgenda, acceso: ["agenda", "ver"] },
  // Agendar y archivar citas se controla desde la matriz de permisos.
  { patron: /^\/cita\/nueva$/, vista: vistaCitaNueva, acceso: ["agenda", "nueva", 2] },
  { patron: /^\/cita\/(\d+)$/, vista: vistaCitaDetalle, params: ["id"], acceso: ["agenda", "ver"] },
  { patron: /^\/notificaciones$/, vista: vistaNotificaciones, acceso: ["notificaciones", "ver"] },
  { patron: /^\/clientes$/, vista: vistaClientes, acceso: ["clientes", "ver"] },
  { patron: /^\/clientes\/nueva$/, vista: vistaClienteFicha, modo: "nueva", acceso: ["clientes", "editar", 2] },
  { patron: /^\/clientes\/(\d+)$/, vista: vistaClienteFicha, params: ["id"], acceso: ["clientes", "ver"] },
  { patron: /^\/personal$/, vista: vistaTarjetasSellos, acceso: ["personal", "ver"] },
  { patron: /^\/servicios$/, vista: vistaServicios, acceso: ["servicios", "ver"] },
  { patron: /^\/servicios\/nuevo$/, vista: vistaServicioForm, modo: "nuevo", acceso: ["servicios", "editar", 2] },
  { patron: /^\/servicios\/(\d+)$/, vista: vistaServicioForm, params: ["id"], acceso: ["servicios", "ver"] },
  { patron: /^\/(inventario|productos)$/, vista: vistaInventario, acceso: ["productos", "ver"] },
  { patron: /^\/productos\/nuevo$/, vista: vistaProductoForm, modo: "nuevo", acceso: ["productos", "editar", 2] },
  { patron: /^\/productos\/(\d+)$/, vista: vistaProductoForm, params: ["id"], acceso: ["productos", "ver"] },
  { patron: /^\/empleadas$/, vista: vistaEmpleadas, acceso: ["empleadas", "ver"] },
  { patron: /^\/empleadas\/nueva$/, vista: vistaEmpleadaForm, modo: "nueva", acceso: ["empleadas", "editar", 2] },
  { patron: /^\/empleadas\/(\d+)$/, vista: vistaEmpleadaForm, params: ["id"], acceso: ["empleadas", "ver"] },
  { patron: /^\/ganancias$/, vista: vistaGanancias, acceso: ["ganancias", "ver"] },
  { patron: /^\/cierre$/, vista: vistaCierre, acceso: ["cierre", "ver"] },
  { patron: /^\/estadisticas$/, vista: vistaEstadisticas, acceso: ["estadisticas", "ver"] },
  { patron: /^\/panel$/, vista: vistaPanel, acceso: ["panel"] },
  { patron: /^\/permisos$/, vista: vistaPermisos, soloSuperadmin: true },
  { patron: /^\/usuarios$/, vista: vistaUsuarios, soloSuperadmin: true },
  { patron: /^\/usuarios\/nuevo$/, vista: vistaUsuarioForm, soloSuperadmin: true, modo: "nuevo" },
  { patron: /^\/usuarios\/(\d+)$/, vista: vistaUsuarioForm, soloSuperadmin: true, params: ["id"] },
];

// Página de inicio permitida: se usa cuando falta permiso para la ruta pedida
// (por ejemplo, abrir el formulario de un servicio en solo lectura).
function permiteRuta(acceso) {
  if (!acceso) return true;
  const [seccion, subseccion, requerido] = acceso;
  if (subseccion === undefined) return verSeccion(seccion);
  return nivel(seccion, subseccion) >= (requerido ?? 1);
}

// Primera pantalla permitida (misma regla que js/permisos.js).
function rutaInicial() {
  return primeraRuta();
}

// Barra superior: SOLO estas cuatro operaciones.
const CHIPS = [
  { hash: "#/agenda", texto: "Agenda", ico: icono.calendario(), permiso: ["agenda", "ver"] },
  { hash: "#/clientes", texto: "Clientes", ico: icono.personas(), permiso: ["clientes", "ver"] },
  { hash: "#/empleadas", texto: "Empleadas", ico: icono.usuario(), permiso: ["empleadas", "ver"] },
  { hash: "#/panel", texto: "Panel de control", ico: icono.escudo(), permiso: ["panel"] },
];

// Resto de secciones de administración, dentro del menú plegable.
const PLEGABLE = [
  { hash: "#/servicios", texto: "Servicios", ico: icono.etiqueta(), permiso: ["servicios", "ver"] },
  { hash: "#/inventario", texto: "Inventario", ico: icono.caja(), permiso: ["productos", "ver"] },
  { hash: "#/ganancias", texto: "Ganancias", ico: icono.grafico(), permiso: ["ganancias", "ver"] },
  { hash: "#/estadisticas", texto: "Estadísticas", ico: icono.estadisticas(), permiso: ["estadisticas", "ver"] },
  { hash: "#/cierre", texto: "Cierre", ico: icono.lista(), permiso: ["cierre", "ver"] },
  { hash: "#/personal", texto: "Tarjetas de sellos", ico: icono.tarjeta(), permiso: ["personal", "ver"] },
];

function pintarNav() {
  const chips = CHIPS.filter((c) =>
    (!c.permiso || permiteRuta(c.permiso)) &&
    (!c.superadmin || esSuperadmin())
  );
  $("#nav-chips").innerHTML = chips
    .map((c) => `<a class="chip" href="${c.hash}">${c.ico}${c.texto}</a>`)
    .join("");

  // El menú plegable solo aparece si la cuenta tiene alguna sección dentro.
  const btnMenu = $("#btn-menu");
  const plegables = PLEGABLE.filter((c) => !c.permiso || permiteRuta(c.permiso));
  btnMenu.classList.toggle("oculto", plegables.length === 0);
  if (plegables.length) {
    $("#menu-plegable-items").innerHTML = plegables
      .map((c) => `<a class="chip" href="${c.hash}">${c.ico}${c.texto}</a>`)
      .join("");
  } else {
    cerrarMenu();
    $("#menu-plegable-items").innerHTML = "";
  }

  // Versión del despliegue al final de la cabecera (Render o servidor local).
  const enRender = /onrender\.com/i.test(apiUrl());
  const version = $("#chip-version");
  const etiqueta = enRender ? "Render" : "Local";
  version.innerHTML =
    `<span class="version-largo">${etiqueta} · v${VERSION_WEB}</span>` +
    `<span class="version-corto">v${VERSION_WEB}</span>`;
  version.title = enRender ? "Versión desplegada en Render" : "Servidor local";

  $("#usuario-nombre").textContent = usuario?.nombre || "";
}

function cerrarMenu() {
  $("#menu-plegable").classList.add("oculto");
  $("#btn-menu").classList.remove("abierto");
  $("#btn-menu").setAttribute("aria-expanded", "false");
}

function marcarChipActiva(ruta) {
  const primera = ruta.split("/").filter(Boolean)[0] || "agenda";
  const normalizar = (ruta) => (ruta === "productos" ? "inventario" : ruta);
  document.querySelectorAll("#nav-chips .chip, #menu-plegable-items .chip").forEach((chip) => {
    const destino = chip.getAttribute("href").replace("#/", "").split("/")[0];
    chip.classList.toggle("activo",
      normalizar(destino) === normalizar(primera)
      || (primera === "cita" && destino === "agenda"));
  });
}

async function navegar() {
  cerrarCuenta();
  cerrarMenu();
  // Al cambiar de pantalla se suelta el foco de la vista anterior: en móvil el
  // campo puede desaparecer sin disparar focusout y la barra inferior se
  // quedaba escondida hasta tocar otra pestaña.
  const enfocado = document.activeElement;
  if (enfocado && enfocado.closest && enfocado.closest("#app")) enfocado.blur();
  // Cada pantalla empieza desde arriba: al abrir una ficha o un formulario no
  // se arrastra el desplazamiento de la lista anterior.
  window.scrollTo(0, 0);
  const hash = location.hash.replace(/^#/, "") || "/";
  const [ruta, query] = hash.split("?");
  const parametrosQuery = new URLSearchParams(query || "");

  if (!haySesion() && ruta !== "/login") {
    location.hash = "#/login";
    return;
  }
  // Permisos efectivos (se cachean; se refrescan al recargar o al reentrar).
  if (haySesion()) await cargarPermisos();
  if (haySesion() && ruta === "/login") {
    location.hash = rutaInicial() || "#/agenda";
    return;
  }

  let coincidencia = null;
  let grupos = [];
  for (const r of RUTAS) {
    const m = ruta.match(r.patron);
    if (m) { coincidencia = r; grupos = m.slice(1); break; }
  }

  // ¡Booleano estricto! classList.toggle con `undefined` hace toggle simple
  // y añadía "oculto" en cada navegación con el header ya visible.
  const ocultarCabecera = coincidencia === null || coincidencia.sinCabecera === true;
  $("#cabecera").classList.toggle("oculto", ocultarCabecera);
  // En el login no hay cabecera ni menú inferior: se libera el espacio que ocupan.
  document.body.classList.toggle("en-login", coincidencia?.sinCabecera === true);

  if (!coincidencia) {
    location.hash = haySesion() ? (rutaInicial() || "#/agenda") : "#/login";
    return;
  }

  // Menú inferior: visible en todas las pantallas con sesión, oculto en login.
  $("#menu-inferior").classList.toggle(
    "oculto",
    !haySesion() || coincidencia.sinCabecera === true
  );
  pintarNav();
  pintarMenuInferior();
  marcarChipActiva(ruta);
  marcarMenuInferior(ruta);

  if (coincidencia.soloSuperadmin && !esSuperadmin()) {
    $("#app").innerHTML = `
      <div class="tarjeta"><p style="color:var(--muted)">
        Esta sección es solo para el superadministrador.
      </p></div>`;
    marcarChipActiva(ruta);
    terminarDespertar();
    return;
  }

  // Agendar y archivar comparten la misma pantalla (#/cita/nueva?archivar=1),
  // así que el permiso exigido depende del parámetro de la URL.
  let acceso = coincidencia.acceso;
  if (ruta === "/cita/nueva") {
    acceso = ["agenda", parametrosQuery.get("archivar") === "1" ? "archivar" : "nueva", 2];
  }

  if (!permiteRuta(acceso)) {
    // Se manda a la primera pantalla realmente permitida. Así, si la cuenta
    // perdió una sección pero conserva otra, no ve un aviso de bloqueo total.
    const destino = rutaInicial();
    if (destino && destino !== `#${ruta}`) {
      aviso("Tu cuenta no tiene permiso para esa sección.", "error");
      location.hash = destino;
      return;
    }
    $("#app").innerHTML = `
      <div class="tarjeta">
        <p style="color:var(--muted)">
          Tu cuenta todavía no tiene ninguna sección habilitada. Pídele al
          superadministrador que active los permisos que necesitas.
        </p>
      </div>`;
    marcarChipActiva(ruta);
    terminarDespertar();
    return;
  }

  const params = {};
  (coincidencia.params || []).forEach((nombre, i) => { params[nombre] = grupos[i]; });
  if (coincidencia.modo) params.modo = coincidencia.modo;

  $("#app").innerHTML = "";
  esperar("Cargando…");
  try {
    await coincidencia.vista($("#app"), params, parametrosQuery);
  } catch (e) {
    $("#app").innerHTML = `
      <div class="tarjeta">
        <p class="error-txt">${e.message || "Ocurrió un error."}</p>
        <div class="fila-btns"><a class="btn btn-contorno" href="${rutaInicial() || "#/agenda"}">Volver al inicio</a></div>
      </div>`;
  } finally {
    soltar();
    // La primera vista ya está pintada: se retira la pantalla de bienvenida.
    // En navegaciones posteriores no hace nada (ya está oculta).
    terminarDespertar();
  }
}

async function arrancar() {
  // El logo y la barra de tiempo se ven desde el HTML; aquí arranca el
  // contador mientras se verifica la sesión contra el servidor.
  iniciarDespertar();

  window.addEventListener("hashchange", navegar);

  // Salir desde la cabecera (además de la hoja de cuenta del menú inferior).
  $("#btn-salir").innerHTML = `${icono.salida()}<span>Salir</span>`;
  $("#btn-salir").onclick = () => {
    cerrarSesion();
    location.hash = "#/login";
  };

  // Menú plegable: se abre con el botón y se cierra al elegir una sección,
  // al tocar fuera o con Escape (útil en móvil y en PC).
  const btnMenu = $("#btn-menu");
  const panelMenu = $("#menu-plegable");
  btnMenu.onclick = (e) => {
    e.stopPropagation();
    if (panelMenu.classList.contains("oculto")) {
      panelMenu.classList.remove("oculto");
      btnMenu.classList.add("abierto");
      btnMenu.setAttribute("aria-expanded", "true");
    } else {
      cerrarMenu();
    }
  };
  panelMenu.onclick = (e) => e.stopPropagation();
  document.addEventListener("click", cerrarMenu);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") cerrarMenu();
  });

  // Recupera el usuario (rol, nombre) para pintar el menú completo al recargar.
  await restaurarSesion();
  // Con la sesión restaurada, la cuenta vuelve a anunciarse como en línea.
  // Se espera la primera señal para que el panel no la pinte como desconectada.
  await iniciarPresencia();
  navegar();
}

arrancar();
