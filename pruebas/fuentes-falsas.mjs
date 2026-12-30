// Imita al SEACE, al OECE y a las IA para probar sin internet.
import { createServer } from 'node:http';
const dos = (n) => String(n).padStart(2, '0');
export const lima = (ms) => { const d = new Date(Date.now() + ms - 5 * 36e5); return `${dos(d.getUTCDate())}/${dos(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${dos(d.getUTCHours())}:${dos(d.getUTCMinutes())}:00`; };
const H = 36e5;
const fila = (id, est, ini, fin, des, ent = 'MUNICIPALIDAD DE EJEMPLO') => ({ idContrato: id, desContratacion: `CM-${id}-2026`, nomObjetoContrato: 'Servicio', desObjetoContrato: des, fecPublica: lima(-id * H), fecIniCotizacion: lima(ini), fecFinCotizacion: lima(fin), nomEstadoContrato: est, nomEntidad: ent });
export const filas = [fila(1, 'Vigente', -H, 20 * H, 'SERVICIO DE LIMPIEZA DE OFICINAS <img src=x onerror=alert(1)>'), fila(2, 'Vigente', -9 * H, -H, 'ALQUILER DE CAMIONETA'), fila(3, 'Vigente', 5 * H, 90 * H, 'MANTENIMIENTO DE LAPTOPS'), fila(4, 'En evaluación', -99 * H, -50 * H, 'PINTADO DE AULAS'), fila(5, 'Culminado', -99 * H, -90 * H, 'COMPRA DE PAPEL', 'HOSPITAL DE PRUEBA'),
  ...Array.from({ length: 145 }, (_, i) => fila(100 + i, 'Vigente', -H, (30 + i) * H, `SERVICIO NUMERO ${i}`))];
export const pdf = Buffer.from('%PDF-1.4\nprueba');
export const pedidos = [];
export let respuestaIA = { veredicto: 'si', resumen: 'Cumple.', requisitos: [{ requisito: 'Experiencia de 1 año', estado: 'cumple', evidencia: 'Tiene 3 años', origen: 'TDR p. 2' }], falta: [], documentos: ['Carta CCI'], pasos: ['Cotizar hoy'], riesgos: [] };
export const fijarIA = (r) => { respuestaIA = r; };
const rel = (n, tp, items, extra = {}) => ({ ocid: `ocds-dgv273-seacev3-${n}`, date: `2026-12-2${n}T10:00:00-05:00`, buyer: { name: 'MINISTERIO' }, tender: { title: `LP-${n}`, description: 'Adquisición de ambulancias', mainProcurementCategory: 'goods', value: { amount: 900000, currency: 'PEN' }, tenderPeriod: tp, items: items.map((s) => ({ statusDetails: s, description: 'Ambulancia' })) }, ...extra });
const iso = (ms) => new Date(Date.now() + ms).toISOString();
export const releases = [rel(1, { startDate: iso(-H), endDate: iso(72 * H) }, ['CONVOCADO']), rel(2, { startDate: iso(-H), endDate: iso(-H) }, ['CONVOCADO']), rel(3, { startDate: iso(-99 * H) }, ['ADJUDICADO']), rel(4, { startDate: iso(-9 * H), endDate: iso(9 * H) }, ['DESIERTO', 'CONVOCADO'])];
export const falso = createServer(async (q, s) => {
  const u = new URL(q.url, 'http://x'); const partes = []; for await (const c of q) partes.push(c);
  const cuerpo = partes.length ? JSON.parse(Buffer.concat(partes)) : null; pedidos.push({ ruta: u.pathname, params: u.searchParams, cuerpo, cab: q.headers });
  const j = (o, c = 200) => { s.writeHead(c, { 'Content-Type': 'application/json' }); s.end(JSON.stringify(o)); };
  if (u.pathname.endsWith('/buscador')) {
    const k = (u.searchParams.get('palabra_clave') || '').toLowerCase(); if (k === 'bloqueo') return j({}, 403);
    const est = u.searchParams.get('lista_estado_contrato'); const n = +u.searchParams.get('page'), t = +u.searchParams.get('page_size');
    const f = filas.filter((x) => x.desObjetoContrato.toLowerCase().includes(k) && (!est || x.nomEstadoContrato === 'Vigente'));
    return j({ data: f.slice((n - 1) * t, n * t), pageable: { totalElements: f.length } });
  }
  if (u.pathname.endsWith('/listar-completo')) { const f = filas.find((x) => x.idContrato === +u.searchParams.get('id_contrato')); return j(f ? { uitContratoCompletoProjection: { ...f, desObjetoContrato: undefined, nroDescripcion: f.desContratacion }, uitContratoEtapaProjectionList: [{ nomEtapaContrato: 'ETAPA DE COTIZACIÓN', fecIni: f.fecIniCotizacion, fecFin: f.fecFinCotizacion }], uitContratoItemProjectionList: [{ codCubso: '76', nomCubso: 'Limpieza', descripcionItem: f.desObjetoContrato, cantidad: 1, nomUnidadMedida: 'Servicio', nomDistrito: 'LIMA/LIMA/LIMA' }] } : {}); }
  if (u.pathname.includes('/listar-archivos-contrato/')) return j([{ idContratoArchivo: 77, nombre: 'TDR.pdf' }]);
  if (u.pathname.includes('/descargar-archivo-contrato/')) { s.writeHead(200, { 'Content-Type': 'application/pdf' }); return s.end(pdf); }
  if (u.pathname.endsWith('/listar-departamento')) return j([{ codDepartamento: '15', nomDepartamento: 'LIMA' }]);
  if (u.pathname.endsWith('/listar-objeto-contratacion')) return j([{ idObjetoContrato: 2, nomObjetoContrato: 'Servicio' }]);
  if (u.pathname.endsWith('/releasesAfter')) return u.searchParams.get('c') ? j({ releases: releases.slice(2), links: {} }) : j({ releases: releases.slice(0, 2), links: { next: `http://contratacionesabiertas.oece.gob.pe${u.pathname}?c=1` } });
  if (u.pathname.includes('/record/')) return j({ records: [{ compiledRelease: releases.find((r) => u.pathname.endsWith(r.ocid)) }] });
  const t = JSON.stringify(respuestaIA);
  if (q.headers['x-goog-api-key'] === 'mala') return j({ error: { message: 'API key not valid' } }, 400);
  if (u.pathname.endsWith(':generateContent')) return j({ candidates: [{ content: { parts: [{ text: t }] } }] });
  if (u.pathname.endsWith('/messages')) return j({ content: [{ type: 'text', text: '```json\n' + t + '\n```' }] });
  if (u.pathname.endsWith('/chat/completions')) return j({ choices: [{ message: { content: t } }] });
  if (u.pathname.endsWith('/models')) return j({ models: [{ name: 'models/gemini-x', supportedGenerationMethods: ['generateContent'] }], data: [{ id: 'm1' }] });
  j({}, 404);
});
