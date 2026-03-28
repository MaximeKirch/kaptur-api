const fs = require("fs");

// --- MOCKS ---

// Mock fs AVANT d'importer le controller
jest.mock("fs", () => ({
  existsSync: jest.fn(),
  unlinkSync: jest.fn(),
}));

jest.mock("../prismaClient", () => {
  const mockClient = {
    userConsent: {
      findUnique: jest.fn(),
    },
    job: {
      create: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
    },
    user: {
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    creditTransaction: {
      create: jest.fn(),
    },
  };

  mockClient.$transaction = jest.fn((callback) => callback(mockClient));

  return mockClient;
});

jest.mock("../services/billingService", () => ({
  chargeUser: jest.fn(),
  refundUser: jest.fn(),
}));

jest.mock("../services/storageService", () => ({
  uploadFile: jest.fn(),
}));

jest.mock("../queues/voiceQueue", () => ({
  add: jest.fn(),
}));

const prisma = require("../prismaClient");
const billingService = require("../services/billingService");
const storageService = require("../services/storageService");
const voiceQueue = require("../queues/voiceQueue");
const voiceController = require("../controllers/voiceController");

describe("VoiceController - Consent Verification", () => {
  let req, res;

  beforeEach(() => {
    jest.clearAllMocks();

    req = {
      user: {
        userId: "user-123",
        email: "test@example.com",
      },
      file: {
        path: "/tmp/upload-123.m4a",
        originalname: "audio.m4a",
      },
    };

    res = {
      json: jest.fn().mockReturnThis(),
      status: jest.fn().mockReturnThis(),
    };

    // Mock fs par défaut
    fs.existsSync.mockReturnValue(true);
    fs.unlinkSync.mockReturnValue(undefined);
  });

  // =========================================
  // TESTS DE VÉRIFICATION DU CONSENTEMENT
  // =========================================

  describe("processVoice - Consent Check", () => {
    test("Doit rejeter si pas de fichier audio", async () => {
      req.file = null;

      await voiceController.processVoice(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({
        message: "No audio file provided",
      });
    });

    test("Doit rejeter si aucun consentement trouvé (null)", async () => {
      prisma.userConsent.findUnique.mockResolvedValue(null);

      await voiceController.processVoice(req, res);

      expect(prisma.userConsent.findUnique).toHaveBeenCalledWith({
        where: { userId: "user-123" },
        select: { status: true },
      });

      expect(fs.unlinkSync).toHaveBeenCalledWith("/tmp/upload-123.m4a");
      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith({
        error: "Consent required",
        message: "You must grant consent to use this feature",
      });

      // Vérifier que rien d'autre n'a été appelé
      expect(billingService.chargeUser).not.toHaveBeenCalled();
      expect(storageService.uploadFile).not.toHaveBeenCalled();
    });

    test("Doit rejeter si consentement PENDING", async () => {
      prisma.userConsent.findUnique.mockResolvedValue({
        status: "PENDING",
      });

      await voiceController.processVoice(req, res);

      expect(fs.unlinkSync).toHaveBeenCalledWith("/tmp/upload-123.m4a");
      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith({
        error: "Consent required",
        message: "You must grant consent to use this feature",
      });

      expect(billingService.chargeUser).not.toHaveBeenCalled();
    });

    test("Doit rejeter si consentement DENIED", async () => {
      prisma.userConsent.findUnique.mockResolvedValue({
        status: "DENIED",
      });

      await voiceController.processVoice(req, res);

      expect(fs.unlinkSync).toHaveBeenCalledWith("/tmp/upload-123.m4a");
      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith({
        error: "Consent required",
        message: "You must grant consent to use this feature",
      });

      expect(billingService.chargeUser).not.toHaveBeenCalled();
    });

    test("Doit traiter la requête si consentement GRANTED", async () => {
      prisma.userConsent.findUnique.mockResolvedValue({
        status: "GRANTED",
      });

      billingService.chargeUser.mockResolvedValue({
        cost: 1,
        newBalance: 9,
      });

      storageService.uploadFile.mockResolvedValue("s3-key-123");

      prisma.job.create.mockResolvedValue({
        id: "job-123",
        userId: "user-123",
        status: "PENDING",
      });

      voiceQueue.add.mockResolvedValue({});

      await voiceController.processVoice(req, res);

      // Vérifier que le traitement a continué
      expect(billingService.chargeUser).toHaveBeenCalledWith(
        "user-123",
        "/tmp/upload-123.m4a",
      );

      expect(storageService.uploadFile).toHaveBeenCalledWith(
        "/tmp/upload-123.m4a",
        "audio.m4a",
      );

      expect(prisma.job.create).toHaveBeenCalledWith({
        data: {
          userId: "user-123",
          status: "PENDING",
        },
      });

      expect(voiceQueue.add).toHaveBeenCalledWith("transcribe", {
        jobId: "job-123",
        userId: "user-123",
        s3Key: "s3-key-123",
        originalName: "audio.m4a",
        userCost: 1,
      });

      expect(res.status).toHaveBeenCalledWith(202);
      expect(res.json).toHaveBeenCalledWith({
        success: true,
        message: "Job accepted for processing",
        jobId: "job-123",
        billing: {
          cost: 1,
          remaining_credits: 9,
        },
      });
    });

    test("Doit supprimer le fichier temporaire même si le fichier n'existe pas", async () => {
      prisma.userConsent.findUnique.mockResolvedValue(null);
      fs.existsSync.mockReturnValue(false); // Fichier n'existe pas

      await voiceController.processVoice(req, res);

      // existsSync est appelé dans le code
      expect(fs.existsSync).toHaveBeenCalledWith("/tmp/upload-123.m4a");
      // unlinkSync ne doit PAS être appelé si le fichier n'existe pas
      expect(fs.unlinkSync).not.toHaveBeenCalled();

      expect(res.status).toHaveBeenCalledWith(403);
    });

    test("Doit gérer les erreurs lors de la vérification du consentement", async () => {
      prisma.userConsent.findUnique.mockRejectedValue(
        new Error("Database error"),
      );

      await voiceController.processVoice(req, res);

      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({
        error: "Internal Error",
        details: "Database error",
      });
    });

    test("Doit nettoyer le fichier même en cas d'erreur après la vérification du consentement", async () => {
      prisma.userConsent.findUnique.mockResolvedValue({
        status: "GRANTED",
      });

      billingService.chargeUser.mockRejectedValue(
        Object.assign(new Error("Insufficient credits"), {
          code: "INSUFFICIENT_FUNDS",
        }),
      );

      await voiceController.processVoice(req, res);

      // Le fichier doit être supprimé
      expect(fs.unlinkSync).toHaveBeenCalledWith("/tmp/upload-123.m4a");

      expect(res.status).toHaveBeenCalledWith(402);
      expect(res.json).toHaveBeenCalledWith({
        error: "Payment Required",
        message: "Insufficient credits",
      });
    });
  });

  // =========================================
  // TESTS SUPPLÉMENTAIRES (pour complétude)
  // =========================================

  describe("processVoice - Edge Cases", () => {
    test("Doit rembourser l'utilisateur en cas d'erreur après facturation", async () => {
      prisma.userConsent.findUnique.mockResolvedValue({
        status: "GRANTED",
      });

      billingService.chargeUser.mockResolvedValue({
        cost: 2,
        newBalance: 8,
      });

      // L'upload S3 échoue
      storageService.uploadFile.mockRejectedValue(new Error("S3 upload failed"));

      await voiceController.processVoice(req, res);

      // Vérifier le remboursement
      expect(billingService.refundUser).toHaveBeenCalledWith(
        "user-123",
        2,
        "System Error during upload",
      );

      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({
        error: "Internal Error",
        details: "S3 upload failed",
      });
    });
  });
});
