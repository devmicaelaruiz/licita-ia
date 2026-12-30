// Pantalla de entrada con contraseña, bloqueo automático y opciones de seguridad.
import { $, descargarArchivo } from './util.js';
import { abrir, borrarTodo, cambiarClave, copia, crear, disponible, existe, LUGAR, pendientes, restaurar, revisarClave, siFalla } from './boveda.js';

const INACTIVIDAD = 15 * 60000;
const avisar = (donde, texto, error = true) => { $(donde).textContent = texto; $(donde).className = error ? 'error' : ''; };

// Recargar vacía la memoria: ni los datos ni la llave quedan en la página.
export async function bloquear() {
  document.activeElement?.blur(); // guarda la nota que se estaba escribiendo
  await pendientes();
  location.reload();
}

function vigilar() {
  let ultima = Date.now();
  const revisar = () => { if (Date.now() - ultima > INACTIVIDAD) bloquear(); };
  // Primero se revisa: al volver tras horas de ausencia, el primer toque bloquea en vez de renovar el plazo.
  for (const e of ['pointerdown', 'keydown', 'wheel', 'touchmove']) addEventListener(e, () => { revisar(); ultima = Date.now(); }, { passive: true, capture: true });
  document.addEventListener('visibilitychange', revisar);
  setInterval(revisar, 15000);
  // Si otra pestaña guarda cambios, esta se bloquea para no pisarlos con datos viejos.
  addEventListener('storage', (e) => { if (e.key === LUGAR || e.key === null) location.reload(); });
}

function pedirBorrado() {
  if (!confirm('Se borrarán tu empresa, tu clave de IA, tu seguimiento y tus listas de este navegador. No se puede deshacer. ¿Borrar todo?')) return;
  borrarTodo(); location.reload();
}

// Muestra la entrada y llama a alEntrar cuando la contraseña es correcta.
export function pedirAcceso(alEntrar) {
  const f = $('#f-acceso'); const nueva = !existe();
  if (!disponible()) { f.hidden = true; avisar('#aviso-acceso', 'Este navegador no puede cifrar tus datos en esta dirección. Abre la página con https:// y un navegador actualizado.'); return; }
  $('#titulo-acceso').textContent = nueva ? 'Crea tu contraseña' : 'Escribe tu contraseña';
  $('#texto-acceso').textContent = nueva
    ? 'Protege tu empresa, tu clave de IA y tu seguimiento en este navegador. Nadie puede recuperarla por ti: guárdala en un lugar seguro.'
    : 'Tus datos están cifrados en este navegador.';
  $('#c-repetir').hidden = !nueva; f.repetir.required = nueva;
  f.clave.autocomplete = nueva ? 'new-password' : 'current-password';
  f.querySelector('.principal').textContent = nueva ? 'Crear y entrar' : 'Entrar';
  $('#olvide').hidden = nueva;
  $('#borrar-acceso').addEventListener('click', pedirBorrado);
  f.clave.focus();

  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const clave = f.clave.value;
    const problema = nueva && revisarClave(clave, f.repetir.value);
    if (problema) { avisar('#aviso-acceso', problema); return; }
    const b = f.querySelector('.principal'); b.disabled = true;
    avisar('#aviso-acceso', nueva ? 'Creando…' : 'Abriendo…', false);
    try {
      await (nueva ? crear(clave) : abrir(clave));
      f.reset(); $('#p-acceso').remove(); $('#app').hidden = false;
      vigilar(); await alEntrar();
    } catch (err) { avisar('#aviso-acceso', err.message); b.disabled = false; f.clave.select(); }
  });

  const r = $('#f-restaurar');
  r.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!nueva && !confirm('La copia reemplazará lo que hay guardado en este navegador. ¿Continuar?')) return;
    avisar('#aviso-restaurar', 'Revisando la copia…', false);
    try { await restaurar(await r.archivo.files[0].text(), r.clave.value); location.reload(); } catch (err) { avisar('#aviso-restaurar', err.message); }
  });
}

export function iniciarSeguridad() {
  siFalla((texto) => { $('#aviso-global').textContent = texto; $('#aviso-global').hidden = false; });
  $('#bloquear').addEventListener('click', bloquear);
  $('#borrar-todo').addEventListener('click', pedirBorrado);
  $('#descargar-copia').addEventListener('click', async () => {
    descargarArchivo(new Blob([await copia()], { type: 'application/json' }), `copia-buscador-seace-${new Date().toISOString().slice(0, 10)}.json`);
  });
  const f = $('#f-clave');
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const problema = revisarClave(f.nueva.value, f.repetir.value);
    if (problema) { avisar('#aviso-clave', problema); return; }
    avisar('#aviso-clave', 'Cambiando…', false);
    try { await cambiarClave(f.actual.value, f.nueva.value); f.reset(); avisar('#aviso-clave', 'Contraseña cambiada. Las copias anteriores siguen abriendo con la contraseña de antes.', false); } catch (err) { avisar('#aviso-clave', err.message); }
  });
}
