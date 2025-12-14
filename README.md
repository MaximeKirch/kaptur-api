# 🎙️ VoiceCommand API - Intelligent Field Reporting

> **Architecture Microservices Asynchrone (Node.js + Python + Redis) pour la structuration automatique de comptes rendus de chantier par IA.**

![Status](https://img.shields.io/badge/Status-Beta-yellow)
![Docker](https://img.shields.io/badge/Docker-Enabled-blue)
![Tests](https://img.shields.io/badge/Tests-Jest-brightgreen)
![Queue](https://img.shields.io/badge/Queue-Redis%20%2F%20BullMQ-red)

## 📖 À propos

**VoiceCommand** résout un problème critique pour les travailleurs de terrain (Architectes, BTP) : la lourdeur administrative des rapports.

L'API transforme une note vocale brute et informelle en :
1.  **Données structurées (JSON)** : Pour l'intégration automatique dans les ERP.
2.  **Rapport formaté (Markdown)** : Un compte rendu professionnel prêt à l'envoi.
3.  **Métriques d'usage** : Suivi précis de la consommation de tokens et facturation interne.

## 🏗️ Architecture Technique

Ce projet implémente une architecture **Event-Driven** (orientée événements) pour supporter une forte charge.

* **Gateway Service (Node.js/Express)** :
    * **Authentification** : JWT (Access + Refresh Tokens avec rotation).
    * **Billing** : Système de crédits atomique (1 crédit = 1 minute).
    * **Producer** : Valide la requête et pousse un Job dans la Queue Redis.
* **Worker Service (Node.js/BullMQ)** :
    * **Consumer** : Dépile les jobs en arrière-plan avec gestion de la concurrence (Rate Limiting).
    * Orchestre l'appel à l'IA et la mise à jour du statut en base.
* **AI Engine Service (Python/FastAPI)** :
    * **Perception** : `faster-whisper` (CTranslate2) pour la transcription.
    * **Cognition** : `Google Gemini 2.5 Flash` pour la structuration.
* **Infrastructure** :
    * **Redis** : Gestion de la file d'attente et persistance des jobs.
    * **PostgreSQL/Prisma** : Données relationnelles.
    * **MinIO** : Stockage sécurisé et résilient des fichiers audio.

## 🚀 Stack Technologique

| Composant | Technologie | Justification |
| :--- | :--- | :--- |
| **Orchestration** | **Docker Compose** | Environnement iso-prod. |
| **Gateway** | **Node.js / Express** | API non-bloquante. |
| **Queue** | **Redis / BullMQ** | Traitement asynchrone et résilience (Retries). |
| **Database** | **PostgreSQL** | Robustesse des transactions (ACID). |
| **Stockage** | **MinIO** | Stockage sécurisé et résilient des fichiers audio. |
| **AI Backend** | **Python / FastAPI** | Écosystème ML natif. |
| **LLM** | **Gemini 2.5 Flash** | Rapidité et coût faible pour le "Structured Output". |

## 🛠️ Installation & Démarrage

**Prérequis :** Docker & Docker Compose.

### 1. Configuration
```bash
git clone [https://github.com/votre-user/voice-command-api.git](https://github.com/votre-user/voice-command-api.git)
cd voice-command-api
cp .env.example .env
# Remplissez les variables (GOOGLE_API_KEY, etc.)
````

### 2\. Lancement

```bash
docker compose up --build
```

## 🔌 Utilisation de l'API

L'API fonctionne en mode **Asynchrone**.

### 1\. Soumission (Upload)

**POST** `/process-voice`
*Header:* `Authorization: Bearer <token>`

| Paramètre | Type | Description |
| :--- | :--- | :--- |
| `audio` | File | Fichier audio (.mp3, .m4a) |

**Réponse (Immédiate - 202 Accepted) :**

```json
{
  "success": true,
  "message": "Job accepted for processing",
  "jobId": "123e4567-e89b-12d3-a456-426614174000",
  "status": "PENDING",
  "billing": { "cost": 1, "remaining_credits": 49 }
}
```

### 2\. Suivi (Polling)

Le client doit interroger régulièrement cette route pour obtenir le résultat.

**GET** `/jobs/:jobId`

**Réponse (Une fois terminé) :**

```json
{
  "jobId": "123e4567...",
  "status": "COMPLETED",
  "result": {
    "raw_transcription": "Le mur est fissuré...",
    "structured_report": { ... },
    "usage": { "total_tokens": 904 }
  },
  "createdAt": "2025-12-14T10:00:00Z"
}
```

## 📂 Structure du Projet

```text
.
├── docker-compose.yml       # Services: Node, Python, Redis, Postgres
├── api-gateway/             # API & Worker
│   ├── controllers/         # Logique HTTP
│   ├── workers/             # Logique Background (BullMQ)
│   ├── queues/              # Config Redis
│   ├── services/            # Billing & AI Wrapper
│   └── prisma/              # Schema DB
└── ai-engine/               # Service Python (IA)
```

## 🔮 Roadmap

1.  **App Mobile (React Native)** : Interface client pour l'enregistrement.
2.  **Emails / Notifications** : Envoi du rapport PDF/Markdown par email via SMTP.

-----

**Auteur** : Maxime Kirch | [GitHub](https://github.com/maxime-kirch) | [LinkedIn](https://www.linkedin.com/in/maxime-kirch/)
