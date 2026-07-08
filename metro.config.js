const { getDefaultConfig } = require("expo/metro-config");
const http = require("http");
const path = require("path");

const config = getDefaultConfig(__dirname);

config.resolver = {
  ...config.resolver,
  blockList: [
    /\.local[/\\].*/,
  ],
};

config.server = {
  ...config.server,
  enhanceMiddleware: (middleware) => {
    return (req, res, next) => {
      if (req.url.startsWith("/api")) {
        const options = {
          hostname: "localhost",
          port: 5000,
          path: req.url,
          method: req.method,
          headers: req.headers,
        };

        const proxy = http.request(options, (proxyRes) => {
          res.writeHead(proxyRes.statusCode, proxyRes.headers);
          proxyRes.pipe(res, { end: true });
        });

        proxy.on("error", (err) => {
          console.error("[Metro proxy] Express unreachable:", err.message);
          res.writeHead(502);
          res.end("Backend unavailable");
        });

        req.pipe(proxy, { end: true });
      } else {
        middleware(req, res, next);
      }
    };
  },
};

module.exports = config;
