require("dotenv").config();
const mineflayer = require("mineflayer");

const config = {
  host: process.env.MC_HOST,
  port: Number(process.env.MC_PORT || 25565),
  username: process.env.MC_USERNAME || "KeepAliveBot",
  // "auto" lets Mineflayer detect the server version.
  version: process.env.MC_VERSION || "auto",
  loginPassword: process.env.MC_LOGIN_PASSWORD || "",
  jumpMinMs: Number(process.env.JUMP_MIN_MS || 60000),
  jumpMaxMs: Number(process.env.JUMP_MAX_MS || 90000),
  reconnectMinMs: Number(process.env.RECONNECT_MIN_MS || 10000),
  reconnectMaxMs: Number(process.env.RECONNECT_MAX_MS || 120000)
};

if (!config.host) {
  console.error("[CONFIG] Falta MC_HOST.");
  process.exit(1);
}
if (!Number.isInteger(config.port) || config.port < 1 || config.port > 65535) {
  console.error("[CONFIG] MC_PORT no es válido.");
  process.exit(1);
}
if (!config.loginPassword) {
  console.warn("[LOGIN] MC_LOGIN_PASSWORD no configurada. Si el servidor exige /login, el bot no podrá autenticarse.");
}

let bot = null;
let jumpTimer = null;
let jumpPulseTimer = null;
let reconnectTimer = null;
let reconnectAttempt = 0;
let stopping = false;
let loginSent = false;

function randomBetween(min, max) {
  return Math.floor(min + Math.random() * (max - min + 1));
}

function clearMovementTimers() {
  if (jumpTimer) clearTimeout(jumpTimer);
  if (jumpPulseTimer) clearTimeout(jumpPulseTimer);
  jumpTimer = null;
  jumpPulseTimer = null;
  try { bot?.setControlState("jump", false); } catch {}
}

function scheduleJump() {
  if (stopping || !bot || !bot.entity) return;

  const delay = randomBetween(
    Math.min(config.jumpMinMs, config.jumpMaxMs),
    Math.max(config.jumpMinMs, config.jumpMaxMs)
  );

  jumpTimer = setTimeout(() => {
    if (stopping || !bot || !bot.entity) return;
    try {
      bot.setControlState("jump", true);
      console.log("[AFK] Salto.");
      jumpPulseTimer = setTimeout(() => {
        try { bot?.setControlState("jump", false); } catch {}
        jumpPulseTimer = null;
      }, 300);
    } catch (err) {
      console.error("[AFK] No se pudo saltar:", err.message);
    }
    scheduleJump();
  }, delay);
}

function scheduleReconnect(reason) {
  if (stopping || reconnectTimer) return;

  clearMovementTimers();
  bot = null;

  reconnectAttempt += 1;
  const exponential = Math.min(
    config.reconnectMinMs * (2 ** Math.min(reconnectAttempt - 1, 10)),
    config.reconnectMaxMs
  );
  const delay = Math.min(exponential, config.reconnectMaxMs);

  console.log(`[RECONNECT] ${reason || "Conexión cerrada"}. Nuevo intento en ${Math.ceil(delay / 1000)} s (intento ${reconnectAttempt}).`);

  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connect();
  }, delay);
}

function tryLogin(message) {
  if (!bot || loginSent || !config.loginPassword) return;
  const clean = String(message || "").replace(/§[0-9a-fk-or]/gi, "").toLowerCase();

  if (/use \/login|please login|inicia sesi[oó]n|usa \/login/.test(clean)) {
    loginSent = true;
    setTimeout(() => {
      if (!bot || !bot.entity) return;
      console.log("[LOGIN] Enviando /login.");
      bot.chat(`/register ${config.loginPassword} ${config.loginPassword}`);
    }, 1200);
  }
}

function connect() {
  if (stopping) return;

  console.log(`[CONNECT] Conectando a ${config.host}:${config.port} como ${config.username}...`);
  loginSent = false;

  try {
    const options = {
      host: config.host,
      port: config.port,
      username: config.username,
      auth: "offline"
    };
    if (config.version && config.version !== "auto") options.version = config.version;

    const currentBot = mineflayer.createBot(options);
    bot = currentBot;

    currentBot.once("spawn", () => {
      if (bot !== currentBot) return;
      reconnectAttempt = 0;
      console.log("[CONNECTED] Bot dentro del servidor. Saltará cada tanto.");
      scheduleJump();
    });

    currentBot.on("messagestr", tryLogin);

    currentBot.on("kicked", reason => {
      console.error("[KICKED]", typeof reason === "string" ? reason : JSON.stringify(reason));
    });

    currentBot.on("error", err => {
      console.error("[BOT ERROR]", err.message);
      // "end" handles reconnection; avoid creating duplicate timers here.
    });

    currentBot.once("end", reason => {
      if (bot !== currentBot) return;
      console.log("[DISCONNECTED]", reason || "Conexión finalizada.");
      scheduleReconnect("Conexión cerrada por el servidor o la red");
    });
  } catch (err) {
    console.error("[CONNECT ERROR]", err.message);
    scheduleReconnect("Error al crear la conexión");
  }
}

function shutdown(signal) {
  if (stopping) return;
  stopping = true;
  console.log(`[SHUTDOWN] ${signal}: apagado solicitado.`);
  if (reconnectTimer) clearTimeout(reconnectTimer);
  reconnectTimer = null;
  clearMovementTimers();
  const currentBot = bot;
  bot = null;
  try { currentBot?.quit("Apagado del proceso."); } catch {}
  setTimeout(() => process.exit(0), 500);
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

console.log("[KEEPALIVE] Bot simple: sin IA, sin memoria y sin sistema social.");
connect();
