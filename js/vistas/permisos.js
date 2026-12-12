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
  { clave: "admin", texto: "Administradora" },
  { clave: "usuario", texto: "Usuaria" },
];

function opciones(actual) {
  return NIVELES.map((n) =>
    `<option value="${n.valor}" ${Number(actual) === n.valor ? "selected" : ""}>${n.texto}</option>`
  ).join("");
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

  const filas = catalogo
    .filter((seccion) => !seccion.fija && seccion.subsecciones.length)
    .map((seccion) => `
      <tr class="perm-grupo">
        <th colspan="${ROLES.length + 1}" scope="colgroup">
          ${escapeHtml(seccion.titulo)}
        </th>
      </tr>
      ${seccion.subsecciones.map((sub) => `
        <tr>
          <td class="perm-sub">
            <span>${escapeHtml(sub.titulo)}</span>
            ${sub.fija ? `<span class="badge badge-gris">Solo superadmin</span>` : ""}
          </td>
          ${ROLES.map((rol) => `
            <td>
              ${sub.fija
                ? `<span class="perm-fija">${icono.escudo(13)} Reservado</span>`
                : `<select class="input perm-select"
                     aria-label="${escapeHtml(sub.titulo)} para ${rol.texto}"
                     data-perm-rol="${rol.clave}"
                     data-perm-seccion="${seccion.clave}"
                     data-perm-sub="${sub.clave}">
                     ${opciones(roles?.[rol.clave]?.[seccion.clave]?.[sub.clave] ?? 0)}
                   </select>`}
            </td>`).join("")}
        </tr>`).join("")}`)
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
    <div class="vista-cab">
      <span class="vista-ico">${icono.escudo(22)}</span>
      <div class="vista-cab-texto">
        <h1 class="vista-titulo">Permisos de secciones</h1>
        <p class="vista-sub">Decide qué puede ver y modificar cada rol en la aplicación.</p>
      </div>
    </div>

    <div class="tarjeta perm-leyenda">
      <p>
        La cuenta <strong>superadministradora</strong> siempre tiene acceso total y no
        aparece en esta tabla. Los cambios se aplican cuando cada cuenta recarga la
        aplicación o vuelve a entrar.
      </p>
      <div class="perm-leyenda-niveles">
        <span><b>Sin acceso</b>: la sección no aparece y la API la bloquea.</span>
        <span><b>Solo lectura</b>: puede consultar, pero no crear, editar ni eliminar.</span>
        <span><b>Lectura y escritura</b>: control completo de esa subsección.</span>
      </div>
    </div>

    <div class="tarjeta perm-tabla-caja">
      <div class="perm-tabla-scroll">
        <table class="perm-tabla">
          <thead>
            <tr>
              <th scope="col">Sección</th>
              ${ROLES.map((rol) => `<th scope="col">${rol.texto}</th>`).join("")}
            </tr>
          </thead>
          <tbody>${filas}</tbody>
        </table>
      </div>
    </div>

    ${reservadas.length ? `
      <div class="tarjeta perm-reservadas">
        <p class="perm-reservadas-titulo">${icono.escudo(14)} Reservado al superadministrador</p>
        <p>${reservadas.map(escapeHtml).join(" · ")}</p>
      </div>` : ""}

    <div class="fila-btns perm-acciones">
      <a class="btn btn-contorno" href="#/panel">Volver al panel</a>
      <button class="btn btn-dorado" id="perm-guardar" type="button">
        ${icono.check(16)} Guardar cambios
      </button>
    </div>`;

  $("#perm-guardar").onclick = async (evento) => {
    const boton = evento.currentTarget;
    boton.disabled = true;
    try {
      raiz.querySelectorAll("[data-perm-rol]").forEach((select) => {
        const rol = select.dataset.permRol;
        const seccion = select.dataset.permSeccion;
        const sub = select.dataset.permSub;
        roles[rol] = roles[rol] || {};
        roles[rol][seccion] = roles[rol][seccion] || {};
        roles[rol][seccion][sub] = Number(select.value);
      });
      await put("/permisos/matriz", { roles });
      raiz.querySelectorAll(".perm-select").forEach((select) => {
        select.classList.remove("perm-cambiado");
      });
      aviso("Permisos guardados. Se aplicarán al recargar cada cuenta.", "ok");
    } catch (e) {
      aviso(e.message || "No se pudieron guardar los permisos.", "error");
    } finally {
      boton.disabled = false;
    }
  };

  raiz.querySelectorAll(".perm-select").forEach((select) => {
    select.addEventListener("change", () => select.classList.add("perm-cambiado"));
  });
}
