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

function estadoVisible(estado) {
  if (estado === "activa") return "En progreso";
  if (estado === "completa") return "Premio listo";
  if (estado === "canjeada") return "Premio canjeado";
  return "Tarjeta de sellos";
}

function crearTarjeta(tarjeta) {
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
  cabecera.append(titulos, nodo("span", "tp-estado", estadoVisible(tarjeta.estado)));

  const progresoTexto = nodo("div", "tp-progreso-texto");
  progresoTexto.append(
    nodo("strong", "", `${sellos}/${meta}`),
    nodo("span", "", sellos === 1 ? "sello conseguido" : "sellos conseguidos")
  );

  const puntos = nodo("div", "tp-puntos");
  puntos.setAttribute("aria-label", `${sellos} de ${meta} sellos`);
  for (let indice = 0; indice < meta; indice += 1) {
    const punto = nodo("span", `tp-punto${indice < sellos ? " tp-conseguido" : ""}`);
    punto.setAttribute("aria-hidden", "true");
    if (indice < sellos) punto.textContent = "✓";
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

      document.getElementById("tp-saludo").textContent = `Hola, ${primerNombre}`;
      const lista = document.getElementById("tp-lista");
      lista.replaceChildren();
      tarjetas.forEach((tarjeta) => lista.appendChild(crearTarjeta(tarjeta)));
      document.getElementById("tp-vacio").hidden = tarjetas.length > 0;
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
  if (codigoInicial) await consultar(codigoInicial);
}

iniciar();
