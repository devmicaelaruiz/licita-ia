import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { falso, fijarIA, pdf, pedidos, respuestaIA } from './fuentes-falsas.mjs';

const memoria = new Map();
globalThis.localStorage = { getItem: (k) => memoria.get(k) ?? null, setItem: (k, v) => memoria.set(k, v), removeItem: (k) => memoria.delete(k) };
const real = globalThis.fetch; let base; let cortar = false;
globalThis.fetch = (url, o) => {
  const u = new URL(url);
  if (cortar && u.host.endsWith('.gob.pe')) return Promise.reject(new TypeError('Failed to fetch'));
  return real(base + u.pathname + u.search, o);
};
const { agregarPropias, buscar, detalle, estadoFuentes, estadoPropia, evaluar, horaLima, leerListaPegada } = await import('../js/servicio.js');
const { fechaLima, vaciarCache } = await import('../js/comun.js');
const { listarModelos } = await import('../js/ia.js');
const { adelgazar } = await import('../herramientas/oece.mjs');
const { filaProceso } = await import('../js/procesos.js');
const { textoDocx } = await import('../js/docx.js');
const boveda = await import('../js/boveda.js');
const { aBloques, leerPropuesta } = await import('../js/propuesta.js');
const { crearWord } = await import('../js/word.js');
const { preparar } = await import('../js/servicio.js');
const CLAVE = 'cuatro palabras bien largas';
memoria.set('empresa', '{"ruc":"20999999999"}'); // dato de una versión sin contraseña
await boveda.crear(CLAVE);
before(async () => { await new Promise((ok) => falso.listen(0, '127.0.0.1', ok)); base = `http://127.0.0.1:${falso.address().port}`; });
after(() => { falso.closeAllConnections(); falso.close(); });

const menores = (f = {}, o = {}) => buscar({ estado: 'todos', orden: 'publicado', ...f }, { fuente: 'menores', ...o });
const empresa = { ruc: '20123456789', rnp: 'vigente', sancionada: 'no', rubros: 'limpieza de oficinas' };
const ia = (proveedor = 'gemini', clave = 'k') => ({ proveedor, clave, modelo: 'm1' });
const ev = (id, o = {}) => evaluar({ x: { fuente: 'menores', id }, empresa, ia: ia(), ...o });

test('la hora del SEACE se lee como hora de Lima', () => { assert.equal(fechaLima('13/07/2026 22:45:00'), '2026-07-14T03:45:00.000Z'); assert.equal(fechaLima('x'), null); });
test('abierto excluye vencidos y por abrir, y recorre todas las páginas', async () => { const r = await menores({ estado: 'abierto' }); assert.equal(r.total, 146); assert.equal(r.paginas, 8); });
test('cerrado incluye vencidos y culminados', async () => { assert.deepEqual((await menores({ estado: 'cerrado' })).resultados.map((x) => x.id).sort(), ['2', '5']); });
test('filtra por texto, cierre próximo, entidad y rubro', async () => {
  assert.equal((await menores({ q: 'limpieza' })).total, 1);
  assert.deepEqual((await menores({ cierra_en: '1' })).resultados.map((x) => x.id), ['1']);
  assert.equal((await menores({ entidad: 'hóspital' })).total, 1);
  const r = await menores({}, { rubros: 'Limpiezas y alquiler de camionetas', soloRubro: true });
  assert.deepEqual(r.resultados.map((x) => x.id).sort(), ['1', '2']);
});
test('rechaza fechas al revés', () => assert.rejects(menores({ desde: '2026-12-10', hasta: '2026-12-01' }), /posterior/));
test('licitaciones: lee la copia y no inventa plazos', async () => { const r = await buscar({ orden: 'publicado' }, { fuente: 'procesos' }); assert.deepEqual(Object.fromEntries(r.resultados.map((x) => [x.codigo, x.estado])), { 'LP-1': 'abierto', 'LP-2': 'sin_confirmar', 'LP-3': 'cerrado', 'LP-4': 'abierto', 'LP-5': 'abierto' }); });
test('si el sitio oficial bloquea la lectura, lo marca para ofrecer la otra vía', async () => {
  vaciarCache(); cortar = true;
  await assert.rejects(menores({ q: 'x' }), (e) => e.bloqueado === true);
  assert.deepEqual((await estadoFuentes()).map((x) => x.bien), [false, true]);
  cortar = false; assert.deepEqual((await estadoFuentes()).map((x) => x.bien), [true, true]);
});
for (const [p, ver] of [['gemini', (c) => c.contents[0].parts[0].inline_data.data], ['claude', (c) => c.messages[0].content[0].source.data], ['openai', (c) => c.messages[1].content[0].file.file_data.split(',')[1]]]) test(`${p} recibe el PDF`, async () => { const r = await ev('1', { ia: ia(p) }); assert.equal(r.veredicto, 'si'); assert.deepEqual(r.leido, ['TDR.pdf']); assert.equal(ver(pedidos.at(-1).cuerpo), pdf.toString('base64')); });
test('un plazo cerrado manda sobre el sí de la IA', async () => assert.equal((await ev('2')).veredicto, 'no'));
test('sin RNP o con requisitos pendientes no se afirma un sí', async () => {
  assert.equal((await ev('1', { empresa: { ...empresa, rnp: 'no' } })).veredicto, 'falta');
  const o = respuestaIA; fijarIA({ ...o, requisitos: [{ requisito: 'ISO', estado: 'por_confirmar' }] });
  assert.equal((await ev('1')).veredicto, 'falta'); fijarIA(o);
});
test('sin IA hace la revisión básica', async () => assert.equal((await ev('1', { ia: null })).modo, 'basico'));
test('clave incorrecta se explica', () => assert.rejects(ev('1', { ia: ia('gemini', 'mala') }), /rechazó la clave/));
test('la clave solo va a servicios conocidos', async () => { await assert.rejects(listarModelos({ proveedor: 'compatible', clave: 'k', base: 'https://malo.example' }), /lista/); assert.deepEqual(await listarModelos(ia()), ['gemini-x']); });
test('lista pegada: lee, valida fechas, no repite y conserva la ficha', async () => {
  const o = respuestaIA; const manana = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
  fijarIA({ oportunidades: [{ codigo: 'CM-9', titulo: 'Limpieza de locales', entidad: 'UGEL', cierre: manana, objeto: 'Servicio' }, { codigo: 'CM-8', titulo: 'Pintura', cierre: 'mañana' }, { titulo: '' }] });
  await leerListaPegada(ia(), 'texto copiado', 'menores'); await leerListaPegada(ia(), 'texto copiado', 'menores'); fijarIA(o);
  const r = await buscar({ orden: 'cierre' }, { fuente: 'propias' });
  assert.deepEqual(r.resultados.map((x) => [x.codigo, x.estado]), [['CM-9', 'abierto'], ['CM-8', 'sin_confirmar']]);
  assert.equal((await buscar({ q: 'ugel', objeto: 'servicios' }, { fuente: 'propias' })).total, 1);
  const x = r.resultados[0];
  assert.equal((await evaluar({ x, empresa, ia: ia() })).veredicto, 'falta');
  assert.equal((await evaluar({ x, empresa, ia: ia(), archivos: [new File([pdf], 'TDR.pdf')] })).veredicto, 'si');
  assert.equal((await detalle(x)).urlPostular, 'https://prod6.seace.gob.pe/auth-proveedor/');
});
test('una licitación agregada a mano exige RNP', async () => { const [x] = agregarPropias([{ titulo: 'Obra', clase: 'procesos', cierre: '2099-01-01T10:00' }]); assert.equal((await evaluar({ x, empresa: { ...empresa, rnp: 'no' }, ia: null })).veredicto, 'no'); });
test('un cierre sin hora vale hasta el final del día', () => { assert.equal(horaLima('2026-12-30', true), '2026-12-31T04:59:00.000Z'); assert.equal(horaLima('30/12/2026'), null); assert.equal(estadoPropia({ estadoOficial: 'Culminado' }), 'cerrado'); });
test('lee Word', async () => { const n = Buffer.from('word/document.xml'), d = deflateRawSync(Buffer.from('<w:p>Experiencia &amp; RNP</w:p>')); const l = Buffer.alloc(30); l.writeUInt32LE(0x04034b50); l.writeUInt16LE(n.length, 26); const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50); c.writeUInt16LE(8, 10); c.writeUInt32LE(d.length, 20); c.writeUInt16LE(n.length, 28); const f = Buffer.alloc(22); f.writeUInt32LE(0x06054b50); f.writeUInt16LE(1, 10); f.writeUInt32LE(30 + n.length + d.length, 16); assert.equal(await textoDocx(new Uint8Array(Buffer.concat([l, n, d, c, n, f]))), 'Experiencia & RNP'); });

test('la bóveda recoge los datos viejos y no deja nada legible', async () => {
  assert.equal(boveda.almacen.leer('empresa').ruc, '20999999999'); assert.equal(memoria.has('empresa'), false);
  boveda.almacen.guardar('ia', { clave: 'sk-secreta' }); await boveda.pendientes();
  assert.deepEqual([...memoria.keys()], ['buscador-seace']); assert.doesNotMatch([...memoria.values()].join(), /sk-secreta|20999999999|palabras/);
});
test('solo abre con la contraseña correcta, y cerrada no lee ni guarda', async () => {
  boveda.cerrar(); assert.equal(boveda.almacen.leer('ia', null), null); assert.equal(boveda.almacen.guardar('ia', {}), false);
  await assert.rejects(boveda.abrir('otra clave cualquiera'), /no es correcta/); assert.equal(boveda.almacen.leer('ia', null), null);
  await boveda.abrir(CLAVE); assert.equal(boveda.almacen.leer('ia').clave, 'sk-secreta');
});
test('detecta datos alterados', async () => {
  const s = JSON.parse(memoria.get('buscador-seace')); const datos = Buffer.from(s.datos, 'base64'); datos[3] ^= 1;
  await assert.rejects(boveda.restaurar(JSON.stringify({ ...s, datos: datos.toString('base64') }), CLAVE), /no es correcta/);
  await assert.rejects(boveda.restaurar(JSON.stringify({ ...s, vueltas: 1 }), CLAVE), /dañado/); await assert.rejects(boveda.restaurar('hola', CLAVE), /dañado/);
});
test('cambia la contraseña y restaura una copia anterior', async () => {
  const copia = await boveda.copia();
  await assert.rejects(boveda.cambiarClave('equivocada equivocada', 'otra frase mucho mejor'), /no es correcta/);
  await boveda.cambiarClave(CLAVE, 'otra frase mucho mejor'); await assert.rejects(boveda.abrir(CLAVE)); await boveda.abrir('otra frase mucho mejor');
  await assert.rejects(boveda.restaurar(copia, 'mala mala mala mala')); await boveda.restaurar(copia, CLAVE); await boveda.abrir(CLAVE);
  assert.equal(boveda.almacen.leer('ia').clave, 'sk-secreta');
});
test('exige una contraseña razonable', () => { assert.match(boveda.revisarClave('corta', 'corta'), /12/); assert.match(boveda.revisarClave('aaaaaaaaaaaa', 'aaaaaaaaaaaa'), /adivinar/); assert.match(boveda.revisarClave(CLAVE, 'x'), /coinciden/); assert.equal(boveda.revisarClave(CLAVE, CLAVE), null); });
test('propuesta: usa el PDF, y sin documentos no la inventa', async () => {
  const o = respuestaIA; fijarIA({ resumen: 'Piden limpieza', documentos: [{ nombre: 'Anexo 1', como: 'Firmar' }, {}], tecnica: [{ titulo: 'Plan', contenido: 'Uno\nPrecio [COMPLETAR: total] & <b>' }], economica: ['Mano de obra', { x: 1 }] });
  const p = await preparar({ x: { fuente: 'menores', id: '1' }, empresa, ia: ia() }); fijarIA(o);
  assert.deepEqual(p.leido, ['TDR.pdf']); assert.equal(p.documentos.length, 1); assert.deepEqual(p.economica, ['Mano de obra']);
  const [propia] = agregarPropias([{ titulo: 'Sin bases' }]);
  await assert.rejects(preparar({ x: propia, empresa, ia: ia() }), /requerimiento o las bases/);
  const word = new Uint8Array(await crearWord(aBloques(p, { titulo: 'Limpieza' })).arrayBuffer());
  const crudo = Buffer.from(word).toString(); assert.match(crudo, /&amp; &lt;b&gt;/); assert.match(crudo, /highlight/);
});
test('propuesta ilegible se explica', () => assert.throws(() => leerPropuesta('no sé'), /legible/));
test('la copia del OECE conserva lo necesario y nada más', async () => {
  const x = adelgazar({ ocid: 'o', buyer: { name: 'E' }, parties: [{ roles: ['buyer'], address: { department: 'LIMA' }, contactPoint: { telephone: '999' } }], tender: { title: 'T', description: 'D', items: [{ statusDetails: 'CONVOCADO', description: 'D' }], documents: [{ title: 'Bases', format: 'pdf', url: 'https://a.pe/b' }, { title: 'x', url: 'javascript:1' }] } });
  assert.doesNotMatch(JSON.stringify(x), /999|javascript/); assert.equal(x.tender.documents[0].title, 'Bases (pdf)'); assert.equal(filaProceso(x).departamento, 'LIMA');
});
test('sin fecha de ofertas, usa la etapa de consultas', async () => {
  const r = await buscar({ estado: 'abierto', cierra_en: '3', objeto: 'bienes', orden: 'cierre' }, { fuente: 'procesos' });
  assert.ok(r.resultados.some((x) => x.codigo === 'LP-5' && !x.cierre && x.consultas)); assert.ok(r.actualizado);
  assert.equal((await buscar({ objeto: 'obras' }, { fuente: 'procesos' })).total, 0);
  assert.equal((await detalle({ fuente: 'procesos', id: 'ocds-dgv273-seacev3-5' })).etapas[0].nombre, 'Consultas y observaciones');
});
