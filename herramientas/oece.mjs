// Descarga los archivos mensuales de datos abiertos del OECE y guarda solo lo que usa el buscador.
// Uso: node herramientas/oece.mjs datos/oece.json
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const API = 'https://contratacionesabiertas.oece.gob.pe/api/v1';
const MESES = 2;
const DIAS_CERRADOS = 30; // de los ya cerrados se guarda solo lo reciente
const VIVO = /convocado|apelado/i;
const periodo = (p) => (p?.startDate || p?.endDate ? { startDate: p.startDate, endDate: p.endDate } : undefined);

// Conserva la forma OCDS, sin teléfonos, direcciones ni otros campos que la página no muestra.
export function adelgazar(r) {
  const t = r.tender ?? {};
  const comprador = (r.parties ?? []).find((p) => p.roles?.includes('buyer') || p.roles?.includes('procuringEntity'));
  const vivo = (t.items ?? []).some((i) => VIVO.test(i.statusDetails ?? ''));
  const items = (t.items ?? []).slice(0, vivo ? 25 : 1).map((i) => ({
    statusDetails: i.statusDetails, description: i.description === t.description ? undefined : i.description?.slice(0, 300), quantity: i.quantity,
    unit: i.unit?.name && { name: i.unit.name }, classification: i.classification && { id: i.classification.id, description: i.classification.description },
  }));
  return {
    ocid: r.ocid, buyer: { name: r.buyer?.name ?? t.procuringEntity?.name },
    parties: comprador && [{ roles: ['buyer'], address: { department: comprador.address?.department ?? comprador.address?.region } }],
    tender: {
      title: t.title, description: t.description, status: t.status, datePublished: t.datePublished, procurementMethodDetails: t.procurementMethodDetails,
      mainProcurementCategory: t.mainProcurementCategory, value: t.value && { amount: t.value.amount, currency: t.value.currency },
      tenderPeriod: periodo(t.tenderPeriod), enquiryPeriod: periodo(t.enquiryPeriod), items,
      documents: vivo ? (t.documents ?? []).filter((d) => /^https:\/\//.test(d.url ?? '')).slice(0, 8).map((d) => ({ title: `${d.title ?? 'Documento'}${d.format ? ` (${d.format})` : ''}`, url: d.url })) : [],
    },
  };
}

async function pedir(url, leer) {
  for (let intento = 1; ; intento++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(240000) });
      if (!r.ok) throw new Error(`el OECE respondió ${r.status}`);
      return await leer(r);
    } catch (e) {
      if (intento === 3) throw new Error(`No se pudo descargar ${url}: ${e.message}`);
      await new Promise((ok) => setTimeout(ok, intento * 15000));
    }
  }
}

async function principal(destino) {
  const { results } = await pedir(`${API}/files`, (r) => r.json());
  const meses = results.filter((m) => m.source === 'seace_v3').sort((a, b) => `${b.year}${b.month.padStart(2, '0')}`.localeCompare(`${a.year}${a.month.padStart(2, '0')}`)).slice(0, MESES);
  const carpeta = mkdtempSync(join(tmpdir(), 'oece-'));
  const vistos = new Map();
  try {
    for (const m of meses) {
      const zip = join(carpeta, `${m.id}.zip`);
      writeFileSync(zip, Buffer.from(await pedir(new URL(m.files.json, API).href.replace(/^http:/, 'https:'), (r) => r.arrayBuffer())));
      const { records } = JSON.parse(execFileSync('unzip', ['-p', zip], { maxBuffer: 1e9 }));
      for (const x of records) if (x.compiledRelease?.tender) vistos.set(x.ocid, adelgazar({ ...x.compiledRelease, ocid: x.ocid }));
    }
  } finally { rmSync(carpeta, { recursive: true, force: true }); }
  const limite = new Date(Date.now() - DIAS_CERRADOS * 864e5).toISOString();
  for (const [id, x] of vistos) if (!x.tender.items.some((i) => VIVO.test(i.statusDetails ?? '')) && String(x.tender.datePublished) < limite) vistos.delete(id);
  if (vistos.size < 100) throw new Error(`Solo llegaron ${vistos.size} procesos. No se reemplazan los datos.`);
  const ultimo = meses.at(-1);
  writeFileSync(destino, JSON.stringify({ actualizado: meses[0].timestamp, desde: `${ultimo.year}-${ultimo.month.padStart(2, '0')}-01`, procesos: [...vistos.values()] }));
  console.log(`${vistos.size} procesos, datos del ${meses[0].timestamp}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await principal(process.argv[2]);
