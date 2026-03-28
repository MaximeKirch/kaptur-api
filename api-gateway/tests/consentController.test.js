const consentController = require("../controllers/consentController");

// --- MOCKS ---

jest.mock("../prismaClient", () => {
  const mockClient = {
    userConsent: {
      findUnique: jest.fn(),
      upsert: jest.fn(),
    },
  };
  return mockClient;
});

const prisma = require("../prismaClient");

describe("ConsentController", () => {
  let req, res;

  beforeEach(() => {
    jest.clearAllMocks();

    // Mock request avec userId
    req = {
      user: {
        userId: "user-123",
        email: "test@example.com",
      },
      body: {},
    };

    // Mock response avec chaînage de méthodes
    res = {
      json: jest.fn().mockReturnThis(),
      status: jest.fn().mockReturnThis(),
    };
  });

  // =========================================
  // TESTS GET /user/data-consent
  // =========================================

  describe("getConsent", () => {
    test("Doit retourner 'pending' si aucun consentement trouvé", async () => {
      prisma.userConsent.findUnique.mockResolvedValue(null);

      await consentController.getConsent(req, res);

      expect(prisma.userConsent.findUnique).toHaveBeenCalledWith({
        where: { userId: "user-123" },
        select: {
          status: true,
          timestamp: true,
        },
      });

      expect(res.json).toHaveBeenCalledWith({
        status: "pending",
        timestamp: null,
      });
    });

    test("Doit retourner le consentement GRANTED existant", async () => {
      const mockConsent = {
        status: "GRANTED",
        timestamp: new Date("2026-03-08T10:30:00.000Z"),
      };

      prisma.userConsent.findUnique.mockResolvedValue(mockConsent);

      await consentController.getConsent(req, res);

      expect(res.json).toHaveBeenCalledWith({
        status: "granted",
        timestamp: mockConsent.timestamp,
      });
    });

    test("Doit retourner le consentement DENIED existant", async () => {
      const mockConsent = {
        status: "DENIED",
        timestamp: new Date("2026-03-08T10:30:00.000Z"),
      };

      prisma.userConsent.findUnique.mockResolvedValue(mockConsent);

      await consentController.getConsent(req, res);

      expect(res.json).toHaveBeenCalledWith({
        status: "denied",
        timestamp: mockConsent.timestamp,
      });
    });

    test("Doit retourner 500 en cas d'erreur serveur", async () => {
      prisma.userConsent.findUnique.mockRejectedValue(
        new Error("Database error"),
      );

      await consentController.getConsent(req, res);

      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({
        error: "Internal server error",
      });
    });
  });

  // =========================================
  // TESTS POST /user/data-consent
  // =========================================

  describe("saveConsent", () => {
    test("Doit créer un nouveau consentement GRANTED", async () => {
      req.body = {
        status: "granted",
        timestamp: "2026-03-08T10:30:00.000Z",
      };

      const mockResult = {
        status: "GRANTED",
        timestamp: new Date("2026-03-08T10:30:00.000Z"),
      };

      prisma.userConsent.upsert.mockResolvedValue(mockResult);

      await consentController.saveConsent(req, res);

      expect(prisma.userConsent.upsert).toHaveBeenCalledWith({
        where: { userId: "user-123" },
        update: {
          status: "GRANTED",
          timestamp: new Date("2026-03-08T10:30:00.000Z"),
          updatedAt: expect.any(Date),
        },
        create: {
          userId: "user-123",
          status: "GRANTED",
          timestamp: new Date("2026-03-08T10:30:00.000Z"),
        },
        select: {
          status: true,
          timestamp: true,
        },
      });

      expect(res.json).toHaveBeenCalledWith({
        success: true,
        status: "granted",
        timestamp: mockResult.timestamp,
      });
    });

    test("Doit mettre à jour un consentement existant vers DENIED", async () => {
      req.body = {
        status: "denied",
        timestamp: "2026-03-08T11:00:00.000Z",
      };

      const mockResult = {
        status: "DENIED",
        timestamp: new Date("2026-03-08T11:00:00.000Z"),
      };

      prisma.userConsent.upsert.mockResolvedValue(mockResult);

      await consentController.saveConsent(req, res);

      expect(prisma.userConsent.upsert).toHaveBeenCalledWith({
        where: { userId: "user-123" },
        update: {
          status: "DENIED",
          timestamp: new Date("2026-03-08T11:00:00.000Z"),
          updatedAt: expect.any(Date),
        },
        create: {
          userId: "user-123",
          status: "DENIED",
          timestamp: new Date("2026-03-08T11:00:00.000Z"),
        },
        select: {
          status: true,
          timestamp: true,
        },
      });

      expect(res.json).toHaveBeenCalledWith({
        success: true,
        status: "denied",
        timestamp: mockResult.timestamp,
      });
    });

    test("Doit utiliser la date actuelle si timestamp non fourni", async () => {
      req.body = {
        status: "granted",
      };

      const mockResult = {
        status: "GRANTED",
        timestamp: new Date(),
      };

      prisma.userConsent.upsert.mockResolvedValue(mockResult);

      await consentController.saveConsent(req, res);

      expect(prisma.userConsent.upsert).toHaveBeenCalledWith({
        where: { userId: "user-123" },
        update: {
          status: "GRANTED",
          timestamp: expect.any(Date),
          updatedAt: expect.any(Date),
        },
        create: {
          userId: "user-123",
          status: "GRANTED",
          timestamp: expect.any(Date),
        },
        select: {
          status: true,
          timestamp: true,
        },
      });
    });

    test("Doit rejeter un statut invalide (uppercase)", async () => {
      req.body = {
        status: "PENDING",
      };

      await consentController.saveConsent(req, res);

      expect(prisma.userConsent.upsert).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({
        error: "Invalid status value",
      });
    });

    test("Doit rejeter un statut invalide (valeur random)", async () => {
      req.body = {
        status: "maybe",
      };

      await consentController.saveConsent(req, res);

      expect(prisma.userConsent.upsert).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({
        error: "Invalid status value",
      });
    });

    test("Doit rejeter une requête sans statut", async () => {
      req.body = {};

      await consentController.saveConsent(req, res);

      expect(prisma.userConsent.upsert).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({
        error: "Invalid status value",
      });
    });

    test("Doit accepter les statuts en casse mixte (Granted, GRANTED, etc.)", async () => {
      req.body = {
        status: "Granted", // Mixed case
        timestamp: "2026-03-08T10:30:00.000Z",
      };

      const mockResult = {
        status: "GRANTED",
        timestamp: new Date("2026-03-08T10:30:00.000Z"),
      };

      prisma.userConsent.upsert.mockResolvedValue(mockResult);

      await consentController.saveConsent(req, res);

      // Devrait être accepté car le code fait toLowerCase()
      expect(res.json).toHaveBeenCalledWith({
        success: true,
        status: "granted",
        timestamp: mockResult.timestamp,
      });
    });

    test("Doit retourner 500 en cas d'erreur serveur", async () => {
      req.body = {
        status: "granted",
        timestamp: "2026-03-08T10:30:00.000Z",
      };

      prisma.userConsent.upsert.mockRejectedValue(
        new Error("Database error"),
      );

      await consentController.saveConsent(req, res);

      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({
        error: "Internal server error",
      });
    });
  });
});
