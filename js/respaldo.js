// Panel de control · Respaldo manual de la base de datos.
//
// El archivo se genera en la API y se escribe directamente en la carpeta que
// elija la persona (Chrome/Edge). En el resto de navegadores se descarga a la
// carpeta habitual. Si se marca «Cifrar con contraseña», el JSON se cifra aquí
// mismo antes de guardarlo: la contraseña nunca se envía al servidor.
// No se guarda ninguna copia en el servidor ni se programa ningún respaldo.

import { apiUrl } from "./config.js?v=50";
import { icono } from "./iconos.js?v=67";
import { $, aviso } from "./util.js?v=57";
import { cifrarRespaldo } from "./respaldo-crypto.js?v=1";

function formatearBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  const unidades = ["KB", "MB", "GB"];
  let valor = bytes / 1024;
  let i = 0;
  while (valor >= 1024 && i < unidades.length - 1) {
    valor /= 1024;
    i += 1;
  }
  const numero = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 1 }).format(valor);
  return `${numero} ${unidades[i]}`;
}

function dosDigitos(n) {
  return String(n).padStart(2, "0");
}

function marcaLocal(fecha) {
  return `${fecha.getFullYear()}-${dosDigitos(fecha.getMonth() + 1)}-${dosDigitos(fecha.getDate())}_${dosDigitos(fecha.getHours())}${dosDigitos(fecha.getMinutes())}`;
}

function detalleDeError(cuerpo) {
  const detalle = cuerpo?.detail;
  if (typeof detalle === "string") return detalle;
  if (Array.isArray(detalle)) {
    return detalle.map((e) => (typeof e === "string" ? e : e?.msg || "")).filter(Boolean).join(" · ");
  }
  return "";
}

async function mensajeDeRespuesta(resp) {
  if (resp.status === 401) return "Sesión expirada. Vuelve a entrar para crear el respaldo.";
  let mensaje = "";
  try {
    mensaje = detalleDeError(await resp.json());
  } catch { /* cuerpo no JSON */ }
  return mensaje || `No se pudo preparar el respaldo (error ${resp.status}).`;
}

async function pedirRespaldo() {
  const token = localStorage.getItem("salon_token");
  const cabeceras = token ? { Authorization: `Bearer ${token}` } : {};
  let resp;
  try {
    resp = await fetch(apiUrl() + "/panel/respaldo", { headers: cabeceras, cache: "no-store" });
  } catch {
    throw new Error("No se pudo conectar con el servidor. Revisa tu conexión.");
  }
  if (!resp.ok) throw new Error(await mensajeDeRespuesta(resp));
  return resp;
}

function descargarDirecto(blob, nombre) {
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement("a");
  enlace.href = url;
  enlace.download = nombre;
  enlace.rel = "noopener";
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Escribe la respuesta por partes en el archivo elegido; si falla, lo descarta. */
async function guardarFlujo(handle, resp, alProgreso) {
  const writable = await handle.createWritable();
  const reader = resp.body?.getReader();
  if (!reader) {
    const blob = await resp.blob();
    await writable.write(blob);
    await writable.close();
    return blob.size;
  }
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      await writable.write(value);
      total += value.byteLength;
      alProgreso(total);
    }
    await writable.close();
    return total;
  } catch (error) {
    try { await reader.cancel(); } catch { /* ya cerrado */ }
    try { await writable.abort(); } catch { /* sin cambios */ }
    throw error;
  }
}

async function guardarBytes(handle, bytes) {
  const writable = await handle.createWritable();
  try {
    await writable.write(bytes);
    await writable.close();
  } catch (error) {
    try { await writable.abort(); } catch { /* sin cambios */ }
    throw error;
  }
}

export function montarRespaldo(raiz) {
  if (!raiz) return;

  raiz.innerHTML = `
    <form id="respaldo-form" class="respaldo-form" novalidate>
      <label class="switch-fila respaldo-cifrar" for="respaldo-cifrar">
        <input type="checkbox" id="respaldo-cifrar" />
        <span class="switch-texto">
          <span class="switch-titulo">${icono.candado(15)} Cifrar con contraseña</span>
          <span class="switch-sub">El archivo solo se podrá restaurar con esa contraseña.</span>
        </span>
      </label>
      <div class="respaldo-clave oculto" id="respaldo-clave-campos">
        <div class="campo">
          <label class="etiqueta" for="respaldo-clave">Contraseña</label>
          <input class="input" id="respaldo-clave" type="password" autocomplete="new-password"
            minlength="8" placeholder="Mínimo 8 caracteres" />
        </div>
        <div class="campo">
          <label class="etiqueta" for="respaldo-clave2">Confirmar contraseña</label>
          <input class="input" id="respaldo-clave2" type="password" autocomplete="new-password"
            minlength="8" placeholder="Repite la contraseña" />
        </div>
        <p class="nota respaldo-nota-clave">${icono.candado(13)} Si pierdes la contraseña, el respaldo no se podrá recuperar. No se guarda en el servidor.</p>
      </div>
      <p class="error-txt respaldo-error" id="respaldo-error" role="alert"></p>
      <div class="respaldo-acciones">
        <button class="btn btn-dorado respaldo-btn" id="respaldo-btn" type="submit">
          ${icono.archivo(16)} <span class="respaldo-btn-texto">Crear respaldo</span>
        </button>
        <span class="respaldo-estado" id="respaldo-estado" role="status" aria-live="polite"></span>
      </div>
    </form>
    <p class="respaldo-aviso">${icono.escudo(15)}
      <span>El respaldo contiene datos personales y credenciales del salón. No se guarda en el servidor: consérvalo en un lugar privado.</span>
    </p>`;

  const $form = $("#respaldo-form", raiz);
  const $cifrar = $("#respaldo-cifrar", raiz);
  const $camposClave = $("#respaldo-clave-campos", raiz);
  const $clave = $("#respaldo-clave", raiz);
  const $clave2 = $("#respaldo-clave2", raiz);
  const $error = $("#respaldo-error", raiz);
  const $btn = $("#respaldo-btn", raiz);
  const $btnTexto = $(".respaldo-btn-texto", $btn);
  const $estado = $("#respaldo-estado", raiz);
  let ocupado = false;

  function mostrarError(mensaje = "") {
    $error.textContent = mensaje;
  }

  function setEstado(texto = "", tipo = "") {
    $estado.textContent = texto;
    $estado.classList.toggle("ok", tipo === "ok");
    $estado.classList.toggle("error", tipo === "error");
  }

  function actualizarCampos() {
    const cifrar = $cifrar.checked;
    $camposClave.classList.toggle("oculto", !cifrar);
    $clave.required = cifrar;
    $clave2.required = cifrar;
    if (!cifrar) {
      $clave.value = "";
      $clave2.value = "";
    }
    mostrarError();
  }

  function ocupar(activo) {
    ocupado = activo;
    $btn.disabled = activo;
    $cifrar.disabled = activo;
    $clave.disabled = activo;
    $clave2.disabled = activo;
    $form.classList.toggle("ocupado", activo);
    $btnTexto.textContent = activo ? "Creando respaldo…" : "Crear respaldo";
  }

  $cifrar.addEventListener("change", actualizarCampos);
  actualizarCampos();

  $form.addEventListener("submit", async (evento) => {
    evento.preventDefault();
    if (ocupado) return;
    mostrarError();

    const cifrar = $cifrar.checked;
    let password = "";
    if (cifrar) {
      password = $clave.value;
      if (password.length < 8) {
        mostrarError("La contraseña debe tener al menos 8 caracteres.");
        $clave.focus();
        return;
      }
      if (password !== $clave2.value) {
        mostrarError("Las contraseñas no coinciden.");
        $clave2.focus();
        return;
      }
    }

    const marca = marcaLocal(new Date());
    const nombreJson = `respaldo_salon_${marca}.json`;
    const nombre = cifrar ? `respaldo_salon_${marca}.respaldo` : nombreJson;

    ocupar(true);
    let handle = null;
    if (typeof window.showSaveFilePicker === "function") {
      setEstado(cifrar ? "Elige dónde guardar el respaldo cifrado…" : "Elige dónde guardar el respaldo…");
      try {
        const tipos = cifrar
          ? [{ description: "Respaldo cifrado del salón", accept: { "application/octet-stream": [".respaldo"] } }]
          : [{ description: "Respaldo JSON del salón", accept: { "application/json": [".json"] } }];
        handle = await window.showSaveFilePicker({ suggestedName: nombre, types: tipos });
      } catch (error) {
        if (error?.name === "AbortError") {
          setEstado("Respaldo cancelado.");
          ocupar(false);
          return;
        }
        // Si el selector no está disponible, se usa la descarga habitual.
        handle = null;
      }
    }

    try {
      setEstado("Preparando respaldo en el servidor…");
      const resp = await pedirRespaldo();
      let bytes = 0;

      if (!cifrar) {
        if (handle) {
          bytes = await guardarFlujo(handle, resp, (n) => {
            setEstado(`Guardando en la carpeta elegida… ${formatearBytes(n)}`);
          });
        } else {
          setEstado("Descargando respaldo…");
          const blob = await resp.blob();
          bytes = blob.size;
          descargarDirecto(blob, nombre);
        }
      } else {
        setEstado("Recibiendo datos para cifrar…");
        const texto = await resp.text();
        setEstado("Cifrando el respaldo…");
        const cifrado = await cifrarRespaldo(texto, password, nombreJson);
        bytes = cifrado.byteLength;
        if (handle) {
          setEstado("Guardando en la carpeta elegida…");
          await guardarBytes(handle, cifrado);
        } else {
          setEstado("Descargando respaldo cifrado…");
          descargarDirecto(new Blob([cifrado], { type: "application/octet-stream" }), nombre);
        }
      }

      const lugar = handle ? "en la ubicación elegida" : "en la carpeta de descargas";
      setEstado(`Respaldo guardado ${lugar}: ${nombre} (${formatearBytes(bytes)}).`, "ok");
      aviso("Respaldo guardado correctamente.", "ok");
      $clave.value = "";
      $clave2.value = "";
    } catch (error) {
      let mensaje = error?.message || "No se pudo crear el respaldo.";
      if (error?.name === "NotAllowedError" || error?.name === "SecurityError") {
        mensaje = "No se pudo escribir el archivo. Revisa los permisos de la carpeta.";
      } else if (error?.name === "QuotaExceededError") {
        mensaje = "No hay espacio suficiente en el destino para guardar el respaldo.";
      }
      mostrarError(mensaje);
      setEstado("No se guardó ningún archivo.", "error");
    } finally {
      ocupar(false);
    }
  });
}
