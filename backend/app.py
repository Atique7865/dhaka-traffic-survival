"""
Dhaka Traffic Survival – Flask REST API
Endpoints:
  GET  /health       – liveness probe
  GET  /traffic      – random traffic conditions
  POST /score        – save a player score
  GET  /leaderboard  – top 10 scores
"""

import os
import random
from datetime import datetime, timezone

from flask import Flask, jsonify, request
from flask_cors import CORS
from pymongo import MongoClient, DESCENDING
from pymongo.errors import ConnectionFailure

# ── App setup ─────────────────────────────────────────────
app = Flask(__name__)
CORS(app)  # Allow requests from the frontend container

# ── MongoDB connection ─────────────────────────────────────
MONGO_URI = os.environ.get("MONGO_URI", "mongodb://mongodb:27017/")
client     = MongoClient(MONGO_URI, serverSelectionTimeoutMS=5000)
db         = client["dhaka_traffic"]
scores_col = db["scores"]

# Create an index so leaderboard queries are fast
scores_col.create_index([("score", DESCENDING)])


# ══════════════════════════════════════════════════════════
# SECTION 1 – HEALTH CHECK
# ══════════════════════════════════════════════════════════
@app.route("/health", methods=["GET"])
def health():
    """Simple liveness / readiness probe."""
    try:
        client.admin.command("ping")
        db_status = "connected"
    except ConnectionFailure:
        db_status = "unavailable"

    return jsonify({"status": "ok", "db": db_status}), 200


# ══════════════════════════════════════════════════════════
# SECTION 2 – TRAFFIC CONDITIONS
# ══════════════════════════════════════════════════════════
TRAFFIC_CONDITIONS = [
    {"condition": "light",    "vehicle_count": 5,  "speed_multiplier": 0.85},
    {"condition": "moderate", "vehicle_count": 10, "speed_multiplier": 1.00},
    {"condition": "heavy",    "vehicle_count": 16, "speed_multiplier": 1.20},
    {"condition": "gridlock", "vehicle_count": 22, "speed_multiplier": 1.40},
]

@app.route("/traffic", methods=["GET"])
def get_traffic():
    """
    Return a random traffic condition to the game client.
    The frontend uses this to adjust game speed and display a label.
    """
    condition = random.choice(TRAFFIC_CONDITIONS)
    return jsonify(condition), 200


# ══════════════════════════════════════════════════════════
# SECTION 3 – SAVE SCORE
# ══════════════════════════════════════════════════════════
@app.route("/score", methods=["POST"])
def save_score():
    """
    Persist a player's score after a game round.

    Expected JSON body:
        { "player_name": "string", "score": int, "vehicle": "string" }
    """
    data = request.get_json(silent=True)

    # Validate required fields
    if not data:
        return jsonify({"error": "Request body must be JSON"}), 400

    player_name = str(data.get("player_name", "")).strip()
    if not player_name:
        return jsonify({"error": "player_name is required"}), 400

    try:
        score = int(data["score"])
    except (KeyError, TypeError, ValueError):
        return jsonify({"error": "score must be an integer"}), 400

    vehicle = str(data.get("vehicle", "rickshaw")).lower()
    if vehicle not in {"rickshaw", "cng", "bus"}:
        vehicle = "rickshaw"  # safe default

    # Build and insert the document
    entry = {
        "player_name": player_name,
        "score":       score,
        "vehicle":     vehicle,
        "created_at":  datetime.now(timezone.utc),
    }

    try:
        result = scores_col.insert_one(entry)
    except Exception as exc:
        app.logger.error("DB insert failed: %s", exc)
        return jsonify({"error": "Database error"}), 500

    return jsonify({"message": "Score saved", "id": str(result.inserted_id)}), 201


# ══════════════════════════════════════════════════════════
# SECTION 4 – LEADERBOARD
# ══════════════════════════════════════════════════════════
@app.route("/leaderboard", methods=["GET"])
def get_leaderboard():
    """
    Return the top 10 all-time scores, sorted highest first.
    Strips MongoDB's internal _id field before sending.
    """
    try:
        top_scores = list(
            scores_col.find(
                {},
                {"_id": 0, "player_name": 1, "score": 1, "vehicle": 1},
            )
            .sort("score", DESCENDING)
            .limit(10)
        )
    except Exception as exc:
        app.logger.error("DB query failed: %s", exc)
        return jsonify({"error": "Database error"}), 500

    return jsonify({"leaderboard": top_scores}), 200


# ── Entry point ────────────────────────────────────────────
if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000, debug=False)
