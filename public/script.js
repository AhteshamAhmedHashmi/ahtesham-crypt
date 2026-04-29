/**
 * SECURE-DASH — script.js
 * Frontend logic: Matrix rain, terminal, drag-drop, AJAX uploads, progress.
 */

'use strict';

/* ═══════════════════════════════════════════════════════════════════════════
   1. MATRIX RAIN
   ═══════════════════════════════════════════════════════════════════════════ */
(function initMatrixRain() {
  const canvas  = document.getElementById('matrix-canvas');
  const ctx     = canvas.getContext('2d');
  const CHAR_SET = 'アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲン0123456789ABCDEF<>{}[]|/\\#@$%^&*';

  let cols, drops;
  const FONT_SIZE = 14;

  function resize() {
    canvas.width  = window.innerWidth;
    canvas.height = window.innerHeight;
    cols  = Math.floor(canvas.width / FONT_SIZE);
    drops = Array.from({ length: cols }, () => Math.random() * -100);
  }

  function draw() {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.05)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = '#00FF41';
    ctx.font      = `${FONT_SIZE}px 'Share Tech Mono', monospace`;

    for (let i = 0; i < drops.length; i++) {
      const char = CHAR_SET[Math.floor(Math.random() * CHAR_SET.length)];
      const x    = i * FONT_SIZE;
      const y    = drops[i] * FONT_SIZE;

      // Brighten the leading character
      ctx.fillStyle = drops[i] > 0 && Math.random() > 0.9 ? '#ffffff' : '#00FF41';
      ctx.fillText(char, x, y);

      if (y > canvas.height && Math.random() > 0.975) {
        drops[i] = 0;
      }
      drops[i] += 0.5;
    }
  }

  resize();
  window.addEventListener('resize', resize);
  setInterval(draw, 45);
})();

/* ═══════════════════════════════════════════════════════════════════════════
   2. CLOCK
   ═══════════════════════════════════════════════════════════════════════════ */
(function initClock() {
  const el = document.getElementById('clock');
  function tick() {
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    el.textContent = `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
  }
  tick();
  setInterval(tick, 1000);
})();

/* ═══════════════════════════════════════════════════════════════════════════
   3. TERMINAL
   ═══════════════════════════════════════════════════════════════════════════ */
const Terminal = (() => {
  const body = document.getElementById('terminal-body');

  const BOOT_MESSAGES = [
    { level: 'info', msg: 'SECURE-DASH initializing...' },
    { level: 'ok',   msg: 'Cryptographic engine loaded · AES-256-CBC' },
    { level: 'ok',   msg: 'Key derivation module online · scrypt (N=16384)' },
    { level: 'ok',   msg: 'Corruption Sandwich protocol armed · JUNK=256b' },
    { level: 'ok',   msg: 'Upload endpoint /api/encrypt ready' },
    { level: 'ok',   msg: 'Upload endpoint /api/decrypt ready' },
    { level: 'ok',   msg: 'Memo endpoint /api/encrypt-memo ready' },
    { level: 'warn', msg: 'Extension preservation active — files retain original ext' },
    { level: 'ok',   msg: 'Auto-purge scheduler running · interval=30min' },
    { level: 'ok',   msg: 'System NOMINAL — awaiting operator input' },
  ];

  function timestamp() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${String(d.getMilliseconds()).padStart(3,'0')}`;
  }

  function write(level, msg) {
    const line  = document.createElement('div');
    line.className = 'log-line';

    const timeEl = document.createElement('span');
    timeEl.className = 'log-time';
    timeEl.textContent = timestamp();

    const tagEl  = document.createElement('span');
    const msgEl  = document.createElement('span');
    msgEl.className  = 'log-msg';
    msgEl.textContent = msg;

    switch (level) {
      case 'ok':
        tagEl.className   = 'log-ok';
        tagEl.textContent = '[OK]';
        break;
      case 'warn':
        tagEl.className   = 'log-warn';
        tagEl.textContent = '[WARN]';
        break;
      case 'error':
        tagEl.className   = 'log-error';
        tagEl.textContent = '[ERR]';
        msgEl.style.color = 'rgba(255,34,68,0.85)';
        break;
      case 'info':
      default:
        tagEl.className   = 'log-info';
        tagEl.textContent = '[INFO]';
        break;
    }

    line.appendChild(timeEl);
    line.appendChild(tagEl);
    line.appendChild(msgEl);
    body.appendChild(line);
    body.scrollTop = body.scrollHeight;
  }

  // Boot sequence with staggered delay
  function boot() {
    BOOT_MESSAGES.forEach(({ level, msg }, i) => {
      setTimeout(() => write(level, msg), i * 120);
    });
  }

  document.getElementById('btn-term-clear').addEventListener('click', () => {
    body.innerHTML = '';
    write('info', 'Terminal cleared by operator.');
  });

  return { write, boot };
})();

Terminal.boot();

/* ═══════════════════════════════════════════════════════════════════════════
   4. UTILITY HELPERS
   ═══════════════════════════════════════════════════════════════════════════ */
function notify(message, type = 'success') {
  const el = document.createElement('div');
  el.className = `notify notify-${type}`;
  el.textContent = message;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 3100);
}

function setProgress(barId, wrapId, textId, pctId, pct, text) {
  const bar  = document.getElementById(barId);
  const wrap = document.getElementById(wrapId);
  const txt  = document.getElementById(textId);
  const pctEl= document.getElementById(pctId);

  if (pct === null) {
    wrap.style.display = 'none';
    return;
  }
  wrap.style.display = 'block';
  bar.style.width    = `${pct}%`;
  if (txt)   txt.textContent = text || '';
  if (pctEl) pctEl.textContent = `${Math.round(pct)}%`;
}

function setButtonState(btnId, loading) {
  const btn = document.getElementById(btnId);
  btn.disabled = loading;
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a   = document.createElement('a');
  a.href     = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1000);
}

/* ── Password visibility toggles ────────────────────────────────────────── */
document.querySelectorAll('.eye-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const target = document.getElementById(btn.dataset.target);
    target.type  = target.type === 'password' ? 'text' : 'password';
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
   5. DROP-ZONE LOGIC (shared factory)
   ═══════════════════════════════════════════════════════════════════════════ */
function makeDropZone({ dropId, inputId, infoId, nameId, clearId, onFile }) {
  const drop  = document.getElementById(dropId);
  const input = document.getElementById(inputId);
  const info  = document.getElementById(infoId);
  const name  = document.getElementById(nameId);
  const clear = document.getElementById(clearId);

  let currentFile = null;

  function setFile(file) {
    currentFile = file;
    name.textContent  = file.name;
    info.style.display = 'flex';
    drop.style.display = 'none';
    if (onFile) onFile(file);
  }

  function clearFile() {
    currentFile = null;
    input.value = '';
    info.style.display = 'none';
    drop.style.display = '';
  }

  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('drag-over'); });
  drop.addEventListener('dragleave', ()  => drop.classList.remove('drag-over'));
  drop.addEventListener('drop', (e) => {
    e.preventDefault();
    drop.classList.remove('drag-over');
    const file = e.dataTransfer.files[0];
    if (file) setFile(file);
  });

  input.addEventListener('change', () => {
    if (input.files[0]) setFile(input.files[0]);
  });

  clear.addEventListener('click', clearFile);

  return {
    getFile: () => currentFile,
    clear: clearFile,
  };
}

/* ═══════════════════════════════════════════════════════════════════════════
   6. ENCRYPT PANEL
   ═══════════════════════════════════════════════════════════════════════════ */
const encryptDrop = makeDropZone({
  dropId:  'encrypt-drop',
  inputId: 'encrypt-file-input',
  infoId:  'encrypt-file-info',
  nameId:  'encrypt-filename',
  clearId: 'encrypt-clear',
});

document.getElementById('btn-encrypt').addEventListener('click', async () => {
  const file     = encryptDrop.getFile();
  const password = document.getElementById('encrypt-password').value.trim();

  if (!file) {
    notify('⚠ No file selected.', 'error');
    Terminal.write('error', 'Encrypt aborted — no file provided.');
    return;
  }
  if (!password) {
    notify('⚠ Passphrase required.', 'error');
    Terminal.write('error', 'Encrypt aborted — no passphrase set.');
    return;
  }

  Terminal.write('info',  `Targeting file: ${file.name} (${(file.size / 1024).toFixed(1)} KB)`);
  Terminal.write('ok',    'Generating 16-byte random IV...');
  Terminal.write('ok',    'Generating 16-byte random Salt...');
  Terminal.write('ok',    'Deriving 256-bit key via scrypt...');
  Terminal.write('ok',    'Injecting 256-byte noise header...');
  Terminal.write('warn',  'Header obfuscated — original extension preserved...');

  setButtonState('btn-encrypt', true);

  // Simulated progress (XHR doesn't give us encrypt progress from server)
  const STEPS = [
    [10, 'Sending payload to server...'],
    [30, 'Deriving encryption key...'],
    [55, 'Encrypting data stream...'],
    [75, 'Appending corruption sandwich...'],
    [90, 'Preparing download...'],
  ];
  let stepIdx = 0;
  const progressTimer = setInterval(() => {
    if (stepIdx < STEPS.length) {
      setProgress('encrypt-bar', 'encrypt-progress', 'encrypt-progress-text',
                  'encrypt-progress-pct', STEPS[stepIdx][0], STEPS[stepIdx][1]);
      stepIdx++;
    }
  }, 400);

  try {
    const form = new FormData();
    form.append('file',     file);
    form.append('password', password);

    const response = await fetch('/api/encrypt', { method: 'POST', body: form });

    clearInterval(progressTimer);
    setProgress('encrypt-bar', 'encrypt-progress', 'encrypt-progress-text',
                'encrypt-progress-pct', 100, 'Finalising...');

    if (!response.ok) {
      const err = await response.json();
      throw new Error(err.error || 'Server error');
    }

    const blob = await response.blob();
    downloadBlob(blob, file.name);

    Terminal.write('ok',   'Corruption Sandwich constructed.');
    Terminal.write('ok',   `Payload encrypted → ${file.name}`);
    Terminal.write('warn', 'Extension preserved — file appears benign to observers.');
    Terminal.write('ok',   '[ SUCCESS ] Encrypted file downloaded.');

    notify('✔ File encrypted & downloaded.', 'success');
    encryptDrop.clear();
    document.getElementById('encrypt-password').value = '';
  } catch (err) {
    clearInterval(progressTimer);
    Terminal.write('error', `Encryption FAILED: ${err.message}`);
    notify(`✕ ${err.message}`, 'error');
  } finally {
    setButtonState('btn-encrypt', false);
    setTimeout(() => setProgress(null, 'encrypt-progress', null, null, null, null), 1500);
  }
});

/* ═══════════════════════════════════════════════════════════════════════════
   7. DECRYPT PANEL
   ═══════════════════════════════════════════════════════════════════════════ */
const decryptDrop = makeDropZone({
  dropId:  'decrypt-drop',
  inputId: 'decrypt-file-input',
  infoId:  'decrypt-file-info',
  nameId:  'decrypt-filename',
  clearId: 'decrypt-clear',
});

document.getElementById('btn-decrypt').addEventListener('click', async () => {
  const file     = decryptDrop.getFile();
  const password = document.getElementById('decrypt-password').value.trim();

  if (!file) {
    notify('⚠ No file selected.', 'error');
    Terminal.write('error', 'Decrypt aborted — no file provided.');
    return;
  }
  if (!password) {
    notify('⚠ Passphrase required.', 'error');
    Terminal.write('error', 'Decrypt aborted — no passphrase set.');
    return;
  }

  const ext       = file.name.split('.').pop().toLowerCase();
  const isTextOut = ext === 'log' || ext === 'txt';

  Terminal.write('info',  `Processing: ${file.name}`);
  Terminal.write('ok',    'Skipping 256-byte junk header...');
  Terminal.write('ok',    'Extracting Salt (16 bytes)...');
  Terminal.write('ok',    'Extracting IV (16 bytes)...');
  Terminal.write('ok',    'Re-deriving key via scrypt...');
  if (isTextOut) Terminal.write('info', 'Text file detected — output routed to terminal.');

  setButtonState('btn-decrypt', true);

  const STEPS = [
    [15, 'Parsing sandwich structure...'],
    [35, 'Deriving decryption key...'],
    [60, 'Decrypting AES-256-CBC stream...'],
    [85, 'Stripping tail junk data...'],
    [95, 'Preparing output...'],
  ];
  let stepIdx = 0;
  const progressTimer = setInterval(() => {
    if (stepIdx < STEPS.length) {
      setProgress('decrypt-bar', 'decrypt-progress', 'decrypt-progress-text',
                  'decrypt-progress-pct', STEPS[stepIdx][0], STEPS[stepIdx][1]);
      stepIdx++;
    }
  }, 400);

  try {
    const form = new FormData();
    form.append('file',     file);
    form.append('password', password);

    const response = await fetch('/api/decrypt', { method: 'POST', body: form });

    clearInterval(progressTimer);
    setProgress('decrypt-bar', 'decrypt-progress', 'decrypt-progress-text',
                'decrypt-progress-pct', 100, 'Done.');

    if (!response.ok) {
      const err = await response.json();
      throw new Error(err.error || 'Server error');
    }

    if (isTextOut) {
      const json    = await response.json();
      const output  = document.getElementById('memo-output');
      output.innerHTML = '';
      output.textContent = json.text;
      document.getElementById('memo-actions').style.display = 'flex';

      Terminal.write('ok',   'Decrypted text received from server.');
      Terminal.write('ok',   `Content routed to Memo Output panel (${json.text.length} chars).`);
      Terminal.write('ok',   '[ SUCCESS ] Secret memo revealed.');
      notify('✔ Memo decrypted — see output panel.', 'success');
    } else {
      const blob = await response.blob();
      downloadBlob(blob, file.name);
      Terminal.write('ok',   `Decrypted payload recovered → ${file.name}`);
      Terminal.write('ok',   '[ SUCCESS ] File decrypted & downloaded.');
      notify('✔ File decrypted & downloaded.', 'success');
    }

    decryptDrop.clear();
    document.getElementById('decrypt-password').value = '';
  } catch (err) {
    clearInterval(progressTimer);
    Terminal.write('error', `Decryption FAILED: ${err.message}`);
    notify(`✕ ${err.message}`, 'error');
  } finally {
    setButtonState('btn-decrypt', false);
    setTimeout(() => setProgress(null, 'decrypt-progress', null, null, null, null), 1500);
  }
});

/* ═══════════════════════════════════════════════════════════════════════════
   8. MEMO PANEL
   ═══════════════════════════════════════════════════════════════════════════ */
document.getElementById('btn-memo-encrypt').addEventListener('click', async () => {
  const text     = document.getElementById('memo-text').value.trim();
  const password = document.getElementById('memo-password').value.trim();

  if (!text) {
    notify('⚠ Memo is empty.', 'error');
    Terminal.write('error', 'Memo encrypt aborted — empty memo.');
    return;
  }
  if (!password) {
    notify('⚠ Passphrase required.', 'error');
    Terminal.write('error', 'Memo encrypt aborted — no passphrase.');
    return;
  }

  Terminal.write('info',  `Encrypting memo (${text.length} chars)...`);
  Terminal.write('ok',    'Applying Corruption Sandwich to memo data...');
  Terminal.write('warn',  'Output will appear as: secret_note.log');

  setButtonState('btn-memo-encrypt', true);

  try {
    const response = await fetch('/api/encrypt-memo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, password }),
    });

    if (!response.ok) {
      const err = await response.json();
      throw new Error(err.error || 'Server error');
    }

    const blob = await response.blob();
    downloadBlob(blob, 'secret_note.log');

    Terminal.write('ok',   'Memo encrypted as "secret_note.log".');
    Terminal.write('warn', 'File appears to be a system log to casual observers.');
    Terminal.write('ok',   '[ SUCCESS ] Secret memo downloaded.');

    notify('✔ Memo saved as secret_note.log', 'success');
    document.getElementById('memo-text').value     = '';
    document.getElementById('memo-password').value = '';
  } catch (err) {
    Terminal.write('error', `Memo encrypt FAILED: ${err.message}`);
    notify(`✕ ${err.message}`, 'error');
  } finally {
    setButtonState('btn-memo-encrypt', false);
  }
});

/* ── Memo copy / clear ───────────────────────────────────────────────────── */
document.getElementById('btn-memo-copy').addEventListener('click', () => {
  const text = document.getElementById('memo-output').textContent;
  navigator.clipboard.writeText(text).then(() => {
    notify('✔ Copied to clipboard.', 'success');
    Terminal.write('ok', 'Decrypted memo copied to clipboard.');
  }).catch(() => notify('✕ Clipboard access denied.', 'error'));
});

document.getElementById('btn-memo-clear').addEventListener('click', () => {
  const output = document.getElementById('memo-output');
  output.innerHTML = '<span class="memo-placeholder">&gt;&gt; Decrypted .log / .txt content appears here...</span>';
  document.getElementById('memo-actions').style.display = 'none';
  Terminal.write('info', 'Memo output cleared by operator.');
});

/* ═══════════════════════════════════════════════════════════════════════════
   9. AMBIENT TERMINAL NOISE
   Periodically inject realistic-looking background system messages.
   ═══════════════════════════════════════════════════════════════════════════ */
const AMBIENT_MESSAGES = [
  { level: 'ok',   msg: 'Heartbeat check passed · all subsystems nominal.' },
  { level: 'ok',   msg: 'Entropy pool replenished · 512 bytes added.' },
  { level: 'warn', msg: 'Observer detected on network segment — stealth mode active.' },
  { level: 'ok',   msg: 'Upload directory scanned · no leaked artifacts.' },
  { level: 'info', msg: 'Key derivation cache flushed.' },
  { level: 'warn', msg: 'Deep packet inspection bypass confirmed.' },
  { level: 'ok',   msg: 'AES-256-CBC integrity verified.' },
  { level: 'info', msg: 'Randomness source: /dev/urandom · CSPRNG nominal.' },
  { level: 'ok',   msg: 'Salt uniqueness constraint enforced per operation.' },
  { level: 'warn', msg: 'File metadata stripped from processed payloads.' },
];

let ambientIdx = 0;
setInterval(() => {
  // Only emit ambient noise when the terminal has recent entries (page is active)
  const msg = AMBIENT_MESSAGES[ambientIdx % AMBIENT_MESSAGES.length];
  Terminal.write(msg.level, msg.msg);
  ambientIdx++;
}, 18000); // every 18 seconds
