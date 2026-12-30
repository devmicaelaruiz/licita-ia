// Licitaciones y concursos (más de 8 UIT): datos abiertos OCDS del OECE.
import { conCache, contiene, descargar, diaLima, ErrorFuente, fechaIso, limpio, normalizar } from './comun.js';

const BASE = 'https://contratacionesabiertas.oece.gob.pe/api/v1';
const NOMBRE = 'Contrataciones Abiertas del OECE';
const MAX_PAGINAS = 30;
const CATEGORIA = { bienes: 'goods', servicios: 'services', obras: 'works' };
const NOMBRE_CATEGORIA = { goods: 'Bienes', services: 'Servicios', works: 'Obras', consultingServices: 'Consultoría' };
const CERRADO = /adjudic|consentid|contratad|desiert|nulo|nulidad|cancelad|suspendid|culminad|no suscri|apelad/;

// El OECE no siempre publica la hora límite de ofertas: solo se afirma "abierto" cuando hay una fecha futura.
export function estadoProceso(r, ahora = Date.now()) {
  const t = r.tender ?? {};
  const detalles = (t.items ?? []).map((i) => normalizar(i.statusDetails)).filter(Boolean);
  const vivos = detalles.filter((d) => !CERRADO.test(d));
  if (['cancelled', 'unsuccessful', 'complete', 'withdrawn'].includes(t.status)) return 'cerrado';
  if (detalles.length ? !vivos.length : (r.awards?.length || r.contracts?.length)) return 'cerrado';
  const ini = Date.parse(fechaIso(t.tenderPeriod?.startDate) ?? '');
  const fin = Date.parse(fechaIso(t.tenderPeriod?.endDate) ?? '');
  if (!Number.isNaN(fin) && fin > ahora) return ini > ahora ? 'por_abrir' : 'abierto';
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
    estado,
    estadoOficial: limpio(t.items?.[0]?.statusDetails),
    monto: Number(t.value?.amount) || null,
    moneda: t.value?.currency ?? 'PEN',
    url: 'https://prod2.seace.gob.pe/seacebus-uiwd-pub/buscadorPublico/buscadorPublico.xhtml',
  };
}

export async function buscarProcesos(f) {
  const hoy = diaLima();
  const params = new URLSearchParams({
    format: 'json', size: '100', sourceId: 'seace_v3',
    startDate: f.desde || diaLima(new Date(Date.now() - 7 * 864e5)), endDate: f.hasta || hoy,
  });
  if (CATEGORIA[f.objeto]) params.set('mainProcurementCategory', CATEGORIA[f.objeto]);
  let url = `${BASE}/releasesAfter?${params}`;
  const vistos = new Map();
  let n = 0;
  while (url && n < MAX_PAGINAS) {
    const actual = url;
    const p = await conCache(actual, 10 * 60e3, () => descargar(actual, { nombre: NOMBRE }));
    n += 1;
    for (const r of p?.releases ?? []) {
      const previo = vistos.get(r.ocid);
      if (!previo || String(r.date) > String(previo.date)) vistos.set(r.ocid, r);
    }
    const sig = p?.releases?.length ? p?.links?.next : null;
    url = sig && new URL(sig, BASE).host === new URL(BASE).host && sig !== actual ? new URL(sig, BASE).href.replace(/^http:/, 'https:') : null;
  }
  const filas = [...vistos.values()].map((r) => filaProceso(r)).filter((x) => {
    if (f.q && !contiene(`${x.titulo} ${x.codigo} ${x.entidad}`, f.q)) return false;
    return !f.departamento || contiene(x.departamento, f.departamento);
  });
  return { filas, revisados: vistos.size, totalFuente: null, incompleto: Boolean(url) };
}

export async function detalleProceso(id) {
  if (!/^ocds-[a-z0-9-]{5,80}$/i.test(id)) throw new ErrorFuente('Identificador no válido.', 400);
  const p = await descargar(`${BASE}/record/${id}?format=json`, { nombre: NOMBRE });
  const reg = p?.records?.[0] ?? p;
  const r = reg?.compiledRelease ?? reg?.releases?.at(-1) ?? p?.releases?.[0];
  if (!r?.tender) throw new ErrorFuente('El OECE no encontró ese proceso.', 404);
  const t = r.tender;
  const etapas = [
    ['Presentación (según datos abiertos)', t.tenderPeriod], ['Consultas y observaciones', t.enquiryPeriod],
  ].filter(([, e]) => e?.startDate || e?.endDate)
    .map(([nombre, e]) => ({ nombre, inicio: fechaIso(e.startDate), fin: fechaIso(e.endDate) }));
  return {
    ...filaProceso({ ...r, ocid: id }),
    etapas,
    items: (t.items ?? []).map((i) => ({
      codigo: limpio(i.classification?.id), nombre: limpio(i.classification?.description), descripcion: limpio(i.description),
      cantidad: i.quantity ?? null, unidad: limpio(i.unit?.name), lugar: null,
    })),
    archivosDisponibles: true,
    archivos: (t.documents ?? []).filter((d) => /^https?:\/\//.test(d.url ?? '')).map((d) => ({
      id: String(d.id ?? ''), nombre: limpio(d.title ?? d.documentTypeDetails) ?? 'Documento', url: d.url,
    })),
    urlPostular: 'https://prod2.seace.gob.pe/seacebus-uiwd-pub/buscadorPublico/buscadorPublico.xhtml',
  };
}
