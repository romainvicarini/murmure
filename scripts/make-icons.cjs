// Génère les icônes depuis resources/logo.svg, sans dépendance : Electron dessine le SVG sur un canvas.
// Usage : npx electron scripts/make-icons.cjs
const { app, BrowserWindow } = require('electron');
const { readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');

const root = join(__dirname, '..');
const out = join(root, 'resources');
const svg = readFileSync(join(out, 'logo.svg'), 'utf8');
const ICO_SIZES = [16, 24, 32, 48, 64, 128, 256];

// ICO moderne : chaque taille est un PNG embarqué.
function ico(pngs) {
  const header = Buffer.alloc(6 + 16 * pngs.length);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(pngs.length, 4);
  let offset = header.length;
  pngs.forEach(({ size, data }, i) => {
    const e = 6 + 16 * i;
    header.writeUInt8(size >= 256 ? 0 : size, e);
    header.writeUInt8(size >= 256 ? 0 : size, e + 1);
    header.writeUInt16LE(1, e + 4);
    header.writeUInt16LE(32, e + 6);
    header.writeUInt32LE(data.length, e + 8);
    header.writeUInt32LE(offset, e + 12);
    offset += data.length;
  });
  return Buffer.concat([header, ...pngs.map((p) => p.data)]);
}

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false });
  await win.loadURL('data:text/html,<html><body></body></html>');
  const sizes = [...new Set([...ICO_SIZES, 512])];
  const urls = await win.webContents.executeJavaScript(`(async () => {
    const img = new Image();
    img.src = 'data:image/svg+xml;base64,' + ${JSON.stringify(Buffer.from(svg).toString('base64'))};
    await img.decode();
    return ${JSON.stringify(sizes)}.map((s) => {
      const c = document.createElement('canvas');
      c.width = c.height = s;
      const ctx = c.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, s, s);
      return c.toDataURL('image/png');
    });
  })()`);
  const png = Object.fromEntries(sizes.map((s, i) => [s, Buffer.from(urls[i].split(',')[1], 'base64')]));
  writeFileSync(join(out, 'icon.ico'), ico(ICO_SIZES.map((size) => ({ size, data: png[size] }))));
  writeFileSync(join(out, 'icon.png'), png[512]);
  writeFileSync(join(out, 'tray.png'), png[16]);
  writeFileSync(join(out, 'tray@2x.png'), png[32]);
  console.log('icônes écrites dans', out);
  app.quit();
});
