// Piezas visuales de la tarjeta de sellos para el panel (misma estética que la
// tarjeta pública). La página pública lleva su propia copia para seguir aislada.

export const CAPAS_SELLO = new Set([
  "confianza", "siempre-bella", "pasion", "inspira", "gracias", "disfruta",
]);

/** Medallones del servicio (img/ico-<nombre>.webp) según slug o nombre del tipo. */
export function iconosServicio(tarjeta) {
  const texto = `${tarjeta.slug || ""} ${tarjeta.tipo || ""} ${tarjeta.nombre || ""}`
    .toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const spa = texto.includes("spa");
  if (texto.includes("ceja") || texto.includes("pesta")) return ["cejas", "pestanas"];
  if (texto.includes("full") && !texto.includes("pedicura")) return ["full-service"];
  if (texto.includes("pedicura")) return [spa || texto.includes("full") ? "pedicura-spa" : "pedicura"];
  if (texto.includes("manicura")) return [spa ? "manicura-spa" : "manicura"];
  return ["full-service"];
}

/** HTML de la capa decorativa (hojas, destellos, marca de agua). */
export function htmlDecoracion(iconos) {
  return `
    <div class="tj-deco" aria-hidden="true">
      <span class="tj-hoja tj-hoja-sup-der"></span>
      <span class="tj-hoja tj-hoja-inf-izq"></span>
      <span class="tj-hoja tj-hoja-sup-izq"></span>
      <span class="tj-hoja tj-hoja-inf-der"></span>
      <span class="tj-flor tj-flor-1"></span><span class="tj-flor tj-flor-2"></span>
      <span class="tj-flor tj-flor-3"></span><span class="tj-flor tj-flor-4"></span>
      <span class="tj-perlas tj-perlas-sup"></span><span class="tj-perlas tj-perlas-inf"></span>
      <span class="tj-mariposa"></span>
      <span class="tj-corazon tj-corazon-1"></span><span class="tj-corazon tj-corazon-2"></span>
      <span class="tj-corazon tj-corazon-3"></span><span class="tj-corazon tj-corazon-4"></span>
      <span class="tj-chispa tj-chispa-1"></span><span class="tj-chispa tj-chispa-2"></span>
      <span class="tj-chispa tj-chispa-3"></span><span class="tj-chispa tj-chispa-4"></span>
      <span class="tj-chispa tj-chispa-5"></span>
      <img class="tj-marca-agua" src="img/ico-${iconos[0]}.webp" alt="" />
    </div>`;
}

export function htmlMedallones(iconos) {
  return `<div class="tj-medallones${iconos.length > 1 ? " tj-doble" : ""}">${
    iconos.map((n) => `<img class="tj-medallon" src="img/ico-${n}.webp" alt="" />`).join("")
  }</div>`;
}

export function htmlConfeti() {
  return `<div class="tj-confeti" aria-hidden="true">${'<span class="tj-petalo"></span>'.repeat(8)}</div>`;
}
