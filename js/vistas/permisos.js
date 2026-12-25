// Matriz de permisos por rol (solo superadministrador).
//
// Cada fila es una subsección de la aplicación y cada columna un rol. El
// superadmin siempre conserva acceso total; las secciones marcadas como
// «solo superadmin» no se pueden asignar a otros roles. Los tipos de aviso se
// muestran como interruptores porque solo pueden estar encendidos o apagados.

import { get, put } from "../api.js?v=49";
import { esSuperadmin } from "../auth.js?v=52";
import { icono } from "../iconos.js?v=67";
import { $, aviso, escapeHtml } from "../util.js?v=57";

const NIVELES = [
  {
    valor: 0,
    texto: "Sin acceso",
    corto: "Sin acceso",
    icono: "ojoTachado",
    clase: "perm-opcion-0",
  },
  {
    valor: 1,
    texto: "Solo lectura",
    corto: "Lectura",
    icono: "ojo",
    clase: "perm-opcion-1",
  },
  {
    valor: 2,
    texto: "Lectura y escritura",
    corto: "Escritura",
    icono: "lapiz",
    clase: "perm-opcion-2",
  },
];

const ROLES = [
  { clave: "admin", texto: "Administradora", inicial: "A" },
  { clave: "usuario", texto: "Usuaria", inicial: "U" },
];

// Icono de cada sección del catálogo (mismo lenguaje que los menús).
const ICONOS_SECCION = {
  agenda: "calendario",
  clientes: "personas",
  servicios: "tijeras",
  productos: "caja",
  empleadas: "usuario",
  ganancias: "dolar",
  estadisticas: "estadisticas",
  cierre: "archivo",
  panel: "ajustes",
  personal: "tarjeta",
  notificaciones: "campana",
  usuarios: "escudo",
  permisos: "escudo",
};

// Descripción breve de cada sección para orientar dentro de la matriz.
const DESCRIPCION_SECCION = {
  agenda: "Citas, reservas y archivado.",
  clientes: "Fichas y datos de contacto.",
  servicios: "Catálogo de servicios y precios.",
  productos: "Inventario y control de stock.",
  empleadas: "Especialistas del salón.",
  ganancias: "Ingresos y liquidaciones.",
  estadisticas: "Reportes y métricas del negocio.",
  cierre: "Cierre diario y arqueo.",
  panel: "Resumen, finanzas y control del salón.",
  personal: "Pantalla independiente del menú.",
  notificaciones: "Avisos internos y su visibilidad.",
  usuarios: "Cuentas del sistema.",
  permisos: "Esta misma matriz.",
};

function iconoSec(clave, tam = 15) {
  const nombre = ICONOS_SECCION[clave];
  return nombre && icono[nombre] ? icono[nombre](tam) : icono.lista(tam);
}

function clonar(datos) {
  return JSON.parse(JSON.stringify(datos));
}

function datosControl(rol, seccion, sub) {
  return `data-perm-rol="${rol.clave}" data-perm-seccion="${seccion.clave}" data-perm-sub="${sub.clave}"`;
}

/** Tres botones con icono y texto: el nivel elegido se ve de un vistazo. */
function selectorNivel(rol, seccion, sub, valor) {
  const botones = NIVELES.map((nivel) => {
    const activa = Number(valor) === nivel.valor;
    return `
      <button class="perm-opcion ${nivel.clase}${activa ? " activa" : ""}"
              type="button" role="radio" aria-checked="${activa ? "true" : "false"}"
              tabindex="${activa ? "0" : "-1"}"
              data-opcion="${nivel.valor}"
              title="${nivel.texto}"
              aria-label="${nivel.texto} para ${escapeHtml(sub.titulo)} de ${rol.texto}">
        ${icono[nivel.icono](15)}
        <span>${nivel.corto}</span>
      </button>`;
  }).join("");

  return `
    <div class="perm-picker" role="radiogroup" data-control data-control-tipo="nivel"
         data-valor="${Number(valor) || 0}" ${datosControl(rol, seccion, sub)}
         aria-label="Nivel de ${escapeHtml(sub.titulo)} para ${rol.texto}">
      ${botones}
    </div>`;
}

/** Interruptor para los tipos de aviso (encendido = lectura y escritura). */
function interruptor(rol, seccion, sub, valor) {
  const activo = Number(valor) >= 1;
  return `
    <div class="perm-interruptor">
      <label class="notif-toggle perm-switch">
        <input type="checkbox" data-control data-control-tipo="interruptor"
               ${datosControl(rol, seccion, sub)}
               ${activo ? "checked" : ""}
               aria-label="${escapeHtml(sub.titulo)} para ${rol.texto}" />
        <span class="notif-toggle-pista" aria-hidden="true"></span>
      </label>
      <span class="perm-switch-texto" data-estado-switch>${activo ? "Activado" : "Apagado"}</span>
    </div>`;
}

function filaSubseccion(seccion, sub, roles) {
  const celdas = ROLES.map((rol) => {
    const valor = Number(roles?.[rol.clave]?.[seccion.clave]?.[sub.clave] ?? 0);
    let contenido;
    if (sub.fija) {
      contenido = `<span class="perm-fija">${icono.candado(13)} Reservado</span>`;
    } else if (sub.interruptor) {
      contenido = interruptor(rol, seccion, sub, valor);
    } else {
      contenido = selectorNivel(rol, seccion, sub, valor);
    }
    return `<div class="perm-celda" data-rol="${rol.texto}">${contenido}</div>`;
  }).join("");

  return `
    <div class="perm-fila" data-fila>
      <div class="perm-nombre">
        <span class="perm-punto" aria-hidden="true"></span>
        <span class="perm-nombre-texto">${escapeHtml(sub.titulo)}</span>
        ${sub.fija ? `<span class="badge badge-gris">Solo superadmin</span>` : ""}
      </div>
      ${celdas}
    </div>`;
}

/** Filas de una sección, con bandas que separan acceso general y avisos. */
function filasSeccion(seccion, roles) {
  const tieneAvisos = seccion.subsecciones.some((sub) => sub.interruptor);
  const partes = [];
  let tipoAnterior = null;

  for (const sub of seccion.subsecciones) {
    if (tieneAvisos && sub.interruptor !== tipoAnterior) {
      partes.push(sub.interruptor
        ? `<div class="perm-subgrupo">
             <span>${icono.campana(14)} Tipos de aviso</span>
             <small>Enciende cada aviso que el rol puede recibir. Solo se aplican si «Ver notificaciones» está activo.</small>
           </div>`
        : `<div class="perm-subgrupo">
             <span>${icono.escudo(14)} Acceso general</span>
             <small>Controla la entrada al panel de notificaciones y la gestión de avisos.</small>
           </div>`);
      tipoAnterior = sub.interruptor;
    }
    partes.push(filaSubseccion(seccion, sub, roles));
  }
  return partes.join("");
}

function grupoSeccion(seccion, roles) {
  const configurables = seccion.subsecciones.filter((sub) => !sub.fija).length;
  const descripcion = DESCRIPCION_SECCION[seccion.clave];
  return `
    <div class="perm-grupo">
      <span class="perm-grupo-ico">${iconoSec(seccion.clave)}</span>
      <div class="perm-grupo-texto">
        <span class="perm-grupo-titulo">${escapeHtml(seccion.titulo)}</span>
        ${descripcion ? `<span class="perm-grupo-desc">${escapeHtml(descripcion)}</span>` : ""}
      </div>
      <span class="perm-grupo-cuenta">${configurables} ${
        configurables === 1 ? "permiso" : "permisos"
      }</span>
    </div>
    ${filasSeccion(seccion, roles)}`;
}

export async function render(raiz) {
  if (!esSuperadmin()) {
    raiz.innerHTML = `
      <div class="tarjeta">
        <p style="color:var(--muted)">Esta sección es solo para el superadministrador.</p>
      </div>`;
    return;
  }

  const datos = await get("/permisos/matriz");
  const catalogo = datos.catalogo || [];
  const roles = datos.roles || {};
  // Copia de referencia para poder descartar los cambios sin recargar.
  let iniciales = clonar(roles);

  const visibles = catalogo.filter(
    (seccion) => !seccion.fija && seccion.subsecciones.length
  );
  const totalPermisos = visibles.reduce(
    (suma, seccion) => suma + seccion.subsecciones.length, 0
  );

  const columnas = ROLES.map((rol) => `
    <div class="perm-col-rol">
      <span class="perm-rol-avatar" aria-hidden="true">${rol.inicial}</span>
      <span class="perm-rol-texto">
        <span class="perm-rol-nombre">${rol.texto}</span>
        <span class="perm-rol-meta" data-perm-meta="${rol.clave}"></span>
      </span>
    </div>`).join("");

  const reservadas = [
    ...catalogo.filter((s) => s.fija).map((s) => s.titulo),
    ...catalogo.flatMap((s) =>
      (s.subsecciones || [])
        .filter((sub) => sub.fija)
        .map((sub) => `${s.titulo} · ${sub.titulo}`)
    ),
  ];

  raiz.innerHTML = `
    <section class="perm-hero" aria-labelledby="perm-titulo">
      <span class="perm-hero-deco perm-hero-flor" aria-hidden="true"></span>
      <span class="perm-hero-deco perm-hero-mariposa" aria-hidden="true"></span>
      <span class="perm-hero-deco perm-hero-destello" aria-hidden="true"></span>
      <span class="perm-hero-deco perm-hero-petalo" aria-hidden="true"></span>
      <span class="perm-hero-deco perm-hero-filigrana" aria-hidden="true"></span>

      <div class="perm-hero-logo">
        <img src="img/logo.png" alt="AM Luxury Beauty Studio" width="86" height="86" />
      </div>

      <div class="perm-hero-texto">
        <p class="perm-eyebrow">Control de acceso · Solo superadministradora</p>
        <h1 class="perm-hero-titulo" id="perm-titulo">Permisos de secciones</h1>
        <p class="perm-hero-sub">
          Decide qué puede ver y modificar cada rol dentro del salón. Cada sección
          y subsección tiene su propio nivel, y la API aplica la misma regla que ves aquí.
        </p>
        <ul class="perm-hero-lista">
          <li>La cuenta superadministradora conserva siempre el acceso total.</li>
          <li>Los roles Administradora y Usuaria se ajustan desde esta matriz.</li>
          <li>Los avisos se encienden o apagan según lo que necesite cada rol.</li>
        </ul>
        <div class="perm-hero-chips">
          <span class="perm-chip">${icono.escudo(14)} Solo superadministradora</span>
          <span class="perm-chip">${icono.personas(14)} ${ROLES.length} roles configurables</span>
          <span class="perm-chip">${icono.seleccion(14)} ${totalPermisos} ${
            totalPermisos === 1 ? "permiso" : "permisos"
          } en ${visibles.length} ${visibles.length === 1 ? "sección" : "secciones"}</span>
          <a class="perm-chip perm-chip-enlace" href="#/panel">← Volver al panel</a>
        </div>
      </div>
    </section>

    <div class="perm-niveles">
      <article class="perm-nivel perm-nivel-0">
        <span class="perm-nivel-marca">${icono.ojoTachado(18)}</span>
        <div>
          <p class="perm-nivel-titulo">Sin acceso</p>
          <p class="perm-nivel-texto">La sección no aparece en el menú y la API la bloquea.</p>
        </div>
      </article>
      <article class="perm-nivel perm-nivel-1">
        <span class="perm-nivel-marca">${icono.ojo(18)}</span>
        <div>
          <p class="perm-nivel-titulo">Solo lectura</p>
          <p class="perm-nivel-texto">Puede consultar, pero no crear, editar ni eliminar.</p>
        </div>
      </article>
      <article class="perm-nivel perm-nivel-2">
        <span class="perm-nivel-marca">${icono.lapiz(18)}</span>
        <div>
          <p class="perm-nivel-titulo">Lectura y escritura</p>
          <p class="perm-nivel-texto">Control completo de esa subsección y sus acciones.</p>
        </div>
      </article>
    </div>

    <div class="tarjeta perm-panel">
      <div class="perm-panel-cab">
        <div class="perm-panel-cab-texto">
          <h2>Matriz por rol</h2>
          <p>Elige el nivel de cada subsección con los botones de icono. Las filas marcadas quedan fuera de la matriz.</p>
        </div>
        <span class="perm-pendientes" id="perm-pendientes" aria-live="polite">Sin cambios</span>
      </div>

      <div class="perm-matriz-scroll">
        <div class="perm-matriz">
          <div class="perm-cabecera">
            <span class="perm-cabecera-sub">Sección y subsección</span>
            ${columnas}
          </div>
          ${visibles.map((seccion) => grupoSeccion(seccion, roles)).join("")}
        </div>
      </div>

      <div class="perm-barra">
        <p class="perm-estado" id="perm-estado" aria-live="polite">
          ${icono.check(14)} Todo guardado
        </p>
        <div class="perm-botones">
          <button class="btn btn-contorno" id="perm-descartar" type="button" disabled>
            Descartar
          </button>
          <button class="btn btn-dorado" id="perm-guardar" type="button" disabled>
            ${icono.check(16)} Guardar cambios
          </button>
        </div>
      </div>
    </div>

    ${reservadas.length ? `
      <div class="tarjeta perm-reservadas">
        <p class="perm-reservadas-titulo">${icono.escudo(14)} Reservado al superadministrador</p>
        <p class="perm-reservadas-intro">
          Estas zonas no se pueden asignar a otros roles, aunque tengan lectura y escritura.
        </p>
        <ul class="perm-reservadas-lista">
          ${reservadas.map((titulo) => `
            <li>${icono.candado(12)} ${escapeHtml(titulo)}</li>`).join("")}
        </ul>
      </div>` : ""}`;

  const controles = [...raiz.querySelectorAll("[data-control]")];
  const $estado = $("#perm-estado");
  const $guardar = $("#perm-guardar");
  const $descartar = $("#perm-descartar");
  const $pendientes = $("#perm-pendientes");

  function valorControl(control) {
    if (control.dataset.controlTipo === "interruptor") {
      return control.checked ? 2 : 0;
    }
    return Number(control.dataset.valor || 0);
  }

  function pintarBotones(picker) {
    const valor = Number(picker.dataset.valor || 0);
    picker.querySelectorAll("[data-opcion]").forEach((boton) => {
      const activa = Number(boton.dataset.opcion) === valor;
      boton.classList.toggle("activa", activa);
      boton.setAttribute("aria-checked", activa ? "true" : "false");
      boton.tabIndex = activa ? 0 : -1;
    });
  }

  function pintarInterruptor(control) {
    const texto = control.closest(".perm-interruptor")
      ?.querySelector("[data-estado-switch]");
    if (texto) texto.textContent = control.checked ? "Activado" : "Apagado";
  }

  function estaCambiado(control) {
    return valorControl(control) !== Number(control.dataset.original);
  }

  function actualizarEstado() {
    const pendientes = controles.filter(estaCambiado).length;

    raiz.querySelectorAll("[data-fila]").forEach((fila) => {
      const props = [...fila.querySelectorAll("[data-control]")];
      fila.classList.toggle("perm-cambiado", props.some(estaCambiado));
    });

    if (pendientes) {
      const texto = `${pendientes} ${pendientes === 1 ? "cambio sin guardar" : "cambios sin guardar"}`;
      $estado.innerHTML = `${icono.lapiz(14)} ${texto}`;
      $estado.classList.add("cambios");
      $pendientes.textContent = texto;
      $pendientes.classList.add("cambios");
    } else {
      $estado.innerHTML = `${icono.check(14)} Todo guardado`;
      $estado.classList.remove("cambios");
      $pendientes.textContent = "Sin cambios";
      $pendientes.classList.remove("cambios");
    }
    $guardar.disabled = pendientes === 0;
    $descartar.disabled = pendientes === 0;

    ROLES.forEach((rol) => {
      const propios = controles.filter(
        (control) => control.dataset.permRol === rol.clave
      );
      const acceso = propios.filter((control) => valorControl(control) >= 1).length;
      const escritura = propios.filter((control) => valorControl(control) === 2).length;
      const meta = raiz.querySelector(`[data-perm-meta="${rol.clave}"]`);
      if (meta) {
        meta.textContent = `${acceso}/${propios.length} activos`;
        meta.title = `${escritura} de ${propios.length} con escritura`;
      }
    });
  }

  controles.forEach((control) => {
    control.dataset.original = String(valorControl(control));
    if (control.dataset.controlTipo === "interruptor") {
      control.addEventListener("change", () => {
        pintarInterruptor(control);
        actualizarEstado();
      });
    }
  });

  raiz.querySelectorAll("[data-control-tipo='nivel']").forEach((picker) => {
    picker.addEventListener("click", (evento) => {
      const boton = evento.target.closest("[data-opcion]");
      if (!boton) return;
      picker.dataset.valor = boton.dataset.opcion;
      pintarBotones(picker);
      actualizarEstado();
    });

    picker.addEventListener("keydown", (evento) => {
      if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(evento.key)) {
        return;
      }
      const opciones = [...picker.querySelectorAll("[data-opcion]")];
      const actual = opciones.findIndex((b) => b.classList.contains("activa"));
      const paso = evento.key === "ArrowRight" || evento.key === "ArrowDown" ? 1 : -1;
      const siguiente = (actual + paso + opciones.length) % opciones.length;
      opciones[siguiente].click();
      opciones[siguiente].focus();
      evento.preventDefault();
    });
  });

  $descartar.onclick = () => {
    controles.forEach((control) => {
      const original = Number(control.dataset.original);
      if (control.dataset.controlTipo === "interruptor") {
        control.checked = original >= 1;
        pintarInterruptor(control);
      } else {
        control.dataset.valor = String(original);
        pintarBotones(control);
      }
    });
    actualizarEstado();
    aviso("Cambios descartados.", "ok");
  };

  $guardar.onclick = async (evento) => {
    const boton = evento.currentTarget;
    boton.disabled = true;
    try {
      controles.forEach((control) => {
        const rol = control.dataset.permRol;
        const seccion = control.dataset.permSeccion;
        const sub = control.dataset.permSub;
        roles[rol] = roles[rol] || {};
        roles[rol][seccion] = roles[rol][seccion] || {};
        roles[rol][seccion][sub] = valorControl(control);
      });
      await put("/permisos/matriz", { roles });
      iniciales = clonar(roles);
      controles.forEach((control) => {
        control.dataset.original = String(valorControl(control));
      });
      actualizarEstado();
      aviso("Permisos guardados. Se aplicarán al recargar cada cuenta.", "ok");
    } catch (e) {
      aviso(e.message || "No se pudieron guardar los permisos.", "error");
      boton.disabled = false;
    }
  };

  actualizarEstado();
}
