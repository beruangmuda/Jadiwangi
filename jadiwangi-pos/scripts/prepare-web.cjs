/* Run after Expo web export. Installable Home Screen metadata for the live
   authenticated POS; no service worker or persistent caching of private data. */
const fs = require('node:fs');
const path = require('node:path');
const dist = path.resolve(process.argv[2] || 'dist');
const index = path.join(dist, 'index.html');
const icon = '/jadiwangi-pos-icon.png';
const manifest = {
  name: 'Jadiwangi POS',
  short_name: 'Jadiwangi POS',
  lang: 'id',
  id: '/',
  start_url: '/',
  scope: '/',
  display: 'standalone',
  background_color: '#FAF8FC',
  theme_color: '#FAF8FC',
  icons: [{ src: icon, sizes: '1024x1024', type: 'image/png', purpose: 'any' }]
};
fs.copyFileSync(path.join(__dirname, '../assets/launcher-icon.png'), path.join(dist, icon.slice(1)));
fs.writeFileSync(path.join(dist, 'manifest.webmanifest'), JSON.stringify(manifest, null, 2));
const html = fs.readFileSync(index, 'utf8');
const metadata = [
  '<link rel="manifest" href="/manifest.webmanifest" />',
  '<link rel="apple-touch-icon" href="' + icon + '" />',
  '<meta name="apple-mobile-web-app-capable" content="yes" />',
  '<meta name="apple-mobile-web-app-status-bar-style" content="default" />',
  '<meta name="apple-mobile-web-app-title" content="Jadiwangi POS" />',
  '<meta name="theme-color" content="#FAF8FC" />'
].join('\n    ');
if (!html.includes('manifest.webmanifest')) {
  if (!html.includes('</head>')) throw new Error('Export HTML is missing a head element.');
  fs.writeFileSync(index, html.replace('</head>', metadata + '\n  </head>'));
}
console.log('Jadiwangi POS home-screen metadata ready.');
