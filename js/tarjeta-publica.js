// Página pública aislada: no comparte configuración ni estado con la SPA privada.

const API_RENDER = "https://salon-api-u08l.onrender.com";
const MENSAJE_ERROR = "No pudimos abrir tu tarjeta. Revisa el enlace o inténtalo más tarde.";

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
// Cubiertas de img/sellos.png (3 columnas x 2 filas).
const CAPAS_SELLO = new Set([
  "confianza", "siempre-bella", "pasion", "inspira", "gracias", "disfruta",
]);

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

  const articulo = nodo("article", `tp-tarjeta tp-${estado}`);
  const cabecera = nodo("div", "tp-tarjeta-cab");
  const titulos = nodo("div", "tp-titulos");
  titulos.append(
    nodo("p", "tp-tarjeta-etiqueta", "TARJETA DE SELLOS"),
    nodo("h2", "tp-tarjeta-nombre", tarjeta.nombre || "Mi tarjeta")
  );
  const nombreClienta = String(clienta.nombre || "").trim();
  const telefonoClienta = String(clienta.telefono || "").trim();
  if (nombreClienta) {
    // Debajo del nombre del servicio: a quién pertenece la tarjeta.
    const ficha = nodo("p", "tp-tarjeta-clienta");
    ficha.append(nodo("span", "tp-clienta-nombre", nombreClienta));
    if (telefonoClienta) {
      ficha.append(nodo("span", "tp-clienta-telefono", telefonoClienta));
    }
    titulos.appendChild(ficha);
  }
  cabecera.append(titulos, nodo("span", "tp-estado", estadoVisible(tarjeta.estado)));

  const progresoTexto = nodo("div", "tp-progreso-texto");
  progresoTexto.append(
    nodo("strong", "", `${sellos}/${meta}`),
    nodo("span", "", sellos === 1 ? "sello conseguido" : "sellos conseguidos")
  );

  const puntos = nodo("div", "tp-puntos");
  puntos.setAttribute("aria-label", `${sellos} de ${meta} sellos`);
  const simbolo = SIMBOLOS_SELLO[tarjeta.icono] || "✓";
  const capa = CAPAS_SELLO.has(tarjeta.capa) ? tarjeta.capa : "";
  for (let indice = 0; indice < meta; indice += 1) {
    const lleno = indice < sellos;
    const clases = `tp-punto${lleno ? " tp-conseguido" : ""}` +
      `${!lleno && capa ? ` tp-capa-${capa}` : ""}`;
    const punto = nodo("span", clases);
    punto.setAttribute("aria-hidden", "true");
    // Los conseguidos llevan siempre el símbolo; la cubierta es para los pendientes.
    if (lleno) punto.textContent = simbolo;
    puntos.appendChild(punto);
  }

  const premio = nodo("div", "tp-premio");
  const premioTextos = nodo("div", "tp-premio-textos");
  premioTextos.append(
    nodo("span", "tp-premio-etiqueta", estado === "canjeada" ? "TU PREMIO CANJEADO" : "TU PREMIO"),
    nodo("strong", "tp-premio-nombre", tarjeta.premio || "Un detalle especial para ti")
  );
  premio.append(nodo("span", "tp-premio-icono", "✦"), premioTextos);

  articulo.append(cabecera, progresoTexto, puntos, premio);
  if (estado === "completa") {
    articulo.appendChild(nodo("p", "tp-mensaje-premio", "¡Lo conseguiste! Muéstranos esta tarjeta en tu próxima cita."));
  }
  return articulo;
}

async function iniciar() {
  const parametros = new URLSearchParams(window.location.search);
  const codigoInicial = (parametros.get("c") || "").trim();
  const api = apiParaEstaVisita(parametros);

  // El código vive solo en variables; la URL limpia evita reenviarlo al navegar.
  window.history.replaceState(null, "", window.location.pathname + window.location.hash);

  const cargando = document.getElementById("tp-cargando");
  const error = document.getElementById("tp-error");
  const contenido = document.getElementById("tp-contenido");
  const entrada = document.getElementById("tp-codigo");
  const boton = document.getElementById("tp-ver");
  entrada.value = codigoInicial;

  const seccionAcceso = document.querySelector(".tp-acceso");
  const registro = document.getElementById("tp-registro");
  const formulario = document.getElementById("tp-form-registro");
  const seleccionTipo = document.getElementById("tp-tipo");
  const botonSolicitar = document.getElementById("tp-solicitar");
  const confirmacion = document.getElementById("tp-registro-ok");
  const botonNueva = document.getElementById("tp-nueva");
  let tiposCargados = false;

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
      seleccionTipo.replaceChildren();
      tipos.forEach((tipo) => {
        const opcion = nodo("option", "", `${tipo.nombre} · ${tipo.meta} sellos`);
        opcion.value = tipo.slug;
        seleccionTipo.appendChild(opcion);
      });
    } catch {
      tiposCargados = false;
      error.textContent = "No pudimos cargar las tarjetas. Inténtalo más tarde.";
      error.hidden = false;
    }
  }

  function mostrarRegistro() {
    registro.hidden = false;
    seccionAcceso.hidden = true;
    contenido.hidden = true;
    botonNueva.hidden = true;
    confirmacion.hidden = true;
    error.hidden = true;
    cargarTipos();
  }

  botonNueva.addEventListener("click", mostrarRegistro);

  formulario.addEventListener("submit", async (evento) => {
    evento.preventDefault();
    if (botonSolicitar.disabled) return;
    const nombre = document.getElementById("tp-nombre").value.trim();
    const telefono = document.getElementById("tp-telefono").value.trim();
    botonSolicitar.disabled = true;
    error.hidden = true;
    try {
      const respuesta = await fetch(`${api}/tarjetas/publico/solicitud`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          nombre,
          telefono,
          tipo: seleccionTipo.value,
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
      confirmacion.textContent = datos.mensaje || "Recibimos tu solicitud.";
      confirmacion.hidden = false;
      seccionAcceso.hidden = false;
      botonNueva.hidden = false;
    } catch (fallo) {
      error.textContent = fallo.message || "No pudimos enviar tu solicitud.";
      error.hidden = false;
    } finally {
      botonSolicitar.disabled = false;
    }
  });

  async function consultar(codigo) {
    if (boton.disabled) return;
    if (!codigo) {
      error.textContent = "Escribe tu código personal.";
      error.hidden = false;
      return;
    }
    boton.disabled = true;
    cargando.hidden = false;
    error.hidden = true;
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
      error.textContent = MENSAJE_ERROR;
      error.hidden = false;
      contenido.hidden = true;
    } finally {
      cargando.hidden = true;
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
