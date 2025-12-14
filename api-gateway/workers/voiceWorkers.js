const { Worker } = require("bullmq");
const fs = require("fs");
const connection = require("../config/redis");
const prisma = require("../prismaClient");
const aiService = require("../services/aiService");

const QUEUE_NAME = "voice-processing";

const worker = new Worker(
  QUEUE_NAME,
  async (job) => {
    const { jobId, filePath, originalName, userId } = job.data;
    console.log(`[WORKER] Processing job ${jobId} for user ${userId}`);

    try {
      // Update process in DB
      await prisma.job.update({
        where: { id: jobId },
        data: { status: "PROCESSING" },
      });

      // IA Service call (that takes time)
      const aiResult = await aiService.transcribeAudio(filePath, originalName);

      // Update status for "COMPLETED" + save result
      await prisma.job.update({
        where: { id: jobId },
        data: {
          status: "COMPLETED",
          result: aiResult,
        },
      });

      console.log(`[WORKER] Job ${jobId} completed for user ${userId} ✅`);
      return aiResult;
    } catch (error) {
      console.error(
        `[WORKER] Error processing job ${jobId} for user ${userId} ❌:`,
        error,
      );
      await prisma.job.update({
        where: { id: jobId },
        data: { status: "FAILED", error: error.message },
      });

      throw error;
    } finally {
      // Clean up temporary files
      if (fs.existsSync(filePath)) {
        try {
          fs.unlinkSync(filePath);
          console.log(`[WORKER] Cleanup file ${filePath}`);
        } catch (error) {
          console.error("[Worker] Cleanup Error:", err);
        }
      }
    }
  },
  {
    connection,
    limiter: {
      max: 50,
      duration: 60 * 1000,
    },
  },
);

// Optional listeners
worker.on("completed", (job) => console.log(`[Queue] Job ${job.id} finished.`));
worker.on("failed", (job, err) =>
  console.log(`[Queue] Job ${job.id} failed: ${err.message}`),
);

module.exports = worker;
