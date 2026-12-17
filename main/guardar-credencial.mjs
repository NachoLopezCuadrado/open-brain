/**
 * guardar-credencial.mjs — Guarda una credencial que llega del chat (canal ag:save-secret).
 *
 * La ficha se crea en apis.json SIN la clave y la clave va cifrada a secure-store, que es quien la
 * publica para las demás apps locales. Las dependencias entran por parámetro para probarlo sin Electron.
 *
 * Una clave distinta NUNCA pisa a otra ya guardada (sería irrecuperable): se guarda al lado como
 * «GitHub 2». La excepción es OpenRouter: la app solo usa una y pegar otra en el chat es cambiarla.
 */
const REEMPLAZABLES = new Set(['openrouter']);
const TIPO_LLM = /^(openrouter|anthropic|openai|groq|google|huggingface|replicate)(-|$)/;
const ID_VALIDO = /^[a-z0-9][a-z0-9-]{0,79}$/;
const MAX_CLAVE = 20000;

function fichaNueva(id, nombre) {
  return {
    id, nombre, tipo: TIPO_LLM.test(id) ? 'llm' : 'cloud', apiKey: '', saldo: 0, limiteAlerta: 0,
    color: 'text-cyan-400', proyectos: [], notas: ['Guardada desde el chat'], url: '', status: 'UNKNOWN',
  };
}

/** @returns {Promise<{ok:boolean,id?:string,nombre?:string,mask?:string,estado?:'nueva'|'sustituida'|'ya-estaba'|'aparte',error?:string}>} */
export async function guardarCredencial(payload, { store, leerApis, escribirApis }) {
  const idPedido = String(payload?.id || '').trim();
  const clave = typeof payload?.key === 'string' ? payload.key.trim() : '';
  if (!idPedido || !clave) return { ok: false, error: 'MISSING' };
  if (!ID_VALIDO.test(idPedido) || clave.length > MAX_CLAVE) return { ok: false, error: 'INVALID' };
  if (!store.isEncryptionAvailable()) return { ok: false, error: 'NO_ENCRYPTION' };

  const nombrePedido = String(payload?.name || '').trim().slice(0, 60) || 'Credencial';
  const mask = store.maskString(clave);
  const apis = leerApis();

  const igual = apis.find(a => a?.id && store.getSecret(a.id) === clave);
  if (igual) return { ok: true, id: igual.id, nombre: igual.nombre, mask, estado: 'ya-estaba' };

  let id = idPedido, nombre = nombrePedido, estado = 'nueva';
  const ocupado = x => store.hasSecret(x) || apis.some(a => a?.id === x && (a.apiKey || '').trim());
  if (ocupado(id)) {
    if (REEMPLAZABLES.has(id)) estado = 'sustituida';
    else {
      let n = 2;
      while (ocupado(`${idPedido}-${n}`)) n++;
      id = `${idPedido}-${n}`; nombre = `${nombrePedido} ${n}`; estado = 'aparte';
    }
  }

  // La ficha va primero: secure-store solo publica la clave si la ficha ya existe.
  const existente = apis.find(a => a?.id === id);
  if (!existente && !escribirApis([...apis, fichaNueva(id, nombre)])) return { ok: false, error: 'WRITE' };

  if (!(await store.setSecretAsync(id, clave))) {
    if (!existente) escribirApis(leerApis().filter(a => a?.id !== id));
    return { ok: false, error: 'ENCRYPT' };
  }
  return { ok: true, id, nombre: existente?.nombre || nombre, mask, estado };
}
