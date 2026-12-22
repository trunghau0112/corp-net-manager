const { app, BrowserWindow, Tray, Menu, ipcMain, nativeImage, desktopCapturer, dialog, screen, Notification } = require('electron');
const path = require('path');
const os = require('os');
const fs = require('fs');
const crypto = require('crypto');
const dgram = require('dgram');
const { execSync, spawn } = require('child_process');
const QRCode = require('qrcode');

let SERVER_API = process.env.LAN_HR_API || 'https://checkin.lambofx.net';
let WEB_URL = process.env.LAN_HR_WEB || 'https://checkin.lambofx.net';

function discoverLanServer(timeoutMs = 1500) {
  return new Promise((resolve) => {
    const client = dgram.createSocket('udp4');
    let done = false;
    const finish = async (res) => {
      if (done) return;
      done = true;
      try { client.close(); } catch { }
      if (!res) {
        try {
          const c = new AbortController();
          const t = setTimeout(() => c.abort(), 800);
          const localCheck = await fetch('http://127.0.0.1:4000/api/health', { signal: c.signal });
          clearTimeout(t);
          if (localCheck.ok) {
            SERVER_API = 'http://127.0.0.1:4000';
            WEB_URL = 'http://127.0.0.1:3000';
          }
        } catch {
          SERVER_API = process.env.LAN_HR_API || 'https://checkin.lambofx.net';
          WEB_URL = process.env.LAN_HR_WEB || 'https://checkin.lambofx.net';
        }
      }
      resolve(res);
    };
    client.on('message', (msg) => {
      try {
        const data = JSON.parse(msg.toString());
        if (data.service === 'LAN_HR_SERVER') {
          SERVER_API = data.apiUrl;
          WEB_URL = data.webUrl;
          finish(data);
        }
      } catch { }
    });
    client.bind(() => {
      client.setBroadcast(true);
      const buf = Buffer.from('LAN_HR_DISCOVER');
      client.send(buf, 0, buf.length, 45454, '255.255.255.255');
    });
    setTimeout(() => finish(null), timeoutMs);
  });
}

let mainWindow = null;
let workspaceWindow = null;
let tray = null;

const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (workspaceWindow && !workspaceWindow.isDestroyed() && workspaceWindow.isVisible()) {
      workspaceWindow.focus();
    } else if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
      mainWindow.focus();
    }
  });
}
let psInputProc = null;

function ensureInputHelper() {
  if (psInputProc && !psInputProc.killed) return psInputProc;
  psInputProc = spawn('powershell.exe', ['-NoProfile', '-NoLogo', '-Command', '-'], {
    stdio: ['pipe', 'ignore', 'ignore'],
    windowsHide: true,
  });
  const initScript = `
Add-Type -AssemblyName System.Windows.Forms
Add-Type -MemberDefinition '[DllImport("user32.dll")] public static extern void mouse_event(int flags, int dx, int dy, int data, int extraInfo);' -Name Win32Mouse -Namespace Native
`;
  psInputProc.stdin.write(initScript + '\n');
  return psInputProc;
}

function getHardwareInfo() {
  const hostname = os.hostname();
  const ifaces = os.networkInterfaces();
  const macs = [];
  for (const name of Object.keys(ifaces)) {
    for (const net of ifaces[name] || []) {
      if (!net.internal && net.mac && net.mac !== '00:00:00:00:00:00') {
        macs.push(net.mac.toUpperCase());
      }
    }
  }
  let hardwareUuid = hostname;
  try {
    const out = execSync(
      'reg query "HKLM\\SOFTWARE\\Microsoft\\Cryptography" /v MachineGuid',
      { encoding: 'utf8' },
    );
    const match = out.match(/MachineGuid\s+REG_SZ\s+([a-zA-Z0-9-]+)/);
    if (match) hardwareUuid = match[1];
  } catch {
    // Fallback
  }
  return {
    hardwareUuid,
    hostname,
    macAddresses: Array.from(new Set(macs)),
  };
}

const AGENT_VERSION = require('../package.json').version || '1.0.5';

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 480,
    height: 680,
    minWidth: 440,
    minHeight: 580,
    title: `CorpNet Desktop Agent v${AGENT_VERSION}`,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  (async () => {
    try {
      const check = await fetch(`${SERVER_API}/agent-ui/login.html`);
      const ct = check.headers.get('content-type') || '';
      if (check.ok && ct.includes('text/html')) {
        await mainWindow.loadURL(`${SERVER_API}/agent-ui/login.html`);
        return;
      }
    } catch { }
    await mainWindow.loadFile(path.join(__dirname, 'login.html'));
  })();

  mainWindow.on('close', (e) => {
    if (!app.isQuitting) {
      e.preventDefault();
      mainWindow.hide();
    }
  });
}

function openWorkspaceWindow(token) {
  const targetUrl = token ? `${WEB_URL}/?autoToken=${encodeURIComponent(token)}` : WEB_URL;
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.hide();
  }
  if (workspaceWindow && !workspaceWindow.isDestroyed()) {
    if (token) {
      workspaceWindow.loadURL(targetUrl);
    }
    workspaceWindow.show();
    workspaceWindow.focus();
    return;
  }
  workspaceWindow = new BrowserWindow({
    width: 1240,
    height: 820,
    title: 'CorpNet Workspace',
    icon: path.join(__dirname, 'icon.png'),
  });
  // 16x16 red notification dot for Windows Taskbar overlay badge (like Zalo/Telegram)
  const redDotPng =
    'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAWElEQVQ4T2NkoBAwUqifAaN8RsZ/DFQAjIx4DCBLQDAxN1DFAAaG/wxkGgDWAJJdD/wHyJph+P///2QZgGwKSAOkaUB1AZJdD5Q1gGTXA9Q2gGTXA8QAAH4kJ40fR2nEAAAAAElFTkSuQmCC';
  const badgeIcon = nativeImage.createFromBuffer(Buffer.from(redDotPng, 'base64'));
  workspaceWindow.on('page-title-updated', (_e, title) => {
    const m = String(title || '').match(/^\((\d+)\)/);
    if (m && !workspaceWindow.isFocused()) {
      workspaceWindow.flashFrame(true);
      if (process.platform === 'win32') {
        workspaceWindow.setOverlayIcon(badgeIcon, `${m[1]} thông báo mới`);
      }
    } else if (!m) {
      workspaceWindow.flashFrame(false);
      if (process.platform === 'win32') {
        workspaceWindow.setOverlayIcon(null, '');
      }
    }
  });
  workspaceWindow.on('focus', () => {
    workspaceWindow.flashFrame(false);
    if (process.platform === 'win32') {
      workspaceWindow.setOverlayIcon(null, '');
    }
  });
  workspaceWindow.webContents.on('did-navigate', (_e, url) => {
    if (url.includes('desktopLogout=1')) {
      workspaceWindow.hide();
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('reset-to-login');
        mainWindow.show();
        mainWindow.focus();
      }
    }
  });
  workspaceWindow.loadURL(targetUrl);
}

function ensureAutoStartAndWatchdog() {
  if (!app.isPackaged || process.platform !== 'win32') return;
  try {
    app.setLoginItemSettings({ openAtLogin: true, path: process.execPath });
    const exeEscaped = process.execPath.replace(/'/g, "''");
    const procName = path.basename(process.execPath, '.exe').replace(/'/g, "''");
    const watchdogCmd = `if (-not (Get-Process -Name '${procName}' -ErrorAction SilentlyContinue)) { Start-Process '${exeEscaped}' }`;
    const psScript = `
      $Action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-NoProfile -WindowStyle Hidden -Command \`"${watchdogCmd.replace(/"/g, '\\"')}\`""
      $Trigger = New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes 1)
      Register-ScheduledTask -TaskName "LAN-HR-Watchdog" -Action $Action -Trigger $Trigger -Force | Out-Null
    `;
    spawn('powershell.exe', ['-NoProfile', '-WindowStyle', 'Hidden', '-Command', psScript], {
      detached: true,
      stdio: 'ignore',
    }).unref();
  } catch {
    // Non-fatal if restricted by GPO
  }
}

async function checkAndSelfUpdate(interactive = false) {
  if (!app.isPackaged || process.platform !== 'win32') return { status: 'up_to_date' };
  const prevNoAsar = process.noAsar;
  let updateWin = null;
  const openProgressWin = () => {
    if (updateWin && !updateWin.isDestroyed()) return updateWin;
    updateWin = new BrowserWindow({
      width: 440,
      height: 210,
      resizable: false,
      minimizable: false,
      maximizable: false,
      alwaysOnTop: true,
      title: 'Cập nhật CorpNet Workspace',
      icon: path.join(__dirname, 'icon.png'),
      webPreferences: { contextIsolation: true, nodeIntegration: false },
    });
    updateWin.setMenuBarVisibility(false);
    const html = `<!DOCTYPE html><html><body style="font-family:Segoe UI,sans-serif;background:#0f172a;color:#f8fafc;margin:0;padding:22px;display:flex;flex-direction:column;justify-content:center;gap:12px;">
      <div style="display:flex;align-items:center;justify-content:space-between;">
        <div style="font-size:14px;font-weight:700;">CorpNet Workspace Updater</div>
        <div id="pct" style="font-size:12px;font-weight:700;color:#38bdf8;">10%</div>
      </div>
      <div id="status" style="font-size:12px;color:#cbd5e1;">Đang kiểm tra phiên bản mới từ Server...</div>
      <div style="width:100%;height:8px;background:#1e293b;border-radius:999px;overflow:hidden;">
        <div id="bar" style="width:10%;height:100%;background:linear-gradient(90deg,#2563eb,#38bdf8);transition:width .25s ease;"></div>
      </div>
      <div style="font-size:11px;color:#64748b;">Vui lòng không tắt máy, ứng dụng sẽ tự mở lại sau khi hoàn tất.</div>
    </body></html>`;
    updateWin.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    return updateWin;
  };
  const setProgress = (pct, text) => {
    if (!updateWin || updateWin.isDestroyed()) return;
    updateWin.webContents
      .executeJavaScript(
        `document.getElementById('pct').innerText=${JSON.stringify(pct + '%')};document.getElementById('bar').style.width=${JSON.stringify(pct + '%')};document.getElementById('status').innerText=${JSON.stringify(text)};`,
      )
      .catch(() => {});
  };

  try {
    process.noAsar = true;
    const resourcesDir = path.join(path.dirname(process.execPath), 'resources');
    const currentAsar = path.join(resourcesDir, 'app.asar');
    const newAsar = path.join(resourcesDir, 'app.asar.new');
    if (!fs.existsSync(currentAsar)) return { status: 'up_to_date' };

    if (interactive) openProgressWin();

    const baseCandidates = Array.from(
      new Set([SERVER_API, 'https://checkin.lambofx.net', 'http://127.0.0.1:4000'].filter(Boolean)),
    );
    let meta = null;
    let activeBase = SERVER_API;
    for (const base of baseCandidates) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5000);
        const metaRes = await fetch(`${base}/agent-dist/latest.json?t=${Date.now()}`, { signal: controller.signal });
        clearTimeout(timer);
        if (metaRes.ok) {
          meta = await metaRes.json();
          activeBase = base;
          break;
        }
      } catch { }
    }
    if (!meta?.sha256 || !meta?.asarUrl) {
      if (updateWin && !updateWin.isDestroyed()) updateWin.close();
      return { status: 'error', message: 'Không kết nối được Server kiểm tra bản cập nhật.' };
    }

    const localBuf = fs.readFileSync(currentAsar);
    const localHash = crypto.createHash('sha256').update(localBuf).digest('hex');
    if (localHash === meta.sha256) {
      if (updateWin && !updateWin.isDestroyed()) updateWin.close();
      return { status: 'up_to_date' };
    }

    openProgressWin();
    setProgress(35, `Tìm thấy bản v${meta.version || 'mới'}! Đang tải gói cập nhật...`);

    const dlRes = await fetch(`${activeBase}${meta.asarUrl}?t=${Date.now()}`);
    if (!dlRes.ok) {
      if (updateWin && !updateWin.isDestroyed()) updateWin.close();
      return { status: 'error', message: `Tải gói cập nhật thất bại (HTTP ${dlRes.status}).` };
    }
    const arr = Buffer.from(await dlRes.arrayBuffer());
    setProgress(75, 'Đang kiểm tra toàn vẹn dữ liệu (SHA-256)...');
    const dlHash = crypto.createHash('sha256').update(arr).digest('hex');
    if (dlHash !== meta.sha256) {
      if (updateWin && !updateWin.isDestroyed()) updateWin.close();
      return { status: 'error', message: 'Gói tải về bị lỗi kiểm tra SHA-256.' };
    }

    setProgress(92, 'Đang cài đặt & khởi động lại CorpNet Workspace...');
    fs.writeFileSync(newAsar, arr);
    await new Promise((r) => setTimeout(r, 450));

    const updaterBat = path.join(os.tmpdir(), `corpnet_update_${Date.now()}.bat`);
    const batLines = [
      '@echo off',
      'set c=0',
      ':retry',
      'ping -n 2 127.0.0.1 >nul',
      `move /y "${newAsar}" "${currentAsar}" >nul 2>&1`,
      'if not errorlevel 1 goto launch',
      'set /a c+=1',
      'if %c% lss 15 goto retry',
      ':launch',
      `start "" "${process.execPath}"`,
      'del "%~f0"',
    ].join('\r\n');
    fs.writeFileSync(updaterBat, batLines, 'utf8');

    spawn('cmd.exe', ['/c', updaterBat], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    }).unref();
    app.releaseSingleInstanceLock();
    app.isQuitting = true;
    app.exit(0);
    return { status: 'updating' };
  } catch (e) {
    if (updateWin && !updateWin.isDestroyed()) updateWin.close();
    return { status: 'error', message: e?.message || 'Lỗi kiểm tra cập nhật.' };
  } finally {
    process.noAsar = prevNoAsar;
  }
}

function openExitPinPrompt() {
  const parentWin =
    workspaceWindow && !workspaceWindow.isDestroyed() && workspaceWindow.isVisible()
      ? workspaceWindow
      : mainWindow;
  const pinWin = new BrowserWindow({
    width: 380,
    height: 240,
    resizable: false,
    minimizable: false,
    maximizable: false,
    parent: parentWin && !parentWin.isDestroyed() ? parentWin : undefined,
    modal: Boolean(parentWin && !parentWin.isDestroyed() && parentWin.isVisible()),
    title: 'Xác nhận thoát (IT)',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  pinWin.setMenuBarVisibility(false);
  pinWin.loadFile(path.join(__dirname, 'exit-prompt.html'));
}

app.whenReady().then(async () => {
  ensureAutoStartAndWatchdog();
  await discoverLanServer();
  const updateRes = await checkAndSelfUpdate();
  if (updateRes?.status === 'updating') return;

  createWindow();

  // Official LamboFX Lambda (λ) icon for Tray & Windows
  const iconPath = path.join(__dirname, 'icon.png');
  const icon = nativeImage.createFromPath(iconPath);
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.setIcon(icon);
  tray = new Tray(icon);
  tray.setToolTip(`CorpNet Workspace Agent v${AGENT_VERSION}`);
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: `Phiên bản: v${AGENT_VERSION}`, enabled: false },
      {
        label: 'Kiểm tra cập nhật ngay',
        click: async () => {
          const res = await checkAndSelfUpdate(true);
          if (res?.status === 'up_to_date') {
            dialog.showMessageBox(mainWindow, {
              type: 'info',
              title: 'Cập nhật CorpNet Workspace',
              message: `Bạn đang dùng phiên bản mới nhất (v${AGENT_VERSION}).`,
            });
          } else if (res?.status === 'error') {
            dialog.showMessageBox(mainWindow, {
              type: 'error',
              title: 'Lỗi cập nhật CorpNet Workspace',
              message: res.message || 'Không kiểm tra được bản cập nhật.',
            });
          }
        },
      },
      { type: 'separator' },
      { label: 'Mở CorpNet Agent (QR & Check-in)', click: () => mainWindow?.show() },
      { label: 'Mở Workspace làm việc', click: () => openWorkspaceWindow() },
      { type: 'separator' },
      {
        label: 'Thoát (Chỉ IT / Admin)',
        click: () => openExitPinPrompt(),
      },
    ]),
  );
  tray.on('double-click', () => mainWindow?.show());
});

ipcMain.handle('get-hardware-info', () => getHardwareInfo());
ipcMain.handle('get-config', () => ({ serverApi: SERVER_API, webUrl: WEB_URL }));
ipcMain.handle('get-app-version', () => AGENT_VERSION);
ipcMain.handle('check-for-update', async () => checkAndSelfUpdate(true));
ipcMain.handle('verify-exit-pin', async (_e, pin) => {
  try {
    const cleanPin = String(pin || '').trim();
    const candidates = Array.from(new Set([SERVER_API, 'https://checkin.lambofx.net', 'http://localhost:4000'].filter(Boolean)));
    let data = null;
    for (const base of candidates) {
      try {
        const res = await fetch(`${base}/api/auth/verify-it-exit-pin`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pin: cleanPin }),
        });
        if (res.ok) {
          data = await res.json();
          break;
        }
      } catch { }
    }
    if (!data) {
      return { valid: false, message: 'Không kết nối được Server xác thực mã IT' };
    }
    if (data?.valid) {
      app.isQuitting = true;
      app.releaseSingleInstanceLock();
      if (app.isPackaged && process.platform === 'win32') {
        try {
          spawn('powershell.exe', [
            '-NoProfile',
            '-WindowStyle',
            'Hidden',
            '-Command',
            "Disable-ScheduledTask -TaskName 'LAN-HR-Watchdog' -ErrorAction SilentlyContinue | Out-Null",
          ], { detached: true, stdio: 'ignore' }).unref();
        } catch { }
      }
      if (psInputProc) psInputProc.kill();
      app.quit();
      setTimeout(() => app.exit(0), 150);
    }
    return data;
  } catch {
    return { valid: false, message: 'Lỗi kết nối Server xác thực mã IT' };
  }
});
ipcMain.handle('make-qr-dataurl', async (_e, text) => QRCode.toDataURL(text, { width: 240, margin: 2 }));
ipcMain.handle('open-workspace', (_e, token) => openWorkspaceWindow(token));
ipcMain.handle('show-os-notification', (_e, { title, body }) => {
  try {
    if (Notification.isSupported()) {
      const n = new Notification({ title: title || 'CorpNet Workspace', body: body || '' });
      n.on('click', () => openWorkspaceWindow());
      n.show();
    }
  } catch { }
});

ipcMain.handle('get-desktop-source', async () => {
  const sources = await desktopCapturer.getSources({ types: ['screen'] });
  return sources[0]?.id || null;
});

ipcMain.handle('ask-remote-consent', async (_e, { itName, ticketTitle }) => {
  const parentWin =
    workspaceWindow && !workspaceWindow.isDestroyed() && workspaceWindow.isVisible()
      ? workspaceWindow
      : mainWindow;
  if (parentWin && !parentWin.isDestroyed()) {
    if (!parentWin.isVisible()) parentWin.show();
    parentWin.focus();
  }
  const res = await dialog.showMessageBox(parentWin, {
    type: 'question',
    buttons: ['Đồng ý cho phép', 'Từ chối'],
    defaultId: 0,
    cancelId: 1,
    title: 'Yêu cầu Hỗ trợ IT từ xa',
    message: `Kỹ thuật viên IT "${itName}" xin quyền xem & điều khiển màn hình máy tính của bạn.`,
    detail: ticketTitle ? `Liên quan Ticket: ${ticketTitle}` : 'Bạn có thể bấm Ngắt kết nối bất cứ lúc nào.',
  });
  return res.response === 0;
});

function escapeSendKeysChar(ch) {
  if (ch.length !== 1) return ch; // Keep {ENTER}, {BACKSPACE} etc. intact
  const specials = new Set(['+', '^', '%', '~', '(', ')', '{', '}', '[', ']']);
  return specials.has(ch) ? `{${ch}}` : ch;
}

ipcMain.handle('exec-remote-input', (_e, input) => {
  try {
    const ps = ensureInputHelper();
    const display = screen.getPrimaryDisplay();
    const { width, height } = display.size;
    // System.Windows.Forms.Cursor.Position uses logical coordinates (unscaled)
    const x = Math.round((input.xRatio || 0) * width);
    const y = Math.round((input.yRatio || 0) * height);

    if (input.type === 'move') {
      ps.stdin.write(`[System.Windows.Forms.Cursor]::Position = New-Object System.Drawing.Point(${x}, ${y})\n`);
    } else if (input.type === 'click') {
      ps.stdin.write(
        `[System.Windows.Forms.Cursor]::Position = New-Object System.Drawing.Point(${x}, ${y}); [Native.Win32Mouse]::mouse_event(0x02,0,0,0,0); [Native.Win32Mouse]::mouse_event(0x04,0,0,0,0)\n`,
      );
    } else if (input.type === 'dblclick') {
      ps.stdin.write(
        `[System.Windows.Forms.Cursor]::Position = New-Object System.Drawing.Point(${x}, ${y}); [Native.Win32Mouse]::mouse_event(0x02,0,0,0,0); [Native.Win32Mouse]::mouse_event(0x04,0,0,0,0); [Native.Win32Mouse]::mouse_event(0x02,0,0,0,0); [Native.Win32Mouse]::mouse_event(0x04,0,0,0,0)\n`,
      );
    } else if (input.type === 'rightclick') {
      ps.stdin.write(
        `[System.Windows.Forms.Cursor]::Position = New-Object System.Drawing.Point(${x}, ${y}); [Native.Win32Mouse]::mouse_event(0x08,0,0,0,0); [Native.Win32Mouse]::mouse_event(0x10,0,0,0,0)\n`,
      );
    } else if (input.type === 'key' && input.key) {
      const escaped = escapeSendKeysChar(String(input.key)).replace(/'/g, "''");
      ps.stdin.write(`[System.Windows.Forms.SendKeys]::SendWait('${escaped}')\n`);
    }
  } catch {
    // Ignore transient input errors
  }
});
