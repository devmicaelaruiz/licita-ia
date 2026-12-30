// Oportunidades guardadas en este navegador, con su avance, notas y última evaluación.
import { $, almacen, boton, el, fecha, tiempoRestante } from './util.js';

const AVANCES = { revisar: 'Por revisar', preparando: 'Preparando', presentada: 'Presentada', descartada: 'Descartada' };
let guardadas = almacen.leer('seguimiento', []);
let abrir = () => {};

const misma = (a, b) => a.fuente === b.fuente && a.id === b.id;
export const buscarGuardada = (x) => guardadas.find((g) => misma(g, x));

function persistir() {
  const bien = almacen.guardar('seguimiento', guardadas);
  $('#n-seguimiento').textContent = guardadas.length ? ` (${guardadas.length})` : '';
  pintar(bien ? '' : 'El navegador no permitió guardar los cambios.');
}

export function alternar(x) {
  if (buscarGuardada(x)) guardadas = guardadas.filter((g) => !misma(g, x));
  else {
    const { fuente, id, titulo, entidad, codigo, cierre, url } = x;
    guardadas.push({ fuente, id, titulo, entidad, codigo, cierre, url, avance: 'revisar', notas: '', veredicto: null });
  }
  persistir();
}

export function anotarVeredicto(x, veredicto) {
  const g = buscarGuardada(x);
  if (g) { g.veredicto = veredicto; persistir(); }
}

const VEREDICTOS = { si: 'La evaluación dijo: sí puede participar', no: 'La evaluación dijo: no puede participar', falta: 'La evaluación dijo: falta información' };

function tarjeta(g) {
  const queda = tiempoRestante(g.cierre);
  const avance = el('select', { 'aria-label': 'Avance' }, Object.entries(AVANCES).map(([v, t]) => el('option', { value: v, selected: g.avance === v }, t)));
  avance.addEventListener('change', () => { g.avance = avance.value; persistir(); });
  const notas = el('textarea', { 'aria-label': 'Notas', placeholder: 'Notas: precio, documentos, pendientes…' });
  notas.value = g.notas;
  notas.addEventListener('change', () => { g.notas = notas.value; almacen.guardar('seguimiento', guardadas); });
  return el('li', { clase: 'tarjeta' },
    el('h3', {}, g.titulo || g.codigo),
    el('p', { clase: 'suave' }, [g.entidad, g.codigo].filter(Boolean).join(' · ')),
    el('p', { clase: queda?.urgente ? 'alerta' : '' }, queda ? `Quedan ${queda.texto}, hasta el ${fecha(g.cierre)}` : g.cierre ? `Cerró el ${fecha(g.cierre)}` : 'Plazo sin confirmar'),
    g.veredicto && el('p', { clase: `v-${g.veredicto}` }, VEREDICTOS[g.veredicto]),
    avance, notas,
    el('div', { clase: 'acciones' }, boton('Ver ficha', () => abrir(g)), boton('Quitar', () => alternar(g))));
}

function pintar(aviso = '') {
  const orden = [...guardadas].sort((a, b) => (a.avance === 'descartada') - (b.avance === 'descartada')
    || (Date.parse(a.cierre) || Infinity) - (Date.parse(b.cierre) || Infinity));
  $('#aviso-seguimiento').textContent = aviso || (guardadas.length ? '' : 'Todavía no guardas ninguna. En la ficha de una oportunidad, pulsa “Guardar en seguimiento”.');
  $('#lista-seguimiento').replaceChildren(...orden.map(tarjeta));
}

export function iniciarSeguimiento(alAbrir) { abrir = alAbrir; persistir(); }
