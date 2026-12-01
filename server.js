const http = require("http");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const PORT = process.env.PORT || 8080;
const DATA_DIR = path.join(__dirname, "data");
const UPLOADS_DIR = path.join(DATA_DIR, "uploads");
const BIRDS_FILE = path.join(DATA_DIR, "loft-data.json");
const SETTINGS_FILE = path.join(DATA_DIR, "settings.json");
const AUTH_FILE = path.join(DATA_DIR, "auth.json");

fs.mkdirSync(UPLOADS_DIR, { recursive: true });
if (!fs.existsSync(BIRDS_FILE)) fs.writeFileSync(BIRDS_FILE, "[]", "utf8");
if (!fs.existsSync(SETTINGS_FILE)) fs.writeFileSync(SETTINGS_FILE, "{}", "utf8");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".pdf": "application/pdf"
};

function sendJson(res, status, obj) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(obj));
}

function parseMultipart(buffer, boundary) {
  const boundaryBuf = Buffer.from("--" + boundary);
  const fields = {};
  const files = [];
  let pos = buffer.indexOf(boundaryBuf);

  while (pos !== -1) {
    pos += boundaryBuf.length;
    if (buffer.slice(pos, pos + 2).toString() === "--") break;
    if (buffer.slice(pos, pos + 2).toString() === "\r\n") pos += 2;

    const nextPos = buffer.indexOf(boundaryBuf, pos);
    if (nextPos === -1) break;

    const part = buffer.slice(pos, nextPos - 2);
    const headerEnd = part.indexOf(Buffer.from("\r\n\r\n"));
    if (headerEnd !== -1) {
      const headersRaw = part.slice(0, headerEnd).toString("utf8");
      const content = part.slice(headerEnd + 4);
      const nameMatch = headersRaw.match(/name="([^"]+)"/);
      const fileMatch = headersRaw.match(/filename="([^"]*)"/);

      if (fileMatch && fileMatch[1]) {
        files.push({ filename: fileMatch[1], data: content });
      } else if (nameMatch) {
        fields[nameMatch[1]] = content.toString("utf8");
      }
    }
    pos = nextPos;
  }
  return { fields, files };
}

function serveHtmlFile(res, filename) {
  const filePath = path.join(__dirname, filename);
  if (!fs.existsSync(filePath)) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    return res.end(`${filename} not found`);
  }
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
  return fs.createReadStream(filePath).pipe(res);
}


// ---------------------------------------------------------------------------
// Authentication
// ---------------------------------------------------------------------------
const DEFAULT_PASSWORD = "password";
const SESSION_MAX_AGE_MS = 7 * 24 * 3600 * 1000;
const COOKIE_SECURE = process.env.COOKIE_SECURE === "true";
const MAX_BODY = 100 * 1024 * 1024;

function hashPassword(pw, saltHex) {
  const salt = saltHex ? Buffer.from(saltHex, "hex") : crypto.randomBytes(16);
  const hash = crypto.scryptSync(pw, salt, 64);
  return { salt: salt.toString("hex"), hash: hash.toString("hex") };
}

function loadAuth() {
  try {
    const a = JSON.parse(fs.readFileSync(AUTH_FILE, "utf8"));
    if (a && a.hash && a.salt && a.secret) return a;
  } catch (e) {}
  const { salt, hash } = hashPassword(DEFAULT_PASSWORD);
  const a = { salt, hash, secret: crypto.randomBytes(32).toString("hex"), mustChange: true, version: 1 };
  saveAuth(a);
  return a;
}
function saveAuth(a) {
  fs.writeFileSync(AUTH_FILE, JSON.stringify(a, null, 2), { encoding: "utf8", mode: 0o600 });
}
let auth = loadAuth();

function sign(payload) {
  return crypto.createHmac("sha256", auth.secret).update(payload).digest("hex");
}
function makeToken() {
  const payload = `${Date.now()}.${auth.version}`;
  return `${payload}.${sign(payload)}`;
}
function getSession(req) {
  const m = (req.headers.cookie || "").match(/(?:^|;\s*)pl_session=([^;]+)/);
  if (!m) return null;
  const parts = m[1].split(".");
  if (parts.length !== 3) return null;
  const payload = `${parts[0]}.${parts[1]}`;
  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(parts[2]);
  if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) return null;
  if (Number(parts[1]) !== auth.version) return null;
  if (Date.now() - Number(parts[0]) > SESSION_MAX_AGE_MS) return null;
  return { ok: true };
}
function setCookie(res, token, maxAgeSec) {
  res.setHeader("Set-Cookie",
    `pl_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAgeSec}` + (COOKIE_SECURE ? "; Secure" : ""));
}
function verifyPassword(pw) {
  const { hash } = hashPassword(pw, auth.salt);
  const a = Buffer.from(hash), b = Buffer.from(auth.hash);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// Simple brute-force throttle: 5 failures per IP per 15 minutes
const failures = new Map();
function throttled(ip) {
  const f = failures.get(ip);
  if (!f) return false;
  if (Date.now() - f.first > 15 * 60 * 1000) { failures.delete(ip); return false; }
  return f.count >= 5;
}
function recordFailure(ip) {
  const f = failures.get(ip);
  if (!f || Date.now() - f.first > 15 * 60 * 1000) failures.set(ip, { count: 1, first: Date.now() });
  else f.count++;
}

function readForm(req, cb) {
  const chunks = []; let size = 0;
  req.on("data", (c) => { size += c.length; if (size < 100000) chunks.push(c); });
  req.on("end", () => cb(new URLSearchParams(Buffer.concat(chunks).toString("utf8"))));
}

function page(title, bodyHtml) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<style>body{font-family:system-ui,sans-serif;background:#f3f4f6;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0}
.card{background:#fff;padding:32px;border-radius:12px;box-shadow:0 4px 20px rgba(0,0,0,.1);width:100%;max-width:360px}
h1{font-size:1.3rem;margin:0 0 16px}label{display:block;font-size:.85rem;margin:12px 0 4px;color:#444}
input{width:100%;box-sizing:border-box;padding:10px;border:1px solid #ccc;border-radius:6px;font-size:1rem}
button{margin-top:20px;width:100%;padding:11px;background:#2563eb;color:#fff;border:0;border-radius:6px;font-size:1rem;cursor:pointer}
.err{background:#fee2e2;color:#991b1b;padding:8px 10px;border-radius:6px;margin-bottom:8px;font-size:.9rem}
.note{background:#fef3c7;color:#92400e;padding:8px 10px;border-radius:6px;margin-bottom:8px;font-size:.9rem}
a{color:#2563eb;font-size:.85rem}</style></head><body><div class="card">${bodyHtml}</div></body></html>`;
}
function sendHtml(res, status, html) {
  res.writeHead(status, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
  res.end(html);
}
const loginPage = (err) => page("Login", `<h1>Pigeon Loft Manager</h1>${err ? `<div class="err">${err}</div>` : ""}
<form method="POST" action="/login"><label>Password</label><input type="password" name="password" autofocus required>
<button type="submit">Log in</button></form>`);
const changePage = (err, forced) => page("Change password", `<h1>Change password</h1>
${forced ? '<div class="note">You are using the default password. Please choose a new one to continue.</div>' : ""}
${err ? `<div class="err">${err}</div>` : ""}
<form method="POST" action="/change-password"><label>Current password</label><input type="password" name="current" required>
<label>New password (min 8 characters)</label><input type="password" name="next" minlength="8" required>
<label>Confirm new password</label><input type="password" name="confirm" minlength="8" required>
<button type="submit">Change password</button></form>${forced ? "" : '<p><a href="/">Back</a></p>'}`);

const WIDGET = `<div style="position:fixed;bottom:8px;right:8px;z-index:99999;font:12px system-ui;background:rgba(255,255,255,.9);padding:4px 8px;border-radius:6px;box-shadow:0 1px 4px rgba(0,0,0,.2)"><a href="/change-password">Change password</a> &middot; <a href="/logout">Log out</a></div>`;

function authGate(req, res) {
  const urlPath = req.url.split("?")[0];
  const ip = req.socket.remoteAddress || "unknown";
  const session = getSession(req);

  if (urlPath === "/login") {
    if (req.method === "POST") {
      return readForm(req, (form) => {
        if (throttled(ip)) return sendHtml(res, 429, loginPage("Too many attempts. Try again in 15 minutes."));
        if (verifyPassword(form.get("password") || "")) {
          failures.delete(ip);
          setCookie(res, makeToken(), SESSION_MAX_AGE_MS / 1000);
          res.writeHead(302, { Location: auth.mustChange ? "/change-password" : "/" });
          return res.end();
        }
        recordFailure(ip);
        return sendHtml(res, 401, loginPage("Incorrect password."));
      });
    }
    return sendHtml(res, 200, loginPage());
  }

  if (urlPath === "/logout") {
    setCookie(res, "", 0);
    res.writeHead(302, { Location: "/login" });
    return res.end();
  }

  if (!session) {
    if (urlPath.startsWith("/api/") || urlPath.startsWith("/uploads/")) {
      return sendJson(res, 401, { error: "Authentication required" });
    }
    res.writeHead(302, { Location: "/login" });
    return res.end();
  }

  if (urlPath === "/change-password") {
    if (req.method === "POST") {
      return readForm(req, (form) => {
        const cur = form.get("current") || "", next = form.get("next") || "", conf = form.get("confirm") || "";
        if (throttled(ip)) return sendHtml(res, 429, changePage("Too many attempts. Try again later.", auth.mustChange));
        if (!verifyPassword(cur)) { recordFailure(ip); return sendHtml(res, 400, changePage("Current password is incorrect.", auth.mustChange)); }
        if (next.length < 8) return sendHtml(res, 400, changePage("New password must be at least 8 characters.", auth.mustChange));
        if (next === DEFAULT_PASSWORD) return sendHtml(res, 400, changePage("New password cannot be the default password.", auth.mustChange));
        if (next !== conf) return sendHtml(res, 400, changePage("New passwords do not match.", auth.mustChange));
        const { salt, hash } = hashPassword(next);
        auth = { ...auth, salt, hash, mustChange: false, version: auth.version + 1 };
        saveAuth(auth);
        setCookie(res, makeToken(), SESSION_MAX_AGE_MS / 1000);
        res.writeHead(302, { Location: "/" });
        return res.end();
      });
    }
    return sendHtml(res, 200, changePage(null, auth.mustChange));
  }

  if (auth.mustChange) {
    if (urlPath.startsWith("/api/") || urlPath.startsWith("/uploads/")) {
      return sendJson(res, 403, { error: "Password change required" });
    }
    res.writeHead(302, { Location: "/change-password" });
    return res.end();
  }

  // Authenticated: inject the logout widget into HTML pages
  if (req.method === "GET" && (urlPath === "/" || urlPath === "/index.html" || urlPath === "/pedigree.html")) {
    const file = path.join(__dirname, urlPath === "/pedigree.html" ? "pedigree.html" : "index.html");
    try {
      let html = fs.readFileSync(file, "utf8");
      html = html.includes("</body>") ? html.replace("</body>", WIDGET + "</body>") : html + WIDGET;
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
      return res.end(html);
    } catch (e) {
      res.writeHead(404); return res.end("Not found");
    }
  }

  return app(req, res);
}

function app(req, res) {
  const urlPath = decodeURIComponent(req.url.split("?")[0]);

  // 1. GET /api/data -> Load loft-data.json and settings.json
  if (req.method === "GET" && urlPath === "/api/data") {
    try {
      const birds = JSON.parse(fs.readFileSync(BIRDS_FILE, "utf8") || "[]");
      const settings = JSON.parse(fs.readFileSync(SETTINGS_FILE, "utf8") || "{}");
      return sendJson(res, 200, { birds, settings });
    } catch (err) {
      return sendJson(res, 500, { error: err.message });
    }
  }

  // 2. POST /api/data -> Save loft-data.json and settings.json
  if (req.method === "POST" && urlPath === "/api/data") {
    const chunks = [];
    let total = 0;
    req.on("data", (c) => { total += c.length; if (total > MAX_BODY) { req.destroy(); return; } chunks.push(c); });
    req.on("end", () => {
      try {
        const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        if (Array.isArray(body.birds)) {
          fs.writeFileSync(BIRDS_FILE, JSON.stringify(body.birds, null, 2), "utf8");
        }
        if (body.settings && typeof body.settings === "object") {
          fs.writeFileSync(SETTINGS_FILE, JSON.stringify(body.settings, null, 2), "utf8");
        }
        return sendJson(res, 200, { ok: true });
      } catch (err) {
        return sendJson(res, 400, { error: err.message });
      }
    });
    return;
  }

  // 3. POST /api/upload -> Save uploaded photo/document to data/uploads/
  if (req.method === "POST" && urlPath === "/api/upload") {
    const contentType = req.headers["content-type"] || "";
    const boundaryMatch = contentType.match(/boundary=(.+)$/);
    if (!boundaryMatch) return sendJson(res, 400, { error: "Missing multipart boundary" });

    const chunks = [];
    let total = 0;
    req.on("data", (c) => { total += c.length; if (total > MAX_BODY) { req.destroy(); return; } chunks.push(c); });
    req.on("end", () => {
      try {
        const { fields, files } = parseMultipart(Buffer.concat(chunks), boundaryMatch[1]);
        if (!files.length) return sendJson(res, 400, { error: "No file uploaded" });

        const file = files[0];
        const safeBirdId = (fields.birdId || "bird").replace(/[^a-zA-Z0-9_-]/g, "");
        const safeName = path.basename(file.filename).replace(/[^a-zA-Z0-9._-]/g, "_");
        const finalName = `${safeBirdId}-${Date.now()}-${safeName}`;
        const destPath = path.join(UPLOADS_DIR, finalName);

        fs.writeFileSync(destPath, file.data);
        return sendJson(res, 200, { url: `/uploads/${finalName}` });
      } catch (err) {
        return sendJson(res, 500, { error: err.message });
      }
    });
    return;
  }

  // 4. DELETE /api/upload -> Remove orphaned file from data/uploads/
  if (req.method === "DELETE" && urlPath === "/api/upload") {
    const chunks = [];
    let total = 0;
    req.on("data", (c) => { total += c.length; if (total > MAX_BODY) { req.destroy(); return; } chunks.push(c); });
    req.on("end", () => {
      try {
        const { url } = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        if (url && url.startsWith("/uploads/")) {
          const target = path.join(UPLOADS_DIR, path.basename(url));
          if (fs.existsSync(target)) fs.unlinkSync(target);
        }
        return sendJson(res, 200, { ok: true });
      } catch (err) {
        return sendJson(res, 400, { error: err.message });
      }
    });
    return;
  }

  // 5. GET /uploads/* -> Serve stored photos and documents
  if (req.method === "GET" && urlPath.startsWith("/uploads/")) {
    const safeFile = path.basename(urlPath);
    const filePath = path.join(UPLOADS_DIR, safeFile);
    if (!fs.existsSync(filePath)) {
      res.writeHead(404);
      return res.end("Not found");
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
    return fs.createReadStream(filePath).pipe(res);
  }

  // 6. Serve index.html and pedigree.html
  if (req.method === "GET" && (urlPath === "/" || urlPath === "/index.html")) {
    return serveHtmlFile(res, "index.html");
  }

  if (req.method === "GET" && urlPath === "/pedigree.html") {
    return serveHtmlFile(res, "pedigree.html");
  }

  res.writeHead(404);
  res.end("Not found");
}

const server = http.createServer(authGate);
server.listen(PORT, "0.0.0.0", () => {
  console.log(`Pigeon Loft Manager running at http://0.0.0.0:${PORT}`);
});