// Local browser simulator only. Native clients fetch the same public page directly.
const http = require("node:http"),
  fs = require("node:fs"),
  path = require("node:path");
const root = path.resolve("dist");
const mime = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ttf": "font/ttf",
  ".css": "text/css",
  ".svg": "image/svg+xml",
};
http
  .createServer(async (req, res) => {
    const fail = (status) => {
      res.writeHead(status);
      res.end();
    };
    if (req.headers.host !== "localhost:8198") return fail(403);
    try {
      if (
        req.method === "POST" &&
        ["/posten", "/postnord", "/bring"].includes(req.url)
      ) {
        if (req.headers.origin !== "http://localhost:8198") return fail(403);
        let id = "";
        for await (const part of req) {
          id += part;
          if (id.length > 40) return fail(400);
        }
        if (!/^[A-Z0-9-]{5,40}$/.test(id) || !/[0-9]/.test(id))
          return fail(400);
        const r = await fetch(
          (req.url === "/postnord"
            ? "https://my.postnord.no/tracking/"
            : req.url === "/bring"
              ? "https://sporing.bring.no/sporing/"
              : "https://sporing.posten.no/sporing/") + id,
          {
            headers: { Accept: "text/html", "Accept-Language": "nb-NO" },
            signal: AbortSignal.timeout(19000),
          },
        );
        if (!r.ok && r.status !== 404) return fail(502);
        const text = await r.text();
        res.writeHead(200, {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
        });
        return res.end(text);
      }
      if (req.method !== "GET") return fail(405);
      const pathname = decodeURIComponent(
        new URL(req.url, "http://localhost:8198").pathname,
      );
      const file = path.resolve(
        root,
        "." + (pathname === "/" ? "/index.html" : pathname),
      );
      if (!file.startsWith(root + path.sep)) return fail(403);
      const data = await fs.promises.readFile(file);
      res.writeHead(200, {
        "Content-Type": mime[path.extname(file)] || "application/octet-stream",
      });
      res.end(data);
    } catch {
      fail(502);
    }
  })
  .listen(8198, "127.0.0.1");
