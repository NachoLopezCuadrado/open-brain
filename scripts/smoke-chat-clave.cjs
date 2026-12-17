// Prueba de humo: pegar una clave en el chat la guarda cifrada, de punta a punta (npm run smoke:chat-clave, tras npm run build).
// Interfaz compilada, preload y secure-store reales; el resto de canales, simulados. Carpeta temporal y clave inventada.
// Con SMOKE_CAPTURA=/ruta.png deja una captura de la pestaña APIs.
const { app, BrowserWindow, ipcMain } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

const raiz = path.join(__dirname, '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ob-chat-clave-'));
process.env.OPENBRAIN_BASE_DIR = tmp;
process.env.OPENBRAIN_NO_KEY_BRIDGE = '1'; // así cualquier rastro en claro en disco es un fallo
app.setPath('userData', path.join(tmp, 'userData'));
const acabar = (codigo, msg) => { console[codigo ? 'error' : 'log'](msg); fs.rmSync(tmp, { recursive: true, force: true }); app.exit(codigo); };
setTimeout(() => acabar(1, 'FALLO: tiempo agotado'), 60000);

const CLAVE = 'dckr' + '_pat_' + 'Falsa0Falsa1Falsa2Falsa3';
const APIS = path.join(tmp, 'apis.json');

app.whenReady().then(async () => {
  try {
    fs.writeFileSync(APIS, '[]');
    const store = await import(pathToFileURL(path.join(raiz, 'main', 'secure-store.mjs')).href);
    const { guardarCredencial } = await import(pathToFileURL(path.join(raiz, 'main', 'guardar-credencial.mjs')).href);
    await store.init();
    const leerApis = () => JSON.parse(fs.readFileSync(APIS, 'utf8'));
    const escribirApis = (a) => { fs.writeFileSync(APIS, JSON.stringify(a)); return true; };
    let enviadosAlModelo = 0;
    const reales = {
      'ag:save-secret': (_e, p) => guardarCredencial(p, { store, leerApis, escribirApis }),
      'ag:get-apis': () => leerApis().map(a => ({ ...a, hasKey: store.hasSecret(a.id), keyMask: store.maskOf(a.id) })),
      'ag:get-config': () => ({ openrouter: { model: 'openai/gpt-4o-mini', enabled: true, hasKey: true, apiKeySet: true }, brain: { privacy: {} }, flags: {}, paths: {}, onboarding: { completed: true } }),
      'ag:rag-prepare': () => { enviadosAlModelo++; return { ok: false }; },
    };
    const preload = fs.readFileSync(path.join(raiz, 'preload.cjs'), 'utf8');
    for (const [, c] of preload.matchAll(/ipcRenderer\.invoke\('([^']+)'/g)) ipcMain.handle(c, reales[c] || (() => []));
    ipcMain.on('ag:chat-stream-start', () => { enviadosAlModelo++; });

    const win = new BrowserWindow({ show: false, width: 1280, height: 860, webPreferences: { contextIsolation: true, sandbox: true, backgroundThrottling: false, preload: path.join(raiz, 'preload.cjs') } });
    const consola = [];
    win.webContents.on('console-message', (ev) => { if (ev.level === 'error') consola.push(ev.message); });
    await win.loadFile(path.join(raiz, 'dist', 'index.html'));
    const js = (c) => win.webContents.executeJavaScript(c);
    const hasta = async (c, que) => { for (let i = 0; i < 80; i++) { if (await js(c)) return; await new Promise(r => setTimeout(r, 150)); } throw new Error('no aparece: ' + que + ' · ' + (await js('document.body.innerText')).slice(-400) + ' · consola: ' + consola.join(' | ').slice(0, 800)); };
    const pestana = (t) => js(`[...document.querySelectorAll('button')].find(b => b.innerText.trim().toUpperCase().startsWith('${t}'))?.click()`);

    await hasta(`[...document.querySelectorAll('button')].some(b => /^\\s*CHAT/i.test(b.innerText))`, 'la pestaña del chat');
    await pestana('CHAT');
    await hasta(`!!document.querySelector('textarea')`, 'el cuadro del chat');
    await js(`document.querySelector('textarea').focus()`);
    await win.webContents.insertText('guarda esta clave: ' + CLAVE);
    await hasta(`document.querySelector('textarea').value.includes('Falsa3')`, 'el texto escrito');
    for (const type of ['keyDown', 'char', 'keyUp']) win.webContents.sendInputEvent({ type, keyCode: type === 'char' ? '\r' : 'Enter' });
    await hasta(`/Clave guardada como/.test(document.body.innerText)`, 'la confirmación');

    if (await js(`document.documentElement.outerHTML.includes('${CLAVE}') || JSON.stringify(localStorage).includes('${CLAVE}')`)) throw new Error('la clave sigue en la página');
    if (store.getSecret('docker') !== CLAVE) throw new Error('secure-store no la tiene');
    if (['apis.json', 'secrets.enc'].some(f => fs.readFileSync(path.join(tmp, f), 'utf8').includes(CLAVE))) throw new Error('la clave está en claro en disco');
    if (enviadosAlModelo) throw new Error('el mensaje llegó al modelo');

    await pestana('API');
    await hasta(`/DOCKER/.test(document.body.innerText) && !!document.querySelector('[aria-label="Copiar la clave de Docker"]')`, 'la ficha en APIs con su botón de copiar');
    if (process.env.SMOKE_CAPTURA) { await new Promise(r => setTimeout(r, 600)); fs.writeFileSync(process.env.SMOKE_CAPTURA, (await win.webContents.capturePage()).toPNG()); }
    acabar(0, 'OK chat → clave cifrada → pestaña APIs · sin rastro en claro en página ni disco · nada enviado al modelo');
  } catch (e) { acabar(1, 'FALLO: ' + (e.stack || e.message)); }
});
