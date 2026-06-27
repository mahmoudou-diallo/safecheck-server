# SafeCheck QHSE — Serveur API

Backend REST pour l'application SafeCheck QHSE. Gère le stockage des incidents, l'envoi d'emails de notification et l'export JSON.

## Stack

- **Node.js** + **Express** — API REST
- **SQLite** (better-sqlite3) — Base de données locale
- **Nodemailer** — Envoi d'emails via Gmail SMTP
- **Helmet** + **CORS** + **Rate Limiting** — Sécurité

## Installation

```bash
cp .env.example .env
# Éditer .env avec vos identifiants Gmail
npm install
node index.js
```

Le serveur démarre sur `http://localhost:4000`.

## Endpoints

| Méthode | Route | Description |
|---------|-------|-------------|
| GET | `/api/health` | Statut du serveur |
| GET | `/api/dashboard` | Statistiques QHSE |
| GET | `/api/incidents` | Liste des incidents |
| POST | `/api/incidents` | Créer un incident |
| PUT | `/api/incidents/:id/status` | Mettre à jour le statut |
| GET | `/api/checklists` | Liste des checklists |
| POST | `/api/checklists` | Valider une checklist |
| GET | `/api/quiz/results` | Résultats du quiz |
| POST | `/api/quiz/results` | Enregistrer un score |
| GET | `/api/actions` | Actions correctives |
| PUT | `/api/actions/:id/status` | Mettre à jour une action |
| POST | `/api/notify` | Notification Telegram |

## POST /api/incidents

```json
{
  "type": "accident",
  "severity": 4,
  "description": "Chute de hauteur à l'atelier A",
  "location": "Atelier A - Bâtiment 3",
  "send_email": true,
  "recipient_email": "chef.securite@entreprise.sn",
  "save_file": true
}
```

**Champs :**
- `type` — `accident`, `presque-accident`, `danger`, `pollution`
- `severity` — 1 à 5
- `send_email` — Envoie un rapport par email au destinataire
- `recipient_email` — Adresse email du destinataire (obligatoire si `send_email: true`)
- `save_file` — Sauvegarde en JSON dans `./exports/`

## Configuration email

Dans `.env` :
```env
GMAIL_USER=votre-email@gmail.com
GMAIL_APP_PASSWORD=votre-mot-de-passe-application
```

Le mot de passe application se génère dans **Google → Sécurité → Validation en 2 étapes → Mots de passe d'application**.

## Structure des données

### SQLite
- `users` — Utilisateurs Telegram
- `incidents` — Signalements d'incidents
- `checklists` — Validations de checklists
- `checklist_items` — Détails des items cochés
- `quiz_results` — Scores du quiz
- `corrective_actions` — Actions correctives

### Export JSON
Chaque incident est sauvegardé dans `./exports/` au format :
```
incident-{id}-{date}.json
```

## Auteur

**Mahmoudou Diallo** — [LinkedIn](https://linkedin.com/in/mahmoudou-diallo-qhse/)
