const prisma = require("../prismaClient");

// Un secret que tu définiras dans le dashboard RevenueCat et dans ton .env
const REVENUECAT_SECRET = process.env.REVENUECAT_WEBHOOK_SECRET;

exports.handleRevenueCatWebhook = async (req, res) => {
  try {
    const authHeader = req.headers["authorization"];

    // 1. Sécurité : On vérifie que c'est bien RevenueCat qui appelle
    if (authHeader !== REVENUECAT_SECRET) {
      console.warn("Tentative d'accès non autorisée au webhook");
      return res.status(403).send("Forbidden");
    }

    const { event } = req.body;

    // On ne s'intéresse qu'aux achats (pas aux renouvellements d'abo car tu vends des crédits)
    // L'event type pour un achat unique est souvent 'NON_RENEWING_PURCHASE'
    if (!event || event.type !== "NON_RENEWING_PURCHASE") {
      return res.status(200).send("Ignored event type");
    }

    // 2. Extraction des infos
    const userId = event.app_user_id;
    const productId = event.product_id;

    console.log(`💰 Achat reçu pour User ${userId} - Produit: ${productId}`);

    // 3. Déterminer le montant
    let creditsToAdd = 0;
    if (productId.includes("5_credits")) creditsToAdd = 5;
    else if (productId.includes("10_credits")) creditsToAdd = 10;
    else if (productId.includes("20_credits")) creditsToAdd = 20;
    else if (productId.includes("50_credits")) creditsToAdd = 50;

    if (creditsToAdd > 0) {
      // 4. Vérifier que l'utilisateur existe
      const user = await prisma.user.findUnique({
        where: { id: userId },
      });

      if (!user) {
        console.error(
          `❌ ERREUR: Utilisateur ${userId} non trouvé dans la DB pour le produit ${productId}`,
        );
        console.error(
          `   Transaction ID: ${event.transaction_id} - ${creditsToAdd} crédits perdus`,
        );
        // On renvoie 200 pour éviter que RevenueCat réessaie indéfiniment
        return res.status(200).send("User not found in database");
      }

      // 5. Mise à jour DB avec transaction
      await prisma.user.update({
        where: { id: userId },
        data: { credits: { increment: creditsToAdd } },
      });

      // 6. Créer une trace de la transaction
      await prisma.creditTransaction.create({
        data: {
          userId: userId,
          amount: creditsToAdd,
          description: `Achat RevenueCat - ${productId} pour user ${userId} (${event.transaction_id})`,
        },
      });

      console.log(`✅ ${creditsToAdd} crédits ajoutés au user ${userId}`);
    }

    res.status(200).send("Webhook processed");
  } catch (error) {
    console.error("Webhook Error:", error);
    // En cas d'erreur serveur, on renvoie 500 pour que RevenueCat réessaie plus tard
    res.status(500).send("Server Error");
  }
};
