const {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} = require("@aws-sdk/client-s3");
const fs = require("fs");
const path = require("path");
const { Readable } = require("stream");

// 1. On prépare l'objet de config d'abord
const s3Config = {
  region: process.env.S3_REGION || "eu-west-3",
  credentials: {
    accessKeyId: process.env.S3_ACCESS_KEY,
    secretAccessKey: process.env.S3_SECRET_KEY,
  },
};

// 2. On ajoute MinIO si nécessaire
if (process.env.S3_ENDPOINT) {
  s3Config.endpoint = process.env.S3_ENDPOINT;
  s3Config.forcePathStyle = true;
}

// 3. On crée le client avec la config complète
const s3 = new S3Client(s3Config);

const BUCKET = process.env.S3_BUCKET_NAME;

module.exports = {
  /**
   * Upload un fichier local vers S3/MinIO
   * Retourne la "Key" (le nom du fichier dans le bucket)
   */
  uploadFile: async (filePath, originalName) => {
    const fileStream = fs.createReadStream(filePath);
    // On génère un nom unique : timestamp-nom.mp3
    const key = `${Date.now()}-${path.basename(originalName)}`;

    const uploadParams = {
      Bucket: BUCKET,
      Key: key,
      Body: fileStream,
    };

    await s3.send(new PutObjectCommand(uploadParams));
    return key;
  },

  /**
   * Télécharge un fichier depuis S3 vers un dossier local temporaire
   * Retourne le chemin local du fichier téléchargé
   */
  downloadFile: async (key) => {
    const command = new GetObjectCommand({
      Bucket: BUCKET,
      Key: key,
    });

    const response = await s3.send(command);

    // On recrée un chemin temporaire local
    const tempPath = path.join(__dirname, "../uploads", `download-${key}`);

    // Écriture du stream dans le fichier
    const writer = fs.createWriteStream(tempPath);

    // Node.js stream pipeline (vrai stream, pas de RAM explosée)
    // response.Body est un stream dans le SDK v3
    if (response.Body instanceof Readable) {
      response.Body.pipe(writer);
    } else {
      // Fallback pour certains environnements (Web streams)
      const nodeStream = Readable.fromWeb(response.Body);
      nodeStream.pipe(writer);
    }

    return new Promise((resolve, reject) => {
      writer.on("finish", () => resolve(tempPath));
      writer.on("error", reject);
    });
  },

  /**
   * Supprime le fichier du bucket S3
   */
  deleteFile: async (key) => {
    try {
      const command = new DeleteObjectCommand({
        Bucket: process.env.S3_BUCKET_NAME,
        Key: key,
      });

      await s3.send(command);
      console.log(`[STORAGE] Deleted file from S3: ${key}`);
      return true;
    } catch (error) {
      console.error(`[STORAGE] Error deleting file ${key}:`, error);
      // On ne throw pas l'erreur ici pour ne pas faire échouer le job entier juste pour du nettoyage
      return false;
    }
  },
};
