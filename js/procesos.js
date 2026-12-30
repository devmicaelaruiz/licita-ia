// Licitaciones y concursos (más de 8 UIT): datos abiertos OCDS del OECE.
// El OECE no deja que otras páginas lean su API. Por eso una tarea de GitHub (herramientas/oece.mjs)
// descarga los datos cada día y la página lee esa copia.
import { conCache, contiene, descargar, ErrorFuente, fechaIso, limpio, normalizar } from './comun.js';

const NOMBRE = 'La copia de datos del OECE';
const REPO = '14dante4/buscador-seace';
const NOMBRE_CATEGORIA = { goods: 'Bienes', services: 'Servicios', works: 'Obras', consultingServices: 'Consultoría' };
const OBJETO = { bienes: 'goods', servicios: 'services', obras: 'works' };
const CERRADO = /adjudic|consentid|contratad|desiert|nulo|nulidad|cancelad|suspendid|culminad|no suscri|apelad/;

// El OECE no publica la fecha límite de ofertas. Si todavía se reciben consultas, el proceso sigue abierto,
// porque las ofertas se presentan después. Pasada esa etapa, el plazo queda sin confirmar.
export function estadoProceso(r, ahora = Date.now()) {
  const t = r.tender ?? {};
  const detalles = (t.items ?? []).map((i) => normalizar(i.statusDetails)).filter(Boolean);
  const vivos = detalles.filter((d) => !CERRADO.test(d));
  if (['cancelled', 'unsuccessful', 'complete', 'withdrawn'].includes(t.status)) return 'cerrado';
  if (detalles.length ? !vivos.length : (r.awards?.length || r.contracts?.length)) return 'cerrado';
  const ini = Date.parse(fechaIso(t.tenderPeriod?.startDate) ?? '');
  const fin = Date.parse(fechaIso(t.tenderPeriod?.endDate) ?? '');
  if (!Number.isNaN(fin) && fin > ahora) return ini > ahora ? 'por_abrir' : 'abierto';
  if (Date.parse(fechaIso(t.enquiryPeriod?.endDate) ?? '') > ahora) return 'abierto';
  return 'sin_confirmar';
}

export function filaProceso(r, ahora) {
  const t = r.tender ?? {};
  const comprador = (r.parties ?? []).find((p) => p.roles?.includes('buyer') || p.roles?.includes('procuringEntity'));
  const estado = estadoProceso(r, ahora);
  const ini = fechaIso(t.tenderPeriod?.startDate); const fin = fechaIso(t.tenderPeriod?.endDate);
  return {
    fuente: 'procesos',
    id: String(r.ocid),
    codigo: limpio(t.title),
    titulo: limpio(t.description) ?? limpio(t.title),
    entidad: limpio(r.buyer?.name ?? t.procuringEntity?.name),
    objeto: NOMBRE_CATEGORIA[t.mainProcurementCategory] ?? limpio(t.mainProcurementCategory),
    metodo: limpio(t.procurementMethodDetails),
    departamento: limpio(comprador?.address?.department ?? comprador?.address?.region),
    publicado: fechaIso(t.datePublished) ?? ini,
    inicio: ini,
    // Si termina el mismo instante en que empieza, el dato no es un plazo real.
    cierre: fin && fin !== ini ? fin : null,
    consultas: fechaIso(t.enquiryPeriod?.endDate),
    estado,
    estadoOficial: limpio(t.items?.[0]?.statusDetails),
    monto: Number(t.value?.amount) || null,
    moneda: t.value?.currency ?? 'PEN',
    url: 'https://prod2.seace.gob.pe/seacebus-uiwd-pub/buscadorPublico/buscadorPublico.xhtml',
  };
}

// Primero la rama "datos" del repositorio, que se renueva sola; si no se puede leer, la copia que viene con la página.
function lugares() {
  const { hostname = '', pathname = '/' } = globalThis.location ?? {};
  const cuenta = /^([\w-]+)\.github\.io$/.exec(hostname)?.[1];
  const propio = cuenta && `${cuenta}/${pathname.split('/')[1] || hostname}`;
  return [...new Set([propio, REPO].filter(Boolean))].map((r) => `https://raw.githubusercontent.com/${r}/datos/oece.json`).concat(new URL('../datos/oece.json', import.meta.url).href);
}
export const cargarProcesos = () => conCache('oece', 30 * 60e3, async () => {
  for (const url of lugares()) {
    const d = await descargar(url, { nombre: NOMBRE, espera: 60000 }).catch(() => null);
    if (Array.isArray(d?.procesos)) return d;
  }
  throw new ErrorFuente(`${NOMBRE} no se pudo leer. Revisa tu conexión y que la carpeta “datos” esté publicada con la página.`);
});

export async function buscarProcesos(f) {
  const d = await cargarProcesos();
  const filas = d.procesos.map((r) => filaProceso(r)).filter((x) => (!f.objeto || NOMBRE_CATEGORIA[OBJETO[f.objeto]] === x.objeto)
    && (!f.q || contiene(`${x.titulo} ${x.codigo} ${x.entidad}`, f.q))
    && (!f.departamento || contiene(x.departamento, f.departamento)));
  return { filas, revisados: d.procesos.length, totalFuente: null, incompleto: false, actualizado: fechaIso(d.actualizado), desde: d.desde };
}

export async function detalleProceso(id) {
  const r = (await cargarProcesos()).procesos.find((x) => x.ocid === id);
  if (!r) throw new ErrorFuente('Ese proceso ya no está en los datos recientes del OECE. Búscalo en el SEACE.', 404);
  const t = r.tender;
  const etapas = [
    ['Consultas y observaciones', t.enquiryPeriod],
  ].filter(([, e]) => e?.startDate || e?.endDate)
    .map(([nombre, e]) => ({ nombre, inicio: fechaIso(e.startDate), fin: fechaIso(e.endDate) }));
  return {
    ...filaProceso(r),
    etapas,
    items: (t.items ?? []).map((i) => ({
      codigo: limpio(i.classification?.id), nombre: limpio(i.classification?.description), descripcion: limpio(i.description),
      cantidad: i.quantity ?? null, unidad: limpio(i.unit?.name), lugar: null,
    })),
    archivosDisponibles: true,
    archivos: (t.documents ?? []).filter((d) => /^https:\/\//.test(d.url ?? '')).map((d) => ({
      id: String(d.id ?? ''), nombre: limpio(d.title ?? d.documentTypeDetails) ?? 'Documento', url: d.url,
    })),
    urlPostular: 'https://prod2.seace.gob.pe/seacebus-uiwd-pub/buscadorPublico/buscadorPublico.xhtml',
  };
}
