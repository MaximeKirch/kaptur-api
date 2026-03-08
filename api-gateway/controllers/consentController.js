const prisma = require("../prismaClient");

/**
 * GET /user/data-consent
 * Récupère le statut du consentement de l'utilisateur authentifié
 */
exports.getConsent = async (req, res) => {
  try {
    const userId = req.user.userId;

    const consent = await prisma.userConsent.findUnique({
      where: { userId },
      select: {
        status: true,
        timestamp: true,
      },
    });

    // Si aucun consentement trouvé, on retourne PENDING
    if (!consent) {
      return res.json({
        status: "pending",
        timestamp: null,
      });
    }

    // Mapper le status en minuscule pour matcher l'API attendue
    res.json({
      status: consent.status.toLowerCase(),
      timestamp: consent.timestamp,
    });
  } catch (error) {
    console.error("[Consent] Error fetching consent:", error);
    res.status(500).json({ error: "Internal server error" });
  }
};

/**
 * POST /user/data-consent
 * Enregistre ou met à jour le consentement de l'utilisateur
 */
exports.saveConsent = async (req, res) => {
  try {
    const userId = req.user.userId;
    const { status, timestamp } = req.body;

    // Validation du statut
    if (!status || !["granted", "denied"].includes(status.toLowerCase())) {
      return res.status(400).json({ error: "Invalid status value" });
    }

    // Mapper le status en UPPERCASE pour Prisma
    const consentStatus = status.toUpperCase();

    // Upsert (INSERT ou UPDATE)
    const result = await prisma.userConsent.upsert({
      where: { userId },
      update: {
        status: consentStatus,
        timestamp: timestamp ? new Date(timestamp) : new Date(),
        updatedAt: new Date(),
      },
      create: {
        userId,
        status: consentStatus,
        timestamp: timestamp ? new Date(timestamp) : new Date(),
      },
      select: {
        status: true,
        timestamp: true,
      },
    });

    res.json({
      success: true,
      status: result.status.toLowerCase(),
      timestamp: result.timestamp,
    });
  } catch (error) {
    console.error("[Consent] Error saving consent:", error);
    res.status(500).json({ error: "Internal server error" });
  }
};
