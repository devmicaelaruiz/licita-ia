// Datos de la empresa y conexión con la IA.
import { $, almacen, el, enlace } from './util.js';
import { listarModelos } from './ia.js';

// Pasos para sacar la clave de cada proveedor. Los sitios pueden cambiar el nombre de algún botón.
const PROVEEDORES = {
  gemini: { modelo: 'gemini-3.5-flash', web: 'https://aistudio.google.com/apikey', pasos: ['Entra con tu cuenta de Google.', 'Pulsa el botón para crear una clave API y cópiala.', 'Pégala abajo, pulsa Probar clave y luego Guardar.'], nota: 'Tiene nivel gratuito. En ese nivel, Google puede usar lo que envías para mejorar sus productos.' },
  claude: { modelo: 'claude-sonnet-5-6', web: 'https://platform.claude.com', pasos: ['Crea una cuenta de desarrollador y carga saldo.', 'En API keys, crea una clave y cópiala.', 'Pégala abajo, pulsa Probar clave y luego Guardar.'], nota: 'El uso de la API se paga aparte de la suscripción de Claude.' },
  openai: { modelo: '', web: 'https://platform.openai.com/api-keys', pasos: ['Entra con tu cuenta y carga saldo.', 'Crea una clave secreta y cópiala.', 'Pégala abajo, pulsa Probar clave, elige un modelo y luego Guardar.'], nota: 'El uso de la API se paga aparte de la suscripción de ChatGPT.' },
  compatible: { modelo: '', pasos: ['Elige el servicio y crea la clave en su página.', 'Pégala abajo, pulsa Probar clave, elige un modelo y luego Guardar.'], nota: 'Esta conexión no lee PDF: tendrás que pegar los requisitos como texto.' },
};
const SERVICIOS = { groq: 'https://console.groq.com/keys', openrouter: 'https://openrouter.ai/keys', mistral: 'https://console.mistral.ai', deepseek: 'https://platform.deepseek.com', together: 'https://api.together.ai' };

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
    $('#aviso-empresa').textContent = almacen.guardar('empresa', ajustes.empresa) ? 'Guardado.' : 'No se pudo guardar.';
    alCambiar('empresa');
  });

  const mostrarNota = () => {
    const p = fIA.proveedor.value;
    $('#c-base').hidden = p !== 'compatible';
    const web = PROVEEDORES[p].web ?? Object.entries(SERVICIOS).find(([n]) => fIA.base.value.includes(n))[1];
    $('#nota-ia').replaceChildren(el('ol', {}, PROVEEDORES[p].pasos.map((t) => el('li', {}, t))), enlace('Abrir la página para crear la clave', web), el('p', { clase: 'suave' }, PROVEEDORES[p].nota));
  };
  const avisar = (texto, error) => { $('#aviso-ia').textContent = texto; $('#aviso-ia').className = error ? 'error' : ''; };
  llenar(fIA, ajustes.ia ?? { proveedor: 'gemini', modelo: PROVEEDORES.gemini.modelo });
  mostrarNota();
  fIA.base.addEventListener('change', () => { fIA.clave.value = ''; mostrarNota(); });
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
    almacen.guardar('ia', ajustes.ia);
    avisar('Guardado y cifrado con tu contraseña.');
    alCambiar('ia');
  });
}
