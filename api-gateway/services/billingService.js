const { exec } = require("child_process");
const prisma = require("../prismaClient");

/**
 * Récupère la durée audio via la commande système ffprobe.
 */
const getAudioDuration = (filePath) => {
  return new Promise((resolve, reject) => {
    const command = `ffprobe -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 "${filePath}"`;

    exec(command, (error, stdout, stderr) => {
      if (error) {
        return reject(error);
      }
      const duration = parseFloat(stdout.trim());
      if (isNaN(duration)) {
        return reject(new Error("Invalid duration parsed from ffprobe"));
      }
      resolve(duration);
    });
  });
};

const chargeUser = async (userId, audioFilePath) => {
  try {
    // 1. On récupère la durée pour la sécurité et les stats
    const durationInSeconds = await getAudioDuration(audioFilePath);

    // --- MISE À JOUR STRATÉGIQUE ---

    // A. Sécurité : Plafond technique à 15 minutes (900s)
    // Cela protège ta marge et la stabilité du LLM.
    const MAX_DURATION_SECONDS = 900;

    if (durationInSeconds > MAX_DURATION_SECONDS) {
      const error = new Error(
        "L'enregistrement dépasse la limite de 15 minutes.",
      );
      error.code = "AUDIO_TOO_LONG";
      throw error;
    }

    // B. Nouvelle Règle : 1 Rapport = 1 Crédit (Flat Fee)
    const cost = 1;

    // -------------------------------

    // 3. Transaction Atomique
    return await prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({ where: { id: userId } });

      if (!user) throw new Error("User not found");

      if (user.credits < cost) {
        const error = new Error("Crédits insuffisants");
        error.code = "INSUFFICIENT_FUNDS";
        error.required = cost;
        error.balance = user.credits;
        throw error;
      }

      const updatedUser = await tx.user.update({
        where: { id: userId },
        data: { credits: { decrement: cost } },
      });

      await tx.creditTransaction.create({
        data: {
          userId: userId,
          amount: -cost,
          description: `Analysis: Flat Fee (Audio duration: ${Math.round(durationInSeconds)}s)`,
        },
      });

      return {
        success: true,
        newBalance: updatedUser.credits,
        cost: cost,
        duration: durationInSeconds,
      };
    });
  } catch (error) {
    throw error;
  }
};

const refundUser = async (userId, amount, reason) => {
  return await prisma.$transaction(async (tx) => {
    const updatedUser = await tx.user.update({
      where: { id: userId },
      data: { credits: { increment: amount } },
    });

    await tx.creditTransaction.create({
      data: {
        userId: userId,
        amount: amount,
        description: `REFUND: ${reason}`,
      },
    });

    console.log(
      `[BILLING] Refunded ${amount} credits to user ${userId}. New balance: ${updatedUser.credits}`,
    );
    return updatedUser.credits;
  });
};

module.exports = { chargeUser, refundUser };
