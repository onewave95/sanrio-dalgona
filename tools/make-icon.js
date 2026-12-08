// 앱 아이콘(build/icon.png): 달고나 원판 위에 헬로키티 얼굴을 얹어 1024px로 만든다. 실행: npm run icon
const { app, BrowserWindow } = require('electron');
const fs = require('fs'), path = require('path');
app.whenReady().then(async () => {
  const img = 'data:image/png;base64,' + fs.readFileSync(path.join(__dirname, '..', 'app', 'assets', 'characters', 'kitty.png')).toString('base64');
  const w = new BrowserWindow({ width: 1024, height: 1024, show: false, frame: false, transparent: true, useContentSize: true, webPreferences: { offscreen: true } });
  await w.loadURL('data:text/html,' + encodeURIComponent(`<body style="margin:0;background:transparent">
    <div style="position:absolute;left:100px;top:100px;width:824px;height:824px;border-radius:185px;background:#FFE0E8;box-shadow:0 10px 30px #0002"></div>
    <div style="position:absolute;left:172px;top:172px;width:680px;height:680px;border-radius:50%;background:radial-gradient(circle at 42% 38%,#f2bd5c,#e2a043 60%,#c9822f 92%,#a8661f);box-shadow:inset 0 0 0 10px rgba(150,84,24,.45)"></div>
    <img src="${img}" style="position:absolute;left:262px;top:262px;width:500px;height:500px;object-fit:contain;filter:drop-shadow(0 8px 10px rgba(80,30,0,.25))"></body>`));
  await new Promise(r => setTimeout(r, 2000));
  const shot = await w.webContents.capturePage({ x: 0, y: 0, width: 1024, height: 1024 });
  fs.writeFileSync(path.join(__dirname, '..', 'build', 'icon.png'), shot.resize({ width: 1024, height: 1024 }).toPNG());
  app.exit(0);
});
