// Matriz de permisos por rol (solo superadministrador).
//
// Cada fila es una subsección de la aplicación y cada columna un rol. El
// superadmin siempre conserva acceso total; las secciones marcadas como
// «solo superadmin» no se pueden asignar a otros roles.

import { get, put } from "../api.js?v=49";
import { esSuperadmin } from "../auth.js?v=52";
import { icono } from "../iconos.js?v=66";
import { $, aviso, escapeHtml } from "../util.js?v=57";

const NIVELES = [
  { valor: 0, texto: "Sin acceso" },
  { valor: 1, texto: "Solo lectura" },
  { valor: 2, texto: "Lectura y escritura" },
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

function iconoSec(clave, tam = 13) {
  const nombre = ICONOS_SECCION[clave];
  return nombre && icono[nombre] ? icono[nombre](tam) : icono.lista(tam);
}

function opciones(actual) {
  return NIVELES.map((n) =>
    `<option value="${n.valor}" ${Number(actual) === n.valor ? "selected" : ""}>${iconoPermiso(n.valor)} ${n.texto}</option>`
  ).join("");
}

function iconoPermiso(nivel) {
  switch (nivel) {
    case 0: return icono.ojoTachado(10);
    case 1: return icono.ojo(10);
    case 2: return icono.lapiz(10);
    default: return "";
  }
}

function clonar(datos) {
  return JSON.parse(JSON.stringify(datos));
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

  const visibles = catalogo.filter((seccion) => !seccion.fija && seccion.subsecciones.length);
  const totalPermisos = visibles.reduce((suma, seccion) => suma + seccion.subsecciones.length, 0);

  const filas = visibles
    .map((seccion) => {
      const configurables = seccion.subsecciones.filter((sub) => !sub.fija).length;
      return `
      <tr class="perm-grupo">
        <th colspan="${ROLES.length + 1}" scope="colgroup">
          <span class="perm-grupo-cab">
            <span class="perm-grupo-ico">${iconoSec(seccion.clave)}</span>
            <span class="perm-grupo-titulo">${escapeHtml(seccion.titulo)}</span>
            <span class="perm-grupo-cuenta">${configurables} ${
              configurables === 1 ? "permiso" : "permisos"
            }</span>
          </span>
        </th>
      </tr>
      ${seccion.subsecciones.map((sub) => `
        <tr>
          <td class="perm-sub">
            <span>${escapeHtml(sub.titulo)}</span>
            ${sub.fija ? `<span class="badge badge-gris">Solo superadmin</span>` : ""}
          </td>
          ${ROLES.map((rol) => {
            const nivel = Number(roles?.[rol.clave]?.[seccion.clave]?.[sub.clave] ?? 0);
            return `
            <td data-rol="${rol.texto}">
              ${sub.fija
                ? `<span class="perm-fija">${icono.candado(13)} Reservado</span>`
                : `<select class="input perm-select"
                     data-nivel="${nivel}"
                     aria-label="${escapeHtml(sub.titulo)} para ${rol.texto}"
                     data-perm-rol="${rol.clave}"
                     data-perm-seccion="${seccion.clave}"
                     data-perm-sub="${sub.clave}">
                     ${opciones(nivel)}
                   </select>`}
            </td>`;
          }).join("")}
        </tr>`).join("")}`;
    })
    .join("");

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
          <li>Los cambios se aplican cuando cada cuenta recarga o vuelve a entrar.</li>
        </ul>
        <div class="perm-hero-chips">
          <span class="perm-chip">${icono.escudo(14)} Solo superadministradora</span>
          <span class="perm-chip">${icono.personas(14)} ${ROLES.length} roles configurables</span>
          <span class="perm-chip">${icono.seleccion(14)} ${totalPermisos} permisos en ${visibles.length} secciones</span>
          <a class="perm-chip perm-chip-enlace" href="#/panel">← Volver al panel</a>
        </div>
      </div>
    </section>

    <div class="perm-niveles">
      <article class="perm-nivel perm-nivel-0">
        <span class="perm-nivel-marca">${icono.ojoTachado(17)}</span>
        <div>
          <p class="perm-nivel-titulo">Sin acceso</p>
          <p class="perm-nivel-texto">La sección no aparece en el menú y la API la bloquea.</p>
        </div>
      </article>
      <article class="perm-nivel perm-nivel-1">
        <span class="perm-nivel-marca">${icono.ojo(17)}</span>
        <div>
          <p class="perm-nivel-titulo">Solo lectura</p>
          <p class="perm-nivel-texto">Puede consultar, pero no crear, editar ni eliminar.</p>
        </div>
      </article>
      <article class="perm-nivel perm-nivel-2">
        <span class="perm-nivel-marca">${icono.lapiz(17)}</span>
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
          <p>Elige el nivel de cada subsección. Las filas marcadas quedan fuera de la matriz.</p>
        </div>
        <span class="perm-pendientes" id="perm-pendientes" aria-live="polite">Sin cambios</span>
      </div>

      <div class="perm-tabla-scroll">
        <table class="perm-tabla">
          <thead>
            <tr>
              <th scope="col">Sección y subsección</th>
              ${ROLES.map((rol) => `
                <th scope="col">
                  <span class="perm-rol">
                    <span class="perm-rol-avatar" aria-hidden="true">${rol.inicial}</span>
                    <span class="perm-rol-texto">
                      <span class="perm-rol-nombre">${rol.texto}</span>
                      <span class="perm-rol-meta" data-perm-meta="${rol.clave}"></span>
                    </span>
                  </span>
                </th>`).join("")}
            </tr>
          </thead>
          <tbody>${filas}</tbody>
        </table>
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

  const selects = [...raiz.querySelectorAll(".perm-select")];
  const $estado = $("#perm-estado");
  const $guardar = $("#perm-guardar");
  const $descartar = $("#perm-descartar");
  const $pendientes = $("#perm-pendientes");

  function actualizarEstado() {
    const pendientes = selects.filter((s) => s.classList.contains("perm-cambiado")).length;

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
      const propios = selects.filter((s) => s.dataset.permRol === rol.clave);
      const acceso = propios.filter((s) => Number(s.value) >= 1).length;
      const escritura = propios.filter((s) => Number(s.value) === 2).length;
      const meta = raiz.querySelector(`[data-perm-meta="${rol.clave}"]`);
      if (meta) {
        meta.textContent = `${escritura}/${propios.length} con escritura`;
        meta.title = `${acceso} de ${propios.length} subsecciones con acceso`;
      }
    });
  }

  function marcar(select, cambiado) {
    select.classList.toggle("perm-cambiado", cambiado);
    select.dataset.nivel = select.value;
  }

  selects.forEach((select) => {
    select.addEventListener("change", () => {
      const original = Number(iniciales?.[select.dataset.permRol]?.[select.dataset.permSeccion]?.[select.dataset.permSub] ?? 0);
      marcar(select, Number(select.value) !== original);
      actualizarEstado();
    });
  });

  $descartar.onclick = () => {
    selects.forEach((select) => {
      const original = Number(iniciales?.[select.dataset.permRol]?.[select.dataset.permSeccion]?.[select.dataset.permSub] ?? 0);
      select.value = String(original);
      marcar(select, false);
    });
    actualizarEstado();
    aviso("Cambios descartados.", "ok");
  };

  $guardar.onclick = async (evento) => {
    const boton = evento.currentTarget;
    boton.disabled = true;
    try {
      selects.forEach((select) => {
        const rol = select.dataset.permRol;
        const seccion = select.dataset.permSeccion;
        const sub = select.dataset.permSub;
        roles[rol] = roles[rol] || {};
        roles[rol][seccion] = roles[rol][seccion] || {};
        roles[rol][seccion][sub] = Number(select.value);
      });
      await put("/permisos/matriz", { roles });
      iniciales = clonar(roles);
      selects.forEach((select) => marcar(select, false));
      actualizarEstado();
      aviso("Permisos guardados. Se aplicarán al recargar cada cuenta.", "ok");
    } catch (e) {
      aviso(e.message || "No se pudieron guardar los permisos.", "error");
      boton.disabled = false;
    }
  };

  actualizarEstado();
}
