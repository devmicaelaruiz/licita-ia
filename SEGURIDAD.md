# Seguridad del Buscador SEACE

Este documento usa la norma ISO/IEC 27001:2022 como guía. **No es un certificado.** La norma certifica el sistema de gestión de una organización, después de una auditoría de un organismo acreditado. Ningún código cumple la norma por sí solo.

## Controles del Anexo A que la página aplica

| Control | Cómo se aplica | Dónde |
| --- | --- | --- |
| 5.15 Control de acceso | Los datos guardados solo se abren con la contraseña | `js/acceso.js` |
| 5.17 Información de autenticación | Mínimo 12 caracteres; la contraseña nunca se guarda ni se envía | `js/boveda.js` |
| 5.34 Privacidad | Sin servidor, sin cookies y sin analítica; los datos solo salen hacia la IA que elige la persona | `js/ia.js` |
| 7.7 Pantalla limpia | Botón para bloquear y bloqueo automático a los 15 minutos sin uso | `js/acceso.js` |
| 8.5 Autenticación segura | Cada intento obliga a repetir 600 000 vueltas de PBKDF2-SHA256, la cantidad que recomienda OWASP | `js/boveda.js` |
| 8.10 Eliminación de información | Opción “Borrar todo” | Pantalla Seguridad |
| 8.12 Prevención de fuga de datos | La página solo puede conectarse con una lista cerrada de direcciones | `index.html` |
| 8.13 Copias de seguridad | Copia cifrada que se descarga y se restaura | Pantalla Seguridad |
| 8.24 Criptografía | AES-GCM de 256 bits, con un valor aleatorio nuevo en cada guardado | `js/boveda.js` |
| 8.26 y 8.28 Codificación segura | Los textos externos nunca se interpretan como código; no hay librerías de terceros | `js/util.js`, `index.html` |
| 8.29 Pruebas de seguridad | Pruebas de contraseña errada, datos alterados y copias dañadas | `pruebas/` |

## Qué no cubre

- **La contraseña protege los datos guardados, no la dirección web.** GitHub Pages entrega la página a cualquiera que la abra. Esa persona verá una página vacía, sin tus datos.
- **Un equipo infectado.** Un virus o una extensión maliciosa puede leer lo que escribes mientras la página está abierta.
- **Una contraseña débil.** Quien copie los archivos de tu navegador puede probar contraseñas sin límite. Usa una frase larga.
- **Registro de accesos.** Sin servidor no hay forma de llevarlo.
- **La parte de la organización:** análisis de riesgos, políticas, responsables, capacitación, gestión de proveedores y auditorías. Eso lo debe hacer tu empresa.

## Tareas de quien administra el repositorio

- Activar la verificación en dos pasos en GitHub.
- No aceptar cambios de desconocidos.
- No escribir claves ni datos de la empresa en los archivos.
- Poner un límite de gasto a la clave de IA y cambiarla si sospechas que alguien la vio.
