"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("http");
const { start } = require("../server");

function collect(socket) {
  const messages = [];
  socket.addEventListener("message", (event) => {
    messages.push(JSON.parse(event.data));
  });
  return {
    messages,
    until(predicate, timeout = 4000) {
      const started = Date.now();
      return new Promise((resolve, reject) => {
        function look() {
          const found = messages.find(predicate);
          if (found) {
            resolve(found);
            return;
          }
          if (Date.now() - started > timeout) {
            reject(new Error("timeout: " + messages.map((item) => item.type).join(",")));
            return;
          }
          setTimeout(look, 20);
        }
        look();
      });
    }
  };
}

function get(port, pathname) {
  return new Promise((resolve, reject) => {
    http.get({ port, path: pathname }, (res) => {
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString("utf8") }));
    }).on("error", reject);
  });
}

test("the server serves the game and syncs a room", async () => {
  const app = await start(0);
  try {
    const page = await get(app.port, "/");
    assert.equal(page.status, 200);
    assert.match(page.body, /Memory Poker/);
    assert.match(page.body, /Practice Mode/);
    assert.match(page.body, /Link Play/);

    const style = await get(app.port, "/css/styles.css");
    assert.equal(style.status, 200);
    assert.match(style.body, /--felt-0/);

    const hostSocket = new WebSocket("ws://127.0.0.1:" + app.port + "/ws");
    const guestSocket = new WebSocket("ws://127.0.0.1:" + app.port + "/ws");
    await new Promise((resolve, reject) => {
      let open = 0;
      function done() {
        open += 1;
        if (open === 2) resolve();
      }
      hostSocket.addEventListener("open", done);
      guestSocket.addEventListener("open", done);
      hostSocket.addEventListener("error", reject);
      guestSocket.addEventListener("error", reject);
    });
    const host = collect(hostSocket);
    const guest = collect(guestSocket);
    hostSocket.send(JSON.stringify({
      type: "create",
      memorize: 30,
      answer: 30,
      race: 2,
      seats: 2,
      name: "Ada"
    }));
    const created = await host.until((message) => message.type === "created");
    assert.match(created.code, /^[a-z]{4}$/);
    guestSocket.send(JSON.stringify({ type: "join", code: created.code, name: "Bea" }));
    await guest.until((message) => message.type === "joined");
    const hostDeal = await host.until((message) => message.type === "memorize", 3000);
    const guestDeal = await guest.until((message) => message.type === "memorize", 3000);
    assert.deepEqual(hostDeal.grid, guestDeal.grid);
    assert.equal(hostDeal.grid.length, 16);
    assert.equal("community" in hostDeal, false);
    hostSocket.close();
    guestSocket.close();
  } finally {
    await app.close();
  }
});
