// Bóveda: todo lo que la persona guarda se cifra con su contraseña antes de tocar el disco.
// La contraseña no se guarda en ningún sitio. Si se olvida, no hay forma de recuperar los datos.
export const LUGAR = 'buscador-seace';
const ANTIGUAS = ['empresa', 'ia', 'seguimiento', 'propias']; // versiones previas guardaban esto sin cifrar
const VUELTAS = 600000; // PBKDF2-SHA256
const CONTEXTO = new TextEncoder().encode('buscador-seace/1');
export const MINIMO = 12;

let llave = null; let sal = null; let vueltas = VUELTAS; let datos = {};
let cola = Promise.resolve(); let alFallar = () => {};

const aTexto = (bytes) => { let t = ''; for (let i = 0; i < bytes.length; i += 32768) t += String.fromCharCode(...bytes.subarray(i, i + 32768)); return btoa(t); };
const aBytes = (texto) => Uint8Array.from(atob(texto), (c) => c.charCodeAt(0));

async function derivar(clave, salUsada, n) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(clave.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: salUsada, iterations: n }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

function leerSobre(texto) {
  let s; try { s = JSON.parse(texto); } catch { s = null; }
  const bien = s?.v === 1 && Number.isInteger(s.vueltas) && s.vueltas >= VUELTAS && s.vueltas <= 5e6 && [s.sal, s.iv, s.datos].every((x) => typeof x === 'string');
  if (!bien) throw new Error('Ese archivo no es una copia de este buscador, o está dañado.');
  return s;
}

async function descifrar(sobre, clave) {
  const salUsada = aBytes(sobre.sal);
  const k = await derivar(clave, salUsada, sobre.vueltas);
  try {
    const claro = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: aBytes(sobre.iv), additionalData: CONTEXTO }, k, aBytes(sobre.datos));
    return { k, salUsada, contenido: JSON.parse(new TextDecoder().decode(claro)) };
  } catch { throw new Error('La contraseña no es correcta.'); }
}

async function escribir(k, salUsada, n, contenido) {
  const iv = crypto.getRandomValues(new Uint8Array(12)); // uno nuevo en cada guardado
  const cifrado = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: CONTEXTO }, k, new TextEncoder().encode(JSON.stringify(contenido)));
  try {
    localStorage.setItem(LUGAR, JSON.stringify({ v: 1, vueltas: n, sal: aTexto(salUsada), iv: aTexto(iv), datos: aTexto(new Uint8Array(cifrado)) }));
  } catch { throw new Error('El navegador no permitió guardar. Revisa que no estés en modo privado y que haya espacio.'); }
}

export function revisarClave(clave, repetida) {
  if (clave.length < MINIMO) return `Usa al menos ${MINIMO} caracteres. Una frase de cuatro o cinco palabras funciona bien.`;
  if (new Set(clave.toLowerCase()).size < 6) return 'Esa contraseña es muy fácil de adivinar. Usa palabras distintas.';
  return clave === repetida ? null : 'Las dos contraseñas no coinciden.';
}

export const disponible = () => Boolean(globalThis.crypto?.subtle);
export const existe = () => localStorage.getItem(LUGAR) !== null;

export async function crear(clave) {
  const previos = {};
  for (const c of ANTIGUAS) { try { const v = JSON.parse(localStorage.getItem(c)); if (v !== null) previos[c] = v; } catch { /* dato ajeno o dañado */ } }
  const nueva = crypto.getRandomValues(new Uint8Array(16));
  const k = await derivar(clave, nueva, VUELTAS);
  await escribir(k, nueva, VUELTAS, previos);
  ANTIGUAS.forEach((c) => localStorage.removeItem(c));
  llave = k; sal = nueva; vueltas = VUELTAS; datos = previos;
}

export async function abrir(clave) {
  const sobre = leerSobre(localStorage.getItem(LUGAR));
  const r = await descifrar(sobre, clave);
  llave = r.k; sal = r.salUsada; vueltas = sobre.vueltas; datos = r.contenido;
}

export function cerrar() { llave = null; sal = null; datos = {}; }

export async function cambiarClave(actual, nueva) {
  await cola;
  await descifrar(leerSobre(localStorage.getItem(LUGAR)), actual);
  const otra = crypto.getRandomValues(new Uint8Array(16));
  const k = await derivar(nueva, otra, VUELTAS);
  const paso = cola.then(async () => { await escribir(k, otra, VUELTAS, datos); llave = k; sal = otra; vueltas = VUELTAS; });
  cola = paso.catch(() => {});
  return paso;
}

export async function copia() { await cola; return localStorage.getItem(LUGAR); }
// Comprueba la contraseña de la copia antes de reemplazar lo que haya.
export async function restaurar(texto, clave) {
  const sobre = leerSobre(texto);
  await descifrar(sobre, clave);
  localStorage.setItem(LUGAR, JSON.stringify(sobre));
}
export function borrarTodo() { cerrar(); [LUGAR, ...ANTIGUAS].forEach((c) => localStorage.removeItem(c)); }

export const pendientes = () => cola;
export const siFalla = (f) => { alFallar = f; };

// Lectura y escritura para el resto de la página. Solo funciona con la bóveda abierta.
export const almacen = {
  leer: (campo, defecto) => (Object.hasOwn(datos, campo) ? structuredClone(datos[campo]) : defecto),
  guardar(campo, valor) {
    if (!llave) return false;
    if (JSON.stringify(datos[campo]) === JSON.stringify(valor)) return true;
    datos[campo] = structuredClone(valor);
    cola = cola.then(() => llave && escribir(llave, sal, vueltas, datos)).catch((e) => alFallar(e.message));
    return true;
  },
};
