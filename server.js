/**
 * SECURE-DASH — server.js
 * Production-ready stealth encryption server.
 * Uses streaming I/O (no readFileSync), scryptSync key derivation,
 * and "Corruption Sandwich" file layout.
 */

require("dotenv").config();

const express    = require("express");
const multer     = require("multer");
const crypto     = require("crypto");
const fs         = require("fs");
const fsp        = require("fs").promises;
const path       = require("path");
const { v4: uuidv4 } = require("uuid");

// ─── Constants ────────────────────────────────────────────────────────────────
const PORT         = process.env.PORT || 3000;
const UPLOADS_DIR  = path.join(__dirname, "uploads");
const PUBLIC_DIR   = path.join(__dirname, "public");
const JUNK_SIZE    = 256;   // bytes of noise prepended / appended
const SALT_SIZE    = 16;
const IV_SIZE      = 16;
const KEY_SIZE     = 32;
const HEADER_SIZE  = JUNK_SIZE + SALT_SIZE + IV_SIZE;  // 288 bytes
const CLEANUP_MS   = 30 * 60 * 1000;  // 30 minutes

// ─── Boot-time directory guard ────────────────────────────────────────────────
if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });

// ─── Multer — stream straight to /uploads with a UUID name ───────────────────
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename:    (_req, _file, cb) => cb(null, uuidv4()),
});

const upload = multer({
  storage,
  limits: { fileSize: 2 * 1024 * 1024 * 1024 }, // 2 GB ceiling
});

// ─── App ──────────────────────────────────────────────────────────────────────
const app = express();
app.use(express.json());
app.use(express.static(PUBLIC_DIR));

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Derive a 32-byte key from password + salt using scryptSync.
 */
function deriveKey(password, salt) {
  return crypto.scryptSync(password, salt, KEY_SIZE);
}

/**
 * Build the sandwich header buffer:
 *   [256 junk] + [16 salt] + [16 IV]
 */
function buildHeader(salt, iv) {
  const junk = crypto.randomBytes(JUNK_SIZE);
  return Buffer.concat([junk, salt, iv]);
}

/**
 * Encrypt a readable stream → write encrypted sandwich to a writable stream.
 * Returns a Promise that resolves when the pipeline finishes.
 */
function encryptStream(inputStream, outputStream, password) {
  return new Promise((resolve, reject) => {
    const salt    = crypto.randomBytes(SALT_SIZE);
    const iv      = crypto.randomBytes(IV_SIZE);
    const key     = deriveKey(password, salt);
    const cipher  = crypto.createCipheriv("aes-256-cbc", key, iv);

    // Write leading junk + salt + IV
    const header  = buildHeader(salt, iv);
    outputStream.write(header);

    inputStream.on("error",  reject);
    outputStream.on("error", reject);
    cipher.on("error", reject);

    // Pipe encrypted payload
    inputStream.pipe(cipher).pipe(outputStream, { end: false });

    cipher.on("end", () => {
      // Append trailing junk
      const tail = crypto.randomBytes(JUNK_SIZE);
      outputStream.write(tail, () => {
        outputStream.end();
        resolve({ salt, iv });
      });
    });
  });
}

/**
 * Decrypt a file that was created by encryptStream.
 * Writes plaintext to outputStream.
 * Returns a Promise.
 *
 * File layout:
 *   [256 junk | 16 salt | 16 IV | encrypted payload | 256 junk]
 */
function decryptFile(inputPath, outputStream, password) {
  return new Promise((resolve, reject) => {
    // We must read the header synchronously-enough to set up the decipher.
    // Strategy: buffer exactly HEADER_SIZE bytes, then stream the rest.
    const fd = fs.openSync(inputPath, "r");
    const headerBuf = Buffer.alloc(HEADER_SIZE);
    const bytesRead = fs.readSync(fd, headerBuf, 0, HEADER_SIZE, 0);
    fs.closeSync(fd);

    if (bytesRead < HEADER_SIZE) {
      return reject(new Error("File too small — not a valid encrypted file."));
    }

    const salt = headerBuf.slice(JUNK_SIZE, JUNK_SIZE + SALT_SIZE);
    const iv   = headerBuf.slice(JUNK_SIZE + SALT_SIZE, HEADER_SIZE);
    const key  = deriveKey(password, salt);

    const stat       = fs.statSync(inputPath);
    const payloadStart = HEADER_SIZE;
    const payloadEnd   = stat.size - JUNK_SIZE; // exclude trailing junk

    if (payloadEnd <= payloadStart) {
      return reject(new Error("File payload is empty or corrupt."));
    }

    const readStream = fs.createReadStream(inputPath, {
      start: payloadStart,
      end:   payloadEnd - 1, // createReadStream end is inclusive
    });

    const decipher = crypto.createDecipheriv("aes-256-cbc", key, iv);

    readStream.on("error",   reject);
    outputStream.on("error", reject);
    decipher.on("error",     reject);

    outputStream.on("finish", resolve);

    readStream.pipe(decipher).pipe(outputStream);
  });
}

/**
 * Schedule cleanup of /uploads every 30 minutes.
 */
function scheduleCleanup() {
  setInterval(async () => {
    try {
      const files = await fsp.readdir(UPLOADS_DIR);
      await Promise.all(
        files.map((f) => fsp.unlink(path.join(UPLOADS_DIR, f)).catch(() => {}))
      );
      console.log(`[CLEANUP] Purged ${files.length} file(s) from /uploads`);
    } catch (err) {
      console.error("[CLEANUP ERROR]", err.message);
    }
  }, CLEANUP_MS);
}

// ─── Routes ───────────────────────────────────────────────────────────────────

/**
 * POST /api/encrypt
 * Body (multipart): file, password
 * Returns the encrypted file download with the original filename.
 */
app.post("/api/encrypt", upload.single("file"), async (req, res) => {
  const { password } = req.body;
  const uploadedFile = req.file;

  if (!uploadedFile) return res.status(400).json({ error: "No file uploaded." });
  if (!password)     return res.status(400).json({ error: "Password is required." });

  const originalName = uploadedFile.originalname || "encrypted_file";
  const tmpOut       = path.join(UPLOADS_DIR, uuidv4());

  try {
    const inputStream  = fs.createReadStream(uploadedFile.path);
    const outputStream = fs.createWriteStream(tmpOut);

    await encryptStream(inputStream, outputStream, password);

    // Send the file, then delete both temp files
    res.setHeader("Content-Disposition", `attachment; filename="${originalName}"`);
    res.setHeader("Content-Type", "application/octet-stream");

    const sendStream = fs.createReadStream(tmpOut);
    sendStream.pipe(res);

    sendStream.on("close", () => {
      fs.unlink(uploadedFile.path, () => {});
      fs.unlink(tmpOut,           () => {});
    });
  } catch (err) {
    fs.unlink(uploadedFile.path, () => {});
    fs.unlink(tmpOut,            () => {});
    console.error("[ENCRYPT ERROR]", err.message);
    res.status(500).json({ error: "Encryption failed: " + err.message });
  }
});

/**
 * POST /api/decrypt
 * Body (multipart): file, password
 * If extension is .log or .txt → return JSON { text: "..." }
 * Otherwise → stream the decrypted file download.
 */
app.post("/api/decrypt", upload.single("file"), async (req, res) => {
  const { password } = req.body;
  const uploadedFile = req.file;

  if (!uploadedFile) return res.status(400).json({ error: "No file uploaded." });
  if (!password)     return res.status(400).json({ error: "Password is required." });

  const originalName = uploadedFile.originalname || "decrypted_file";
  const ext          = path.extname(originalName).toLowerCase();
  const isTextFile   = ext === ".log" || ext === ".txt";
  const tmpOut       = path.join(UPLOADS_DIR, uuidv4());

  try {
    const outputStream = fs.createWriteStream(tmpOut);
    await decryptFile(uploadedFile.path, outputStream, password);

    if (isTextFile) {
      // Read decrypted content and return as JSON text
      const content = await fsp.readFile(tmpOut, "utf8");
      res.json({ text: content, filename: originalName });
    } else {
      res.setHeader("Content-Disposition", `attachment; filename="${originalName}"`);
      res.setHeader("Content-Type", "application/octet-stream");
      const sendStream = fs.createReadStream(tmpOut);
      sendStream.pipe(res);
      sendStream.on("close", () => fs.unlink(tmpOut, () => {}));
    }

    fs.unlink(uploadedFile.path, () => {});
    if (isTextFile) fs.unlink(tmpOut, () => {});
  } catch (err) {
    fs.unlink(uploadedFile.path, () => {});
    fs.unlink(tmpOut,            () => {});
    console.error("[DECRYPT ERROR]", err.message);
    res.status(500).json({ error: "Decryption failed — wrong password or corrupt file." });
  }
});

/**
 * POST /api/encrypt-memo
 * Body (JSON): { text, password }
 * Returns: secret_note.log (encrypted memo)
 */
app.post("/api/encrypt-memo", async (req, res) => {
  const { text, password } = req.body;

  if (!text)     return res.status(400).json({ error: "Memo text is required." });
  if (!password) return res.status(400).json({ error: "Password is required." });

  const tmpOut = path.join(UPLOADS_DIR, uuidv4());

  try {
    const { Readable } = require("stream");
    const inputStream  = Readable.from(Buffer.from(text, "utf8"));
    const outputStream = fs.createWriteStream(tmpOut);

    await encryptStream(inputStream, outputStream, password);

    res.setHeader("Content-Disposition", 'attachment; filename="secret_note.log"');
    res.setHeader("Content-Type", "application/octet-stream");

    const sendStream = fs.createReadStream(tmpOut);
    sendStream.pipe(res);
    sendStream.on("close", () => fs.unlink(tmpOut, () => {}));
  } catch (err) {
    fs.unlink(tmpOut, () => {});
    console.error("[MEMO ENCRYPT ERROR]", err.message);
    res.status(500).json({ error: "Memo encryption failed: " + err.message });
  }
});

// ─── Start ────────────────────────────────────────────────────────────────────
// app.listen(PORT, () => {
//   console.log(`[SECURE-DASH] Server online → http://localhost:${PORT}`);
//   scheduleCleanup();
// });

// const PORT = process.env.PORT || 3000;
app.listen(PORT, '0.0.0.0', () => {
  console.log(`[AHTESHAM-CRYPT] System Live on Port ${PORT}`);
  scheduleCleanup();
});

