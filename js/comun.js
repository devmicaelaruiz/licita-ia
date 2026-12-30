// Utilidades compartidas: descarga con tiempo límite, caché corta y fechas de Lima.
export class ErrorFuente extends Error {
  constructor(mensaje, codigo = 502) { super(mensaje); this.codigo = codigo; }
}

// Todo sale del navegador de la persona. Si el sitio oficial no autoriza a otras páginas a leer sus datos,
// el navegador corta la petición y no dice el motivo: por eso el error lleva la marca "bloqueado".
export async function descargar(url, { nombre, tipo = 'json', maxBytes = 30e6, espera = 30000 } = {}) {
  let r;
  try {
    r = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(espera) });
  } catch (e) {
    if (e?.name === 'TimeoutError') throw new ErrorFuente(`${nombre} tardó demasiado en responder. Intenta de nuevo.`, 504);
    if (globalThis.navigator?.onLine === false) throw new ErrorFuente('No tienes conexión a internet.', 503);
    const error = new ErrorFuente(`${nombre} no permite que esta página lea sus datos, o no responde en este momento.`, 403);
    error.bloqueado = true;
    throw error;
  }
  if (r.status === 403) {
    const error = new ErrorFuente(`${nombre} rechazó la consulta (403).`, 403);
    error.bloqueado = true;
    throw error;
  }
  if (!r.ok) throw new ErrorFuente(`${nombre} respondió con error ${r.status}.`);
  if (tipo === 'json') {
    try { return await r.json(); } catch { throw new ErrorFuente(`${nombre} no devolvió datos válidos. Puede estar en mantenimiento.`); }
  }
  if (Number(r.headers.get('content-length') || 0) > maxBytes) throw new ErrorFuente('El archivo es demasiado grande.', 413);
  const datos = new Uint8Array(await r.arrayBuffer());
  if (datos.length > maxBytes) throw new ErrorFuente('El archivo es demasiado grande.', 413);
  return datos;
}

const cache = new Map();
export async function conCache(clave, ms, fn) {
  const previo = cache.get(clave);
  if (previo && previo.vence > Date.now()) return previo.promesa;
  const promesa = Promise.resolve().then(fn);
  cache.set(clave, { vence: Date.now() + ms, promesa });
  promesa.catch(() => cache.delete(clave));
  if (cache.size > 300) cache.delete(cache.keys().next().value);
  return promesa;
}
export const vaciarCache = () => cache.clear();

// SEACE escribe "dd/mm/aaaa hh:mm:ss" en hora de Lima (UTC-5, sin horario de verano).
export function fechaLima(texto) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(String(texto ?? '').trim());
  if (!m) return null;
  const [, d, mes, a, h = '00', mi = '00', s = '00'] = m;
  const f = new Date(`${a}-${mes}-${d}T${h}:${mi}:${s}-05:00`);
  return Number.isNaN(f.getTime()) ? null : f.toISOString();
}
export function fechaIso(texto) {
  if (!texto) return null;
  const t = String(texto);
  const f = new Date(/^\d{4}-\d{2}-\d{2}$/.test(t) ? `${t}T00:00:00-05:00` : t);
  return Number.isNaN(f.getTime()) ? null : f.toISOString();
}
export const diaLima = (f = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(f);

export const normalizar = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const contiene = (texto, consulta) => {
  const base = normalizar(texto);
  return normalizar(consulta).split(/\s+/).filter(Boolean).every((p) => base.includes(p));
};
export const limpio = (t) => String(t ?? '').replace(/\s+/g, ' ').trim() || null;

// Filtros de fechas que no ofrece la fuente: se aplican aquí.
export function filtrar(filas, f, ahora = Date.now()) {
  const desde = f.desde ? Date.parse(`${f.desde}T00:00:00-05:00`) : null;
  const hasta = f.hasta ? Date.parse(`${f.hasta}T23:59:59-05:00`) : null;
  const dias = Number(f.cierra_en) || null;
  return filas.filter((x) => {
    if (f.estado && f.estado !== 'todos' && x.estado !== f.estado) return false;
    const pub = x.publicado ? Date.parse(x.publicado) : null;
    if (desde && !(pub >= desde)) return false;
    if (hasta && !(pub !== null && pub <= hasta)) return false;
    if (f.entidad && !contiene(x.entidad, f.entidad)) return false;
    if (dias) {
      const cierre = Date.parse(x.cierre ?? x.consultas ?? '');
      if (!cierre || cierre < ahora || cierre > ahora + dias * 864e5) return false;
    }
    return true;
  });
}
export function ordenar(filas, orden) {
  const n = (v, vacio) => (v ? Date.parse(v) : vacio);
  return [...filas].sort(orden === 'cierre'
    ? (a, b) => n(a.cierre ?? a.consultas, Infinity) - n(b.cierre ?? b.consultas, Infinity)
    : (a, b) => n(b.publicado, 0) - n(a.publicado, 0));
}
