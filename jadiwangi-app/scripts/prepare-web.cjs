/* Run after expo export --platform web. Add home-screen metadata only;
   the app uses the same authenticated Supabase backend as Android. */
const fs = require('node:fs');
const path = require('node:path');
const dist = path.resolve(process.argv[2] || 'dist');
const index = path.join(dist, 'index.html');
const icon = path.join(dist, 'jadiwangi-icon.png');
const manifest = {
  name: 'Jadiwangi Laundry',
  short_name: 'Jadiwangi',
  lang: 'id',
  id: '/',
  start_url: '/',
  scope: '/',
  display: 'standalone',
  background_color: '#090B13',
  theme_color: '#090B13',
  icons: [{ src: '/jadiwangi-icon.png', sizes: '1024x1024', type: 'image/png', purpose: 'any' }]
};
fs.copyFileSync(path.join(__dirname, '../assets/launcher-icon.png'), icon);
fs.writeFileSync(path.join(dist, 'manifest.webmanifest'), JSON.stringify(manifest, null, 2));
const html = fs.readFileSync(index, 'utf8');
const metadata = [
  '<link rel="manifest" href="/manifest.webmanifest" />',
  '<link rel="apple-touch-icon" href="/jadiwangi-icon.png" />',
  '<meta name="apple-mobile-web-app-capable" content="yes" />',
  '<meta name="apple-mobile-web-app-status-bar-style" content="default" />',
  '<meta name="apple-mobile-web-app-title" content="Jadiwangi" />',
  '<meta name="theme-color" content="#090B13" />'
].join('\n    ');
if (!html.includes('manifest.webmanifest')) {
  if (!html.includes('</head>')) throw new Error('Export HTML is missing a head element.');
  fs.writeFileSync(index, html.replace('</head>', metadata + '\n  </head>'));
}
console.log('Jadiwangi home-screen metadata ready.');
