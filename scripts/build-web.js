// Copies the website (index.html) into www/ for the apps.
//   node scripts/build-web.js           -> desktop (plain copy)
//   node scripts/build-web.js android   -> adds the Bluetooth bridge for Android
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const out = path.join(root, 'www');
fs.mkdirSync(out, { recursive: true });

let html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

if (process.argv[2] === 'android') {
  require('esbuild').buildSync({
    entryPoints: [path.join(root, 'android-shim', 'ble-shim.js')],
    bundle: true, minify: true, format: 'iife', target: 'es2019',
    outfile: path.join(out, 'ble-shim.js')
  });
  // Must load before the page checks for Bluetooth.
  html = html.replace(/<head([^>]*)>/i, (m) => m + '\n<script src="ble-shim.js"></script>');
  if (!html.includes('ble-shim.js')) throw new Error('Could not add the Bluetooth bridge');
}

// In the apps there is no Bluefy step; drop that hint from messages.
html = html.replace(/Open https:\/\/remon20r\.github\.io\/d520-label-printer\/ in Bluefy\. /g, '');

fs.writeFileSync(path.join(out, 'index.html'), html);
console.log('www/index.html ready' + (process.argv[2] === 'android' ? ' (Android)' : ''));
