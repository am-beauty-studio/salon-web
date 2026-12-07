// Enrutador principal (equivalente al Stack de Expo Router en salon_app).
// Rutas por hash: #/agenda, #/cita/nueva, #/clientes/3, etc.

import { $, esperar, soltar } from "./util.js?v=57";
import {
  haySesion, esAdmin, esSuperadmin, usuario, cerrarSesion, restaurarSesion,
  iniciarPresencia,
} from "./auth.js?v=52";
import { icono } from "./iconos.js?v=66";
import { cerrarCuenta, marcarMenuInferior, pintarMenuInferior } from "./menu-inferior.js?v=58";
import { iniciarDespertar, terminarDespertar } from "./espera.js?v=1";
import { apiUrl } from "./config.js?v=50";

import { render as vistaLogin } from "./vistas/login.js?v=63";
import { render as vistaAgenda } from "./vistas/agenda.js?v=64";
import { render as vistaCitaNueva } from "./vistas/cita-nueva.js?v=63";
import { render as vistaCitaDetalle } from "./vistas/cita-detalle.js?v=85";
import { render as vistaClientes } from "./vistas/clientes.js?v=52";
import { render as vistaClienteFicha } from "./vistas/cliente-ficha.js?v=64";
import { render as vistaServicios } from "./vistas/servicios.js?v=64";
import { render as vistaServicioForm } from "./vistas/servicio-form.js?v=54";
import { render as vistaProductos } from "./vistas/productos.js?v=70";
import { render as vistaProductoForm } from "./vistas/producto-form.js?v=75";
import { render as vistaEmpleadas } from "./vistas/empleadas.js?v=55";
import { render as vistaEmpleadaForm } from "./vistas/empleada-form.js?v=52";
import { render as vistaGanancias } from "./vistas/ganancias.js?v=86";
import { render as vistaCierre } from "./vistas/cierre.js?v=8";
import { render as vistaEstadisticas } from "./vistas/estadisticas.js?v=86";
import { render as vistaUsuarios } from "./vistas/usuarios.js?v=53";
import { render as vistaUsuarioForm } from "./vistas/usuario-form.js?v=54";
import { render as vistaPanel } from "./vistas/panel.js?v=42";
import { render as vistaNotificaciones } from "./vistas/notificaciones.js?v=66";
import { render as vistaTarjetasSellos } from "./vistas/tarjetas-sellos.js?v=22";

// Versión del bundle cargado (la misma que muestra el login como "web vNN").
const VERSION_WEB = new URL(import.meta.url).searchParams.get("v") || "";

const RUTAS = [
  { patron: /^\/login$/, vista: vistaLogin, publica: true, sinCabecera: true },
  // "/" y "/agenda" son la misma pantalla (la principal).
  { patron: /^\/(agenda)?$/, vista: vistaAgenda },
  // Agendar y archivar citas es exclusivo de las administradoras.
  { patron: /^\/cita\/nueva$/, vista: vistaCitaNueva, soloAdmin: true },
  { patron: /^\/cita\/(\d+)$/, vista: vistaCitaDetalle, params: ["id"] },
  { patron: /^\/notificaciones$/, vista: vistaNotificaciones },
  { patron: /^\/clientes$/, vista: vistaClientes },
  { patron: /^\/clientes\/nueva$/, vista: vistaClienteFicha, modo: "nueva" },
  { patron: /^\/clientes\/(\d+)$/, vista: vistaClienteFicha, params: ["id"] },
  { patron: /^\/personal$/, vista: vistaTarjetasSellos, soloAdmin: true },
  { patron: /^\/servicios$/, vista: vistaServicios, soloAdmin: true },
  { patron: /^\/servicios\/nuevo$/, vista: vistaServicioForm, soloAdmin: true, modo: "nuevo" },
  { patron: /^\/servicios\/(\d+)$/, vista: vistaServicioForm, soloAdmin: true, params: ["id"] },
  { patron: /^\/productos$/, vista: vistaProductos, soloAdmin: true },
  { patron: /^\/productos\/nuevo$/, vista: vistaProductoForm, soloAdmin: true, modo: "nuevo" },
  { patron: /^\/productos\/(\d+)$/, vista: vistaProductoForm, soloAdmin: true, params: ["id"] },
  { patron: /^\/empleadas$/, vista: vistaEmpleadas, soloAdmin: true },
  { patron: /^\/empleadas\/nueva$/, vista: vistaEmpleadaForm, soloAdmin: true, modo: "nueva" },
  { patron: /^\/empleadas\/(\d+)$/, vista: vistaEmpleadaForm, soloAdmin: true, params: ["id"] },
  { patron: /^\/ganancias$/, vista: vistaGanancias, soloAdmin: true },
  { patron: /^\/cierre$/, vista: vistaCierre, soloAdmin: true },
  { patron: /^\/estadisticas$/, vista: vistaEstadisticas, soloAdmin: true },
  { patron: /^\/panel$/, vista: vistaPanel, soloAdmin: true },
  { patron: /^\/usuarios$/, vista: vistaUsuarios, soloSuperadmin: true },
  { patron: /^\/usuarios\/nuevo$/, vista: vistaUsuarioForm, soloSuperadmin: true, modo: "nuevo" },
  { patron: /^\/usuarios\/(\d+)$/, vista: vistaUsuarioForm, soloSuperadmin: true, params: ["id"] },
];

// Barra superior: SOLO estas cuatro operaciones.
const CHIPS = [
  { hash: "#/agenda", texto: "Agenda", ico: icono.calendario() },
  { hash: "#/clientes", texto: "Clientes", ico: icono.personas() },
  { hash: "#/empleadas", texto: "Empleadas", admin: true, ico: icono.usuario() },
  { hash: "#/panel", texto: "Panel de control", admin: true, ico: icono.escudo() },
];

// Resto de secciones de administración, dentro del menú plegable.
const PLEGABLE = [
  { hash: "#/servicios", texto: "Servicios", ico: icono.etiqueta() },
  { hash: "#/productos", texto: "Productos", ico: icono.caja() },
  { hash: "#/ganancias", texto: "Ganancias", ico: icono.grafico() },
  { hash: "#/estadisticas", texto: "Estadísticas", ico: icono.estadisticas() },
  { hash: "#/cierre", texto: "Cierre", ico: icono.lista() },
  { hash: "#/personal", texto: "Tarjetas de sellos", ico: icono.tarjeta() },
];

function pintarNav() {
  const chips = CHIPS.filter((c) => (!c.admin || esAdmin()) && (!c.superadmin || esSuperadmin()));
  $("#nav-chips").innerHTML = chips
    .map((c) => `<a class="chip" href="${c.hash}">${c.ico}${c.texto}</a>`)
    .join("");

  // El menú plegable solo existe para administradoras (todas sus rutas son admin).
  const btnMenu = $("#btn-menu");
  const esAdminSesion = esAdmin();
  btnMenu.classList.toggle("oculto", !esAdminSesion);
  if (esAdminSesion) {
    $("#menu-plegable-items").innerHTML = PLEGABLE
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
  document.querySelectorAll("#nav-chips .chip, #menu-plegable-items .chip").forEach((chip) => {
    const destino = chip.getAttribute("href").replace("#/", "").split("/")[0];
    chip.classList.toggle("activo",
      destino === primera || (primera === "cita" && destino === "agenda"));
  });
}

async function navegar() {
  cerrarCuenta();
  cerrarMenu();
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
  if (haySesion() && ruta === "/login") {
    location.hash = "#/agenda";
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
    location.hash = haySesion() ? "#/agenda" : "#/login";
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

  if (coincidencia.soloAdmin && !esAdmin()) {
    $("#app").innerHTML = `
      <div class="tarjeta"><p style="color:var(--muted)">
        Esta sección es solo para administradoras.
      </p></div>`;
    marcarChipActiva(ruta);
    terminarDespertar();
    return;
  }

  if (coincidencia.soloSuperadmin && !esSuperadmin()) {
    $("#app").innerHTML = `
      <div class="tarjeta"><p style="color:var(--muted)">
        Esta sección es solo para el superadministrador.
      </p></div>`;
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
        <div class="fila-btns"><a class="btn btn-contorno" href="#/agenda">Volver a la agenda</a></div>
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
