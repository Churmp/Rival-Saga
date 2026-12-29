"use strict";

const fs = require("node:fs");
const path = require("node:path");
const roomChat = require("./room-chat.js");

const publicRoom = Object.freeze({});
const publicChannel = "spectators";
const presenceLifetime = 30_000;
const messageLimit = 500;

function accountSummary(account) {
  return { id: account.id, displayName: account.displayName || account.id };
}

function friendView(records, accounts, userId) {
  return records.flatMap((record) => {
    if (record.senderId !== userId && record.recipientId !== userId) return [];
    const incoming = record.recipientId === userId;
    const account = accounts.get(incoming ? record.senderId : record.recipientId);
    if (!account) return [];
    return [{ ...accountSummary(account), status: record.accepted ? "friend" : incoming ? "incoming" : "outgoing" }];
  });
}

function createCommunity({ dataDir, readBody, writeJson, authenticate, listAccounts, sendJson, sendError }) {
  const presence = new Map();
  const chatPath = path.join(dataDir, "lobby-chat.json");
  const friendsPath = path.join(dataDir, "lobby-friends.json");

  function read(file, field) {
    if (!fs.existsSync(file)) return { [field]: [] };
    const stored = JSON.parse(fs.readFileSync(file, "utf8"));
    if (!Array.isArray(stored?.[field])) throw new Error("Invalid community storage.");
    return stored;
  }

  return async function handleCommunity(req, res, url) {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Vary", "Cookie");
    const isLobby = url.pathname === "/api/community/lobby";
    const isFriends = url.pathname === "/api/community/friends";
    if ((!isLobby && !isFriends) || !["GET", "POST"].includes(req.method)) {
      return sendError(res, 404, "Community page not found.");
    }
    const body = req.method === "POST" ? await readBody(req) : {};
    const user = authenticate(req);
    if ((!isLobby || req.method === "POST") && !user) return sendError(res, 401, "Sign in to take part.");

    try {
      if (isLobby) {
        const store = read(chatPath, "messages");
        if (req.method === "POST") {
          const result = roomChat.post(publicRoom, user, store, publicChannel, body || {}, new Date().toISOString());
          if (!result.ok) return sendError(res, result.status, result.error);
          if (!result.duplicate) {
            writeJson(chatPath, { ...result.store, messages: result.store.messages.slice(-messageLimit) });
          }
          return sendJson(res, result.duplicate ? 200 : 201, { message: result.message });
        }
        const cursor = url.searchParams.has("before") ? Number(url.searchParams.get("before")) : null;
        const result = roomChat.read(publicRoom, user, store, publicChannel, cursor);
        if (!result.ok) return sendError(res, result.status, result.error);
        const now = Date.now();
        if (user && cursor === null) presence.set(user.id, { account: accountSummary(user), seenAt: now });
        for (const [id, entry] of presence) {
          if (now - entry.seenAt >= presenceLifetime) presence.delete(id);
        }
        const online = [...presence.values()].map((entry) => entry.account)
          .sort((left, right) => left.displayName.localeCompare(right.displayName));
        return sendJson(res, 200, { messages: result.messages, before: result.before, hasOlder: result.hasOlder, online });
      }

      const accounts = new Map(listAccounts().filter((entry) => entry.passwordHash).map((entry) => [entry.id, entry]));
      const { connections } = read(friendsPath, "connections");
      if (req.method === "GET") return sendJson(res, 200, { people: friendView(connections, accounts, user.id) });

      const { action, accountId } = body || {};
      if (accountId === user.id || !accounts.has(accountId) || !["request", "accept", "decline", "remove"].includes(action)) {
        return sendError(res, 400, "Choose another account and a valid friend action.");
      }
      const index = connections.findIndex((entry) => (entry.senderId === user.id && entry.recipientId === accountId)
        || (entry.senderId === accountId && entry.recipientId === user.id));
      const existing = connections[index];
      if (action === "request") {
        if (!existing) {
          connections.push({ senderId: user.id, recipientId: accountId, accepted: false });
          writeJson(friendsPath, { connections });
        }
      } else if (action === "accept" || action === "decline") {
        if (!existing || existing.recipientId !== user.id || existing.accepted) {
          return sendError(res, 409, "This friend request is no longer pending.");
        }
        if (action === "accept") existing.accepted = true;
        else connections.splice(index, 1);
        writeJson(friendsPath, { connections });
      } else if (existing && (existing.accepted || existing.senderId === user.id)) {
        connections.splice(index, 1);
        writeJson(friendsPath, { connections });
      }
      return sendJson(res, 200, { people: friendView(connections, accounts, user.id) });
    } catch (error) {
      console.error("Community storage unavailable:", error.message);
      return sendError(res, 503, "The lobby is temporarily unavailable. Try again in a moment.");
    }
  };
}

module.exports = { createCommunity };
