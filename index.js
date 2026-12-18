require("dotenv").config();
const mineflayer = require("mineflayer");

const config = {
  host: process.env.MC_HOST,
  port: Number(process.env.MC_PORT || 25565),
  username: "Server247Bot",
  version: process.env.MC_VERSION || "auto",
  loginPassword: process.env.MC_LOGIN_PASSWORD || "",
  jumpMinMs: Number(process.env.JUMP_MIN_MS || 60000),
  jumpMaxMs: Number(process.env.JUMP_MAX_MS || 90000),
  reconnectMinMs: Number(process.env.RECONNECT_MIN_MS || 10000),
  reconnectMaxMs: Number(process.env.RECONNECT_MAX_MS || 120000)
};

if (!config.host) {
  console.error("[CONFIG] Falta MC_HOST en .env.");
  process.exit(1);
}
if (!Number.isInteger(config.port) || config.port < 1 || config.port > 65535) {
  console.error("[CONFIG] MC_PORT no es válido.");
  process.exit(1);
}
if (!config.loginPassword) {
  console.error("[AUTH] Falta MC_LOGIN_PASSWORD en .env.");
  process.exit(1);
}

let bot = null;
let jumpTimer = null;
let jumpPulseTimer = null;
let reconnectTimer = null;
let reconnectAttempt = 0;
let stopping = false;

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

  const min = Math.max(1000, Math.min(config.jumpMinMs, config.jumpMaxMs));
  const max = Math.max(min, config.jumpMinMs, config.jumpMaxMs);

  jumpTimer = setTimeout(() => {
    if (stopping || !bot || !bot.entity) return;

    try {
      bot.setControlState("jump", true);
      console.log("[AFK] Salto para evitar inactividad.");
      jumpPulseTimer = setTimeout(() => {
        try { bot?.setControlState("jump", false); } catch {}
        jumpPulseTimer = null;
      }, 300);
    } catch (err) {
      console.error("[AFK] No se pudo saltar:", err.message);
    }

    scheduleJump();
  }, randomBetween(min, max));
}

function scheduleReconnect(reason) {
  if (stopping || reconnectTimer) return;

  clearMovementTimers();
  bot = null;
  reconnectAttempt += 1;

  const delay = Math.min(
    config.reconnectMinMs * (2 ** Math.min(reconnectAttempt - 1, 10)),
    config.reconnectMaxMs
  );

  console.log(`[RECONNECT] ${reason || "Conexión cerrada"}. Reintento en ${Math.ceil(delay / 1000)} s (intento ${reconnectAttempt}).`);

  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connect();
  }, delay);
}

function handleServerMessage(currentBot, message) {
  if (bot !== currentBot) return;

  const originalMessage = String(message || "").replace(/§[0-9a-fk-or]/gi, "").trim();
  if (originalMessage) console.log(`[SERVER] ${originalMessage}`);
  const clean = originalMessage.toLowerCase();

  // Detectar confirmaciones y errores de autenticación enviados por el servidor.
  if (/successfully registered|registration successful|registered successfully|account created|registro exitoso|registrado correctamente|cuenta creada/.test(clean)) {
    console.log("[AUTH] El servidor confirmó el registro.");
  }
  if (/successfully logged|logged in successfully|login successful|you are now logged|inicio de sesi[oó]n exitoso|has iniciado sesi[oó]n|logueado correctamente|sesión iniciada/.test(clean)) {
    console.log("[AUTH] El servidor confirmó el inicio de sesión.");
  }
  if (/incorrect password|wrong password|invalid password|contrase[nñ]a incorrecta|contrase[nñ]a inv[aá]lida/.test(clean)) {
    console.error("[AUTH] El servidor rechazó la contraseña.");
  }

  // Si el servidor confirma que ya existe, autenticar en lugar de registrarla.
  const alreadyRegistered =
    /already registered|account already exists|ya estas registrado|ya estás registrado|cuenta ya existe/.test(clean);

  const asksLogin = alreadyRegistered ||
    /\/login|please log ?in|please login|you need to log ?in|inicia sesi[oó]n|inicia sesion|debes iniciar sesi[oó]n|debes iniciar sesion|enter your password|ingresa tu contrase/.test(clean);

  const asksRegister = !asksLogin &&
    /\/register|please register|you need to register|not registered|register an account|debes registrarte|no estas registrado|no estás registrado|no tienes cuenta|crea una cuenta/.test(clean);

  if (asksRegister && !currentBot.registerCommandSent) {
    currentBot.registerCommandSent = true;
    setTimeout(() => {
      if (bot !== currentBot) return;
      console.log("[AUTH] El servidor solicita registro. Enviando /register.");
      currentBot.chat(`/register ${config.loginPassword} ${config.loginPassword}`);
    }, 1200);
    return;
  }

  if (asksLogin && !currentBot.loginCommandSent) {
    currentBot.loginCommandSent = true;
    setTimeout(() => {
      if (bot !== currentBot) return;
      console.log("[AUTH] El servidor solicita inicio de sesión. Enviando /login.");
      currentBot.chat(`/login ${config.loginPassword}`);
    }, 1200);
  }
}

function connect() {
  if (stopping) return;

  console.log(`[CONNECT] Conectando a ${config.host}:${config.port} como ${config.username}...`);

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
    currentBot.registerCommandSent = false;
    currentBot.loginCommandSent = false;

    currentBot.once("spawn", () => {
      if (bot !== currentBot) return;
      reconnectAttempt = 0;
      console.log("[CONNECTED] Server247Bot está dentro del servidor.");
      scheduleJump();
    });

    currentBot.on("messagestr", message => handleServerMessage(currentBot, message));

    currentBot.on("kicked", reason => {
      console.error("[KICKED]", typeof reason === "string" ? reason : JSON.stringify(reason));
    });

    currentBot.on("error", err => {
      console.error("[BOT ERROR]", err.message);
    });

    currentBot.once("end", reason => {
      if (bot !== currentBot) return;
      console.log("[DISCONNECTED]", reason || "Conexión finalizada.");
      scheduleReconnect("El servidor o la red cerró la conexión");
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

console.log("[SERVER247BOT] Iniciando bot de conexión permanente.");
connect();
