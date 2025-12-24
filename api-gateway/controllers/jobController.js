const prisma = require("../prismaClient");

exports.updateJobReport = async (req, res) => {
  const { id } = req.params;
  const { updatedReport } = req.body; // On attend le Markdown ici

  if (!updatedReport) {
    return res.status(400).json({ message: "Content is required" });
  }

  try {
    // 1. On récupère le job pour vérifier l'appartenance et avoir l'objet 'result' actuel
    const job = await prisma.job.findUnique({
      where: { id: id },
    });

    if (!job) return res.status(404).json({ message: "Job not found" });

    // Sécurité : On vérifie que c'est bien le user connecté
    if (job.userId !== req.user.userId) {
      return res.status(403).json({ message: "Unauthorized" });
    }

    // 2. On prépare le nouvel objet result
    // On garde tout ce qu'il y avait avant, on change juste le formatted_report
    const currentResult = job.result || {};
    const currentStructured = currentResult.structured_report || {};

    const newResult = {
      ...currentResult,
      structured_report: {
        ...currentStructured,
        formatted_report: updatedReport,
      },
    };

    // 3. Update en base
    const updatedJob = await prisma.job.update({
      where: { id: id },
      data: {
        result: newResult,
      },
    });

    res.json({ success: true, job: updatedJob });
  } catch (error) {
    console.error("Error updating job:", error);
    res.status(500).json({ message: "Error updating job" });
  }
};
