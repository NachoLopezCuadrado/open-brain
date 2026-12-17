// Claves inventadas, montadas por trozos para que ningún escáner las tome por reales.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classify } from '../src/lib/secret-detect.ts';

const docker = 'dckr' + '_pat_' + 'Falsa0Falsa1Falsa2Falsa3';
const secreto = t => { const v = classify(t); assert.equal(v.kind, 'certain', t); return v.secret; };

test('un token de Docker se reconoce solo o dentro de una frase', () => {
  for (const t of [docker, `guarda esta clave: ${docker}`]) {
    const s = secreto(t);
    assert.deepEqual([s.id, s.provider, s.value], ['docker', 'Docker', docker]);
  }
});

test('el nombre que escribe la persona etiqueta la clave', () => {
  const s = secreto('guarda la clave de Panadería Sol: Valor0Falso1Valor2Falso3');
  assert.equal(s.provider, 'Panadería Sol');
  assert.match(s.id, /^panaderia-sol-\d+$/);
  assert.equal(s.value, 'Valor0Falso1Valor2Falso3');
});

test('sin nombre sigue siendo «Credencial»', () => {
  assert.equal(secreto('guarda esta clave: Valor0Falso1Valor2Falso3').provider, 'Credencial');
});

test('una clave privada se guarda entera, no una línea', () => {
  const pem = ['-----BEGIN ' + 'PRIVATE KEY-----', 'Falsa0Falsa1Falsa2Falsa3', 'Falsa4Falsa5', '-----END ' + 'PRIVATE KEY-----'].join('\n');
  assert.equal(secreto(`guarda esta clave:\n${pem}`).value, pem);
});

test('el texto normal no se retiene', () => {
  assert.equal(classify('¿qué tengo pendiente hoy en simonslead?').kind, 'none');
});
