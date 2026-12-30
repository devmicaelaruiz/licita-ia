// Une las fuentes, los filtros y la evaluación. Todo ocurre en el navegador.
import { descargar, diaLima, ErrorFuente, filtrar, ordenar, contiene, limpio } from './comun.js';
import { buscarMenores, departamentos, detalleMenor, documentoMenor, objetos } from './menores.js';
import { buscarProcesos, cargarProcesos, detalleProceso } from './procesos.js';
import { evaluarConIA, leerLista } from './ia.js';
import { afinidad, evaluarSinIA, pasosPara, revisarReglas, veredictoFinal } from './reglas.js';
import { propuestaConIA } from './propuesta.js';
import { textoDocx } from './docx.js';
import { almacen } from './util.js';

const POR_PAGINA = 20;
const MAX_PDF = 14e6; // los proveedores de IA limitan el tamaño de cada petición

/* ---------- Oportunidades agregadas a mano ---------- */

const leerPropias = () => almacen.leer('propias', []);
const TIPOS = { bienes: /bien|good/i, servicios: /servic/i, obras: /obra/i };

// "AAAA-MM-DD" o "AAAA-MM-DDTHH:MM", en hora de Lima. Un cierre sin hora no se da por seguro hasta pasado ese día.
export function horaLima(texto, finDelDia = false) {
  const m = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}))?/.exec(String(texto ?? ''));
  if (!m) return null;
  const f = new Date(`${m[1]}T${m[2] ?? (finDelDia ? '23:59' : '00:00')}:00-05:00`);
  return Number.isNaN(f.getTime()) ? null : f.toISOString();
}

export function estadoPropia(x, ahora = Date.now()) {
  if (/evalua/i.test(x.estadoOficial ?? '')) return 'en_evaluacion';
  if (/culminad|adjudic|desiert|cancelad|nulo/i.test(x.estadoOficial ?? '')) return 'cerrado';
  if (!x.cierre) return 'sin_confirmar';
  if (Date.parse(x.cierre) < ahora) return 'cerrado';
  return x.inicio && Date.parse(x.inicio) > ahora ? 'por_abrir' : 'abierto';
}

export function agregarPropias(lista) {
  const previas = leerPropias();
  const clave = (x) => (x.codigo ? `${x.codigo}|${x.entidad}` : `${x.titulo}|${x.entidad}`).toLowerCase();
  const juntas = new Map(previas.map((x) => [clave(x), x]));
  const nuevas = lista.map((o) => ({
    fuente: 'propias', codigo: limpio(o.codigo), titulo: limpio(o.titulo), entidad: limpio(o.entidad), objeto: limpio(o.objeto),
    publicado: horaLima(o.publicado), inicio: horaLima(o.inicio), cierre: horaLima(o.cierre, true), estadoOficial: limpio(o.estado_oficial),
    monto: Number(o.monto) || null, moneda: 'PEN', clase: o.clase === 'procesos' ? 'procesos' : 'menores',
  }));
  for (const x of nuevas) juntas.set(clave(x), { ...x, id: juntas.get(clave(x))?.id ?? crypto.randomUUID() });
  if (!almacen.guardar('propias', [...juntas.values()].slice(-600))) throw new ErrorFuente('El navegador no permitió guardar la lista.');
  return nuevas.map((x) => juntas.get(clave(x)));
}
export const borrarPropias = () => almacen.guardar('propias', []);
export const hayPropias = () => leerPropias().length > 0;

export async function leerListaPegada(ia, texto, clase) {
  const halladas = await leerLista(ia, texto);
  if (!halladas.length) throw new ErrorFuente('La IA no encontró oportunidades en ese texto. Copia la lista de resultados completa.');
  return agregarPropias(halladas.map((x) => ({ ...x, clase })));
}

function buscarPropias(f) {
  const filas = leerPropias().map((x) => ({ ...x, estado: estadoPropia(x) }))
    .filter((x) => (!f.q || contiene(`${x.titulo} ${x.codigo ?? ''} ${x.entidad ?? ''}`, f.q)) && (!f.objeto || TIPOS[f.objeto]?.test(x.objeto ?? '')));
  return { filas, revisados: filas.length, totalFuente: null, incompleto: false };
}

/* ---------- Búsqueda ---------- */

export async function buscar(f, { fuente, pagina = 1, rubros = '', soloRubro = false }) {
  if (f.desde && f.hasta && f.desde > f.hasta) throw new ErrorFuente('La fecha “desde” es posterior a “hasta”.', 400);
  const r = await { menores: buscarMenores, procesos: buscarProcesos, propias: buscarPropias }[fuente](f);
  let filas = ordenar(filtrar(r.filas, f), f.orden);
  if (rubros) {
    filas = filas.map((x) => ({ ...x, coincide: afinidad(x.titulo, rubros) }));
    if (soloRubro) filas = filas.filter((x) => x.coincide.length);
  }
  const paginas = Math.max(1, Math.ceil(filas.length / POR_PAGINA));
  const actual = Math.min(Math.max(1, pagina), paginas);
  return { ...r, total: filas.length, pagina: actual, paginas, resultados: filas.slice((actual - 1) * POR_PAGINA, actual * POR_PAGINA) };
}

export const catalogos = async () => {
  const [d, o] = await Promise.all([departamentos().catch(() => []), objetos().catch(() => [])]);
  return { departamentos: d, objetos: o };
};

export async function estadoFuentes() {
  const hoy = diaLima();
  const probar = async (nombre, url, campo) => {
    try {
      const r = await descargar(url, { nombre: 'El sitio' });
      return Array.isArray(r?.[campo]) ? { nombre, bien: true, detalle: 'responde con normalidad' } : { nombre, bien: false, detalle: 'respondió con un formato distinto al esperado' };
    } catch (e) { return { nombre, bien: false, detalle: e.message }; }
  };
  return Promise.all([
    probar('Contratos menores (SEACE)', `https://prod6.seace.gob.pe/v1/s8uit-services/buscadorpublico/contrataciones/buscador?anio=${hoy.slice(0, 4)}&palabra_clave=&orden=2&page=1&page_size=1`, 'data'),
    cargarProcesos().then((d) => ({ nombre: 'Licitaciones (datos abiertos del OECE)', bien: true, detalle: `${d.procesos.length} procesos, datos del ${d.actualizado.slice(0, 10)}` }))
      .catch((e) => ({ nombre: 'Licitaciones (datos abiertos del OECE)', bien: false, detalle: e.message })),
  ]);
}

/* ---------- Ficha y evaluación ---------- */

const OFICIAL = {
  menores: ['https://prod6.seace.gob.pe/buscador-publico/', 'https://prod6.seace.gob.pe/auth-proveedor/'],
  procesos: ['https://prod2.seace.gob.pe/seacebus-uiwd-pub/buscadorPublico/buscadorPublico.xhtml', null],
};
export async function detalle(x) {
  if (x.fuente === 'menores') return detalleMenor(x.id);
  if (x.fuente === 'procesos') return detalleProceso(x.id);
  const guardada = leerPropias().find((p) => p.id === x.id);
  if (!guardada) throw new ErrorFuente('Esa oportunidad ya no está en tu lista.', 404);
  const [url, urlPostular] = OFICIAL[guardada.clase];
  return { ...guardada, estado: estadoPropia(guardada), etapas: [], items: [], archivos: [], archivosDisponibles: true, url, urlPostular };
}

async function comoAdjunto(nombre, datos) {
  const inicio = String.fromCharCode(...datos.subarray(0, 5));
  if (inicio === '%PDF-') return { nombre, pdf: datos };
  if (inicio.startsWith('PK')) { const texto = await textoDocx(datos).catch(() => null); return texto ? { nombre, texto } : null; }
  return null;
}

// Para las reglas, una oportunidad agregada a mano se trata como lo que es: contrato menor o licitación.
async function leerFicha(x, titulo) {
  const d = await detalle(x);
  return { ...d, titulo: d.titulo || titulo, fuente: x.fuente === 'propias' ? d.clase : x.fuente };
}

async function reunirDocumentos({ x, ficha, ia, texto, archivos }) {
  const adjuntos = []; const avisos = []; let peso = 0;
  const sumar = async (nombre, datos) => {
    const a = await comoAdjunto(nombre, datos);
    if (!a) avisos.push(`No pude leer “${nombre}”. Conviértelo a PDF y adjúntalo.`);
    else if (peso + datos.length > MAX_PDF) avisos.push(`“${nombre}” pesa demasiado para enviarlo a la IA.`);
    else if (a.pdf && ia.proveedor === 'compatible') avisos.push(`“${nombre}” es un PDF y este servicio de IA solo recibe texto. Copia y pega sus requisitos.`);
    else { peso += datos.length; adjuntos.push(a); }
  };
  for (const a of archivos.slice(0, 3)) await sumar(a.name, new Uint8Array(await a.arrayBuffer()));
  if (texto.trim()) adjuntos.push({ nombre: 'Texto pegado', texto: texto.trim() });
  if (x.fuente === 'menores') {
    for (const a of ficha.archivos.slice(0, 3)) {
      try { await sumar(a.nombre, await documentoMenor(a.id)); } catch { avisos.push(`No pude descargar “${a.nombre}”. Ábrelo con su botón, guárdalo y adjúntalo aquí.`); }
    }
  }
  return { adjuntos, avisos };
}

export async function preparar({ x, titulo, empresa, ia, texto = '', archivos = [] }) {
  const ficha = await leerFicha(x, titulo);
  const { adjuntos, avisos } = await reunirDocumentos({ x, ficha, ia, texto, archivos });
  if (!adjuntos.length) throw new ErrorFuente([...avisos, 'Para preparar la propuesta hace falta el requerimiento o las bases. Adjunta el PDF o pega el texto.'].join(' '), 400);
  return { ...await propuestaConIA(ia, ficha, empresa, adjuntos), avisos, leido: adjuntos.map((a) => a.nombre) };
}

// archivos: File[] elegidos por la persona. Sin "ia" hace la revisión básica.
export async function evaluar({ x, titulo, empresa, ia, texto = '', archivos = [] }) {
  const ficha = await leerFicha(x, titulo);
  if (!ia) return evaluarSinIA(ficha, empresa);
  const { adjuntos, avisos } = await reunirDocumentos({ x, ficha, ia, texto, archivos });
  if (!adjuntos.length) avisos.push('La IA no pudo leer el requerimiento ni las bases. Adjunta el PDF para una respuesta firme.');

  const r = await evaluarConIA(ia, ficha, empresa, adjuntos);
  const reglas = revisarReglas(ficha, empresa).filter((q) => q.requisito !== 'Tu rubro coincide con lo pedido');
  const pendiente = reglas.some((q) => q.estado === 'por_confirmar' && q.requisito !== 'RUC activo y habido' && !(q.requisito === 'Plazo abierto' && ficha.estado === 'por_abrir'));
  // No se afirma un "sí" sin documentos leídos ni con requisitos pendientes.
  const propuesto = r.veredicto === 'si' && (!adjuntos.length || pendiente || r.requisitos.some((q) => q.estado !== 'cumple')) ? 'falta' : r.veredicto;
  const bloqueo = reglas.filter((q) => q.estado === 'no_cumple').map((q) => q.evidencia).join(' ');
  return {
    ...r, avisos, veredicto: veredictoFinal(propuesto, reglas), requisitos: [...reglas, ...r.requisitos],
    resumen: bloqueo ? `${bloqueo} ${r.resumen}` : r.resumen,
    pasos: r.pasos.length ? r.pasos : pasosPara(ficha), leido: adjuntos.map((a) => a.nombre),
  };
}
