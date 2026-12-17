import { test } from 'node:test';
import assert from 'node:assert/strict';
import { guardarCredencial } from '../main/guardar-credencial.mjs';

const mascara = v => v.slice(0, 4) + '…' + v.slice(-4);
function montar({ apis = [], claves = {}, cifra = true, guarda = true } = {}) {
  const d = { apis: structuredClone(apis), claves: { ...claves } };
  const deps = {
    store: {
      isEncryptionAvailable: () => cifra, maskString: mascara,
      getSecret: id => d.claves[id] ?? null, hasSecret: id => id in d.claves,
      setSecretAsync: async (id, k) => {
        if (!guarda) return false;
        assert.ok(d.apis.some(a => a.id === id), 'la ficha debe existir antes de publicar la clave');
        d.claves[id] = k; return true;
      },
    },
    leerApis: () => structuredClone(d.apis), escribirApis: a => { d.apis = structuredClone(a); return true; },
  };
  return { d, guardar: p => guardarCredencial(p, deps) };
}
const A = 'falsa-aaaa-1111', B = 'falsa-bbbb-2222';

test('guarda una clave nueva con su ficha y no devuelve ni escribe el valor', async () => {
  const { d, guardar } = montar();
  const r = await guardar({ id: 'docker', name: 'Docker', key: ` ${A} ` });
  assert.deepEqual(r, { ok: true, id: 'docker', nombre: 'Docker', mask: mascara(A), estado: 'nueva' });
  assert.equal(d.claves.docker, A);
  assert.equal(d.apis[0].nombre, 'Docker');
  assert.ok(!JSON.stringify([r, d.apis]).includes(A));
});

test('otra clave del mismo proveedor no pisa a la primera', async () => {
  const { d, guardar } = montar({ apis: [{ id: 'github', nombre: 'GitHub' }], claves: { github: A } });
  const r = await guardar({ id: 'github', name: 'GitHub', key: B });
  assert.equal(r.estado, 'aparte'); assert.equal(r.nombre, 'GitHub 2');
  assert.deepEqual(d.claves, { github: A, 'github-2': B });
});

test('la misma clave no se duplica', async () => {
  const { d, guardar } = montar({ apis: [{ id: 'x', nombre: 'X' }], claves: { x: A } });
  assert.equal((await guardar({ id: 'docker-99', name: 'Docker', key: A })).estado, 'ya-estaba');
  assert.equal(d.apis.length, 1);
});

test('OpenRouter sí se sustituye y conserva su ficha', async () => {
  const { d, guardar } = montar({ apis: [{ id: 'openrouter', nombre: 'Mi OpenRouter', saldo: 5 }], claves: { openrouter: A } });
  const r = await guardar({ id: 'openrouter', name: 'OpenRouter', key: B });
  assert.equal(r.estado, 'sustituida'); assert.equal(d.claves.openrouter, B);
  assert.deepEqual(d.apis, [{ id: 'openrouter', nombre: 'Mi OpenRouter', saldo: 5 }]);
});

test('si no se puede cifrar no queda rastro', async () => {
  const sin = montar({ cifra: false });
  assert.equal((await sin.guardar({ id: 'docker', name: 'D', key: A })).error, 'NO_ENCRYPTION');
  const falla = montar({ guarda: false });
  assert.equal((await falla.guardar({ id: 'docker', name: 'D', key: A })).error, 'ENCRYPT');
  assert.deepEqual([sin.d.apis, falla.d.apis], [[], []]);
});

test('rechaza datos vacíos o ids no válidos', async () => {
  const { guardar } = montar();
  assert.equal((await guardar(undefined)).error, 'MISSING');
  assert.equal((await guardar({ id: 'x', key: '  ' })).error, 'MISSING');
  assert.equal((await guardar({ id: '__proto__', key: A })).error, 'INVALID');
});
