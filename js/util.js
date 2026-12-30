// Piezas comunes: crear elementos, guardar datos, y fechas.
export const $ = (selector) => document.querySelector(selector);

// Todo texto que llega de fuera se inserta como texto, nunca como HTML.
export function el(etiqueta, atributos = {}, ...hijos) {
  const nodo = document.createElement(etiqueta);
  for (const [clave, valor] of Object.entries(atributos)) {
    if (valor === null || valor === undefined || valor === false) continue;
    if (clave === 'clic') nodo.addEventListener('click', valor);
    else if (clave === 'clase') nodo.className = valor;
    else nodo.setAttribute(clave, valor === true ? '' : valor);
  }
  nodo.append(...hijos.flat().filter((h) => h !== null && h !== undefined && h !== false));
  return nodo;
}

export const enlaceSeguro = (url) => (/^https:\/\//.test(url ?? '') ? url : null);
export const boton = (texto, clic, clase) => el('button', { type: 'button', clic, clase }, texto);
export const enlace = (texto, url) => el('a', { clase: 'boton', href: enlaceSeguro(url), target: '_blank', rel: 'noopener' }, texto);

export const almacen = {
  leer(clave, defecto) {
    try { return JSON.parse(localStorage.getItem(clave)) ?? defecto; } catch { return defecto; }
  },
  guardar(clave, valor) {
    try { localStorage.setItem(clave, JSON.stringify(valor)); return true; } catch { return false; }
  },
};

export const ESTADOS = {
  abierto: 'Abierto', por_abrir: 'Por abrir', en_evaluacion: 'En evaluación', cerrado: 'Cerrado', sin_confirmar: 'Plazo sin confirmar',
};

export const fecha = (iso) => (iso ? new Date(iso).toLocaleString('es-PE', {
  timeZone: 'America/Lima', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
}) : null);

export function tiempoRestante(iso) {
  const minutos = (Date.parse(iso) - Date.now()) / 6e4;
  if (!(minutos > 0)) return null;
  if (minutos < 60) return { texto: `${Math.ceil(minutos)} min`, urgente: true };
  if (minutos < 2880) return { texto: `${Math.floor(minutos / 60)} h`, urgente: true };
  return { texto: `${Math.floor(minutos / 1440)} días`, urgente: false };
}
