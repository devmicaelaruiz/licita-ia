// Crea un .docx sencillo: un zip sin comprimir con el documento dentro.
const xml = (t) => t.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const CABECERA = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const TAMANO = { titulo: 30, subtitulo: 25, parrafo: 22, punto: 22 };

function parrafo({ tipo, texto }) {
  const fuerte = tipo === 'titulo' || tipo === 'subtitulo';
  const trozos = (tipo === 'punto' ? `• ${texto}` : texto).split(/(\[COMPLETAR[^\]]*\])/).filter(Boolean);
  return `<w:p><w:pPr>${fuerte ? '<w:keepNext/>' : ''}<w:spacing w:before="${fuerte ? 240 : 0}" w:after="120"/>${tipo === 'punto' ? '<w:ind w:left="360" w:hanging="200"/>' : ''}</w:pPr>${
    trozos.map((t) => `<w:r><w:rPr>${fuerte ? '<w:b/>' : ''}<w:sz w:val="${TAMANO[tipo]}"/>${t.startsWith('[COMPLETAR') ? '<w:highlight w:val="yellow"/>' : ''}</w:rPr><w:t xml:space="preserve">${xml(t)}</w:t></w:r>`).join('')}</w:p>`;
}

const TABLA = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const suma = (d) => { let c = 0xffffffff; for (const b of d) c = TABLA[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

function zip(archivos) {
  const partes = []; const indice = []; let lugar = 0; let peso = 0;
  const registro = (campos) => { const v = new DataView(new ArrayBuffer(campos.reduce((n, [t]) => n + t, 0))); let i = 0; for (const [t, n] of campos) { if (t === 2) v.setUint16(i, n, true); else v.setUint32(i, n, true); i += t; } return new Uint8Array(v.buffer); };
  for (const [nombre, contenido] of archivos) {
    const n = new TextEncoder().encode(nombre); const d = new TextEncoder().encode(contenido);
    const comun = [[2, 20], [2, 0x800], [2, 0], [2, 0], [2, 0x21], [4, suma(d)], [4, d.length], [4, d.length], [2, n.length], [2, 0]];
    const local = registro([[4, 0x04034b50], ...comun]);
    const central = registro([[4, 0x02014b50], [2, 20], ...comun, [2, 0], [2, 0], [2, 0], [4, 0], [4, lugar]]);
    partes.push(local, n, d); indice.push(central, n);
    lugar += local.length + n.length + d.length; peso += central.length + n.length;
  }
  return [...partes, ...indice, registro([[4, 0x06054b50], [2, 0], [2, 0], [2, archivos.length], [2, archivos.length], [4, peso], [4, lugar], [2, 0]])];
}

export function crearWord(bloques) {
  return new Blob(zip([
    ['[Content_Types].xml', `${CABECERA}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`],
    ['_rels/.rels', `${CABECERA}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`],
    ['word/document.xml', `${CABECERA}<w:document xmlns:w="${W}"><w:body>${bloques.map(parrafo).join('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1418" w:right="1418" w:bottom="1418" w:left="1418" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`],
  ]), { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
}
