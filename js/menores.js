// Contratos menores (hasta 8 UIT): servicio público del buscador de prod6.seace.gob.pe.
import { conCache, descargar, ErrorFuente, fechaLima, limpio } from './comun.js';

const BASE = 'https://prod6.seace.gob.pe/v1/s8uit-services';
const NOMBRE = 'El SEACE (contratos menores)';
const POR_PAGINA = 100;
const MAX_PAGINAS = 20;
const ESTADOS = { abierto: '2', por_abrir: '2', en_evaluacion: '', cerrado: '' };

export function estadoMenor(fila, ahora = Date.now()) {
  const oficial = String(fila.nomEstadoContrato ?? '').toLowerCase();
  const ini = Date.parse(fechaLima(fila.fecIniCotizacion) ?? '');
  const fin = Date.parse(fechaLima(fila.fecFinCotizacion) ?? '');
  if (oficial.includes('evalua')) return 'en_evaluacion';
  if (!oficial.includes('vigente')) return 'cerrado';
  if (Number.isNaN(fin)) return 'sin_confirmar';
  if (fin < ahora) return 'cerrado';
  return ini > ahora ? 'por_abrir' : 'abierto';
}

export function filaMenor(f, ahora) {
  return {
    fuente: 'menores',
    id: String(f.idContrato),
    codigo: limpio(f.desContratacion),
    titulo: limpio(f.desObjetoContrato),
    entidad: limpio(f.nomEntidad),
    objeto: limpio(f.nomObjetoContrato),
    publicado: fechaLima(f.fecPublica),
    inicio: fechaLima(f.fecIniCotizacion),
    cierre: fechaLima(f.fecFinCotizacion),
    estado: estadoMenor(f, ahora),
    estadoOficial: limpio(f.nomEstadoContrato),
    monto: null,
    moneda: 'PEN',
    url: `https://prod6.seace.gob.pe/buscador-publico/contrataciones/${f.idContrato}`,
  };
}

async function pagina(params, n) {
  const p = new URLSearchParams({ ...params, page: String(n), page_size: String(POR_PAGINA) });
  const url = `${BASE}/buscadorpublico/contrataciones/buscador?${p}`;
  return conCache(url, 3 * 60e3, () => descargar(url, { nombre: NOMBRE }));
}

export async function buscarMenores(f) {
  const params = { anio: String(f.anio || new Date().getFullYear()), palabra_clave: f.q || '', orden: '2' };
  if (ESTADOS[f.estado]) params.lista_estado_contrato = ESTADOS[f.estado];
  if (f.objeto) params.lista_codigo_objeto = f.objeto;
  if (f.departamento) params.codigo_departamento = f.departamento;

  const primera = await pagina(params, 1);
  const total = Number(primera?.pageable?.totalElements ?? primera?.data?.length ?? 0);
  const paginas = Math.min(Math.ceil(total / POR_PAGINA), MAX_PAGINAS);
  const crudas = [...(primera?.data ?? [])];
  // De tres en tres, para no cargar el servicio público.
  for (let n = 2; n <= paginas; n += 3) {
    const lote = [n, n + 1, n + 2].filter((x) => x <= paginas);
    for (const r of await Promise.all(lote.map((x) => pagina(params, x)))) crudas.push(...(r?.data ?? []));
  }
  const unicas = new Map(crudas.map((x) => [x.idContrato, filaMenor(x)]));
  return { filas: [...unicas.values()], revisados: unicas.size, totalFuente: total, incompleto: total > unicas.size };
}

export async function detalleMenor(id) {
  if (!/^\d{1,12}$/.test(id)) throw new ErrorFuente('Identificador no válido.', 400);
  const [d, archivos] = await Promise.all([
    descargar(`${BASE}/buscadorpublico/contrataciones/listar-completo?id_contrato=${id}`, { nombre: NOMBRE }),
    descargar(`${BASE}/archivo/archivos-publico/listar-archivos-contrato/${id}/1`, { nombre: NOMBRE }).catch(() => null),
  ]);
  const c = d?.uitContratoCompletoProjection;
  if (!c) throw new ErrorFuente('El SEACE no encontró esa contratación.', 404);
  const etapas = (d.uitContratoEtapaProjectionList ?? []).map((e) => ({
    nombre: limpio(e.nomEtapaContrato), inicio: fechaLima(e.fecIni), fin: fechaLima(e.fecFin),
  }));
  const cotiza = etapas.find((e) => /cotiza/i.test(e.nombre ?? '')) ?? {};
  const lista = Array.isArray(archivos) ? archivos : archivos?.data ?? [];
  return {
    fuente: 'menores',
    id,
    codigo: limpio(c.nroDescripcion ?? c.desContratacion),
    titulo: limpio(c.desObjetoContrato) ?? limpio(d.uitContratoItemProjectionList?.[0]?.descripcionItem),
    entidad: limpio(c.nomEntidad),
    area: limpio(c.nomAreaUsuaria),
    invitacion: limpio(c.nomTipoInvitacion),
    estadoOficial: limpio(c.nomEstadoContrato),
    inicio: cotiza.inicio ?? null,
    cierre: cotiza.fin ?? null,
    estado: estadoDesdeIso(c.nomEstadoContrato, cotiza),
    monto: null,
    moneda: 'PEN',
    etapas,
    items: (d.uitContratoItemProjectionList ?? []).map((i) => ({
      codigo: limpio(i.codCubso), nombre: limpio(i.nomCubso), descripcion: limpio(i.descripcionItem),
      cantidad: i.cantidad ?? null, unidad: limpio(i.nomUnidadMedida), lugar: limpio(i.nomDistrito),
    })),
    archivosDisponibles: archivos !== null,
    archivos: lista.filter((a) => a.idContratoArchivo != null).map((a) => ({
      id: String(a.idContratoArchivo), nombre: limpio(a.nombre) ?? 'Requerimiento',
      url: `${BASE}/archivo/archivos-publico/descargar-archivo-contrato/${a.idContratoArchivo}`,
    })),
    url: `https://prod6.seace.gob.pe/buscador-publico/contrataciones/${id}`,
    urlPostular: 'https://prod6.seace.gob.pe/auth-proveedor/',
  };
}
function estadoDesdeIso(oficial, e, ahora = Date.now()) {
  const o = String(oficial ?? '').toLowerCase();
  if (o.includes('evalua')) return 'en_evaluacion';
  if (!o.includes('vigente')) return 'cerrado';
  if (!e.fin) return 'sin_confirmar';
  if (Date.parse(e.fin) < ahora) return 'cerrado';
  return e.inicio && Date.parse(e.inicio) > ahora ? 'por_abrir' : 'abierto';
}

export async function documentoMenor(id) {
  if (!/^\d{1,12}$/.test(id)) throw new ErrorFuente('Identificador no válido.', 400);
  return descargar(`${BASE}/archivo/archivos-publico/descargar-archivo-contrato/${id}`, { nombre: NOMBRE, tipo: 'archivo', espera: 60000 });
}

export async function departamentos() {
  const url = `${BASE}/buscadorpublico/maestras/listar-departamento`;
  const r = await conCache(url, 864e5, () => descargar(url, { nombre: NOMBRE }));
  return Array.isArray(r) ? r : r?.data ?? [];
}
export async function objetos() {
  const url = `${BASE}/buscadorpublico/maestras/listar-objeto-contratacion`;
  const r = await conCache(url, 864e5, () => descargar(url, { nombre: NOMBRE }));
  return Array.isArray(r) ? r : r?.data ?? [];
}
