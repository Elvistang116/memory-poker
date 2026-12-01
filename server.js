"use strict";

var http = require("http");
var fs = require("fs");
var path = require("path");
var { WebSocketServer } = require("ws");
var { createRoomStore } = require("./lib/room");

var PUBLIC_DIR = path.resolve(__dirname, "public");
var TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json; charset=utf-8"
};

function safeFile(urlPath) {
  var decoded;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch (err) {
    return null;
  }
  var cleaned = decoded.replace(/^\/+/, "");
  if (!cleaned || cleaned === "/") return path.join(PUBLIC_DIR, "index.html");
  var file = path.resolve(PUBLIC_DIR, cleaned);
  if (file !== PUBLIC_DIR && !file.startsWith(PUBLIC_DIR + path.sep)) return null;
  return file;
}

function createApp() {
  var sockets = new Map();
  var nextId = 1;
  var store = createRoomStore({
    onEvent: function (id, message) {
      var socket = sockets.get(id);
      if (!socket || socket.readyState !== 1) return;
      try {
        socket.send(JSON.stringify(message));
      } catch (err) {
        /* The socket can close between the ready check and the send. */
      }
    }
  });

  var server = http.createServer(function (req, res) {
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Method not allowed");
      return;
    }
    var url = new URL(req.url, "http://localhost");
    var pathname = url.pathname === "/" ? "/index.html" : url.pathname;
    var file = safeFile(pathname);
    if (!file) {
      res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Forbidden");
      return;
    }
    fs.readFile(file, function (err, data) {
      if (err) {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Not found");
        return;
      }
      var type = TYPES[path.extname(file)] || "application/octet-stream";
      res.writeHead(200, {
        "Content-Type": type,
        "Cache-Control": "no-cache"
      });
      if (req.method === "HEAD") res.end();
      else res.end(data);
    });
  });

  var wss = new WebSocketServer({ server: server, path: "/ws" });

  wss.on("connection", function (socket) {
    var id = nextId;
    nextId += 1;
    sockets.set(id, socket);

    socket.on("message", function (data) {
      var text = String(data);
      if (text.length > 4000) return;
      var message;
      try {
        message = JSON.parse(text);
      } catch (err) {
        return;
      }
      if (!message || typeof message !== "object") return;
      try {
        route(id, message);
      } catch (err) {
        console.error(err);
      }
    });

    socket.on("close", function () {
      sockets.delete(id);
      store.leave(id);
    });

    socket.on("error", function () {});
  });

  function route(id, message) {
    switch (message.type) {
      case "create":
        store.create(id, {
          name: message.name,
          seats: message.seats,
          memorize: message.memorize,
          answer: message.answer,
          race: message.race
        });
        break;
      case "lookup":
        store.lookup(id, message.code);
        break;
      case "join":
        store.join(id, message.code, message.name);
        break;
      case "select":
        store.select(id, message.indices);
        break;
      case "lock":
        store.lock(id, message.indices);
        break;
      case "again":
        store.again(id);
        break;
      case "leave":
        store.leave(id);
        break;
      default:
        break;
    }
  }

  return {
    server: server,
    close: function () {
      wss.clients.forEach(function (client) { client.close(); });
      return new Promise(function (resolve, reject) {
        wss.close();
        server.close(function (err) { if (err) reject(err); else resolve(); });
      });
    }
  };
}

function start(port) {
  var app = createApp();
  return new Promise(function (resolve, reject) {
    app.server.once("error", reject);
    app.server.listen(port, function () {
      resolve({
        port: app.server.address().port,
        close: app.close
      });
    });
  });
}

if (require.main === module) {
  var chosen = Number(process.env.PORT) || 3000;
  start(chosen).then(function (app) {
    console.log("Memory Poker is at http://localhost:" + app.port);
  }).catch(function (err) {
    if (err && err.code === "EADDRINUSE") {
      console.error("Port " + chosen + " is already in use.");
    } else {
      console.error(err);
    }
    process.exit(1);
  });
}

module.exports = { start: start };
