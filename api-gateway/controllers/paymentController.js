// controllers/paymentController.js
exports.addCredits = async (req, res) => {
  const { credits } = req.body;
  const userId = req.user.userId;

  // TODO: Idéalement, vérifier le reçu RevenueCat ici côté serveur

  await prisma.user.update({
    where: { id: userId },
    data: { credits: { increment: credits } },
  });

  res.json({ success: true });
};
