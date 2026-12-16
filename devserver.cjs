// 复现用静态服务：dist 静态文件 + SPA 回退 + /api/link-games 桩
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "dist");
const PORT = Number(process.argv[2] || 5199);
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
};

http
  .createServer((req, res) => {
    const url = new URL(req.url, "http://localhost");
    let pathname = decodeURIComponent(url.pathname);

    if (pathname.startsWith("/api/link-games/")) {
      // 模拟"代理可用但资源不可达"，用于观察前端行为
      res.writeHead(502, {
        "x-game-status": "502",
        "content-type": "text/plain",
      });
      res.end("stub proxy");
      return;
    }

    let filePath = path.join(ROOT, pathname);
    if (pathname.endsWith("/")) filePath = path.join(filePath, "index.html");
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      const alt = filePath + ".html";
      filePath = fs.existsSync(alt) ? alt : path.join(ROOT, "index.html");
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      "content-type": TYPES[ext] || "application/octet-stream",
      "cache-control": "no-store",
    });
    fs.createReadStream(filePath).pipe(res);
  })
  .listen(PORT, "127.0.0.1", () => console.log("listening", PORT));
