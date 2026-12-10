const http = require("http");
const fs = require("fs");
const path = require("path");

const users = new Map();
let waitingStranger = null;

function sendEvent(userId, payload) {
  const u = users.get(userId);
  if (!u || !u.res) return;
  try {
    u.res.write(`data: ${JSON.stringify(payload)}\n\n`);
  } catch (_) {}
}

function pairStranger(userId) {
  const u = users.get(userId);
  if (!u) return;

  if (u.partnerId) {
    const oldP = users.get(u.partnerId);
    if (oldP) {
      oldP.partnerId = null;
      sendEvent(oldP.id, { sys: `${u.nick} left chat. Tap Next for a new stranger.` });
    }
    u.partnerId = null;
  }

  if (waitingStranger && waitingStranger !== userId && users.has(waitingStranger)) {
    const pId = waitingStranger;
    waitingStranger = null;
    const p = users.get(pId);
    u.partnerId = pId;
    p.partnerId = userId;
    sendEvent(userId, { sys: `Connected with ${p.nick}! Say Hi 👋` });
    sendEvent(pId, { sys: `Connected with ${u.nick}! Say Hi 👋` });
  } else {
    waitingStranger = userId;
    const topicText = u.topics.length ? ` (${u.topics.join(", ")})` : "";
    sendEvent(userId, { sys: `Searching for a Telugu stranger${topicText}...` });
  }
}

const server = http.createServer((req, res) => {
  const urlObj = new URL(req.url, "http://localhost");

  if (urlObj.pathname === "/events") {
    const id = urlObj.searchParams.get("id") || Math.random().toString(36).slice(2);
    const nick = (urlObj.searchParams.get("nick") || "Telugu Stranger").trim().slice(0, 24);
    const topics = (urlObj.searchParams.get("topics") || "").split(",").filter(Boolean);

    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      "Connection": "keep-alive"
    });
    res.write("retry: 2000\n\n");

    users.set(id, { id, res, nick, topics, mode: "stranger", room: "", partnerId: null });
    pairStranger(id);

    req.on("close", () => {
      if (waitingStranger === id) waitingStranger = null;
      const u = users.get(id);
      if (u && u.partnerId) {
        const p = users.get(u.partnerId);
        if (p) {
          p.partnerId = null;
          sendEvent(p.id, { sys: `${u.nick} disconnected. Tap Next.` });
        }
      }
      users.delete(id);
    });
    return;
  }

  if (req.method === "POST" && urlObj.pathname === "/action") {
    let body = "";
    req.on("data", c => (body += c));
    req.on("end", () => {
      try {
        const d = JSON.parse(body);
        const u = users.get(d.sender);
        if (!u) {
          res.writeHead(200);
          return res.end('{"ok":true}');
        }

        if (d.nick) u.nick = String(d.nick).trim().slice(0, 24) || "Telugu Stranger";
        if (Array.isArray(d.topics)) u.topics = d.topics;

        if (d.action === "setMode") {
          if (waitingStranger === u.id) waitingStranger = null;
          if (u.partnerId) {
            const p = users.get(u.partnerId);
            if (p) {
              p.partnerId = null;
              sendEvent(p.id, { sys: `${u.nick} switched mode.` });
            }
            u.partnerId = null;
          }
          u.mode = d.mode === "group" ? "group" : "stranger";
          u.room = (d.room || "Telugu Adda").trim().slice(0, 30);
          if (u.mode === "stranger") {
            pairStranger(u.id);
          } else {
            sendEvent(u.id, { sys: `Joined Group "${u.room}" as ${u.nick}` });
          }
        } else if (d.action === "next") {
          u.mode = "stranger";
          pairStranger(u.id);
        } else if (d.action === "msg") {
          if (u.mode === "stranger") {
            if (u.partnerId) {
              sendEvent(u.partnerId, { ...d.payload, sender: u.id, nick: u.nick });
            } else {
              sendEvent(u.id, { sys: "Still waiting for another Telugu stranger..." });
            }
          } else {
            for (const other of users.values()) {
              if (other.id !== u.id && other.mode === "group" && other.room === u.room) {
                sendEvent(other.id, { ...d.payload, sender: u.id, nick: u.nick });
              }
            }
          }
        }
      } catch (_) {}
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end('{"ok":true}');
    });
    return;
  }

  const filePath = path.join(__dirname, "public", "index.html");
  fs.readFile(filePath, (err, content) => {
    if (err) {
      res.writeHead(404);
      return res.end("index.html not found");
    }
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(content);
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log("Running on " + PORT));
