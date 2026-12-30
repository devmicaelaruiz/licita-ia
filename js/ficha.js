// Detalle de una oportunidad y evaluación de la empresa.
import { $, boton, descargarArchivo, el, enlace, ESTADOS, fecha, tiempoRestante } from './util.js';
import { ajustes, empresaLista, iaLista } from './ajustes.js';
import { detalle, evaluar as pedirEvaluacion, preparar } from './servicio.js';
import { alternar, anotarVeredicto, buscarGuardada } from './seguimiento.js';
import { aBloques, revisionFinal } from './propuesta.js';
import { crearWord } from './word.js';

const CUMPLE = { cumple: 'Cumple', no_cumple: 'No cumple', por_confirmar: 'Por confirmar' };
const VEREDICTO = { si: 'Sí puede participar', no: 'No puede participar', falta: 'Falta información para decir sí' };
let turno = 0;

const lista = (titulo, textos, ordenada) => (textos?.length
  ? [el('h3', {}, titulo), el(ordenada ? 'ol' : 'ul', {}, textos.map((t) => el('li', {}, t)))] : []);

// Recordatorio para el calendario, con avisos 24 y 3 horas antes del cierre.
export function crearRecordatorio({ titulo, codigo, cierre, url }, ahora = new Date()) {
  const marca = (f) => new Date(f).toISOString().replace(/[-:]|\.\d{3}/g, '');
  const texto = (t) => String(t ?? '').replace(/\\/g, '\\\\').replace(/([,;])/g, '\\$1').replace(/\s+/g, ' ').trim();
  const doblar = (l) => l.match(/.{1,60}/gsu).join('\r\n ');
  const aviso = (h) => ['BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Cierre SEACE', `TRIGGER:-PT${h}H`, 'END:VALARM'];
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Buscador SEACE//ES', 'BEGIN:VEVENT', `UID:${texto(codigo)}@buscador-seace`,
    `DTSTAMP:${marca(ahora)}`, `DTSTART:${marca(cierre)}`, `SUMMARY:Cierra: ${texto(titulo)}`, `DESCRIPTION:${texto(codigo)} ${texto(url)}`,
    ...aviso(24), ...aviso(3), 'END:VEVENT', 'END:VCALENDAR'].map(doblar).join('\r\n');
}
const descargarRecordatorio = (datos) => descargarArchivo(new Blob([crearRecordatorio(datos)], { type: 'text/calendar' }), 'cierre-seace.ics');

function verResultado(r) {
  return [
    el('p', { clase: `veredicto v-${r.veredicto}` }, VEREDICTO[r.veredicto]),
    el('p', {}, r.resumen),
    r.leido?.length ? el('p', { clase: 'suave' }, `Documentos leídos: ${r.leido.join(', ')}`) : null,
    ...(r.avisos ?? []).map((a) => el('p', { clase: 'alerta' }, a)),
    ...lista('Qué hacer para postular', r.pasos, true),
    ...lista('Te falta conseguir o confirmar', r.falta),
    ...lista('Documentos que debes presentar', r.documentos),
    el('h3', {}, 'Requisitos revisados'),
    el('ul', { clase: 'requisitos' }, r.requisitos.map((q) => el('li', {},
      el('b', { clase: q.estado }, CUMPLE[q.estado]), ` · ${q.requisito}`,
      el('small', {}, [q.evidencia, q.origen].filter(Boolean).join(' · '))))),
    ...lista('Ten cuidado con', r.riesgos),
    el('p', { clase: 'suave' }, 'Es una ayuda para decidir. Lo que vale son las bases y la ficha del SEACE.'),
  ].filter(Boolean);
}

// Lo que la persona debe completar se resalta para que no se envíe por error.
const conMarcas = (t) => t.split(/(\[COMPLETAR[^\]]*\])/).filter(Boolean).map((p) => (p.startsWith('[COMPLETAR') ? el('mark', {}, p) : p));

function verPropuesta(p, datos) {
  const bloques = aBloques(p, datos);
  const cuerpo = []; let abierta = null;
  for (const b of bloques) {
    if (b.tipo === 'punto') { if (!abierta) cuerpo.push(abierta = el('ul', {})); abierta.append(el('li', {}, conMarcas(b.texto))); continue; }
    abierta = null;
    cuerpo.push(el(b.tipo === 'parrafo' ? 'p' : b.tipo === 'titulo' ? 'h3' : 'h4', {}, conMarcas(b.texto)));
  }
  return [
    ...p.avisos.map((a) => el('p', { clase: 'alerta' }, a)),
    el('p', { clase: 'suave' }, `Es un borrador hecho con: ${p.leido.join(', ')}. Completa lo resaltado y compara todo con las bases antes de firmar.`),
    el('div', { clase: 'acciones' }, boton('Descargar en Word', () => descargarArchivo(crearWord(bloques), 'borrador-propuesta.docx'), 'principal')),
    ...cuerpo,
  ];
}

function panelEvaluacion(x, d, titulo) {
  const salida = el('div', { 'aria-live': 'polite' });
  const archivos = el('input', { type: 'file', id: 'archivos', accept: '.pdf,.docx', multiple: true });
  const texto = el('textarea', { id: 'texto-extra', placeholder: 'Opcional: pega aquí los requisitos' });
  const adjuntar = el('details', { open: x.fuente !== 'menores' },
    el('summary', {}, x.fuente === 'menores' ? 'Agregar otros documentos o texto' : 'Adjunta el requerimiento o las bases que descargaste del SEACE'),
    el('label', {}, 'Archivos PDF o Word, hasta 3', archivos), el('label', {}, 'Texto', texto));
  const ejecutar = async (conIA, espera, tarea) => {
    if (!empresaLista()) { location.hash = '#empresa'; return; }
    if (conIA && !iaLista()) { location.hash = '#ia'; return; }
    botones.forEach((b) => { b.disabled = true; });
    salida.replaceChildren(el('p', {}, espera));
    try {
      salida.replaceChildren(...await tarea({ x, titulo, empresa: ajustes.empresa, ia: conIA ? ajustes.ia : null, texto: texto.value, archivos: [...archivos.files] }));
    } catch (e) { salida.replaceChildren(el('p', { clase: 'error' }, e.message)); } finally { botones.forEach((b) => { b.disabled = false; }); }
  };
  const evaluar = async (pedido) => { const r = await pedirEvaluacion(pedido); anotarVeredicto(x, r.veredicto); return verResultado(r); };
  const botones = [
    boton('Evaluar con mi IA', () => ejecutar(true, 'Tu IA está leyendo los documentos. Puede tardar uno o dos minutos…', evaluar), 'principal'),
    boton('Preparar mi propuesta', () => ejecutar(true, 'Tu IA está armando el borrador. Puede tardar unos minutos…', async (p) => verPropuesta(await preparar(p), x))),
    boton('Revisión básica sin IA', () => ejecutar(false, 'Revisando…', evaluar)),
  ];
  const revision = revisionFinal(x.fuente === 'propias' ? d.clase : x.fuente);
  return el('section', { clase: 'evaluacion' },
    el('h3', {}, '¿Mi empresa puede participar?'),
    el('div', { clase: 'acciones' }, botones), adjuntar,
    x.fuente === 'menores' && !d.archivos.length ? el('p', { clase: 'suave' }, 'El SEACE no mostró el requerimiento. Adjúntalo si lo tienes.') : null,
    salida,
    el('details', {}, el('summary', {}, 'Lista de revisión antes de enviar'),
      el('ul', {}, revision.puntos.map((t) => el('li', {}, t))),
      el('p', { clase: 'suave' }, 'Basada en las guías de licitacionesperu.pe:'),
      el('div', { clase: 'acciones' }, revision.guias.map(([n, u]) => enlace(n, u)))));
}

export async function abrirFicha(x) {
  const mio = ++turno;
  const panel = $('#ficha');
  document.querySelectorAll('.resultado').forEach((r) => r.setAttribute('aria-current', String(r.dataset.id === x.id)));
  panel.replaceChildren(el('p', { role: 'status' }, 'Cargando la ficha…'));
  document.body.classList.add('viendo-ficha');
  panel.focus({ preventScroll: true }); panel.scrollTop = 0;
  if (matchMedia('(max-width: 860px)').matches) scrollTo(0, 0);
  const volver = boton('Volver a los resultados', () => { document.body.classList.remove('viendo-ficha'); }, 'volver');
  let d;
  try { d = await detalle(x); } catch (e) {
    if (mio === turno) panel.replaceChildren(volver, el('h2', {}, x.titulo ?? ''), el('p', { clase: 'error' }, e.message), el('div', { clase: 'acciones' }, enlace('Abrir en el SEACE', x.url)));
    return;
  }
  if (mio !== turno) return;
  const titulo = x.titulo || d.titulo || d.codigo;
  const datos = { ...x, ...d, titulo, entidad: d.entidad || x.entidad, codigo: d.codigo || x.codigo, fuente: x.fuente, id: x.id };
  const queda = tiempoRestante(d.cierre);
  const textoGuardar = () => (buscarGuardada(datos) ? 'Quitar de seguimiento' : 'Guardar en seguimiento');
  const guardar = boton(textoGuardar(), () => { alternar(datos); guardar.textContent = textoGuardar(); });
  panel.replaceChildren(volver,
    el('p', { clase: 'suave' }, [datos.entidad, datos.codigo].filter(Boolean).join(' · ')),
    el('h2', {}, titulo),
    el('p', { clase: 'plazo' }, el('span', { clase: `estado ${d.estado}` }, ESTADOS[d.estado]),
      d.cierre ? (queda ? ` · quedan ${queda.texto}, hasta el ${fecha(d.cierre)}` : ` · cerró el ${fecha(d.cierre)}`) : `${Date.parse(d.consultas) > Date.now() ? ` · consultas hasta el ${fecha(d.consultas)}` : ''} · mira la fecha límite para ofertar en el SEACE`),
    el('div', { clase: 'acciones' }, guardar, queda && boton('Recordatorio', () => descargarRecordatorio(datos)),
      d.archivos.slice(0, 6).map((a) => enlace(a.nombre, a.url)),
      enlace(x.fuente === 'menores' ? 'Ver en el SEACE' : 'Buscar en el SEACE', d.url),
      queda && d.urlPostular && d.urlPostular !== d.url && enlace('Entrar a cotizar', d.urlPostular)),
    panelEvaluacion(datos, d, titulo),
    ...lista('Cronograma', d.etapas.map((e) => `${e.nombre || 'Etapa'}: ${fecha(e.inicio) ?? 'sin fecha'} a ${fecha(e.fin) ?? 'sin fecha'}`)),
    ...lista('Qué piden', d.items.map((i) => [i.descripcion || i.nombre, i.cantidad && `${i.cantidad} ${i.unidad ?? ''}`.trim(), i.lugar].filter(Boolean).join(' · '))));
}
