// Mapping de servicios de extensiones de pestañas (1D..8D, cualquier subtipo).
// Solo aplica a servicios principales de categoría Pestañas cuyo nombre sea
// "Extensiones..."; nunca a Manicura, Cejas ni adicionales como el retiro.

export const MAPPINGS = ["8-11", "8-12", "8-13", "8-14"];
export const MAPPING_DEFECTO = "8-11";

function clave(texto) {
  return String(texto || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

/** True solo para servicios principales de extensiones de pestañas. */
export function usaMapping(servicio) {
  if (!servicio || servicio.es_adicional) return false;
  const categoria = clave(servicio.categoria);
  return (
    (categoria === "pestana" || categoria === "pestanas") &&
    clave(servicio.nombre).startsWith("extension")
  );
}

/** Valor válido para el servicio; en extensiones sin valor usa 8-11. */
export function normalizarMapping(servicio, valor) {
  if (!usaMapping(servicio)) return null;
  return MAPPINGS.includes(valor) ? valor : MAPPING_DEFECTO;
}

/** Texto visible del mapping, por ejemplo "Mapping 8-12". */
export function textoMapping(valor) {
  return valor ? `Mapping ${valor}` : "";
}
