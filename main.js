// 산리오 달고나 — 메인 프로세스 (맥·윈도우 공통). 게임 화면은 app/index.html.
const { app, BrowserWindow, Menu, shell } = require('electron');
const path = require('path');

if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }

let win;
function createWindow() {
  win = new BrowserWindow({
    width: 980, height: 860, minWidth: 720, minHeight: 680,
    backgroundColor: '#ffe6ee',
    title: '산리오 달고나',
    show: false,
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, sandbox: true },
  });
  win.loadFile(path.join(__dirname, 'app', 'index.html'));
  win.once('ready-to-show', () => win.show());
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e) => e.preventDefault());   // 게임 밖으로 이동하지 않게
}

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.whenReady().then(() => {
  if (process.platform === 'darwin') {                               // 맥: ⌘Q·⌘W·복사 등 기본 단축키만
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      { label: '산리오 달고나', submenu: [{ role: 'about', label: '산리오 달고나 정보' }, { type: 'separator' }, { role: 'hide', label: '가리기' }, { role: 'quit', label: '종료' }] },
      { label: '윈도우', submenu: [{ role: 'minimize', label: '최소화' }, { role: 'close', label: '닫기' }, { role: 'togglefullscreen', label: '전체 화면' }] },
    ]));
  } else {
    Menu.setApplicationMenu(null);
  }
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => app.quit());
