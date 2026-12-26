// Formulario flotante para registrar un uso del presupuesto de reinversión.
// Devuelve el registro creado, o null si se cierra sin guardar.

import { post } from "./api.js?v=49";
import { icono } from "./iconos.js?v=65";
import { conectarSelectorMoneda, selectorMoneda } from "./moneda-switch.js?v=2";
import { $, aISO, desdeISO, etiqueta, importe, sumarDias } from "./util.js?v=57";
import { abrirCalendario } from "./vistas/componentes.js?v=52";

/** Redondea a la precisión visible de la moneda y evita mostrar "-0". */
function importeVisible(valor, moneda = "USD") {
  const numero = Number(valor || 0);
  const decimales = moneda === "CUP" ? 0 : 2;
  const texto = numero.toLocaleString("en-US", {
    minimumFractionDigits: decimales,
    maximumFractionDigits: decimales,
  });
  const redondeado = Number(texto.replace(/,/g, ""));
  return redondeado === 0 ? 0 : redondeado;
}

export function abrirFormularioReinversion({
  tasaCambio, disponibleUsd = 0, disponibleCup = 0,
}) {
  return new Promise((resolver) => {
    const zona = $("#modal-zona");
    const hoy = aISO(new Date());
    const tasa = Number(tasaCambio) || 1;
    let fechaElegida = new Date();
    let moneda = "USD";
    let guardando = false;
    let cerrado = false;
    let confirmandoExceso = false;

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
              <span class="etiqueta">Fecha del gasto</span>
              <button class="rein-fecha-card" id="rein-fecha-btn" type="button"
                aria-haspopup="dialog" aria-label="Elegir la fecha del gasto">
                <span class="rein-fecha-ico" aria-hidden="true">${icono.calendario(20)}</span>
                <span class="rein-fecha-datos">
                  <strong class="rein-fecha-valor" id="rein-fecha-valor"></strong>
                  <span class="rein-fecha-rel" id="rein-fecha-rel"></span>
                </span>
                <span class="rein-fecha-cambiar">
                  <span>Cambiar</span>${icono.calendario(13)}
                </span>
              </button>
              <input type="hidden" id="rein-fecha" value="${hoy}" />
              <div class="rein-fecha-chips" role="group" aria-label="Fechas rápidas">
                <button class="rein-fecha-chip" type="button" data-dias="0">Hoy</button>
                <button class="rein-fecha-chip" type="button" data-dias="-1">Ayer</button>
                <button class="rein-fecha-chip" type="button" data-dias="-2">Anteayer</button>
                <button class="rein-fecha-chip" type="button" data-dias="-7">Hace 7 días</button>
              </div>
              <p class="rein-fecha-nota">Puedes elegir cualquier día hasta hoy.</p>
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
    const $fechaBtn = zona.querySelector("#rein-fecha-btn");
    const $fechaValor = zona.querySelector("#rein-fecha-valor");
    const $fechaRel = zona.querySelector("#rein-fecha-rel");
    const $fechaInput = zona.querySelector("#rein-fecha");

    function cerrar(valor = null) {
      if (cerrado) return;
      cerrado = true;
      document.removeEventListener("keydown", alTeclear);
      zona.innerHTML = "";
      resolver(valor);
    }

    function alTeclear(e) {
      // Si el calendario está abierto, su propio Escape lo cierra sin cerrar el modal.
      if (e.key === "Escape" && !guardando && !document.querySelector(".cal-fondo")) cerrar();
    }

    function etiquetaRelativaFecha(d) {
      const iso = aISO(d);
      if (iso === hoy) return "Hoy";
      if (iso === aISO(sumarDias(new Date(), -1))) return "Ayer";
      const dias = Math.round((desdeISO(hoy) - desdeISO(iso)) / 86400000);
      return dias > 1 && dias < 7 ? `Hace ${dias} días` : "Fecha seleccionada";
    }

    function pintarFecha() {
      const iso = aISO(fechaElegida);
      const texto = `${etiqueta(fechaElegida)} de ${fechaElegida.getFullYear()}`;
      $fechaInput.value = iso;
      $fechaValor.textContent = texto.charAt(0).toUpperCase() + texto.slice(1);
      $fechaRel.textContent = etiquetaRelativaFecha(fechaElegida);
      zona.querySelectorAll("[data-dias]").forEach((chip) => {
        const chipISO = aISO(sumarDias(new Date(), Number(chip.dataset.dias)));
        const activo = chipISO === iso;
        chip.classList.toggle("activo", activo);
        chip.setAttribute("aria-pressed", String(activo));
      });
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

    function confirmarExceso(monto) {
      return new Promise((resolverExceso) => {
        const disponible = importeVisible(
          moneda === "USD" ? disponibleUsd : disponibleCup,
          moneda
        );
        const montoVisible = importeVisible(monto, moneda);
        const excedente = importeVisible(montoVisible - disponible, moneda);
        const restante = importeVisible(disponible - montoVisible, moneda);
        const fondo = document.createElement("div");
        fondo.className = "modal-fondo rein-exceso-fondo";
        fondo.innerHTML = `
          <div class="modal-caja modal-caja-peligro rein-exceso-dialog" role="alertdialog"
            aria-modal="true" aria-labelledby="rein-exceso-titulo" aria-describedby="rein-exceso-msg">
            <button class="modal-cerrar" type="button" aria-label="Anular">
              ${icono.equis(18)}
            </button>
            <div class="modal-ico-peligro">${icono.campana(26)}</div>
            <div class="modal-titulo" id="rein-exceso-titulo">El gasto excede el presupuesto</div>
            <div class="modal-msg" id="rein-exceso-msg">
              El gasto supera el disponible en ${moneda}. Revisa los importes y confirma si deseas continuar.
            </div>
            <div class="modal-datos">
              <div class="modal-dato">${icono.dolar(15)}<span>Disponible: ${importe(disponible, moneda)} ${moneda}</span></div>
              <div class="modal-dato">${icono.dolar(15)}<span>Gasto: ${importe(monto, moneda)} ${moneda}</span></div>
              <div class="modal-dato">${icono.campana(15)}<span>Excedente: ${importe(excedente, moneda)} ${moneda}</span></div>
            </div>
            <div class="modal-aviso">El presupuesto quedaría en ${importe(restante, moneda)} ${moneda}.</div>
            <div class="modal-btns">
              <button class="btn btn-contorno" type="button" data-exceso="no">Anular</button>
              <button class="btn btn-dorado" type="button" data-exceso="si">
                ${icono.check(15)} Guardar igualmente
              </button>
            </div>
          </div>`;
        document.body.appendChild(fondo);

        function cerrarExceso(valor) {
          document.removeEventListener("keydown", alTeclearExceso, true);
          fondo.remove();
          resolverExceso(valor);
        }
        function alTeclearExceso(e) {
          if (e.key !== "Escape") return;
          e.preventDefault();
          e.stopPropagation();
          cerrarExceso(false);
        }
        document.addEventListener("keydown", alTeclearExceso, true);
        fondo.querySelectorAll("[data-exceso]").forEach((boton) => {
          boton.onclick = () => cerrarExceso(boton.dataset.exceso === "si");
        });
        fondo.querySelector(".modal-cerrar").onclick = () => cerrarExceso(false);
        fondo.addEventListener("click", (e) => {
          if (e.target === fondo) cerrarExceso(false);
        });
        // La opción segura recibe el foco para no aceptar un exceso por accidente.
        fondo.querySelector('[data-exceso="no"]').focus();
      });
    }

    conectarSelectorMoneda(zona.querySelector(".rein-modal-moneda"), (nueva) => {
      moneda = nueva;
      $monto.placeholder = moneda === "USD" ? "0.00" : "0";
      pintarPreview();
    });
    $monto.addEventListener("input", pintarPreview);
    $fechaBtn.onclick = () => {
      abrirCalendario({
        fecha: fechaElegida,
        maximo: new Date(),
        onElegir: (d) => {
          fechaElegida = d;
          pintarFecha();
          $fechaBtn.focus();
        },
      });
    };
    zona.querySelectorAll("[data-dias]").forEach((chip) => {
      chip.onclick = () => {
        fechaElegida = sumarDias(new Date(), Number(chip.dataset.dias));
        pintarFecha();
      };
    });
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
      if (guardando || confirmandoExceso) return;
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
      const disponible = importeVisible(
        moneda === "USD" ? disponibleUsd : disponibleCup,
        moneda
      );
      const montoVisible = importeVisible(monto, moneda);
      if (montoVisible > disponible + 0.000001) {
        confirmandoExceso = true;
        const aceptado = await confirmarExceso(monto);
        confirmandoExceso = false;
        if (!aceptado) {
          $monto.focus();
          return;
        }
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

    pintarFecha();
    pintarPreview();
    zona.querySelector("#rein-concepto").focus();
  });
}
