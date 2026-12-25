// Cifrado local de respaldos con Web Crypto (AES-256-GCM + PBKDF2-SHA-256).
// El formato coincide con app/services/respaldo.py:
//   magia "SALONBKP\x01" + largo de cabecera (uint32 big-endian)
//   + cabecera JSON (AAD) + texto cifrado con etiqueta GCM al final.
// La contraseña nunca sale del navegador.

export const MAGIC_CIFRADO = new Uint8Array([
  0x53, 0x41, 0x4c, 0x4f, 0x4e, 0x42, 0x4b, 0x50, 0x01,
]); // "SALONBKP" + versión 1
export const ITERACIONES_PBKDF2 = 600000;
const FORMATO_CIFRADO = "salon-respaldo-cifrado";
const VERSION_CIFRADO = 1;

const codificador = new TextEncoder();

function aBase64(bytes) {
  let binario = "";
  for (const b of bytes) binario += String.fromCharCode(b);
  return btoa(binario);
}

async function derivarClave(password, sal, iteraciones) {
  const material = await crypto.subtle.importKey(
    "raw",
    codificador.encode(password.normalize("NFC")),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: sal,
      iterations: iteraciones,
      hash: "SHA-256",
    },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt"]
  );
}

/**
 * Cifra el texto JSON y devuelve los bytes listos para guardar como .respaldo.
 * @param {string} texto Respaldo JSON en claro.
 * @param {string} password Contraseña elegida por la persona.
 * @param {string} nombreArchivo Nombre del JSON original (informativo).
 * @returns {Promise<Uint8Array>}
 */
export async function cifrarRespaldo(texto, password, nombreArchivo) {
  if (!globalThis.crypto?.subtle) {
    throw new Error("Este navegador no permite cifrar archivos. Usa Chrome o Edge actualizado.");
  }
  const sal = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cabecera = {
    formato: FORMATO_CIFRADO,
    version: VERSION_CIFRADO,
    cifrado: "AES-256-GCM",
    kdf: {
      algoritmo: "PBKDF2",
      hash: "SHA-256",
      iteraciones: ITERACIONES_PBKDF2,
      sal: aBase64(sal),
    },
    iv: aBase64(iv),
    nombre_archivo: nombreArchivo,
  };
  const cabeceraBytes = codificador.encode(JSON.stringify(cabecera));
  const clave = await derivarClave(password, sal, ITERACIONES_PBKDF2);
  const cifrado = new Uint8Array(await crypto.subtle.encrypt(
    {
      name: "AES-GCM",
      iv,
      additionalData: cabeceraBytes,
      tagLength: 128,
    },
    clave,
    codificador.encode(texto)
  ));

  const salida = new Uint8Array(
    MAGIC_CIFRADO.length + 4 + cabeceraBytes.length + cifrado.length
  );
  salida.set(MAGIC_CIFRADO, 0);
  new DataView(salida.buffer).setUint32(MAGIC_CIFRADO.length, cabeceraBytes.length, false);
  salida.set(cabeceraBytes, MAGIC_CIFRADO.length + 4);
  salida.set(cifrado, MAGIC_CIFRADO.length + 4 + cabeceraBytes.length);
  return salida;
}
