require("dotenv").config();
const express = require("express");
const multer = require("multer");

// Imports Architecture
const authController = require("./auth/index");
const voiceController = require("./controllers/voiceController");
const authMiddleware = require("./middleware/auth");
const jobController = require("./controllers/jobController");
const paymentController = require("./controllers/paymentController");
const webhookController = require("./controllers/webhookController");
const consentController = require("./controllers/consentController");

// Configuration
const app = express();
const PORT = process.env.PORT || 3000;
const upload = multer({ dest: "uploads/" });
require("./workers/voiceWorkers");

// Middlewares globaux
app.use(express.json());

// --- ROUTES ---

// Health Check
app.get("/", (req, res) => res.send("API Gateway is running 🚀"));

// Auth Routes
app.post("/auth/signup", authController.signup);
app.post("/auth/login", authController.login);
app.post("/auth/refresh", authController.refreshToken);
app.get("/auth/me", authMiddleware, authController.getProfile);
app.delete("/auth/delete-me", authMiddleware, authController.deleteProfile);

// Polling Routes
app.get("/jobs/:id", authMiddleware, voiceController.getJobStatus);
app.get("/jobs", authMiddleware, voiceController.getMyJobs);

// Feature Routes
app.post(
  "/process-voice",
  authMiddleware,
  upload.single("audio"), // 2. Uploader
  voiceController.processVoice, // 3. Traiter
);

// Save Push Token
app.post("/users/push-token", authMiddleware, authController.savePushToken);

// Consent Routes
app.get("/user/data-consent", authMiddleware, consentController.getConsent);
app.post("/user/data-consent", authMiddleware, consentController.saveConsent);

// Payment Routes
app.post("/payments/add-credits", authMiddleware, paymentController.addCredits);

// Webhook RevenuCat
app.post("/webhooks/revenuecat", webhookController.handleRevenueCatWebhook);

// Job Routes
app.patch("/jobs/:id", authMiddleware, jobController.updateJobReport);

// Start Server
app.listen(PORT, () => {
  console.log(`✅ Gateway listening on port ${PORT}`);
});
