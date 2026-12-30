// Extrae el texto de un .docx (un ZIP) sin librerías.
const inflar = async (datos) => new Response(new Blob([datos]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();

export async function textoDocx(datosArchivo) {
  const b = datosArchivo; const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const letras = new TextDecoder();
  let fin = b.length - 22;
  while (fin >= 0 && v.getUint32(fin, true) !== 0x06054b50) fin -= 1;
  if (fin < 0) return null;
  let p = v.getUint32(fin + 16, true);
  for (let i = v.getUint16(fin + 10, true); i > 0 && v.getUint32(p, true) === 0x02014b50; i -= 1) {
    const largo = v.getUint16(p + 28, true);
    if (letras.decode(b.subarray(p + 46, p + 46 + largo)) === 'word/document.xml') {
      const local = v.getUint32(p + 42, true);
      const ini = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
      const datos = b.subarray(ini, ini + v.getUint32(p + 20, true));
      const xml = v.getUint16(p + 10, true) === 8 ? await inflar(datos) : letras.decode(datos);
      return xml.replace(/<\/w:p>/g, '\n').replace(/<w:tab\/>/g, '\t').replace(/<[^>]+>/g, '')
        .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&').trim();
    }
    p += 46 + largo + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return null;
}
