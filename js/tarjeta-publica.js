// Página pública aislada: no comparte configuración ni estado con la SPA privada.

const API_RENDER = "https://salon-api-u08l.onrender.com";
const ERROR_TARJETA = {
  titulo: "No pudimos abrir tu tarjeta",
  mensaje: "Revisa el enlace o inténtalo más tarde.",
};

function apiParaEstaVisita(parametros) {
  const desarrollo = parametros.get("api");
  if (!desarrollo) return API_RENDER;
  try {
    const url = new URL(desarrollo);
    const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
    if (url.protocol === "http:" && local) return url.origin;
  } catch {
    // Una API alternativa no válida se ignora: nunca se contacta a un tercero.
  }
  return API_RENDER;
}

function nodo(etiqueta, clase = "", texto = "") {
  const elemento = document.createElement(etiqueta);
  if (clase) elemento.className = clase;
  if (texto !== "") elemento.textContent = String(texto);
  return elemento;
}

const SIMBOLOS_SELLO = { check: "✓", estrella: "★", corazon: "♥" };
// Cubiertas de img/sellos.webp (3 columnas x 2 filas).
const CAPAS_SELLO = new Set([
  "confianza", "siempre-bella", "pasion", "inspira", "gracias", "disfruta",
]);

// Medallones del servicio (img/ico-<nombre>.webp). Se elige por slug o por nombre.
function iconosServicio(tarjeta) {
  const texto = `${tarjeta.slug || ""} ${tarjeta.tipo || ""} ${tarjeta.nombre || ""}`
    .toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const spa = texto.includes("spa");
  if (texto.includes("ceja") || texto.includes("pesta")) return ["cejas", "pestanas"];
  if (texto.includes("full") && !texto.includes("pedicura")) return ["full-service"];
  if (texto.includes("pedicura")) return [spa || texto.includes("full") ? "pedicura-spa" : "pedicura"];
  if (texto.includes("manicura")) return [spa ? "manicura-spa" : "manicura"];
  return ["full-service"];
}

// Capa decorativa: hojas en los bordes, destellos SVG animados y marca de agua.
function crearDecoracion(iconos) {
  const capa = nodo("div", "tj-deco");
  capa.setAttribute("aria-hidden", "true");
  ["sup-der", "inf-izq", "sup-izq", "inf-der"].forEach((lugar) => {
    capa.appendChild(nodo("span", `tj-hoja tj-hoja-${lugar}`));
  });
  for (let i = 1; i <= 4; i += 1) capa.appendChild(nodo("span", `tj-flor tj-flor-${i}`));
  capa.append(nodo("span", "tj-perlas tj-perlas-sup"), nodo("span", "tj-perlas tj-perlas-inf"));
  for (let i = 1; i <= 5; i += 1) capa.appendChild(nodo("span", `tj-chispa tj-chispa-${i}`));
  capa.appendChild(nodo("span", "tj-mariposa"));
  for (let i = 1; i <= 4; i += 1) capa.appendChild(nodo("span", `tj-corazon tj-corazon-${i}`));
  const marca = nodo("img", "tj-marca-agua");
  marca.src = `img/ico-${iconos[0]}.webp`;
  marca.alt = "";
  capa.appendChild(marca);
  return capa;
}

function crearConfeti() {
  const lluvia = nodo("div", "tj-confeti");
  lluvia.setAttribute("aria-hidden", "true");
  for (let i = 0; i < 8; i += 1) lluvia.appendChild(nodo("span", "tj-petalo"));
  return lluvia;
}

function estadoVisible(estado) {
  if (estado === "activa") return "En progreso";
  if (estado === "completa") return "Premio listo";
  if (estado === "canjeada") return "Premio canjeado";
  return "Tarjeta de sellos";
}

function crearTarjeta(tarjeta, clienta = {}) {
  const meta = Math.max(0, Number(tarjeta.meta) || 0);
  const sellos = Math.max(0, Number(tarjeta.sellos) || 0);
  const estado = ["activa", "completa", "canjeada"].includes(tarjeta.estado)
    ? tarjeta.estado
    : "activa";
  const iconos = iconosServicio(tarjeta);

  const articulo = nodo("article", `tj tj-${estado}`);
  articulo.appendChild(crearDecoracion(iconos));
  if (estado === "completa") articulo.appendChild(crearConfeti());

  const cabecera = nodo("div", "tj-cab");
  const titulos = nodo("div", "tj-titulos");
  titulos.append(
    nodo("p", "tj-etq", "TARJETA DE SELLOS"),
    nodo("h2", "tj-nombre", tarjeta.nombre || "Mi tarjeta")
  );
  const nombreClienta = String(clienta.nombre || "").trim();
  const telefonoClienta = String(clienta.telefono || "").trim();
  if (nombreClienta) {
    // Debajo del nombre del servicio: a quién pertenece la tarjeta.
    const ficha = nodo("p", "tj-clienta");
    ficha.append(nodo("span", "tj-clienta-nombre", nombreClienta));
    if (telefonoClienta) ficha.append(nodo("span", "tj-clienta-telefono", telefonoClienta));
    titulos.appendChild(ficha);
  }
  titulos.appendChild(nodo("span", "tj-estado", estadoVisible(tarjeta.estado)));
  titulos.lastChild.style.marginTop = "10px";

  const medallones = nodo("div", `tj-medallones${iconos.length > 1 ? " tj-doble" : ""}`);
  iconos.forEach((nombre) => {
    const medallon = nodo("img", "tj-medallon");
    medallon.src = `img/ico-${nombre}.webp`;
    medallon.alt = "";
    medallones.appendChild(medallon);
  });
  cabecera.append(titulos, medallones);

  const progreso = nodo("div", "tj-progreso");
  progreso.append(
    nodo("strong", "", `${sellos}/${meta}`),
    nodo("span", "", sellos === 1 ? "sello conseguido" : "sellos conseguidos")
  );
  const barra = nodo("div", "tj-barra");
  barra.setAttribute("aria-hidden", "true");
  const relleno = nodo("i");
  relleno.style.setProperty("--pct", `${meta ? Math.min(100, Math.round((sellos / meta) * 100)) : 0}%`);
  barra.appendChild(relleno);

  const puntos = nodo("div", "tj-sellos");
  puntos.setAttribute("aria-label", `${sellos} de ${meta} sellos`);
  const simbolo = SIMBOLOS_SELLO[tarjeta.icono] || "✓";
  const capa = CAPAS_SELLO.has(tarjeta.capa) ? tarjeta.capa : "";
  for (let indice = 0; indice < meta; indice += 1) {
    const lleno = indice < sellos;
    const ultimo = lleno && indice === sellos - 1 && estado === "activa";
    const clases = `tj-sello${lleno ? " tj-lleno" : ""}${ultimo ? " tj-ultimo" : ""}` +
      `${!lleno && capa ? ` tj-capa-${capa}` : ""}`;
    const punto = nodo("span", clases);
    punto.style.setProperty("--i", String(indice));
    punto.setAttribute("aria-hidden", "true");
    // Los conseguidos llevan siempre el símbolo; la cubierta es para los pendientes.
    if (lleno) punto.textContent = simbolo;
    puntos.appendChild(punto);
  }
  // Sello de regalo tras el último sello: decorativo; se ilumina cuando el premio
  // está listo y se marca en verde cuando ya se canjeó.
  const regalo = nodo("span", `tj-sello tj-sello-regalo${
    estado === "completa" ? " tj-regalo-listo" : estado === "canjeada" ? " tj-regalo-hecho" : ""}`);
  regalo.setAttribute("aria-hidden", "true");
  puntos.appendChild(regalo);

  const premio = nodo("div", "tj-premio");
  const premioTextos = nodo("div", "tj-premio-textos");
  premioTextos.append(
    nodo("span", "tj-premio-etiqueta", estado === "canjeada" ? "TU PREMIO CANJEADO" : "TU PREMIO"),
    nodo("strong", "tj-premio-nombre", tarjeta.premio || "Un detalle especial para ti")
  );
  const iconoPremio = nodo("span", "tj-premio-icono");
  iconoPremio.setAttribute("aria-hidden", "true");
  premio.append(iconoPremio, premioTextos);

  articulo.append(cabecera, progreso, barra, puntos, premio);
  if (estado === "completa") {
    articulo.appendChild(nodo("p", "tj-mensaje-premio", "¡Lo conseguiste! Muéstranos esta tarjeta en tu próxima cita."));
  }
  return articulo;
}

async function iniciar() {
  const parametros = new URLSearchParams(window.location.search);
  const codigoInicial = (parametros.get("c") || "").trim();
  const api = apiParaEstaVisita(parametros);

  // El código vive solo en variables; la URL limpia evita reenviarlo al navegar.
  window.history.replaceState(null, "", window.location.pathname + window.location.hash);

  const contenido = document.getElementById("tp-contenido");
  const entrada = document.getElementById("tp-codigo");
  const boton = document.getElementById("tp-ver");
  entrada.value = codigoInicial;

  const seccionAcceso = document.querySelector(".tp-acceso");
  const registro = document.getElementById("tp-registro");
  const formulario = document.getElementById("tp-form-registro");
  const contenedorTipos = document.getElementById("tp-tipos");
  const esperaTipos = document.getElementById("tp-tipos-espera");
  const medallonesRegistro = document.getElementById("tp-registro-medallones");
  const premioRegistro = document.getElementById("tp-registro-premio");
  const botonSolicitar = document.getElementById("tp-solicitar");
  const botonNueva = document.getElementById("tp-nueva");
  const toasts = document.getElementById("tp-toasts");
  let tiposCargados = false;
  let catalogo = [];
  let toastCarga = null;
  let temporizadorCarga = 0;

  // Iconos estáticos de los avisos; nunca se inyecta contenido de la API.
  const ICONOS_TOAST = {
    error: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9" /><path d="M12 7.6v5.3" /><path d="M12 16.4h.01" /></svg>',
    info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9" /><path d="M12 11v5.3" /><path d="M12 7.6h.01" /></svg>',
    ok: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9" /><path d="m8.2 12.3 2.7 2.7 5-5.5" /></svg>',
  };

  // El fondo atenuado solo aparece mientras haya un aviso en pantalla.
  function actualizarFondoToasts() {
    toasts.classList.toggle("tp-toasts-visible", toasts.children.length > 0);
  }

  function cerrarToast(toast, inmediato = false) {
    if (!toast || !toast.isConnected) return;
    clearTimeout(toast.temporizador);
    toast.temporizador = 0;
    if (inmediato) {
      toast.remove();
      actualizarFondoToasts();
      return;
    }
    toast.classList.add("tp-toast-saliendo");
    toast.addEventListener("animationend", () => {
      toast.remove();
      actualizarFondoToasts();
    }, { once: true });
    // Respaldo por si el navegador no anima (movimiento reducido).
    setTimeout(() => {
      toast.remove();
      actualizarFondoToasts();
    }, 260);
  }

  // Los avisos aparecen centrados en la pantalla, sobre un fondo atenuado.
  function mostrarToast(tipo, titulo, mensaje, duracion = 6500) {
    const toast = nodo("div", `tp-toast tp-toast-${tipo}`);
    toast.setAttribute("role", tipo === "error" ? "alert" : "status");
    const icono = nodo("span", "tp-toast-icono");
    icono.setAttribute("aria-hidden", "true");
    if (tipo === "cargando") {
      icono.appendChild(nodo("span", "tp-toast-spinner"));
    } else {
      icono.innerHTML = ICONOS_TOAST[tipo] || ICONOS_TOAST.info;
    }
    const textos = nodo("div", "tp-toast-textos");
    textos.append(
      nodo("strong", "tp-toast-titulo", titulo),
      nodo("p", "tp-toast-mensaje", mensaje)
    );
    toast.append(icono, textos);
    if (tipo !== "cargando") {
      const cerrar = nodo("button", "tp-toast-cerrar", "×");
      cerrar.type = "button";
      cerrar.setAttribute("aria-label", "Cerrar aviso");
      cerrar.addEventListener("click", () => cerrarToast(toast));
      toast.appendChild(cerrar);
    }
    if (duracion > 0) {
      const barra = nodo("span", "tp-toast-progreso");
      barra.setAttribute("aria-hidden", "true");
      barra.style.setProperty("--duracion", `${duracion}ms`);
      toast.appendChild(barra);
      toast.temporizador = setTimeout(() => cerrarToast(toast), duracion);
    }
    toasts.appendChild(toast);
    // Centrado: se muestra un solo aviso a la vez para no tapar la tarjeta.
    [...toasts.children].forEach((otro) => {
      if (otro !== toast) cerrarToast(otro, true);
    });
    actualizarFondoToasts();
    return toast;
  }

  function mostrarCarga(titulo, mensaje) {
    clearTimeout(temporizadorCarga);
    if (toastCarga) {
      cerrarToast(toastCarga);
      toastCarga = null;
    }
    // Un pequeño retraso evita el parpadeo cuando la respuesta es inmediata.
    temporizadorCarga = setTimeout(() => {
      toastCarga = mostrarToast("cargando", titulo, mensaje, 0);
    }, 250);
  }

  function ocultarCarga() {
    clearTimeout(temporizadorCarga);
    temporizadorCarga = 0;
    if (toastCarga) {
      cerrarToast(toastCarga);
      toastCarga = null;
    }
  }

  function tipoElegido() {
    const marcado = contenedorTipos.querySelector('input[name="tipo"]:checked');
    return marcado ? marcado.value : "";
  }

  // La solicitud se muestra como una tarjeta: medallón del servicio y su premio.
  function pintarSolicitud() {
    const tipo = catalogo.find((t) => t.slug === tipoElegido()) || catalogo[0] || null;
    const iconos = tipo ? iconosServicio(tipo) : ["full-service"];
    medallonesRegistro.replaceChildren();
    iconos.forEach((nombre) => {
      const medallon = nodo("img", "tj-medallon");
      medallon.src = `img/ico-${nombre}.webp`;
      medallon.alt = "";
      medallonesRegistro.appendChild(medallon);
    });
    medallonesRegistro.classList.toggle("tj-doble", iconos.length > 1);
    premioRegistro.textContent = (tipo && tipo.premio) || "Un detalle especial para ti";
  }
  contenedorTipos.addEventListener("change", pintarSolicitud);

  async function cargarTipos() {
    if (tiposCargados) return;
    tiposCargados = true;
    try {
      const respuesta = await fetch(`${api}/tarjetas/publico/tipos`, {
        headers: { Accept: "application/json" },
        cache: "no-store",
        credentials: "omit",
        referrerPolicy: "no-referrer",
      });
      if (!respuesta.ok) throw new Error("tipos");
      const lista = await respuesta.json();
      const tipos = Array.isArray(lista) ? lista : [];
      if (!tipos.length) throw new Error("tipos");
      catalogo = tipos;
      contenedorTipos.replaceChildren();
      tipos.forEach((tipo, indice) => {
        // Cada opción es una tarjeta pequeña con el medallón del servicio.
        const etiqueta = nodo("label", "tp-tipo");
        const radio = document.createElement("input");
        radio.type = "radio";
        radio.name = "tipo";
        radio.value = tipo.slug;
        radio.required = true;
        radio.checked = indice === 0;
        const caja = nodo("span", "tp-tipo-caja");
        const medallones = nodo("span", "tp-tipo-medallones");
        iconosServicio(tipo).forEach((nombre) => {
          const medallon = nodo("img");
          medallon.src = `img/ico-${nombre}.webp`;
          medallon.alt = "";
          medallones.appendChild(medallon);
        });
        const textos = nodo("span", "tp-tipo-textos");
        textos.append(
          nodo("strong", "", tipo.nombre),
          nodo("span", "", `${tipo.meta} sellos`)
        );
        caja.append(medallones, textos);
        etiqueta.append(radio, caja);
        contenedorTipos.appendChild(etiqueta);
      });
      esperaTipos.hidden = true;
      pintarSolicitud();
    } catch {
      tiposCargados = false;
      esperaTipos.hidden = true;
      mostrarToast("error", "No pudimos cargar las tarjetas", "Revisa tu conexión e inténtalo de nuevo en unos minutos.");
    }
  }

  function mostrarRegistro() {
    registro.hidden = false;
    seccionAcceso.hidden = true;
    contenido.hidden = true;
    botonNueva.hidden = true;
    ocultarCarga();
    cargarTipos();
  }

  botonNueva.addEventListener("click", mostrarRegistro);

  formulario.addEventListener("submit", async (evento) => {
    evento.preventDefault();
    if (botonSolicitar.disabled) return;
    const nombre = document.getElementById("tp-nombre").value.trim();
    const telefono = document.getElementById("tp-telefono").value.trim();
    if (nombre.length < 2) {
      mostrarToast(
        "info",
        "Falta tu nombre",
        "Escribe tu nombre para que sepamos a quién pertenece la tarjeta."
      );
      document.getElementById("tp-nombre").focus();
      return;
    }
    if (telefono.replace(/\D/g, "").length < 4) {
      mostrarToast(
        "info",
        "Revisa tu teléfono",
        "Escribe un número de WhatsApp válido, por ejemplo +53 5551 2345."
      );
      document.getElementById("tp-telefono").focus();
      return;
    }
    if (!tipoElegido()) {
      mostrarToast(
        "info",
        "Elige tu tarjeta",
        "Selecciona el tipo de tarjeta que quieres solicitar."
      );
      return;
    }
    botonSolicitar.disabled = true;
    mostrarCarga("Enviando tu solicitud…", "Esto toma solo un momento.");
    try {
      const respuesta = await fetch(`${api}/tarjetas/publico/solicitud`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          nombre,
          telefono,
          tipo: tipoElegido(),
          empresa: document.getElementById("tp-empresa").value,
        }),
        cache: "no-store",
        credentials: "omit",
        referrerPolicy: "no-referrer",
      });
      const datos = await respuesta.json().catch(() => ({}));
      if (!respuesta.ok) {
        const detalle = typeof datos.detail === "string" ? datos.detail : "";
        throw new Error(detalle || "No pudimos enviar tu solicitud. Inténtalo más tarde.");
      }
      registro.hidden = true;
      mostrarToast(
        "ok",
        "¡Todo listo!",
        datos.mensaje || "Te avisaremos por WhatsApp cuando tu tarjeta esté lista.",
        6000
      );
      seccionAcceso.hidden = false;
      botonNueva.hidden = false;
    } catch (fallo) {
      mostrarToast(
        "error",
        "No pudimos enviar tu solicitud",
        fallo.message || "Inténtalo de nuevo en unos minutos."
      );
    } finally {
      ocultarCarga();
      botonSolicitar.disabled = false;
    }
  });

  async function consultar(codigo) {
    if (boton.disabled) return;
    if (!codigo) {
      mostrarToast(
        "info",
        "Falta tu código personal",
        "Escribe el código que te entregamos para ver tus tarjetas."
      );
      return;
    }
    boton.disabled = true;
    mostrarCarga("Abriendo tu tarjeta…", "Esto toma solo un momento.");
    try {
      const respuesta = await fetch(`${api}/tarjetas/publico/${encodeURIComponent(codigo)}`, {
        method: "GET",
        headers: { Accept: "application/json" },
        cache: "no-store",
        credentials: "omit",
        referrerPolicy: "no-referrer",
      });
      if (!respuesta.ok) throw new Error("respuesta");
      const datos = await respuesta.json();
      const tarjetas = Array.isArray(datos.tarjetas) ? datos.tarjetas : [];
      const primerNombre = String(datos.nombre || "Clienta").trim().split(/\s+/)[0] || "Clienta";
      const clienta = {
        nombre: datos.cliente_nombre || "",
        telefono: datos.cliente_telefono || "",
      };

      document.getElementById("tp-saludo").textContent = `Hola, ${primerNombre}`;
      const lista = document.getElementById("tp-lista");
      lista.replaceChildren();
      tarjetas.forEach((tarjeta) => lista.appendChild(crearTarjeta(tarjeta, clienta)));
      document.getElementById("tp-vacio").hidden = tarjetas.length > 0;
      registro.hidden = true;
      contenido.hidden = false;
    } catch {
      mostrarToast("error", ERROR_TARJETA.titulo, ERROR_TARJETA.mensaje);
      contenido.hidden = true;
    } finally {
      ocultarCarga();
      boton.disabled = false;
    }
  }

  boton.addEventListener("click", () => consultar(entrada.value.trim()));
  entrada.addEventListener("keydown", (evento) => {
    if (evento.key === "Enter") consultar(entrada.value.trim());
  });
  if (parametros.get("nueva") === "1") mostrarRegistro();
  if (codigoInicial) await consultar(codigoInicial);
}

iniciar();
