// Formulario flotante para registrar un uso del presupuesto de reinversión.
// Devuelve el registro creado, o null si se cierra sin guardar.

import { post } from "./api.js?v=49";
import { icono } from "./iconos.js?v=65";
import { conectarSelectorMoneda, selectorMoneda } from "./moneda-switch.js?v=1";
import { $, aISO, escapeHtml, importe } from "./util.js?v=57";

export function abrirFormularioReinversion({ tasaCambio }) {
  return new Promise((resolver) => {
    const zona = $("#modal-zona");
    const hoy = aISO(new Date());
    const tasa = Number(tasaCambio) || 1;
    let moneda = "USD";
    let guardando = false;
    let cerrado = false;

    zona.innerHTML = `
      <div class="modal-fondo">
        <div class="modal-caja rein-modal-caja" role="dialog" aria-modal="true"
          aria-labelledby="rein-modal-titulo">
          <button class="modal-cerrar" type="button" aria-label="Cerrar">
            ${icono.equis(18)}
          </button>
          <div class="rein-modal-ico">${icono.dolar(25)}</div>
          <div class="modal-titulo" id="rein-modal-titulo">Nueva reinversión</div>
          <p class="rein-modal-sub">Registra el gasto para descontarlo del presupuesto.</p>
          <form id="rein-form">
            <div class="campo">
              <label class="etiqueta" for="rein-fecha">Fecha</label>
              <input class="input" id="rein-fecha" type="date" value="${hoy}"
                max="${hoy}" required />
            </div>
            <div class="campo">
              <label class="etiqueta" for="rein-concepto">Concepto de reinversión</label>
              <input class="input" id="rein-concepto" type="text" minlength="2"
                maxlength="160" placeholder="Ej.: compra de productos" required />
            </div>
            <div class="campo">
              <span class="etiqueta">Moneda del gasto</span>
              <div class="rein-modal-moneda">${selectorMoneda("USD", { etiqueta: "Moneda del gasto" })}</div>
            </div>
            <div class="campo">
              <label class="etiqueta" for="rein-monto">Costo</label>
              <input class="input" id="rein-monto" type="number" inputmode="decimal"
                min="0.01" step="0.01" placeholder="0.00" required />
            </div>
            <div class="rein-modal-preview" id="rein-preview" aria-live="polite"></div>
            <p class="error-txt rein-modal-error" id="rein-form-error" role="alert"></p>
            <div class="modal-btns">
              <button class="btn btn-contorno" id="rein-cancelar" type="button">Cancelar</button>
              <button class="btn btn-dorado" id="rein-guardar" type="submit">
                ${icono.check(15)} Guardar
              </button>
            </div>
          </form>
        </div>
      </div>`;

    const form = zona.querySelector("#rein-form");
    const $monto = zona.querySelector("#rein-monto");
    const $error = zona.querySelector("#rein-form-error");
    const $guardar = zona.querySelector("#rein-guardar");

    function cerrar(valor = null) {
      if (cerrado) return;
      cerrado = true;
      document.removeEventListener("keydown", alTeclear);
      zona.innerHTML = "";
      resolver(valor);
    }

    function alTeclear(e) {
      if (e.key === "Escape" && !guardando) cerrar();
    }

    function pintarPreview() {
      const monto = Number($monto.value) || 0;
      const usd = moneda === "USD" ? monto : monto / tasa;
      const cup = moneda === "CUP" ? monto : monto * tasa;
      zona.querySelector("#rein-preview").innerHTML = `
        <span>Se descontará del presupuesto en <b>${moneda}</b></span>
        <div class="rein-modal-preview-valores">
          <strong class="usd">${importe(usd, "USD")} <small>USD</small></strong>
          <strong class="cup">${importe(cup, "CUP")} <small>CUP</small></strong>
        </div>
        <small>Equivalencia guardada con la tasa actual: 1 USD = ${tasa.toLocaleString("en-US", { maximumFractionDigits: 4 })} CUP</small>`;
    }

    conectarSelectorMoneda(zona.querySelector(".rein-modal-moneda"), (nueva) => {
      moneda = nueva;
      $monto.placeholder = moneda === "USD" ? "0.00" : "0";
      pintarPreview();
    });
    $monto.addEventListener("input", pintarPreview);
    zona.querySelector(".modal-cerrar").onclick = () => {
      if (!guardando) cerrar();
    };
    zona.querySelector("#rein-cancelar").onclick = () => {
      if (!guardando) cerrar();
    };
    zona.querySelector(".modal-fondo").addEventListener("click", (e) => {
      if (e.target.classList.contains("modal-fondo") && !guardando) cerrar();
    });
    document.addEventListener("keydown", alTeclear);

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (guardando) return;
      const fecha = zona.querySelector("#rein-fecha").value;
      const concepto = zona.querySelector("#rein-concepto").value.trim();
      const monto = Number($monto.value);
      $error.textContent = "";
      if (!fecha || fecha > hoy) {
        $error.textContent = "La fecha no puede ser futura.";
        return;
      }
      if (concepto.length < 2) {
        $error.textContent = "Escribe un concepto de al menos 2 caracteres.";
        return;
      }
      if (!Number.isFinite(monto) || monto <= 0) {
        $error.textContent = "Escribe un costo mayor que cero.";
        return;
      }

      guardando = true;
      $guardar.disabled = true;
      $guardar.textContent = "Guardando…";
      try {
        const registro = await post("/panel/reinversiones", {
          fecha, concepto, moneda, monto,
        });
        cerrar(registro);
      } catch (error) {
        $error.textContent = error.message || "No se pudo guardar la reinversión.";
      } finally {
        guardando = false;
        $guardar.disabled = false;
        $guardar.innerHTML = `${icono.check(15)} Guardar`;
      }
    });

    pintarPreview();
    zona.querySelector("#rein-concepto").focus();
  });
}
