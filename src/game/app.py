import math
import random
from flask import Flask, jsonify, render_template, request

app = Flask(__name__)

CENTERS = {
    "paschulke": {
        "id": "paschulke",
        "name": "Logistikzentrum Paschulke",
        "x": 1150,
        "y": 4150,
    },
    "wozniakowicz": {
        "id": "wozniakowicz",
        "name": "Logistikzentrum Wozniakowicz",
        "x": 14100,
        "y": 5450,
    },
}

CARGO_CATALOG = [
    {"cargo": "Pakete & Expressgut", "min_weight": 3, "max_weight": 8, "base_pay": 220},
    {"cargo": "Bauholz & Bretter", "min_weight": 10, "max_weight": 18, "base_pay": 340},
    {"cargo": "Stahlträger", "min_weight": 20, "max_weight": 32, "base_pay": 510},
    {"cargo": "Industriemaschinen", "min_weight": 25, "max_weight": 40, "base_pay": 680},
]


def estimate_distance_km(origin_id: str, target_id: str) -> float:
    o = CENTERS[origin_id]
    t = CENTERS[target_id]
    # Grobe Straßendistanz (~1,35x Luftlinie bei 3x skaliertem Weltmaßstab)
    px_dist = math.hypot(t["x"] - o["x"], t["y"] - o["y"]) * 1.35
    return round(max(12.0, px_dist / 120.0), 1)


def generate_jobs(origin_id: str):
    jobs = []
    possible_targets = [cid for cid in CENTERS if cid != origin_id]
    for idx in range(3):
        item = random.choice(CARGO_CATALOG)
        weight = random.randint(item["min_weight"], item["max_weight"])
        target_id = random.choice(possible_targets)
        target_center = CENTERS[target_id]
        distance_km = estimate_distance_km(origin_id, target_id)
        # Großzügiges Zeitlimit (z. B. 120–240 Sek. je nach Strecke)
        time_limit_sec = int(max(95, distance_km * 4.2))
        payout = int(item["base_pay"] + weight * 14 + distance_km * 6)
        jobs.append(
            {
                "id": f"{origin_id}-{idx}-{random.randint(100, 999)}",
                "cargo": item["cargo"],
                "weight": weight,
                "origin_id": origin_id,
                "origin_name": CENTERS[origin_id]["name"],
                "target_id": target_id,
                "target_name": target_center["name"],
                "target_x": target_center["x"],
                "target_y": target_center["y"],
                "distance_km": distance_km,
                "time_limit_sec": time_limit_sec,
                "payout": payout,
            }
        )
    return jobs


player = {
    "money": 300,
    "engine_level": 1,
    "base_max_speed": 7.8,
    "base_accel": 0.16,
    "active_job": None,
    "available_jobs": generate_jobs("paschulke"),
    "current_center": None,
}


def compute_physics():
    level_bonus = 1.0 + (player["engine_level"] - 1) * 0.16
    weight_tons = player["active_job"]["weight"] if player["active_job"] else 0
    weight_penalty = max(0.55, 1.0 - (weight_tons / 85.0))
    return {
        "max_speed": round(player["base_max_speed"] * level_bonus * weight_penalty, 2),
        "accel": round(player["base_accel"] * level_bonus * weight_penalty, 4),
    }


def serialize_state():
    phys = compute_physics()
    return {
        **player,
        **phys,
        "upgrade_cost": player["engine_level"] * 300,
    }


@app.route("/")
def index():
    return render_template("index.html", state=serialize_state())

@app.route("/home")
def home():
    return render_template("home.html")

@app.route("/auth", methods=["GET", "POST"])
def auth_page():
    return render_template("auth.html")

@app.route("/api/enter-center", methods=["POST"])
def enter_center():
    data = request.get_json(silent=True) or {}
    center_id = data.get("center_id")
    if center_id not in CENTERS:
        return jsonify({"error": "Unbekanntes Logistikzentrum"}), 400

    reward = 0
    delivered_job = None
    on_time = True

    if player["active_job"] and player["active_job"]["target_id"] == center_id:
        delivered_job = player["active_job"]
        on_time = bool(data.get("on_time", True))
        reward = delivered_job["payout"] if on_time else int(delivered_job["payout"] * 0.6)
        player["money"] += reward
        player["active_job"] = None

    player["current_center"] = center_id
    player["available_jobs"] = generate_jobs(center_id)

    return jsonify(
        {
            "state": serialize_state(),
            "reward": reward,
            "delivered_job": delivered_job,
            "on_time": on_time,
        }
    )


@app.route("/api/accept-job", methods=["POST"])
def accept_job():
    data = request.get_json(silent=True) or {}
    job_id = data.get("job_id")
    chosen = next((j for j in player["available_jobs"] if j["id"] == job_id), None)
    if not chosen:
        return jsonify({"error": "Auftrag nicht gefunden"}), 404

    player["active_job"] = chosen
    player["current_center"] = None
    return jsonify({"state": serialize_state()})


@app.route("/api/upgrade", methods=["POST"])
def upgrade():
    cost = player["engine_level"] * 300
    if player["money"] < cost:
        return jsonify({"success": False, "message": "Nicht genug Geld für das Motor-Upgrade!"})

    player["money"] -= cost
    player["engine_level"] += 1
    return jsonify({"success": True, "state": serialize_state()})


def run():
    app.run(debug=True, port=5000)