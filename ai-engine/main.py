import json
import os
from contextlib import asynccontextmanager
from datetime import datetime

import google.generativeai as genai
import typing_extensions as typing
from fastapi import FastAPI, File, HTTPException, UploadFile
from faster_whisper import WhisperModel

# --- CONFIGURATION ---
GOOGLE_API_KEY = os.getenv("GOOGLE_API_KEY")
if not GOOGLE_API_KEY:
    print("WARNING: GOOGLE_API_KEY is missing")

genai.configure(api_key=GOOGLE_API_KEY)

# Variable globale pour le modèle
whisper_model = None


# --- LIFESPAN MANAGER (Démarrage propre) ---
@asynccontextmanager
async def lifespan(app: FastAPI):
    # Ce code s'exécute AU DÉMARRAGE
    global whisper_model
    print("🚀 Démarrage AI Engine...")
    try:
        print(
            "📥 Chargement du modèle Whisper (Medium)... cela peut prendre du temps..."
        )
        # On charge le modèle ici. S'il plante, on verra l'erreur dans les logs.
        # Medium offre un excellent compromis qualité/performance pour les accents
        whisper_model = WhisperModel("medium", device="cpu", compute_type="int8")
        print("✅ Modèle Whisper Medium chargé avec succès !")
    except Exception as e:
        print(f"❌ CRITICAL ERROR chargement Whisper: {e}")

    yield  # L'application tourne ici

    # Ce code s'exécute à l'ARRÊT
    print("🛑 Arrêt AI Engine")


app = FastAPI(lifespan=lifespan)


# --- SCHÉMAS ---
class TaskSchema(typing.TypedDict):
    description: str
    status: str
    deadline: str


class TradeSchema(typing.TypedDict):
    trade_name: str
    tasks: list[TaskSchema]


class SiteReportSchema(typing.TypedDict):
    project_name: str
    date: str
    general_notes: str
    trades: list[TradeSchema]
    formatted_report: str


# --- ROUTES ---


@app.get("/")
def health_check():
    # Si le modèle n'est pas chargé, on renvoie une erreur 503 (Service Unavailable)
    if whisper_model is None:
        raise HTTPException(
            status_code=503, detail="Model is loading or failed to load"
        )
    return {"status": "AI Engine Ready"}


@app.post("/transcribe")
async def process_audio(file: UploadFile = File(...)):
    if whisper_model is None:
        raise HTTPException(status_code=503, detail="AI Model not ready")

    temp_filename = f"temp_{file.filename}"

    try:
        # 1. Sauvegarde
        with open(temp_filename, "wb") as buffer:
            buffer.write(await file.read())

        # 2. Transcription
        print(f"🎤 Transcription de {file.filename}...")
        segments, _ = whisper_model.transcribe(
            temp_filename, beam_size=2, language="fr", temperature=0.0
        )
        raw_text = "".join([segment.text for segment in segments]).strip()
        print(f"📝 Texte extrait ({len(raw_text)} chars)")

        current_date = datetime.now().strftime("%Y-%m-%d")

        # 3. Intelligence
        # Utilise gemini-2.5-flash
        model_name = "gemini-2.5-flash"
        print(f"🧠 Appel à Google Gemini ({model_name})...")

        model = genai.GenerativeModel(model_name)

        prompt = f"""
CONTEXTE TEMPOREL : Nous sommes le {current_date}

Tu es un architecte senior expert en BTP. Ta mission est double :
1. Extraire les données structurées du chantier à partir de la transcription
2. Rédiger un compte rendu professionnel au format Markdown, prêt à être envoyé par email

TRANSCRIPTION AUDIO :
"{raw_text}"

=== INSTRUCTIONS POUR LE CHAMP 'formatted_report' ===

STRUCTURE OBLIGATOIRE :
# Compte rendu de visite de chantier - [Nom du projet]

**Date de visite :** {current_date}

**Objet :** Points de suivi et actions correctives

[Formule d'introduction professionnelle courte]

## Constats par lot :

### Lot [Nom du métier]
*   [Constat factuel]
*   **Point critique :** [Si applicable, en gras]
    *   **Action requise :**
        *   [Action détaillée avec échéance si urgente]

[Répéter pour chaque lot concerné]

## Points Généraux & Sécurité :

*   [Points transversaux ou critiques de sécurité en gras si nécessaire]
    *   **Action requise :**
        *   [Action avec échéance précise]

[Formule de politesse finale]

RÈGLES DE RÉDACTION :
- Ton professionnel, direct, factuel - pas de superflu
- **Gras** uniquement pour : points critiques, non-conformités, urgences sécurité
- Dates d'échéance explicites pour toutes les actions urgentes (format : JJ mois AAAA)
- Listes à puces pour aérer et structurer
- Pas de jargon inutile, vocabulaire BTP précis
- Formule finale simple : "Cordialement," ou "Belle journée,"

IMPORTANT : Le markdown doit être proprement formaté avec de vrais sauts de ligne.
"""

        result = model.generate_content(
            prompt,
            generation_config=genai.GenerationConfig(
                response_mime_type="application/json", response_schema=SiteReportSchema
            ),
        )

        # Analytics
        usage = result.usage_metadata
        prompt_tokens = usage.prompt_token_count
        output_tokens = usage.candidates_token_count
        total_tokens = usage.total_token_count

        # Parsing JSON
        structured_data = json.loads(result.text)

        # Post-traitement du formatted_report pour corriger les newlines
        # Gemini génère parfois des \n littéraux au lieu de vrais sauts de ligne
        if "formatted_report" in structured_data:
            formatted = structured_data["formatted_report"]
            # IMPORTANT : On ne peut pas utiliser unicode_escape car cela casse les accents français
            # On fait un remplacement manuel des séquences d'échappement courantes
            # Note: On cherche les séquences littérales \n (deux caractères) et on les remplace par un vrai newline
            formatted = formatted.replace('\\n', '\n').replace('\\t', '\t').replace('\\r', '\r')
            structured_data["formatted_report"] = formatted
            print(f"✅ formatted_report nettoyé ({len(formatted)} chars)")

        return {
            "raw_transcription": raw_text,
            "structured_report": structured_data,
            "usage": {
                "prompt_tokens": prompt_tokens,
                "output_tokens": output_tokens,
                "total_tokens": total_tokens,
            },
        }

    except Exception as e:
        print(f"❌ Error AI Processing: {e}")
        raise HTTPException(status_code=500, detail=str(e))

    finally:
        if os.path.exists(temp_filename):
            os.remove(temp_filename)
