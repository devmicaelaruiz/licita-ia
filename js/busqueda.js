// Filtros, resultados y comprobación de las fuentes oficiales.
import { $, boton, el, ESTADOS, fecha, tiempoRestante } from './util.js';
import { ajustes, empresaLista } from './ajustes.js';
import { borrarPropias, buscar as consultar, catalogos, estadoFuentes, hayPropias } from './servicio.js';
import { abrirFicha } from './ficha.js';

const CAMPOS = ['q', 'estado', 'cierra_en', 'objeto', 'departamento', 'entidad', 'desde', 'hasta', 'orden'];
const PROPIOS = { menores: { estado: 'abierto', orden: 'cierre' }, procesos: { estado: 'abierto', orden: 'publicado' }, propias: { estado: 'todos', orden: 'cierre' } };
let fuente = 'procesos'; let pagina = 1; let turno = 0;
const REGIONES = 'Amazonas,Áncash,Apurímac,Arequipa,Ayacucho,Cajamarca,Callao,Cusco,Huancavelica,Huánuco,Ica,Junín,La Libertad,Lambayeque,Lima,Loreto,Madre de Dios,Moquegua,Pasco,Piura,Puno,San Martín,Tacna,Tumbes,Ucayali'.split(',');
let catalogo = { departamentos: [], objetos: [] };

const f = () => $('#filtros').elements;
const numero = (n) => n.toLocaleString('es-PE');

function opciones(lista) {
  const valor = (o, ...patrones) => { for (const p of patrones) { const k = Object.keys(o).find((c) => p.test(c) && o[c] != null); if (k) return String(o[k]); } return null; };
  return lista.map((o) => [valor(o, /^cod/i, /^id/i), valor(o, /^nom/i, /^des/i)]).filter(([v, t]) => v && t);
}
function llenarSelect(select, primera, pares) {
  const previo = select.value;
  select.replaceChildren(el('option', { value: '' }, primera), ...pares.map(([v, t]) => el('option', { value: v }, t)));
  select.value = previo; if (select.selectedIndex < 0) select.value = '';
  select.disabled = !pares.length;
}
function pintarCatalogo() {
  const menores = fuente === 'menores';
  const regiones = opciones(catalogo.departamentos);
  llenarSelect(f().departamento, 'Todo el Perú', fuente === 'propias' ? [] : menores ? regiones : REGIONES.map((t) => [t, t]));
  llenarSelect(f().objeto, 'Todos', menores ? opciones(catalogo.objetos) : [['bienes', 'Bienes'], ['servicios', 'Servicios'], ['obras', 'Obras']]);
}

function fila(x) {
  const queda = tiempoRestante(x.cierre);
  return el('button', { type: 'button', clase: 'resultado', 'data-id': x.id, clic: () => abrirFicha(x) },
    el('b', {}, x.titulo || x.codigo || 'Sin descripción'),
    el('span', {}, x.entidad ?? ''),
    el('span', { clase: 'datos' },
      el('span', { clase: `estado ${x.estado}` }, ESTADOS[x.estado]),
      x.cierre && el('span', { clase: queda?.urgente ? 'alerta' : '' }, queda ? `Quedan ${queda.texto} · ${fecha(x.cierre)}` : `Cerró: ${fecha(x.cierre)}`),
      !x.cierre && Date.parse(x.consultas) > Date.now() && el('span', {}, `Consultas hasta ${fecha(x.consultas)}`),
      x.monto && el('span', {}, `${x.moneda} ${numero(x.monto)}`), x.objeto && el('span', {}, x.objeto)),
    x.coincide?.length ? el('span', { clase: 'coincide' }, `De tu rubro: ${x.coincide.join(', ')}`) : null);
}

async function comprobarFuentes(caja) {
  caja.replaceChildren(el('p', { role: 'status' }, 'Comprobando las fuentes oficiales…'));
  const informe = (await estadoFuentes()).map((x) => [x.bien, `${x.bien ? 'BIEN' : 'FALLO'} · ${x.nombre}: ${x.detalle}`]);
  const copiar = boton('Copiar resultado', async () => {
    try { await navigator.clipboard.writeText(informe.map(([, t]) => t).join('\n')); copiar.textContent = 'Copiado'; } catch { copiar.textContent = 'Selecciona el texto y cópialo'; }
  });
  caja.replaceChildren(el('ul', {}, informe.map(([bien, t]) => el('li', { clase: bien ? '' : 'error' }, t))), copiar);
}

function mostrarFallo(e) {
  const caja = el('div', {});
  $('#resultados').replaceChildren(el('div', { clase: 'fallo' },
    el('h2', {}, 'No pude traer los resultados'), el('p', {}, e.message),
    e.bloqueado ? el('p', {}, 'Puedes seguir igual: busca en la página oficial, copia los resultados y pégalos aquí. Los filtros, el seguimiento y la evaluación funcionan con esa lista.') : null,
    el('div', { clase: 'acciones' },
      e.bloqueado ? el('a', { clase: 'boton principal', href: '#agregar' }, 'Pegar resultados del SEACE') : null,
      boton('Intentar otra vez', () => buscar()), boton('Ver qué falla', () => comprobarFuentes(caja))), caja));
}

export async function buscar() {
  const mio = ++turno;
  const filtros = Object.fromEntries(CAMPOS.map((c) => [c, f()[c].value.trim()]));
  $('#mis-listas').hidden = fuente !== 'propias';
  $('#resumen').textContent = fuente === 'propias' ? '' : 'Consultando la fuente oficial…';
  $('#resultados').setAttribute('aria-busy', 'true');
  try {
    const r = await consultar(filtros, { fuente, pagina, rubros: ajustes.empresa.rubros, soloRubro: f().solo_rubro.checked });
    if (mio !== turno) return;
    pagina = r.pagina;
    if (fuente === 'propias' && !hayPropias()) {
      $('#resumen').textContent = 'Todavía no agregas oportunidades.';
      $('#paginas').hidden = true;
      $('#resultados').replaceChildren(el('div', { clase: 'fallo' }, el('a', { clase: 'boton principal', href: '#agregar' }, 'Agregar la primera')));
      return;
    }
    const partes = [r.total ? `${numero(r.total)} ${r.total === 1 ? 'resultado' : 'resultados'}.` : 'No hay resultados con estos filtros. Prueba otra palabra o el estado “Todos”.'];
    if (r.incompleto) partes.push(`Revisé los primeros ${numero(r.revisados)}${r.totalFuente ? ` de ${numero(r.totalFuente)}` : ''}; agrega filtros para no perder ninguno.`);
    if (r.actualizado) {
      partes.push(`Datos del OECE al ${fecha(r.actualizado).replace(/\.$/, '')}.`);
      if (Date.now() - Date.parse(r.actualizado) > 3 * 864e5) partes.push('Están atrasados: confirma en el SEACE.');
      if (filtros.estado === 'abierto') partes.push('“Abierto” son los que aún reciben consultas. En “Plazo sin confirmar” hay otros que podrían seguir recibiendo ofertas.');
    }
    $('#resumen').textContent = partes.join(' ');
    $('#resultados').replaceChildren(...r.resultados.map(fila));
    $('#paginas').hidden = r.paginas < 2;
    $('#pagina').textContent = `${r.pagina} de ${r.paginas}`;
    $('#anterior').disabled = r.pagina < 2; $('#siguiente').disabled = r.pagina >= r.paginas;
  } catch (e) {
    if (mio !== turno) return;
    $('#resumen').textContent = ''; $('#paginas').hidden = true; mostrarFallo(e);
  } finally { if (mio === turno) $('#resultados').removeAttribute('aria-busy'); }
}

export function actualizarRubro() {
  const lista = empresaLista();
  f().solo_rubro.disabled = !lista;
  if (!lista) f().solo_rubro.checked = false;
  $('#guia').hidden = lista;
}

const irA = (n) => { pagina = n; buscar(); $('#resumen').scrollIntoView({ block: 'nearest' }); };

export function cambiarFuente(nueva, sinFiltros = false) {
  if (sinFiltros) $('#filtros').reset();
  fuente = nueva;
  document.body.classList.remove('viendo-ficha');
  document.querySelectorAll('[data-fuente]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.fuente === nueva)));
  Object.entries(PROPIOS[fuente]).forEach(([k, v]) => { f()[k].value = v; });
  f().departamento.value = ''; f().objeto.value = '';
  pintarCatalogo(); irA(1);
}

export function iniciarBusqueda() {
  $('#filtros').addEventListener('submit', (e) => { e.preventDefault(); document.body.classList.remove('viendo-ficha'); irA(1); });
  $('#limpiar').addEventListener('click', () => { $('#filtros').reset(); Object.entries(PROPIOS[fuente]).forEach(([k, v]) => { f()[k].value = v; }); irA(1); });
  f().solo_rubro.addEventListener('change', () => irA(1));
  document.querySelectorAll('[data-fuente]').forEach((b) => b.addEventListener('click', () => cambiarFuente(b.dataset.fuente)));
  $('#vaciar').addEventListener('click', () => { if (confirm('¿Borrar todas las oportunidades que agregaste? Las que están en seguimiento también dejarán de abrir su ficha.')) { borrarPropias(); irA(1); } });
  $('#probar-fuentes').addEventListener('click', () => comprobarFuentes($('#estado-fuentes')));
  $('#anterior').addEventListener('click', () => irA(pagina - 1));
  $('#siguiente').addEventListener('click', () => irA(pagina + 1));
  Object.entries(PROPIOS[fuente]).forEach(([k, v]) => { f()[k].value = v; });
  pintarCatalogo(); actualizarRubro(); buscar();
  catalogos().then((c) => { catalogo = c; pintarCatalogo(); }).catch(() => {});
}
