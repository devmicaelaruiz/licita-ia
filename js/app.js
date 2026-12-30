// Arranque y cambio de pantallas.
import { $ } from './util.js';
import { iaLista, iniciarAjustes } from './ajustes.js';
import { iniciarAgregar } from './agregar.js';
import { actualizarRubro, buscar, cambiarFuente, iniciarBusqueda } from './busqueda.js';
import { abrirFicha } from './ficha.js';
import { iniciarSeguimiento } from './seguimiento.js';

const PANTALLAS = ['buscar', 'agregar', 'seguimiento', 'empresa', 'ia'];
function mostrar() {
  const actual = PANTALLAS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'buscar';
  for (const p of PANTALLAS) {
    $(`#p-${p}`).hidden = p !== actual;
    const e = $(`nav a[href="#${p}"]`);
    if (p === actual) e.setAttribute('aria-current', 'page'); else e.removeAttribute('aria-current');
  }
  scrollTo(0, 0);
}
const marcarIA = () => { $('#estado-ia').textContent = iaLista() ? ' (conectada)' : ''; };

// Si otra web intenta mostrar esta página dentro de un marco, no se muestra nada.
if (window.top !== window.self) { document.body.replaceChildren(); throw new Error('No se permite abrir dentro de otra página.'); }

addEventListener('hashchange', mostrar);
iniciarAjustes((que) => { if (que === 'empresa') { actualizarRubro(); buscar(); } marcarIA(); });
iniciarSeguimiento((x) => { location.hash = '#buscar'; abrirFicha(x); });
iniciarAgregar((una) => { location.hash = '#buscar'; cambiarFuente('propias', true); if (una) abrirFicha(una); });
marcarIA(); mostrar(); iniciarBusqueda();
