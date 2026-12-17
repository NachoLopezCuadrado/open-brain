// Todo canal que llama preload.cjs debe tener quien lo atienda en el proceso main.
// Existe porque «guardar clave» se publicó sin ag:save-secret y solo falló al usarlo (17-dic-2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const raiz = new URL('../', import.meta.url);
const leer = f => fs.readFileSync(new URL(f, raiz), 'utf8');
const canales = (txt, re) => new Set([...txt.matchAll(re)].map(m => m[1]));

// Pendientes conocidos: la pestaña CURRO aún no tiene su parte en main.js.
const SIN_ATENDER = ['ag:curro-health', 'ag:curro-send'];

test('cada canal del preload tiene manejador en main', () => {
  const main = leer('main.js') + fs.readdirSync(new URL('main/', raiz)).filter(f => f.endsWith('.mjs')).map(f => leer('main/' + f)).join('\n');
  const atendidos = canales(main, /ipcMain\.(?:handle|on)\(\s*['"]([^'"]+)/g);
  const llamados = canales(leer('preload.cjs'), /ipcRenderer\.(?:invoke|send)\(\s*['"]([^'"]+)/g);
  assert.ok(llamados.size > 30);
  assert.deepEqual([...llamados].filter(c => !atendidos.has(c)).sort(), SIN_ATENDER);
});
