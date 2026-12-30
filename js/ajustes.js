// Datos de la empresa y conexión con la IA.
import { $, almacen, el } from './util.js';
import { listarModelos } from './ia.js';

const PROVEEDORES = {
  gemini: { modelo: 'gemini-3.5-flash', nota: 'Crea tu clave en aistudio.google.com. En el nivel gratuito, Google puede usar lo que envías para mejorar sus productos.' },
  claude: { modelo: 'claude-sonnet-5-6', nota: 'Crea tu clave en platform.claude.com. El uso de la API se paga aparte de la suscripción.' },
  openai: { modelo: '', nota: 'Crea tu clave en platform.openai.com. El uso de la API se paga aparte de la suscripción.' },
  compatible: { modelo: '', nota: 'Este tipo de conexión no lee PDF: tendrás que pegar los requisitos como texto.' },
};

export const ajustes = { empresa: almacen.leer('empresa', {}), ia: almacen.leer('ia', null) };
export const empresaLista = () => Boolean(ajustes.empresa.rubros);
export const iaLista = () => Boolean(ajustes.ia?.modelo && ajustes.ia.clave);

const leer = (formulario) => Object.fromEntries([...new FormData(formulario)].map(([k, v]) => [k, v.trim()]));
function llenar(formulario, datos) {
  for (const campo of formulario.elements) {
    if (!campo.name || datos[campo.name] === undefined) continue;
    if (campo.type === 'checkbox') campo.checked = Boolean(datos[campo.name]); else campo.value = datos[campo.name];
  }
}

export function iniciarAjustes(alCambiar) {
  const fEmpresa = $('#f-empresa'); const fIA = $('#f-ia');

  llenar(fEmpresa, ajustes.empresa);
  fEmpresa.addEventListener('submit', (e) => {
    e.preventDefault();
    ajustes.empresa = leer(fEmpresa);
    $('#aviso-empresa').textContent = almacen.guardar('empresa', ajustes.empresa) ? 'Guardado.' : 'El navegador no permitió guardar. Los datos valen hasta que cierres la página.';
    alCambiar('empresa');
  });

  const mostrarNota = () => {
    const p = fIA.proveedor.value;
    $('#c-base').hidden = p !== 'compatible';
    $('#nota-ia').textContent = PROVEEDORES[p].nota;
  };
  const avisar = (texto, error) => { $('#aviso-ia').textContent = texto; $('#aviso-ia').className = error ? 'error' : ''; };
  llenar(fIA, ajustes.ia ?? { proveedor: 'gemini', modelo: PROVEEDORES.gemini.modelo });
  mostrarNota();
  fIA.proveedor.addEventListener('change', () => {
    fIA.modelo.value = PROVEEDORES[fIA.proveedor.value].modelo; fIA.clave.value = ''; $('#modelos').replaceChildren(); avisar(''); mostrarNota();
  });
  $('#probar-ia').addEventListener('click', async () => {
    avisar('Probando…');
    try {
      const modelos = await listarModelos(leer(fIA));
      $('#modelos').replaceChildren(...modelos.map((m) => el('option', { value: m })));
      const conocido = !modelos.length || modelos.includes(fIA.modelo.value);
      avisar(conocido ? 'La clave funciona. Pulsa Guardar.' : 'La clave funciona. Elige un modelo de la lista y pulsa Guardar.');
      if (!conocido) fIA.modelo.value = '';
    } catch (e) { avisar(e.message, true); }
  });
  fIA.addEventListener('submit', (e) => {
    e.preventDefault();
    ajustes.ia = leer(fIA);
    if (!iaLista()) { avisar('Falta la clave o el modelo.', true); return; }
    almacen.guardar('ia', ajustes.ia.recordar ? ajustes.ia : { ...ajustes.ia, clave: '' });
    avisar(ajustes.ia.recordar ? 'Guardado.' : 'Listo. Tendrás que escribir la clave otra vez cuando recargues la página.');
    alCambiar('ia');
  });
}
