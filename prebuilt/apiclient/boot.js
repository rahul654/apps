// Starts an encrypted app (see tools/encrypt-app.mjs in the private apps repo). The site's password
// gate starts this module after the password is accepted; it gets the app key from the gate, hands
// it to sw.js (which decrypts every file as it loads) and then loads the app's own entry module.
const ENTRY = "./assets/index-cMYnl9Wn.js";
const CSS = ["./assets/index-Ce3brXvL.css"];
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

  const check = await fetch('./bundle-check.bin', { cache: 'no-store' })
    .then((r) => (r.ok ? r.text() : null))
    .catch(() => null);
  if (check !== 'apps-bundle-ok') {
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
}

start().catch((e) => show(`The app couldn’t start: ${e instanceof Error ? e.message : String(e)}`));
