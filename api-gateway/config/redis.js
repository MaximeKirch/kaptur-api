const IORedis = require("ioredis");

const connection = new IORedis(
  process.env.REDIS_URL || "redis://localhost:6379",
  {
    maxRetriesPerRequest: null,
  },
);

connection.on("error", (err) => console.error("[REDIS] Error: ", err));
connection.on("connect", () => console.log("[REDIS] Connected"));

module.exports = connection;
