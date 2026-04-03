# 🚦 Dhaka Traffic Survival

> A full-stack, browser-based top-down survival driving game set in the chaotic streets of Dhaka.  
> Dodge buses, trucks, rickshaws and CNGs — survive as long as you can, earn a high score, and claim the leaderboard.

---

## 🎮 Gameplay

| Key | Action |
|-----|--------|
| `←` / `A` | Move left one lane |
| `→` / `D` | Move right one lane |
| Touch swipe left/right | Mobile lane change |

- Score increases automatically while you survive
- Game speed ramps up every **15 seconds**
- One collision = **Game Over**
- Submit your name and score to the global leaderboard

---

## 🖼️ Vehicles

| Vehicle | Speed | Width |
|---------|-------|-------|
| 🛺 Rickshaw | Slow | Narrow |
| 🚐 CNG Auto | Fast | Medium |
| 🚌 BRTC Bus | Moderate | Wide |

---

## 🏗️ Architecture

```
Browser
  └── http://localhost:80
        ├── /           → NGINX → frontend (static HTML/CSS/JS)
        └── /api/*      → NGINX → Flask backend → MongoDB
```

```
dhaka-traffic-survival/
├── frontend/
│   ├── index.html        # All screens (menu, select, game over, leaderboard)
│   ├── style.css         # Dark neon UI theme
│   ├── game.js           # Canvas game engine (16 sections, fully commented)
│   └── Dockerfile        # nginx:alpine serving static files
├── backend/
│   ├── app.py            # Flask REST API (4 endpoints)
│   ├── requirements.txt
│   └── Dockerfile        # python:3.12-slim + gunicorn
├── nginx/
│   ├── nginx.conf        # Reverse proxy config
│   └── Dockerfile
├── docker-compose.yml    # Multi-container orchestration
└── README.md
```

---

## 🚀 Quick Start (Docker)

### Prerequisites
- [Docker Desktop](https://www.docker.com/products/docker-desktop/) (includes `docker compose`)

### Run

```bash
# Clone / enter the project folder
cd "dhaka traffic survival"

# Build images and start all containers
docker compose up --build

# Open the game
# → http://localhost
```

### Stop

```bash
docker compose down
```

### Wipe saved scores (removes MongoDB volume)

```bash
docker compose down -v
```

---

## 🔌 REST API

Base URL when running locally: `http://localhost/api`

### `GET /api/health`
Returns service status and MongoDB connectivity.

```json
{ "status": "ok", "db": "connected" }
```

---

### `GET /api/traffic`
Returns a random traffic condition used by the game to adjust speed.

```json
{
  "condition": "heavy",
  "vehicle_count": 16,
  "speed_multiplier": 1.20
}
```

Possible conditions: `light`, `moderate`, `heavy`, `gridlock`

---

### `POST /api/score`
Save a player's score after a game round.

**Request body:**
```json
{
  "player_name": "Rafi",
  "score": 2450,
  "vehicle": "cng"
}
```

**Response (201):**
```json
{ "message": "Score saved", "id": "664abc..." }
```

---

### `GET /api/leaderboard`
Returns the top 10 scores, highest first.

```json
{
  "leaderboard": [
    { "player_name": "Rafi",  "score": 2450, "vehicle": "cng" },
    { "player_name": "Sadia", "score": 1980, "vehicle": "rickshaw" }
  ]
}
```

---

## 🛠️ Local Development (without Docker)

### Frontend
Open `frontend/index.html` directly in a browser.  
API calls will fail gracefully (the game still runs offline — scores just won't persist).

### Backend

```bash
cd backend
python -m venv .venv
# Windows
.venv\Scripts\activate
# macOS / Linux
source .venv/bin/activate

pip install -r requirements.txt

# Start a local MongoDB instance first (or use Docker for just MongoDB)
docker run -d -p 27017:27017 --name mongo mongo:7.0

MONGO_URI=mongodb://localhost:27017/ python app.py
# API available at http://localhost:5000
```

---

## 🐳 Docker Details

| Container | Base Image | Internal Port | External Port |
|-----------|-----------|---------------|---------------|
| `dhaka_nginx` | `nginx:alpine` | 80 | **80** (public) |
| `dhaka_frontend` | `nginx:alpine` | 80 | — |
| `dhaka_backend` | `python:3.12-slim` | 5000 | — |
| `dhaka_mongodb` | `mongo:7.0` | 27017 | — |

All containers share the `dhaka_net` bridge network.  
MongoDB data is persisted in the `mongo_data` Docker volume.

---

## 📦 Tech Stack

| Layer | Technology |
|-------|-----------|
| Game engine | HTML5 Canvas API, vanilla JavaScript |
| UI | HTML5, CSS3 (dark neon theme) |
| Backend | Python 3.12, Flask 3, gunicorn |
| Database | MongoDB 7, pymongo |
| Proxy | NGINX |
| Containers | Docker, Docker Compose |

---

## 🧩 Extending the Game

- **Add power-ups** – spawn coin objects in `game.js` `spawnEnemy()` and handle pickup logic in `update()`
- **Add sound effects** – use the Web Audio API; hook into `createExplosion()` and lane-change events
- **Add vehicle skins** – extend `PLAYER_VEHICLES` and add a new draw function following the `drawRickshaw` pattern
- **Add a daily leaderboard** – add a `date` field to the MongoDB document and filter in `GET /leaderboard`

---

## 📄 License

MIT — free to use, modify, and distribute.
