const prisma = require("../prismaClient");
const billingService = require("../services/billingService");
const voiceQueue = require("../queues/voiceQueue");
const storageService = require("../services/storageService");
const fs = require("fs");

exports.processVoice = async (req, res) => {
  // 1. Validation
  if (!req.file) {
    return res.status(400).json({ message: "No audio file provided" });
  }

  let hasCharged = false;
  let COST = 1;

  try {
    console.log(
      `[Request] User ${req.user.userId} uploaded ${req.file.originalname}`,
    );

    // 1.5. Vérification du consentement RGPD
    const consent = await prisma.userConsent.findUnique({
      where: { userId: req.user.userId },
      select: { status: true },
    });

    if (!consent || consent.status !== "GRANTED") {
      // Supprimer le fichier temporaire
      if (req.file && fs.existsSync(req.file.path)) {
        fs.unlinkSync(req.file.path);
      }

      return res.status(403).json({
        error: "Consent required",
        message: "You must grant consent to use this feature",
      });
    }

    // 2. Facturation (On garde ça synchrone pour refuser tout de suite si pas de sous)
    const billingResult = await billingService.chargeUser(
      req.user.userId,
      req.file.path,
    );

    hasCharged = true;
    COST = billingResult.cost;

    console.log(`[UPLOAD] Uploading to S3/MinIO...`);

    const s3Key = await storageService.uploadFile(
      req.file.path,
      req.file.originalname,
    );

    // Suppression immédiate du fichier temporaire
    fs.unlinkSync(req.file.path);

    // 3. Création du Job en Base de Données (PENDING)
    const newJob = await prisma.job.create({
      data: {
        userId: req.user.userId,
        status: "PENDING",
      },
    });

    // 4. Ajout à la Queue Redis (Asynchrone)
    await voiceQueue.add("transcribe", {
      jobId: newJob.id, // Pour que le worker sache quoi mettre à jour
      userId: req.user.userId,
      s3Key: s3Key, // Le chemin du fichier sur le S3
      originalName: req.file.originalname,
      userCost: billingResult.cost,
    });

    console.log(`[Queued] Job ${newJob.id} added to Redis.`);
    
    // 5. Réponse Immédiate (202 Accepted)
    return res.status(202).json({
      success: true,
      message: "Job accepted for processing",
      jobId: newJob.id, // Le client utilisera cet ID pour poller le résultat
      billing: {
        cost: billingResult.cost,
        remaining_credits: billingResult.newBalance,
      },
    });
  } catch (error) {
    console.error("[Controller Error]", error.message);
    // --- REMBOURSEMENT D'URGENCE ---
    if (hasCharged) {
      console.warn(
        `[Controller] Rolling back charge for user ${req.user.userId}`,
      );
      // On rembourse silencieusement
      await billingService.refundUser(
        req.user.userId,
        COST,
        "System Error during upload",
      );
    }

    // Si erreur de facturation
    if (error.code === "INSUFFICIENT_FUNDS") {
      // On supprime le fichier car le worker ne passera jamais
      const fs = require("fs");
      if (req.file && fs.existsSync(req.file.path))
        fs.unlinkSync(req.file.path);

      return res.status(402).json({
        error: "Payment Required",
        message: error.message,
      });
    }

    return res
      .status(500)
      .json({ error: "Internal Error", details: error.message });
  }
};

// --- POLLING ---
exports.getJobStatus = async (req, res) => {
  const { id } = req.params;

  try {
    const job = await prisma.job.findUnique({
      where: { id: id },
    });

    if (!job) return res.status(404).json({ message: "Job not found" });

    // Sécurité : On vérifie que le job appartient bien à l'utilisateur connecté
    if (job.userId !== req.user.userId) {
      return res.status(403).json({ message: "Unauthorized" });
    }

    // Réponse standardisée
    res.json({
      jobId: job.id,
      status: job.status, // PENDING, PROCESSING, COMPLETED, FAILED
      result: job.result, // null si pas fini, JSON si fini
      error: job.error,
      createdAt: job.createdAt,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Error fetching job status" });
  }
};

exports.getMyJobs = async (req, res) => {
  try {
    const jobs = await prisma.job.findMany({
      where: {
        userId: req.user.userId,
      },
      orderBy: {
        createdAt: "desc",
      },
      take: 20,
      select: {
        id: true,
        status: true,
        createdAt: true,
        result: true,
      },
    });

    res.json(jobs);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Error fetching jobs" });
  }
};
