// Barra inferior fija de acciones rápidas (equivalente a MenuInferior de salon_app).
// En PC se muestra como un dock centrado; en móvil, como barra de ancho completo.

import { del, get, put } from "./api.js?v=49";
import {
  actualizarUsuario, cerrarSesion, esSuperadmin, haySesion, usuario,
} from "./auth.js?v=52";
import { puedeEditar, puedeVer } from "./permisos.js?v=3";
import { icono } from "./iconos.js?v=65";
import { $, aviso, escapeHtml } from "./util.js?v=58";

// Tamaño de la foto de perfil que se guarda (cuadrada) y límites de entrada.
const FOTO_LADO = 320;
const FOTO_MAX_ENTRADA = 15 * 1024 * 1024;

const NOMBRE_ROL = {
  superadmin: "Superadministradora",
  admin: "Administradora",
  usuario: "Usuaria",
  recepcion: "Recepción",
};

/** Pinta los botones del menú inferior y enlaza sus acciones. */
export function pintarMenuInferior() {
  const nav = $("#menu-inferior");
  if (!nav) return;

  // Las acciones rápidas dependen de la matriz de permisos: agendar y
  // archivar exigen escritura, y la campana exige ver notificaciones.
  const items = [
    ...(puedeEditar("agenda", "nueva")
      ? [{ id: "nueva", texto: "Nueva cita", ico: icono.mas(20), clase: "mi-principal" }]
      : []),
    ...(puedeEditar("agenda", "archivar")
      ? [{ id: "archivar", texto: "Archivar cita", ico: icono.archivo(19) }]
      : []),
    ...(puedeVer("notificaciones", "ver")
      ? [{ id: "notificaciones", texto: "Notificaciones", ico: icono.campana(19) }]
      : []),
    { id: "usuario", texto: "Usuario", ico: icono.usuario(19) },
  ];

  nav.innerHTML = items
    .map((it) => `
      <button class="mi-item ${it.clase || ""}" data-mi="${it.id}" type="button"
              title="${it.texto}" aria-label="${it.texto}">
        <span class="mi-icono">${it.ico}</span>
        <span class="mi-texto">${it.texto}</span>
      </button>`)
    .join("");

  nav.querySelector("[data-mi='nueva']")?.addEventListener("click", () => {
    location.hash = "#/cita/nueva";
  });
  nav.querySelector("[data-mi='archivar']")?.addEventListener("click", () => {
    location.hash = "#/cita/nueva?archivar=1";
  });
  nav.querySelector("[data-mi='notificaciones']")?.addEventListener("click", () => {
    location.hash = "#/notificaciones";
  });
  nav.querySelector("[data-mi='usuario']").onclick = abrirCuenta;

  escucharTeclado();
  // La clase del teclado se recalcula en cada navegación: si el campo enfocado
  // desapareció con la vista anterior, la barra no puede quedar escondida.
  sincronizarTeclado();
  pintarChipUsuario();
  refrescarBadgeNotificaciones();
}

/** Muestra la foto (o el icono) de la cuenta conectada en la cabecera. */
function pintarChipUsuario() {
  const chip = $("#chip-usuario");
  if (!chip) return;
  const nombre = escapeHtml(usuario?.nombre || "");
  chip.innerHTML = usuario?.foto
    ? `<img class="chip-usuario-foto" src="${escapeHtml(usuario.foto)}" alt="" /><span id="usuario-nombre">${nombre}</span>`
    : `${icono.usuario(17)}<span id="usuario-nombre">${nombre}</span>`;
  chip.title = usuario?.nombre ? `${usuario.nombre} · Sesión iniciada` : "Sesión iniciada";
}

function pintarBadge(nav, total) {
  const caja = nav.querySelector("[data-mi='notificaciones'] .mi-icono");
  if (!caja) return;
  let badge = caja.querySelector(".mi-badge");
  if (!total) {
    badge?.remove();
    return;
  }
  if (!badge) {
    badge = document.createElement("span");
    badge.className = "mi-badge";
    caja.appendChild(badge);
  }
  badge.textContent = total > 9 ? "9+" : String(total);
  badge.title = `${total} sin leer`;
  badge.setAttribute("aria-label", `${total} notificaciones sin leer`);
}

/** Consulta el contador de la API y actualiza el badge de la campana. */
export function refrescarBadgeNotificaciones() {
  const nav = $("#menu-inferior");
  if (!nav || !haySesion()) return;
  if (!puedeVer("notificaciones", "ver")) {
    pintarBadge(nav, 0);
    return;
  }
  get("/notificaciones/contador")
    .then((c) => pintarBadge(nav, Number(c.no_leidas) || 0))
    .catch(() => { /* sin conexión: se conserva el badge anterior */ });
}

/** Marca el botón que corresponde a la ruta actual. */
export function marcarMenuInferior(ruta) {
  const nav = $("#menu-inferior");
  if (!nav) return;
  const limpia = (ruta || "").split("?")[0];
  let activo = null;
  if (limpia === "/notificaciones") activo = "notificaciones";
  else if (limpia === "/cita/nueva") {
    activo = location.hash.includes("archivar=1") ? "archivar" : "nueva";
  }
  nav.querySelectorAll("[data-mi]").forEach((b) => {
    const esActivo = b.dataset.mi === activo;
    b.classList.toggle("activo", esActivo);
    if (esActivo) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  });
}

// En móvil, la barra se aparta mientras se escribe para no tapar el teclado.
const enCampo = (el) =>
  !!(el && el.closest && el.closest("input, textarea, select, [contenteditable='true']"));

/** Ajusta la barra al foco real: solo se aparta si hay un campo escribiéndose. */
export function sincronizarTeclado() {
  const nav = $("#menu-inferior");
  if (!nav) return;
  nav.classList.toggle("oculto-teclado", enCampo(document.activeElement));
}

let tecladoEscuchado = false;
function escucharTeclado() {
  if (tecladoEscuchado) return;
  tecladoEscuchado = true;
  document.addEventListener("focusin", () => sincronizarTeclado());
  document.addEventListener("focusout", () => {
    setTimeout(sincronizarTeclado, 80);
  });
}

let cerrarCuentaActual = null;

/** Cierra la hoja de cuenta si está abierta (al cambiar de ruta). */
export function cerrarCuenta() {
  if (cerrarCuentaActual) cerrarCuentaActual();
}

/** Hoja de cuenta: datos de la sesión y cierre de sesión. */
export function abrirCuenta() {
  const zona = $("#modal-zona");
  if (!zona) return;

  const boton = document.querySelector("#menu-inferior [data-mi='usuario']");
  // Mientras la hoja está abierta, Usuario es la única opción señalada.
  const activosPrevios = [...document.querySelectorAll("#menu-inferior [data-mi].activo")];
  activosPrevios.forEach((b) => b.classList.remove("activo"));
  boton?.classList.add("activo");

  const inicial = (usuario?.nombre || "?").charAt(0).toUpperCase();
  const rol = NOMBRE_ROL[usuario?.rol] || usuario?.rol || "";
  const overflowAnterior = document.body.style.overflow;

  zona.innerHTML = `
    <div class="cuenta-fondo">
      <div class="cuenta-hoja" role="dialog" aria-modal="true" aria-label="Cuenta de usuario" tabindex="-1">
        <div class="cuenta-asa"></div>
        <div class="cuenta-cab">
          <div class="cuenta-cab-texto">
            <p class="cuenta-titulo">Mi cuenta</p>
            <p class="cuenta-sub">Foto de perfil y sesión</p>
          </div>
          <button class="cuenta-cerrar" type="button" aria-label="Cerrar" data-cerrar>${icono.equis(18)}</button>
        </div>
        <div class="cuenta-hero">
          <div class="cuenta-avatar-wrap">
            <div class="cuenta-avatar" id="cuenta-avatar">
              ${usuario?.foto
                ? `<img src="${escapeHtml(usuario.foto)}" alt="Foto de perfil" />`
                : escapeHtml(inicial)}
            </div>
            <button class="cuenta-avatar-cam" id="cuenta-avatar-cam" type="button"
                    title="Cambiar foto" aria-label="Cambiar foto de perfil">
              ${icono.camara(14)}
            </button>
          </div>
          <div class="cuenta-datos">
            <p class="cuenta-nombre">${escapeHtml(usuario?.nombre || "Sin sesión")}</p>
            ${usuario?.usuario || usuario?.email ? `<p class="cuenta-email" id="cuenta-email">${usuario?.usuario ? `@${escapeHtml(usuario.usuario)}` : ""}${usuario?.usuario && usuario?.email ? " · " : ""}${usuario?.email ? escapeHtml(usuario.email) : ""}</p>` : ""}
            ${rol ? `<span class="cuenta-rol">${icono.candado(11)}${escapeHtml(rol)}</span>` : ""}
          </div>
        </div>
        <div class="cuenta-seccion">
          <p class="cuenta-seccion-titulo">Foto de perfil</p>
          <div class="cuenta-foto-fila">
            <button class="cuenta-foto-btn" id="cuenta-foto-cambiar" type="button">
              ${icono.camara(15)}<span>Cambiar foto</span>
            </button>
            <button class="cuenta-foto-btn quitar" id="cuenta-foto-quitar" type="button"
                    ${usuario?.foto ? "" : "hidden"}>
              ${icono.papelera(15)}<span>Quitar</span>
            </button>
          </div>
        </div>
        <div class="cuenta-seccion">
          <p class="cuenta-seccion-titulo">Datos de acceso</p>
          <div class="cuenta-foto-fila">
            <button class="cuenta-foto-btn" id="cuenta-email-abrir" type="button"
                    ${esSuperadmin() ? ' disabled title="El correo de la cuenta superadministradora no se puede cambiar"' : ""}>
              ${icono.correo(15)}<span>Cambiar correo</span>
            </button>
            <button class="cuenta-foto-btn" id="cuenta-password-abrir" type="button">
              ${icono.candado(15)}<span>Cambiar contraseña</span>
            </button>
          </div>
          ${esSuperadmin() ? `<p class="cuenta-nota">El correo de la cuenta superadministradora no se puede cambiar.</p>` : ""}
        </div>
        <form class="cuenta-form" id="cuenta-form-email" hidden novalidate>
          <p class="cuenta-form-titulo">Cambiar correo</p>
          <div class="campo">
            <label class="etiqueta" for="cuenta-email-nuevo">Nuevo correo</label>
            <div class="campo-ico">
              ${icono.correo()}
              <input class="input" id="cuenta-email-nuevo" type="email" autocapitalize="none"
                     autocomplete="email" maxlength="254" />
            </div>
          </div>
          <div class="campo">
            <label class="etiqueta" for="cuenta-email-pass">Contraseña actual</label>
            <div class="campo-ico">
              ${icono.candado()}
              <input class="input" id="cuenta-email-pass" type="password"
                     autocomplete="current-password" maxlength="72" />
            </div>
          </div>
          <p class="error-txt oculto" id="cuenta-email-error"></p>
          <div class="fila-btns">
            <button class="btn btn-contorno" type="button" data-cancelar>Cancelar</button>
            <button class="btn btn-dorado" id="cuenta-email-guardar" type="submit">Guardar correo</button>
          </div>
        </form>
        <form class="cuenta-form" id="cuenta-form-password" hidden novalidate>
          <p class="cuenta-form-titulo">Cambiar contraseña</p>
          <div class="campo">
            <label class="etiqueta" for="cuenta-pass-actual">Contraseña actual</label>
            <div class="campo-ico">
              ${icono.candado()}
              <input class="input" id="cuenta-pass-actual" type="password"
                     autocomplete="current-password" maxlength="72" />
            </div>
          </div>
          <div class="campo cuenta-pass">
            <label class="etiqueta" for="cuenta-pass-nueva">Nueva contraseña</label>
            <div class="campo-ico">
              ${icono.candado()}
              <input class="input" id="cuenta-pass-nueva" type="password"
                     autocomplete="new-password" maxlength="72" />
              <button class="btn-ojo" id="cuenta-pass-ojo" type="button"
                      title="Mostrar u ocultar la contraseña">${icono.ojo()}</button>
            </div>
          </div>
          <div class="campo">
            <label class="etiqueta" for="cuenta-pass-repetir">Repetir nueva contraseña</label>
            <div class="campo-ico">
              ${icono.candado()}
              <input class="input" id="cuenta-pass-repetir" type="password"
                     autocomplete="new-password" maxlength="72" />
            </div>
          </div>
          <p class="nota">Mínimo 8 caracteres.</p>
          <p class="error-txt oculto" id="cuenta-pass-error"></p>
          <div class="fila-btns">
            <button class="btn btn-contorno" type="button" data-cancelar>Cancelar</button>
            <button class="btn btn-dorado" id="cuenta-pass-guardar" type="submit">Guardar contraseña</button>
          </div>
        </form>
        <input type="file" id="cuenta-foto-input"
               accept="image/jpeg,image/png,image/webp" hidden />
        <button class="cuenta-salir" id="cuenta-salir" type="button">
          <span class="cuenta-salir-ico">${icono.salida(17)}</span>
          <span class="cuenta-salir-txt">Cerrar sesión</span>
          <span class="cuenta-salir-flecha" aria-hidden="true">›</span>
        </button>
      </div>
    </div>`;

  document.body.style.overflow = "hidden";

  let cerrada = false;
  function cerrar() {
    if (cerrada) return;
    cerrada = true;
    cerrarCuentaActual = null;
    document.removeEventListener("keydown", alTeclear);
    document.body.style.overflow = overflowAnterior;
    zona.innerHTML = "";
    boton?.classList.remove("activo");
    activosPrevios.forEach((b) => b.classList.add("activo"));
  }
  cerrarCuentaActual = cerrar;
  function alTeclear(e) {
    if (e.key !== "Escape") return;
    // Si hay un formulario abierto, Escape lo cierra antes que la hoja entera.
    if (zona.querySelector(".cuenta-form:not([hidden])")) {
      cerrarFormularios();
      return;
    }
    cerrar();
  }

  zona.querySelector(".cuenta-fondo").addEventListener("click", (e) => {
    if (e.target === e.currentTarget) cerrar();
  });
  zona.querySelectorAll("[data-cerrar]").forEach((b) => b.addEventListener("click", cerrar));
  $("#cuenta-salir").onclick = () => {
    cerrar();
    cerrarSesion();
    location.hash = "#/login";
  };

  const $avatar = $("#cuenta-avatar");
  const $quitar = $("#cuenta-foto-quitar");
  const $input = $("#cuenta-foto-input");

  function pintarAvatar() {
    const foto = usuario?.foto;
    $avatar.innerHTML = foto
      ? `<img src="${escapeHtml(foto)}" alt="Foto de perfil" />`
      : escapeHtml((usuario?.nombre || "?").charAt(0).toUpperCase());
    $quitar.hidden = !foto;
    pintarChipUsuario();
  }

  async function subirFoto(archivo) {
    if (archivo.type && !archivo.type.startsWith("image/")) {
      aviso("Elige una imagen JPEG, PNG o WebP.", "error");
      return;
    }
    if (archivo.size > FOTO_MAX_ENTRADA) {
      aviso("La imagen es demasiado grande (máximo 15 MB).", "error");
      return;
    }
    let foto;
    try {
      foto = await reducirFoto(archivo);
    } catch {
      aviso("No se pudo leer la imagen. Prueba con otra.", "error");
      return;
    }
    try {
      const actualizado = await put("/auth/me/foto", { foto });
      actualizarUsuario(actualizado);
      pintarAvatar();
      aviso("Foto de perfil actualizada.", "ok");
    } catch (e) {
      aviso(e.message || "No se pudo guardar la foto.", "error");
    }
  }

  async function quitarFoto() {
    try {
      const actualizado = await del("/auth/me/foto");
      actualizarUsuario(actualizado);
      pintarAvatar();
      aviso("Foto de perfil eliminada.", "ok");
    } catch (e) {
      aviso(e.message || "No se pudo quitar la foto.", "error");
    }
  }

  $input.onchange = () => {
    const archivo = $input.files && $input.files[0];
    $input.value = "";
    if (archivo) subirFoto(archivo);
  };
  $("#cuenta-foto-cambiar").onclick = () => $input.click();
  $("#cuenta-avatar-cam").onclick = () => $input.click();
  $quitar.onclick = quitarFoto;

  // ---- Cambio de correo y contraseña de la cuenta conectada ----
  const $formEmail = $("#cuenta-form-email");
  const $formPass = $("#cuenta-form-password");
  const $ojoPass = $("#cuenta-pass-ojo");

  function mostrarError($error, mensaje) {
    $error.textContent = mensaje;
    $error.classList.remove("oculto");
  }

  function limpiarForm($form) {
    $form.reset();
    $form.querySelector(".error-txt")?.classList.add("oculto");
  }

  function cerrarFormularios() {
    [$formEmail, $formPass].forEach(($form) => {
      $form.hidden = true;
      limpiarForm($form);
    });
    $("#cuenta-pass-nueva").type = "password";
    $ojoPass.innerHTML = icono.ojo();
  }

  function abrirFormulario($form) {
    const $otro = $form === $formEmail ? $formPass : $formEmail;
    $otro.hidden = true;
    limpiarForm($otro);
    $form.hidden = false;
    if ($form === $formEmail) {
      $("#cuenta-email-nuevo").value = usuario?.email || "";
    }
    $form.scrollIntoView({ behavior: "smooth", block: "nearest" });
    $form.querySelector("input")?.focus();
  }

  function pintarDatos() {
    const $email = $("#cuenta-email");
    if (!$email) return;
    const texto = [
      usuario?.usuario ? `@${usuario.usuario}` : "",
      usuario?.email || "",
    ].filter(Boolean).join(" · ");
    $email.textContent = texto;
    $email.hidden = !texto;
  }

  $("#cuenta-email-abrir")?.addEventListener("click", () => abrirFormulario($formEmail));
  $("#cuenta-password-abrir").onclick = () => abrirFormulario($formPass);
  zona.querySelectorAll(".cuenta-form [data-cancelar]").forEach((b) => {
    b.onclick = cerrarFormularios;
  });

  $ojoPass.onclick = () => {
    const campo = $("#cuenta-pass-nueva");
    const ver = campo.type === "password";
    campo.type = ver ? "text" : "password";
    $ojoPass.innerHTML = ver ? icono.ojoTachado() : icono.ojo();
  };

  $formEmail.onsubmit = async (e) => {
    e.preventDefault();
    const $error = $("#cuenta-email-error");
    $error.classList.add("oculto");

    const email = $("#cuenta-email-nuevo").value.trim();
    const password = $("#cuenta-email-pass").value;
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      mostrarError($error, "Escribe un correo válido.");
      return;
    }
    if (!password) {
      mostrarError($error, "Escribe tu contraseña actual.");
      return;
    }

    const boton = $("#cuenta-email-guardar");
    boton.disabled = true;
    try {
      const actualizado = await put("/auth/me/email", { email, password });
      actualizarUsuario(actualizado);
      pintarDatos();
      cerrarFormularios();
      aviso("Correo actualizado.", "ok");
    } catch (err) {
      mostrarError($error, err.message || "No se pudo cambiar el correo.");
    } finally {
      boton.disabled = false;
    }
  };

  $formPass.onsubmit = async (e) => {
    e.preventDefault();
    const $error = $("#cuenta-pass-error");
    $error.classList.add("oculto");

    const actual = $("#cuenta-pass-actual").value;
    const nueva = $("#cuenta-pass-nueva").value;
    const repetir = $("#cuenta-pass-repetir").value;
    if (!actual) {
      mostrarError($error, "Escribe tu contraseña actual.");
      return;
    }
    if (nueva.length < 8) {
      mostrarError($error, "La nueva contraseña debe tener al menos 8 caracteres.");
      return;
    }
    if (nueva !== repetir) {
      mostrarError($error, "Las contraseñas nuevas no coinciden.");
      return;
    }

    const boton = $("#cuenta-pass-guardar");
    boton.disabled = true;
    try {
      const actualizado = await put("/auth/me/password", {
        password_actual: actual,
        password_nueva: nueva,
      });
      actualizarUsuario(actualizado);
      cerrarFormularios();
      aviso("Contraseña actualizada.", "ok");
    } catch (err) {
      mostrarError($error, err.message || "No se pudo cambiar la contraseña.");
    } finally {
      boton.disabled = false;
    }
  };

  document.addEventListener("keydown", alTeclear);
  zona.querySelector(".cuenta-hoja")?.focus();
}

/** Recorta la imagen en cuadrado y la guarda como JPEG pequeño (data URL). */
async function reducirFoto(archivo) {
  const imagen = await cargarImagen(archivo);
  const lienzo = document.createElement("canvas");
  lienzo.width = FOTO_LADO;
  lienzo.height = FOTO_LADO;
  const ctx = lienzo.getContext("2d");
  const escala = Math.max(FOTO_LADO / imagen.width, FOTO_LADO / imagen.height);
  const ancho = imagen.width * escala;
  const alto = imagen.height * escala;
  ctx.drawImage(imagen, (FOTO_LADO - ancho) / 2, (FOTO_LADO - alto) / 2, ancho, alto);
  if (typeof imagen.close === "function") imagen.close();
  return lienzo.toDataURL("image/jpeg", 0.82);
}

function cargarImagen(archivo) {
  const conObjetoUrl = () => new Promise((resolver, rechazar) => {
    const url = URL.createObjectURL(archivo);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolver(img); };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      rechazar(new Error("Imagen ilegible"));
    };
    img.src = url;
  });
  if (typeof createImageBitmap === "function") {
    return createImageBitmap(archivo).catch(conObjetoUrl);
  }
  return conObjetoUrl();
}
