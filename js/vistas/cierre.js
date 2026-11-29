// Cierre (solo admin): informe de citas y recaudación por categoría,
// servicio y subtipo, con las dos monedas y descarga en PDF.
//
// La API entrega los importes ya convertidos a la moneda en que se cobró cada
// cita. Las citas se cuentan una sola vez en el total general.

import { get } from "../api.js?v=49";
import {
  $, $$, aISO, aviso, compararCategorias, escapeHtml, importe, mostrarCategoria,
  sumarMeses, textoSubtipo, tituloAnio, tituloMes, tituloSemestre,
} from "../util.js?v=57";
import { icoCategoria, icono } from "../iconos.js?v=65";
import { descargarCierrePdf, precargarLogo } from "../pdf-cierre.js?v=2";

const numero = (valor) => Number(valor || 0);

const TITULO_PERIODO = {
  mes: "Cierre mensual",
  semestre: "Cierre semestral",
  anio: "Cierre anual",
};

const ICONO_IMPRIMIR = `<svg class="ico" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>`;

export async function render(raiz) {
  let periodo = "mes";
  let fecha = new Date();
  let datos = null;
  let solicitud = 0;
  let generandoPdf = false;

  raiz.innerHTML = `
    <div class="vista-cab cierre-cab">
      <span class="vista-ico">${icono.lista(22)}</span>
      <div class="vista-cab-texto">
        <h1 class="vista-titulo">Cierre</h1>
        <p class="vista-sub">INFORME DE CITAS POR CATEGORIA Y SERVICIOS</p>
      </div>
      <div class="cierre-acciones">
        <button class="btn btn-contorno cierre-btn-imprimir" id="c-imprimir" type="button" title="Imprimir el informe">
          ${ICONO_IMPRIMIR}<span>Imprimir</span>
        </button>
        <button class="btn btn-dorado cierre-btn-pdf" id="c-pdf" type="button" disabled>
          ${icono.archivo(16)}<span>Descargar PDF</span>
        </button>
      </div>
    </div>

    <div class="filtro-ganancias">
      <div class="filtro-etiqueta">Período del cierre</div>
      <div class="segmentado" role="tablist" aria-label="Período del cierre">
        <button class="segmento activo" data-p="mes" type="button" role="tab">Mes</button>
        <button class="segmento" data-p="semestre" type="button" role="tab">Semestre</button>
        <button class="segmento" data-p="anio" type="button" role="tab">Año</button>
      </div>
      <div class="nav-fecha">
        <button class="nav-flecha" id="c-prev" type="button" aria-label="Período anterior">‹</button>
        <button class="nav-fecha-titulo" id="c-titulo" type="button"></button>
        <button class="nav-flecha" id="c-next" type="button" aria-label="Período siguiente">›</button>
      </div>
    </div>

    <div id="cierre-contenido"></div>
    <p class="nota cierre-nota">
      El cierre incluye las citas completadas y liquidadas del período. Una cita
      con adicionales puede aparecer en más de una categoría o servicio, pero el
      total de citas la cuenta una sola vez. Los importes se muestran en la
      moneda en que se cobró cada cita.
    </p>`;

  $$(".segmentado [data-p]").forEach((chip) => {
    chip.onclick = () => {
      periodo = chip.dataset.p;
      pintarChips();
      cargar();
    };
  });

  $("#c-prev").onclick = () => { fecha = mover(fecha, -1); cargar(); };
  $("#c-next").onclick = () => { fecha = mover(fecha, 1); cargar(); };
  $("#c-titulo").onclick = () => { fecha = new Date(); cargar(); };
  $("#c-pdf").onclick = descargar;
  $("#c-imprimir").onclick = () => window.print();

  function pintarChips() {
    $$(".segmentado [data-p]").forEach((chip) => {
      const activo = chip.dataset.p === periodo;
      chip.classList.toggle("activo", activo);
      chip.setAttribute("aria-selected", activo ? "true" : "false");
    });
  }

  function mover(d, n) {
    if (periodo === "anio") return new Date(d.getFullYear() + n, 0, 1);
    return sumarMeses(d, periodo === "semestre" ? 6 * n : n);
  }

  function textoPeriodo() {
    if (periodo === "mes") return tituloMes(fecha);
    if (periodo === "semestre") return tituloSemestre(fecha);
    return tituloAnio(fecha);
  }

  function pintarTitulo() {
    $("#c-titulo").innerHTML =
      `${escapeHtml(textoPeriodo())}<span class="nav-sub">Toca para volver a hoy</span>`;
  }

  function normalizar(d) {
    const categorias = [...(d.categorias || [])].sort(
      (a, b) => compararCategorias(a.categoria, b.categoria)
    );
    for (const cat of categorias) {
      cat.servicios = [...(cat.servicios || [])].sort(
        (a, b) =>
          Number(Boolean(a.es_adicional)) - Number(Boolean(b.es_adicional)) ||
          String(a.nombre || "").localeCompare(String(b.nombre || ""), "es")
      );
    }
    return { ...d, categorias };
  }

  async function cargar() {
    pintarTitulo();
    const actual = ++solicitud;
    datos = null;
    $("#c-pdf").disabled = true;
    $("#cierre-contenido").innerHTML = `<div class="vacio">Cargando…</div>`;
    try {
      const respuesta = await get(
        `/finanzas/cierre?periodo=${periodo}&fecha=${aISO(fecha)}`
      );
      if (actual !== solicitud) return;
      const caja = $("#cierre-contenido");
      if (!caja) return;
      datos = normalizar(respuesta);
      caja.innerHTML = pintar(datos);
      $("#c-pdf").disabled = false;
    } catch (e) {
      if (actual !== solicitud) return;
      const caja = $("#cierre-contenido");
      if (!caja) return;
      caja.innerHTML = `
        <div class="tarjeta">
          <p class="error-txt">${escapeHtml(
            e.message || "No se pudo cargar el cierre."
          )}</p>
        </div>`;
    }
  }

  function pintar(d) {
    const categorias = d.categorias || [];
    if (!categorias.length) {
      return `<div class="vacio">No hay servicios configurados para mostrar.</div>`;
    }
    const total = d.totales || {};
    return `
      <div class="cierre-resumen">
        ${kpi("Citas", total.citas, "calendario")}
        ${kpi("Recaudado USD", importe(total.ingresos_usd, "USD"), "dolar", "usd")}
        ${kpi("Recaudado CUP", importe(total.ingresos_cup, "CUP"), "dolar", "cup")}
      </div>
      ${categorias.map(categoriaHtml).join("")}`;
  }

  function kpi(etiqueta, valor, ico, tono = "") {
    return `
      <div class="cierre-kpi ${tono}">
        <span class="cierre-kpi-etiqueta">${icono[ico](13)}${escapeHtml(etiqueta)}</span>
        <strong>${typeof valor === "number" ? valor : escapeHtml(valor)}</strong>
      </div>`;
  }

  function categoriaHtml(cat) {
    const ico = icoCategoria(cat.categoria);
    const servicios = cat.servicios || [];
    const citas = numero(cat.citas);
    return `
      <section class="cierre-cat">
        <div class="cierre-cat-cab">
          <span class="cierre-cat-ico">
            ${ico ? `<img src="${ico}" alt="" />` : `<i></i>`}
          </span>
          <div class="cierre-cat-info">
            <div class="cierre-cat-nombre">${escapeHtml(mostrarCategoria(cat.categoria))}</div>
            <div class="cierre-cat-meta">
              <strong>${citas}</strong> ${citas === 1 ? "cita" : "citas"}
            </div>
          </div>
          <div class="cierre-cat-total">${dual(cat.ingresos_usd, cat.ingresos_cup)}</div>
        </div>
        <div class="cierre-tabla-wrap">
          <table class="cierre-tabla">
            <thead>
              <tr>
                <th>Concepto</th>
                <th class="num">Citas</th>
                <th class="num">USD</th>
                <th class="num">CUP</th>
              </tr>
            </thead>
            <tbody>
              ${servicios.map(servicioHtml).join("")}
            </tbody>
          </table>
        </div>
      </section>`;
  }

  function servicioHtml(sv) {
    const filas = [`
      <tr class="cierre-fila-servicio">
        <td>
          <span class="cierre-concepto">
            <span class="cierre-vineta servicio" aria-hidden="true"></span><span class="cierre-nombre" title="${escapeHtml(sv.nombre)}">${escapeHtml(sv.nombre)}</span>
            ${sv.es_adicional ? `<span class="cierre-badge">Adicional</span>` : ""}
            ${sv.activo === false ? `<span class="cierre-badge inactivo">Inactivo</span>` : ""}
          </span>
        </td>
        ${celdas(sv)}
      </tr>`];
    for (const sub of sv.subtipos || []) {
      filas.push(`
        <tr class="cierre-fila-sub">
          <td><span class="cierre-sub"><span class="cierre-vineta subtipo" aria-hidden="true"></span><span class="cierre-nombre" title="${escapeHtml(textoSubtipo(sub.subtipo))}">${escapeHtml(textoSubtipo(sub.subtipo))}</span></span></td>
          ${celdas(sub)}
        </tr>`);
    }
    return filas.join("");
  }

  function celdas(item) {
    return `
      <td class="num">${citasCelda(item)}</td>
      <td class="num">${importe(item.ingresos_usd, "USD")}</td>
      <td class="num">${importe(item.ingresos_cup, "CUP")}</td>`;
  }

  function citasCelda(item) {
    return `<strong>${numero(item.citas)}</strong>`;
  }

  function dual(usd, cup) {
    return `
      <span class="dash-monto-dual">
        <span class="usd"><i class="cierre-moneda-punto" aria-hidden="true"></i>${importe(usd, "USD")} <small>USD</small></span>
        <span class="cup"><i class="cierre-moneda-punto" aria-hidden="true"></i>${importe(cup, "CUP")} <small>CUP</small></span>
      </span>`;
  }

  async function descargar() {
    if (!datos || generandoPdf) return;
    const boton = $("#c-pdf");
    const textoOriginal = boton.innerHTML;
    generandoPdf = true;
    boton.disabled = true;
    boton.innerHTML = `${icono.archivo(16)}<span>Generando…</span>`;
    try {
      await descargarCierrePdf(datos, {
        periodo,
        titulo: TITULO_PERIODO[periodo],
        periodoTexto: textoPeriodo(),
      });
      aviso("PDF del cierre descargado.", "ok");
    } catch (e) {
      aviso(e.message || "No se pudo generar el PDF.", "error");
    } finally {
      generandoPdf = false;
      boton.innerHTML = textoOriginal;
      boton.disabled = !datos;
    }
  }

  pintarChips();
  precargarLogo();
  await cargar();
}
