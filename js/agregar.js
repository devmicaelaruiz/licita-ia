// Agregar oportunidades a mano: pegando una lista del SEACE o escribiendo una sola.
import { $, el } from './util.js';
import { ajustes, iaLista } from './ajustes.js';
import { agregarPropias, leerListaPegada } from './servicio.js';

export function iniciarAgregar(alTerminar) {
  const fLista = $('#f-lista'); const fUna = $('#f-una');
  const avisar = (id, texto, error) => { $(id).textContent = texto; $(id).className = error ? 'error' : ''; };

  fLista.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!iaLista()) { $('#aviso-lista').replaceChildren('Primero ', el('a', { href: '#ia' }, 'conecta tu IA'), '. Ella convierte el texto en una lista con filtros.'); return; }
    const boton = fLista.querySelector('.principal'); boton.disabled = true;
    avisar('#aviso-lista', 'Tu IA está leyendo la lista…');
    try {
      const nuevas = await leerListaPegada(ajustes.ia, fLista.texto.value, fLista.clase.value);
      avisar('#aviso-lista', ''); fLista.texto.value = '';
      alTerminar(nuevas.length === 1 ? nuevas[0] : null);
    } catch (err) { avisar('#aviso-lista', err.message, true); } finally { boton.disabled = false; }
  });

  fUna.addEventListener('submit', (e) => {
    e.preventDefault();
    try {
      const [nueva] = agregarPropias([Object.fromEntries(new FormData(fUna))]);
      fUna.reset(); avisar('#aviso-una', ''); alTerminar(nueva);
    } catch (err) { avisar('#aviso-una', err.message, true); }
  });
}
