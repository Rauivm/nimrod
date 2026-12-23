// Map: userId (string) → Set of WebSocket connections
// A user may have multiple tabs open.
const userSockets = new Map();

export function registerClient(ws, userId) {
  const isFirstConnection = !userSockets.has(userId);

  if (!userSockets.has(userId)) {
    userSockets.set(userId, new Set());
  }
  userSockets.get(userId).add(ws);

  if (isFirstConnection) {
    broadcast('USER_ONLINE', { userId });
  }

  ws.on('close', () => {
    const sockets = userSockets.get(userId);
    if (sockets) {
      sockets.delete(ws);
      if (sockets.size === 0) {
        userSockets.delete(userId);
        broadcast('USER_OFFLINE', { userId });
      }
    }
  });
}

function deliver(sockets, message) {
  for (const ws of sockets) {
    if (ws.readyState !== 1) continue;
    try { ws.send(message); } catch { /* A tab may close during delivery. */ }
  }
}

export function sendToUser(userId, type, data) {
  const sockets = userSockets.get(userId);
  if (sockets) deliver(sockets, JSON.stringify({ type, data, ts: Date.now() }));
}

// Only the initiating account's tabs receive viewer-specific fields.
export function broadcast(type, data, personal) {
  const ts = Date.now();
  const msg = JSON.stringify({ type, data, ts });
  for (const [userId, sockets] of userSockets) {
    deliver(sockets, personal && userId === personal.userId
      ? JSON.stringify({ type, data: { ...data, ...personal.fields }, ts })
      : msg);
  }
}

export function getOnlineUserIds() {
  return Array.from(userSockets.keys());
}
