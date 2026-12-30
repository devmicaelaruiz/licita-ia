// Arranque: primero la contraseña; el resto de la página se carga después.
import { pedirAcceso } from './acceso.js';

// Si otra web intenta mostrar esta página dentro de un marco, no se muestra nada.
if (window.top !== window.self) { document.body.replaceChildren(); throw new Error('No se permite abrir dentro de otra página.'); }

pedirAcceso(() => import('./principal.js'));
