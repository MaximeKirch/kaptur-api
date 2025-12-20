const { Worker } = require("bullmq");
const fs = require("fs");
const connection = require("../config/redis");
const prisma = require("../prismaClient");
const aiService = require("../services/aiService");
const storageService = require("../services/storageService");
const { Expo } = require("expo-server-sdk");
const { hasUncaughtExceptionCaptureCallback } = require("process");
const expo = new Expo();

const QUEUE_NAME = "voice-processing";

const worker = new Worker(
  QUEUE_NAME,
  async (job) => {
    const { jobId, s3Key, originalName, userId } = job.data;
    let localFilePath = null;
    console.log(`[WORKER] Processing job ${jobId} for user ${userId}`);

    try {
      // Update process in DB
      await prisma.job.update({
        where: { id: jobId },
        data: { status: "PROCESSING" },
      });

      // Download audio file from S3
      localFilePath = await storageService.downloadFile(s3Key);

      // IA Service call (that takes time)
      const aiResult = await aiService.transcribeAudio(
        localFilePath,
        originalName,
      );

      // Update status for "COMPLETED" + save result
      await prisma.job.update({
        where: { id: jobId },
        data: {
          status: "COMPLETED",
          result: aiResult,
        },
      });

      console.log(`[WORKER] Job ${jobId} completed for user ${userId} ✅`);

      const user = await prisma.user.findUnique({
        where: { id: job.data.userId },
        select: { pushToken: true },
      });

      if (user && user.pushToken && Expo.isExpoPushToken(user.pushToken)) {
        const messages = [];

        messages.push({
          to: user.pushToken,
          sound: "default",
          title: "Analyse terminée ! ✅",
          body: `Votre rapport est prêt.`,
          data: { jobId: job.data.jobId }, // IMPORTANT : On passe l'ID pour la redirection
        });

        try {
          await expo.sendPushNotificationsAsync(messages);
          console.log("Notification sent to user", job.data.userId);
        } catch (error) {
          console.error("Error sending notification", error);
        }
      }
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
      if (localFilePath && fs.existsSync(localFilePath)) {
        try {
          fs.unlinkSync(localFilePath);
          console.log(`[Worker] Cleanup local file: ${localFilePath}`);
        } catch (err) {
          console.error("[Worker] Cleanup Error:", err);
        }
      }
    }
  },
  {
    connection,
    concurrency: 10,
    limiter: {
      max: 500,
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
