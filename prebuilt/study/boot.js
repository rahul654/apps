// Starts an encrypted app (see tools/encrypt-app.mjs in the private apps repo). The site's password
// gate starts this module after the password is accepted; it gets the app key from the gate, hands
// it to sw.js (which decrypts every file as it loads) and then loads the app's own entry module.
const ENTRY = "./assets/index-BgkQ9Km1.js";
const CSS = ["./assets/index-SvmB_GFc.css"];
const KEEP = {"small":["assets/CodeEditor-CJ4LbBRT.js","assets/Needs-dVac_5DA.js","assets/browser-T7HZhLxo.js","assets/colour-B2dFyMR_.js","assets/compiler.worker-D_8ORYRH.js","assets/crypto-ptRyvGbG.js","assets/index-CNLz7yof.js","assets/index-CUlkZ_RL.js","assets/index-DIj0uOx4.js","assets/index-SvmB_GFc.css","assets/run.worker-fl_uHhd8.js","assets/runner-CrvqbfPP.js","assets/search.worker-Ciof4PBs.js","assets/stream-mw1IGebW.js","assets/string_decoder-BgB14R7S.js","assets/zlib-BhMr1Fs7.js"],"assets":["assets/CodeEditor-CJ4LbBRT.js","assets/Needs-dVac_5DA.js","assets/browser-BoFux-TL.js","assets/browser-T7HZhLxo.js","assets/colour-B2dFyMR_.js","assets/compiler.worker-D_8ORYRH.js","assets/core-BvDJQJU5.js","assets/crypto-ptRyvGbG.js","assets/fs-OTW6gN3c.js","assets/index-BgkQ9Km1.js","assets/index-CNLz7yof.js","assets/index-CUlkZ_RL.js","assets/index-DIj0uOx4.js","assets/index-SvmB_GFc.css","assets/inter-cyrillic-ext-wght-normal-msQlbvh4.woff2","assets/inter-cyrillic-wght-normal-2agz58b6.woff2","assets/inter-greek-ext-wght-normal-B3KD7d9_.woff2","assets/inter-greek-wght-normal-Cya7PFu9.woff2","assets/inter-latin-ext-wght-normal-D1UEuuI2.woff2","assets/inter-latin-wght-normal-B-_oQOMI.woff2","assets/inter-vietnamese-wght-normal-DhWuCktV.woff2","assets/run.worker-fl_uHhd8.js","assets/runner-CrvqbfPP.js","assets/search.worker-Ciof4PBs.js","assets/stream-mw1IGebW.js","assets/string_decoder-BgB14R7S.js","assets/worker-CXUj_M51.js","assets/zlib-BhMr1Fs7.js"]}; // files to keep on the device, only in apps that work offline (see sw.js)
const RELOADED = 'apps-boot:reloaded';
const RETRIED = 'apps-boot:key-retried';

function show(text) {
  const root = document.getElementById('root') ?? document.body;
  root.innerHTML = '';
  const p = document.createElement('p');
  p.textContent = text;
  p.setAttribute('style', 'font: 15px/1.5 system-ui, sans-serif; max-width: 520px; margin: 15vh auto; padding: 0 20px; text-align: center; opacity: .8');
  root.append(p);
}

async function start() {
  const gate = window.appsGate;
  if (!gate) return show('This app opens only through the site’s password page.');
  if (!('serviceWorker' in navigator)) return show('This browser can’t open this app here (service workers are off, e.g. in a Firefox private window).');
  const slow = setTimeout(() => show('Getting the app key from the login service…'), 4000);
  const key = await gate.key();
  clearTimeout(slow);

  // The worker asks for the key again after the browser stopped it to save memory.
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (e.data?.type === 'apps-bundle-key?' && e.ports[0]) e.ports[0].postMessage({ key });
  });
  await navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' });
  await navigator.serviceWorker.ready;
  if (!navigator.serviceWorker.controller) {
    // First visit: the worker takes over this page when it activates. A hard reload (Ctrl+Shift+R)
    // bypasses it for this page, so load once more.
    await Promise.race([new Promise((r) => navigator.serviceWorker.addEventListener('controllerchange', r, { once: true })), new Promise((r) => setTimeout(r, 3000))]);
    if (!navigator.serviceWorker.controller) {
      if (sessionStorage.getItem(RELOADED)) return show('The app couldn’t start. Reload the page.');
      sessionStorage.setItem(RELOADED, '1');
      return location.reload();
    }
  }
  sessionStorage.removeItem(RELOADED);
  navigator.serviceWorker.controller.postMessage({ type: 'apps-bundle-key', key });

  const check = await fetch('./bundle-check.bin', { cache: 'no-store' }).catch(() => null);
  // Only a 403 (from sw.js) speaks of the key; anything else is the connection or the site.
  if (!check || (!check.ok && check.status !== 403)) return show('The app couldn’t be loaded. Check the internet connection and reload the page.');
  if (!check.ok || (await check.text()) !== 'apps-bundle-ok') {
    // The key doesn't fit this build (it was replaced): sign in again once, then start over.
    if (sessionStorage.getItem(RETRIED)) {
      sessionStorage.removeItem(RETRIED);
      return show('This app’s key doesn’t match the login service (BUNDLE_KEY). It needs to be published again.');
    }
    sessionStorage.setItem(RETRIED, '1');
    gate.relogin('Enter the password again to open the updated app.');
    await gate.key();
    return location.reload();
  }

  sessionStorage.removeItem(RETRIED);
  for (const href of CSS) {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    document.head.append(link);
  }
  await import(ENTRY);
  if (KEEP) keepFiles();
}

/** Has sw.js keep the app for use without a connection; again when a new sw.js takes over. */
function keepFiles() {
  const folders = [new URL('../gate/', location.href).href, new URL('./', location.href).href];
  const ask = () => {
    // What this page has loaded so far: a first visit, or the first one after an update, did that
    // without a worker that keeps files.
    const loaded = performance.getEntriesByType('resource').map((r) => r.name).filter((name) => folders.some((f) => name.startsWith(f)) && !name.endsWith('/sw.js'));
    const shell = ['./', './boot.js', './bundle-check.bin', ENTRY, ...CSS, ...loaded];
    navigator.serviceWorker.controller?.postMessage({ type: 'apps-keep', entry: ENTRY, shell, ...KEEP });
  };
  setTimeout(ask, 3000);
  navigator.serviceWorker.addEventListener('controllerchange', ask);
  // What could not be loaded before.
  addEventListener('online', ask);
}

start().catch((e) => show(`The app couldn’t start: ${e instanceof Error ? e.message : String(e)}`));
