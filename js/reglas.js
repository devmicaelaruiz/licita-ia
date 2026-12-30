// Revisión gratuita sin IA y pasos para postular. No reemplaza leer las bases.
import { normalizar } from './comun.js';

const COMUNES = new Set('para por con los las del una que servicio servicios bien bienes adquisicion contratacion compra venta segun otros general empresa suministro instalacion'.split(' '));
const raiz = (p) => p.replace(/(es|s)$/, '').slice(0, 8);
const palabras = (t) => new Set(normalizar(t).split(/[^a-z0-9ñ]+/).filter((p) => p.length > 3 && !COMUNES.has(p)).map(raiz));

// Palabras del rubro de la empresa que aparecen en un texto.
export function afinidad(texto, rubros) {
  const pedido = palabras(texto);
  const vistas = new Set();
  return normalizar(rubros).split(/[^a-z0-9ñ]+/).filter((p) => p.length > 3 && !COMUNES.has(p))
    .filter((p) => { const r = raiz(p); if (vistas.has(r) || !pedido.has(r)) return false; vistas.add(r); return true; });
}

export function revisarReglas(d, e, ahora = Date.now()) {
  const r = [];
  const pon = (requisito, estado, evidencia) => r.push({ requisito, estado, evidencia, origen: 'Regla general' });
  const uit = Number(e.uit) || 5500;

  if (d.estado === 'abierto') pon('Plazo abierto', 'cumple', d.cierre ? 'Todavía se reciben ofertas o cotizaciones.' : 'Todavía se reciben consultas. Mira en el SEACE la fecha límite para ofertar.');
  else if (d.estado === 'sin_confirmar') pon('Plazo abierto', 'por_confirmar', 'La fuente no publica la fecha límite. Revísala en el cronograma de la ficha SEACE.');
  else if (d.estado === 'por_abrir') pon('Plazo abierto', 'por_confirmar', 'Aún no empieza la recepción. Puedes ir preparando los documentos.');
  else pon('Plazo abierto', 'no_cumple', d.estado === 'en_evaluacion' ? 'La entidad ya está evaluando cotizaciones.' : 'El plazo terminó o el proceso ya cerró.');

  if (/^\d{11}$/.test(e.ruc ?? '')) pon('RUC activo y habido', 'por_confirmar', 'Confirma en la consulta RUC de SUNAT que figure activo y habido.');
  else pon('RUC activo y habido', 'por_confirmar', 'Falta un RUC de 11 dígitos en el perfil.');

  if (e.rnp === 'vigente') pon('RNP vigente', 'cumple', 'Según tu perfil. Verifica que el capítulo (bienes, servicios, obras) corresponda.');
  else if (d.fuente === 'menores') {
    pon('RNP vigente', 'por_confirmar',
      `Sin RNP solo puedes cotizar hasta 1 UIT (S/ ${uit.toLocaleString('es-PE')}), entrando con Clave SOL. Por encima, el RNP es obligatorio.`);
  } else pon('RNP vigente', e.rnp === 'no' ? 'no_cumple' : 'por_confirmar', 'Es obligatorio para licitaciones y concursos.');

  if (e.sancionada === 'si') pon('Sin impedimentos ni sanciones', 'no_cumple', 'Indicaste una inhabilitación o un impedimento vigente.');
  else pon('Sin impedimentos ni sanciones', e.sancionada === 'no' ? 'cumple' : 'por_confirmar',
    e.sancionada === 'no' ? 'Según tu perfil. Incluye también a socios, representantes y ciertos parientes de autoridades.' : 'Falta confirmarlo en tu perfil.');

  const pedido = palabras([d.titulo, ...(d.items ?? []).flatMap((i) => [i.nombre, i.descripcion])].join(' '));
  const oferta = palabras(`${e.rubros ?? ''} ${e.experiencia ?? ''}`);
  const comunes = [...oferta].filter((p) => pedido.has(p));
  if (!oferta.size) pon('Tu rubro coincide con lo pedido', 'por_confirmar', 'Completa qué vende tu empresa en el perfil.');
  else pon('Tu rubro coincide con lo pedido', 'por_confirmar',
    comunes.length ? 'Hay palabras en común entre tu rubro y lo pedido. Lee el requerimiento para confirmarlo.'
      : 'No encontré palabras en común entre tu rubro y lo pedido. Puede ser otra forma de nombrarlo.');
  return r;
}

export function pasosPara(d) {
  if (d.fuente === 'menores') {
    return [
      'Descarga y lee completo el requerimiento (TDR o especificaciones técnicas).',
      'Si algo no está claro, registra tu consulta en el SEACE antes de que cierre la etapa de consultas.',
      'Entra al acceso para proveedores con tu usuario RNP. Sin RNP, entra con Clave SOL y solo hasta 1 UIT.',
      'Prepara lo que pida la entidad: normalmente declaración jurada de cumplimiento, carta CCI, sustento del TDR y oferta económica (hasta 50 MB).',
      'Pulsa Cotizar, llena los requerimientos técnicos mínimos, los montos y la vigencia, y envía antes de la hora de cierre.',
      'Vuelve a entrar después del cierre: si piden subsanar un documento, hay una fecha límite para hacerlo.',
    ];
  }
  return [
    'Abre la ficha del proceso en el SEACE y confirma el cronograma y la hora límite.',
    'Descarga las bases. Si ya hubo consultas, usa las bases integradas, que son las definitivas.',
    'Comprueba los requisitos de calificación: habilitación, experiencia, personal clave y equipamiento. Si falta uno, evalúa un consorcio.',
    'Regístrate como participante en el SEACE con tu usuario RNP dentro del plazo.',
    'Presenta consultas u observaciones si un requisito es confuso o parece desproporcionado.',
    'Arma la oferta con todos los anexos firmados y preséntala por el SEACE antes de la hora límite.',
  ];
}

// Hechos que ninguna respuesta de la IA puede contradecir.
export function veredictoFinal(veredicto, reglas) {
  if (reglas.some((x) => x.estado === 'no_cumple')) return 'no';
  return ['si', 'no', 'falta'].includes(veredicto) ? veredicto : 'falta';
}

export function evaluarSinIA(d, e) {
  const requisitos = revisarReglas(d, e);
  const bloqueos = requisitos.filter((x) => x.estado === 'no_cumple');
  return {
    modo: 'basico',
    veredicto: veredictoFinal('falta', requisitos),
    resumen: bloqueos.length
      ? `Por ahora no puedes participar: ${bloqueos.map((b) => b.evidencia).join(' ')}`
      : 'No encontré un impedimento con las reglas generales, pero nadie ha leído todavía el requerimiento. Conecta tu IA para comparar tu empresa con lo que piden.',
    requisitos, falta: [], pasos: pasosPara(d), documentos: [], riesgos: [], leido: [],
  };
}
