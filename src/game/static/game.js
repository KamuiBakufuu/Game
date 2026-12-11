const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");
const minimapCanvas = document.getElementById("minimapCanvas");
const mmCtx = minimapCanvas.getContext("2d");
const bigMapCanvas = document.getElementById("bigMapCanvas");
const bigCtx = bigMapCanvas.getContext("2d");

const truckImg = new Image();
truckImg.src = "/static/truck.png";
const truckLightsImg = new Image();
truckLightsImg.src = "/static/truck_lights_on.png";

const cabDayImg = new Image();
cabDayImg.src = "/static/LKW_Tag_Vorne.png";

const trailerDayImg = new Image();
trailerDayImg.src = "/static/LKW_Tag_Hinten.png";

const cabNightImg = new Image();
cabNightImg.src = "/static/LKW_Nacht_Vorne.png";

const trailerNightImg = new Image();
trailerNightImg.src = "/static/LKW_Nacht_Hinten.png";

// Deutlich in die Länge gezogene Welt (15600 x 6200) für lange Überlandfahrten
const WORLD = { width: 15600, height: 6200 };

// Garage (HQ) oben links bei Bad Wiesnberghofheim
const HQ_ZONE = { x: 2100, y: 450, w: 540, h: 380 };

// Logistikzentren (rot markiert)
const LOGISTICS_CENTERS = [
    {
        id: "paschulke",
        name: "Logistikzentrum Paschulke",
        x: 780,
        y: 3900,
        w: 760,
        h: 520,
    },
    {
        id: "wozniakowicz",
        name: "Logistikzentrum Wozniakowicz",
        x: 13680,
        y: 5180,
        w: 860,
        h: 540,
    },
];

// Langgezogenes Straßennetz mit großen Abständen zwischen den Orten
const ROAD_PATHS = [
    // Zufahrt HQ -> Bad Wiesnberghofheim
    [[2370, 640], [2370, 1080], [3250, 1080], [3250, 1480], [1250, 1480]],
    // Stadtnetz Bad Wiesnberghofheim (langgezogene Blöcke)
    [[1250, 1480], [1250, 2450], [2750, 2450], [2750, 1480]],
    [[1250, 2450], [1250, 3680], [3050, 3680], [3050, 2450]],
    [[2080, 2450], [2080, 3680]],
    [[1250, 3020], [2080, 3020]],
    // Langgezogene Zufahrt zum Logistikzentrum Paschulke (unten links)
    [[1250, 3680], [1150, 4150]],
    // Weite Überland-Verbindung Richtung B 67
    [[3050, 2980], [4950, 3220], [4650, 2050], [6650, 2280], [6150, 4780]],
    // Lange Süd-Magistrale B 67 nach Bydgoszcz - Bromberg
    [[6150, 4780], [8750, 4780], [9150, 5750], [11350, 5750], [11650, 4920]],
    // Weitläufiges Netz Bydgoszcz - Bromberg
    [[8750, 4780], [9250, 3380], [11250, 3480], [11650, 4920]],
    [[11250, 3480], [14100, 3580], [14250, 4620], [11650, 4920]],
    [[11250, 3480], [11250, 5750]],
    [[12550, 4820], [13150, 4050], [15050, 4150], [15050, 4880]],
    // Lange Zufahrt zum Logistikzentrum Wozniakowicz (unten rechts)
    [[14100, 4620], [14100, 5450]],
];

const MAP_LABELS = [
    { text: "HQ", x: 2370, y: 390, color: "#60a5fa" },
    { text: "Bad Wiesnberghofheim", x: 1350, y: 1120, color: "#e5e7eb" },
    { text: "Logistikzentrum Paschulke", x: 1150, y: 4580, color: "#fca5a5" },
    { text: "B 67", x: 6450, y: 3550, color: "#fde047" },
    { text: "Bydgoszcz – Bromberg", x: 12750, y: 3250, color: "#e5e7eb" },
    { text: "Logistikzentrum Wozniakowicz", x: 14100, y: 5900, color: "#fca5a5" },
];

// Zugmaschine (vorne) + nachgezogener Anhänger (hinten)
const TRAILER_LENGTH = 135;
const HITCH_OFFSET = 32;
const startX = HQ_ZONE.x + HQ_ZONE.w / 2;
const startY = HQ_ZONE.y + HQ_ZONE.h / 2;
const startAngle = Math.PI / 2;

const truck = {
    x: startX,
    y: startY,
    angle: startAngle,
    speed: 0,
    trailerX: startX - Math.cos(startAngle) * (TRAILER_LENGTH + HITCH_OFFSET),
    trailerY: startY - Math.sin(startAngle) * (TRAILER_LENGTH + HITCH_OFFSET),
    trailerAngle: startAngle,
};

let lightsOn = false;
let state = window.INITIAL_STATE;
let isBigMapOpen = false;
let isJobModalOpen = false;
let centerCooldown = 0;
let remainingTimeSec = null;
let lastFrameTime = performance.now();

const treeImg = new Image();
treeImg.src = "/static/tree.png";

// Stadtbereiche (Bad Wiesnberghofheim & Bydgoszcz - Bromberg), in denen keine Landstraßen-Bäume stehen sollen
const CITY_EXCLUSION_ZONES = [
    { x: 650, y: 850, w: 2650, h: 2950 },   // Bad Wiesnberghofheim
    { x: 8600, y: 3100, w: 6700, h: 2950 }, // Bydgoszcz - Bromberg
];

// Indizes in ROAD_PATHS, die Überlandstraßen / B 67 darstellen
const RURAL_PATH_INDICES = [5, 6, 7, 12];

let roadCollisionPath = null;

function isPointInRect(px, py, rect, margin = 0) {
    return (
        px >= rect.x - margin &&
        px <= rect.x + rect.w + margin &&
        py >= rect.y - margin &&
        py <= rect.y + rect.h + margin
    );
}

function updateTrailerPhysics() {
    // Sattelkupplung liegt leicht hinter dem Referenzpunkt der Zugmaschine
    const hitchX = truck.x - Math.cos(truck.angle) * HITCH_OFFSET;
    const hitchY = truck.y - Math.sin(truck.angle) * HITCH_OFFSET;

    // Vektor vom Anhängerzentrum zur Kupplung
    let dx = hitchX - truck.trailerX;
    let dy = hitchY - truck.trailerY;
    const dist = Math.hypot(dx, dy);

    if (dist > 0.0001) {
        // Anhänger richtet sich in Richtung Kupplung aus
        truck.trailerAngle = Math.atan2(dy, dx);

        // Starre Deichsel/Sattelverbindung auf konstanter Länge TRAILER_LENGTH halten
        const ux = dx / dist;
        const uy = dy / dist;
        truck.trailerX = hitchX - ux * TRAILER_LENGTH;
        truck.trailerY = hitchY - uy * TRAILER_LENGTH;
    }
}

function isNearAnyRoad(px, py, minClearance = 190) {
    for (const path of ROAD_PATHS) {
        for (let i = 0; i < path.length - 1; i++) {
            const [x1, y1] = path[i];
            const [x2, y2] = path[i + 1];
            const dx = x2 - x1;
            const dy = y2 - y1;
            const lenSq = dx * dx + dy * dy;
            const t = lenSq === 0 ? 0 : Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
            const projX = x1 + t * dx;
            const projY = y1 + t * dy;
            if (Math.hypot(px - projX, py - projY) < minClearance) {
                return true;
            }
        }
    }
    return false;
}

function generateRoadsideTrees() {
    const trees = [];
    // Deterministischer Pseudo-Zufall, damit Bäume bei jedem Laden gleich stehen
    let seed = 421337;
    const rand = () => {
        seed = (seed * 1664525 + 1013904223) % 4294967296;
        return seed / 4294967296;
    };

    const roadHalfWidth = 115;
    const sideOffset = roadHalfWidth + 95; // Abstand neben der Fahrbahn
    const stepSpacing = 260;

    for (const pathIdx of RURAL_PATH_INDICES) {
        const path = ROAD_PATHS[pathIdx];
        if (!path) continue;

        for (let i = 0; i < path.length - 1; i++) {
            const [x1, y1] = path[i];
            const [x2, y2] = path[i + 1];
            const segLen = Math.hypot(x2 - x1, y2 - y1);
            if (segLen < 200) continue;

            const dirX = (x2 - x1) / segLen;
            const dirY = (y2 - y1) / segLen;
            // Senkrechter Vektor zur Straße (links & rechts)
            const normX = -dirY;
            const normY = dirX;

            for (let dist = 160; dist < segLen - 160; dist += stepSpacing) {
                const baseX = x1 + dirX * dist;
                const baseY = y1 + dirY * dist;

                for (const side of [-1, 1]) {
                    // Nicht an jeder Position auf beiden Seiten, wirkt natürlicher
                    if (rand() < 0.22) continue;

                    const jitterDist = (rand() - 0.5) * 70;
                    const jitterSide = sideOffset + rand() * 85;
                    const tx = baseX + dirX * jitterDist + normX * side * jitterSide;
                    const ty = baseY + dirY * jitterDist + normY * side * jitterSide;

                    const insideCity = CITY_EXCLUSION_ZONES.some((z) => isPointInRect(tx, ty, z, 80));
                    const insideHq = isPointInRect(tx, ty, HQ_ZONE, 140);
                    const insideCenter = LOGISTICS_CENTERS.some((c) => isPointInRect(tx, ty, c, 160));

                    if (insideCity || insideHq || insideCenter) continue;
                    if (isNearAnyRoad(tx, ty, roadHalfWidth + 65)) continue;

                    trees.push({
                        x: tx,
                        y: ty,
                        size: 95 + Math.round(rand() * 45),
                    });
                }
            }
        }
    }
    return trees;
}

const ROADSIDE_TREES = generateRoadsideTrees();

function drawRoadsideTrees(targetCtx, treeSizeScale = 1) {
    if (!treeImg.complete || treeImg.naturalWidth === 0) return;

    for (const t of ROADSIDE_TREES) {
        const w = t.size * treeSizeScale;
        const h = (treeImg.naturalHeight / treeImg.naturalWidth) * w;
        targetCtx.drawImage(treeImg, t.x - w / 2, t.y - h / 2, w, h);
    }
}

// Hilfsfunktion: zeichnet eine Polylinie mit realistisch abgerundeten Kurven (arcTo)
function traceRoundedPath(targetCtx, points, cornerRadius = 320) {
    if (!points || points.length === 0) return;
    targetCtx.beginPath();
    targetCtx.moveTo(points[0][0], points[0][1]);

    if (points.length === 2) {
        targetCtx.lineTo(points[1][0], points[1][1]);
        return;
    }

    for (let i = 1; i < points.length - 1; i++) {
        const prev = points[i - 1];
        const curr = points[i];
        const next = points[i + 1];

        // Radius auf maximal 45 % der kürzeren angrenzenden Geraden begrenzen,
        // damit sich Bögen bei kürzeren Abschnitten nicht überschlagen
        const len1 = Math.hypot(curr[0] - prev[0], curr[1] - prev[1]);
        const len2 = Math.hypot(next[0] - curr[0], next[1] - curr[1]);
        const safeRadius = Math.min(cornerRadius, len1 * 0.45, len2 * 0.45);

        targetCtx.arcTo(curr[0], curr[1], next[0], next[1], safeRadius);
    }

    const last = points[points.length - 1];
    targetCtx.lineTo(last[0], last[1]);
}

function drawRoadNetwork(targetCtx, roadWidth = 230, showLabels = true) {
    targetCtx.lineCap = "round";
    targetCtx.lineJoin = "round";
    const curveRadius = 340;

    // 1. Äußerer Straßenrand / Bankett
    targetCtx.strokeStyle = "#18181b";
    targetCtx.lineWidth = roadWidth + 24;
    for (const path of ROAD_PATHS) {
        traceRoundedPath(targetCtx, path, curveRadius);
        targetCtx.stroke();
    }

    // 2. Asphaltdecke
    targetCtx.strokeStyle = "#3f3f46";
    targetCtx.lineWidth = roadWidth;
    for (const path of ROAD_PATHS) {
        traceRoundedPath(targetCtx, path, curveRadius);
        targetCtx.stroke();
    }

    // 3. Gestrichelte Mittellinie (folgt exakt denselben Kurvenradien)
    targetCtx.save();
    targetCtx.setLineDash([44, 44]);
    targetCtx.strokeStyle = "#e5e7eb";
    targetCtx.lineWidth = 6;
    for (const path of ROAD_PATHS) {
        traceRoundedPath(targetCtx, path, curveRadius);
        targetCtx.stroke();
    }
    targetCtx.restore();

    // Garage (HQ) blau
    targetCtx.fillStyle = "rgba(59, 130, 246, 0.35)";
    targetCtx.strokeStyle = "#3b82f6";
    targetCtx.lineWidth = 12;
    targetCtx.fillRect(HQ_ZONE.x, HQ_ZONE.y, HQ_ZONE.w, HQ_ZONE.h);
    targetCtx.strokeRect(HQ_ZONE.x, HQ_ZONE.y, HQ_ZONE.w, HQ_ZONE.h);

    // Logistikzentren rot (aktives Ziel gelb hervorgehoben)
    for (const c of LOGISTICS_CENTERS) {
        const isTarget = state.active_job && state.active_job.target_id === c.id;
        targetCtx.fillStyle = isTarget ? "rgba(250, 204, 21, 0.28)" : "rgba(239, 68, 68, 0.35)";
        targetCtx.strokeStyle = isTarget ? "#facc15" : "#ef4444";
        targetCtx.lineWidth = 12;
        targetCtx.fillRect(c.x, c.y, c.w, c.h);
        targetCtx.strokeRect(c.x, c.y, c.w, c.h);
    }

    if (showLabels) {
        targetCtx.font = "bold 42px system-ui, sans-serif";
        targetCtx.textAlign = "center";
        for (const lbl of MAP_LABELS) {
            targetCtx.fillStyle = "rgba(15, 23, 42, 0.78)";
            targetCtx.fillRect(lbl.x - 290, lbl.y - 40, 580, 56);
            targetCtx.fillStyle = lbl.color;
            targetCtx.fillText(lbl.text, lbl.x, lbl.y + 4);
        }
    }
}

function resizeCanvas() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
}
window.addEventListener("resize", resizeCanvas);
resizeCanvas();

const keys = {};
window.addEventListener("keydown", (e) => {
    const k = e.key.toLowerCase();
    keys[k] = true;

    if (k === "m") toggleBigMap();
    if (k === "f") toggleFullscreen();
    if (k === "l") toggleLights();
    if (e.key === "Escape") {
        if (isBigMapOpen) toggleBigMap(false);
        if (isJobModalOpen) closeJobModal();
    }
});
window.addEventListener("keyup", (e) => {
    keys[e.key.toLowerCase()] = false;
});

function toggleFullscreen() {
    if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
        document.exitFullscreen?.().catch(() => {});
    }
}

document.getElementById("fullscreen-btn").addEventListener("click", toggleFullscreen);
document.getElementById("toggle-map-btn").addEventListener("click", () => toggleBigMap());
document.getElementById("close-bigmap-btn").addEventListener("click", () => toggleBigMap(false));
document.getElementById("close-modal-btn").addEventListener("click", closeJobModal);

document.getElementById("toggle-lights-btn")?.addEventListener("click", toggleLights);

document.getElementById("upgrade-btn").addEventListener("click", async () => {
    try {
        const res = await fetch("/api/upgrade", { method: "POST" });
        const data = await res.json();
        if (data.success) {
            state = data.state;
            updateStaticHUD();
            showToast(`Motor auf Level ${state.engine_level} verbessert!`, "success");
        } else {
            showToast(data.message || "Nicht genug Geld!", "warn");
        }
    } catch (err) {
        console.error("Upgrade-Fehler:", err);
        showToast("Upgrade fehlgeschlagen!", "warn");
    }
});

function toggleBigMap(forceState) {
    isBigMapOpen = typeof forceState === "boolean" ? forceState : !isBigMapOpen;
    document.getElementById("bigmap-overlay").classList.toggle("open", isBigMapOpen);
    if (isBigMapOpen) {
        drawFullMap(bigCtx, bigMapCanvas.width, bigMapCanvas.height, true);
    }
}

function closeJobModal() {
    isJobModalOpen = false;
    centerCooldown = 120;
    document.getElementById("job-modal").classList.remove("open");
}

function formatSeconds(sec) {
    if (sec === null || sec === undefined) return "–";
    const s = Math.max(0, Math.ceil(sec));
    const mins = Math.floor(s / 60);
    const rem = s % 60;
    return `${mins}:${String(rem).padStart(2, "0")}`;
}

function openJobModal(center, deliveredJob, reward, onTime) {
    isJobModalOpen = true;
    truck.speed = 0;
    document.getElementById("center-title").textContent = center.name;

    const banner = document.getElementById("delivery-banner");
    if (deliveredJob && reward > 0) {
        banner.textContent = onTime
            ? `✅ Pünktlich geliefert: „${deliveredJob.cargo}“ (+${reward} €)`
            : `⚠️ Verspätet geliefert: „${deliveredJob.cargo}“ (+${reward} € Teilvergütung)`;
    } else {
        banner.textContent = "";
    }

    const list = document.getElementById("jobs-list");
    list.innerHTML = "";

    state.available_jobs.forEach((job) => {
        const card = document.createElement("div");
        card.className = "job-card";
        card.innerHTML = `
            <div>
                <div class="job-title">${job.cargo}</div>
                <div class="job-meta">
                    Gewicht: <strong>${job.weight} t</strong><br>
                    Strecke: <strong>${job.distance_km} km</strong><br>
                    Zeitlimit: <strong>${formatSeconds(job.time_limit_sec)}</strong><br>
                    Ziel: <strong>${job.target_name}</strong><br>
                    Vergütung: <strong>${job.payout} €</strong>
                </div>
            </div>
            <button data-job-id="${job.id}">Auftrag annehmen</button>
        `;
        card.querySelector("button").addEventListener("click", async () => {
            const res = await fetch("/api/accept-job", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ job_id: job.id }),
            });
            const data = await res.json();
            if (data.state) {
                state = data.state;
                remainingTimeSec = state.active_job ? state.active_job.time_limit_sec : null;
                updateStaticHUD();
                closeJobModal();
            }
        });
        list.appendChild(card);
    });

    document.getElementById("job-modal").classList.add("open");
}

function updateStaticHUD() {
    document.getElementById("hud-money").textContent = `${state.money} €`;
    document.getElementById("hud-level").textContent = state.engine_level;
    document.getElementById("hud-upgrade-cost").textContent = state.upgrade_cost;

    const job = state.active_job;
    if (job) {
        document.getElementById("job-cargo").textContent = `Ladung: ${job.cargo}`;
        document.getElementById("job-weight").textContent = `${job.weight} t`;
        document.getElementById("job-distance").textContent = `${job.distance_km} km`;
        document.getElementById("job-target").textContent = job.target_name;
        document.getElementById("job-total-time").textContent = formatSeconds(job.time_limit_sec);
    } else {
        document.getElementById("job-cargo").textContent = "Ladeinfo: Kein aktiver Auftrag";
        document.getElementById("job-weight").textContent = "–";
        document.getElementById("job-distance").textContent = "–";
        document.getElementById("job-target").textContent = "Logistikzentrum anfahren";
        document.getElementById("job-total-time").textContent = "–";
    }
}

function updateLiveTelemetry(dtSec) {
    // Umrechnung der Canvas-Geschwindigkeit in einen realistischen km/h-Wert
    const kmh = Math.round(Math.abs(truck.speed) * 11.5);
    document.getElementById("hud-kmh").textContent = `${kmh} km/h`;

    const job = state.active_job;
    if (job) {
        if (remainingTimeSec !== null && !isJobModalOpen && !isBigMapOpen) {
            remainingTimeSec = Math.max(0, remainingTimeSec - dtSec);
        }
        const pxToTarget = Math.hypot(job.target_x - truck.x, job.target_y - truck.y);
        const remKm = Math.max(0, (pxToTarget / 120.0) * 1.15).toFixed(1);
        document.getElementById("hud-rem-dist").textContent = `${remKm} km`;
        document.getElementById("hud-rem-time").textContent = formatSeconds(remainingTimeSec);
    } else {
        document.getElementById("hud-rem-dist").textContent = "–";
        document.getElementById("hud-rem-time").textContent = "–";
    }
}

async function checkLogisticsCenters() {
    if (centerCooldown > 0 || isJobModalOpen) return;

    for (const c of LOGISTICS_CENTERS) {
        const insideX = truck.x >= c.x && truck.x <= c.x + c.w;
        const insideY = truck.y >= c.y && truck.y <= c.y + c.h;
        if (insideX && insideY) {
            centerCooldown = 100;
            const onTime = remainingTimeSec === null ? true : remainingTimeSec > 0;
            const res = await fetch("/api/enter-center", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ center_id: c.id, on_time: onTime }),
            });
            const data = await res.json();
            if (data.state) {
                state = data.state;
                remainingTimeSec = null;
                updateStaticHUD();
                openJobModal(c, data.delivered_job, data.reward, data.on_time);
            }
            break;
        }
    }
}

function update(dtSec) {
    if (centerCooldown > 0) centerCooldown--;
    if (!isBigMapOpen && !isJobModalOpen) {
        const maxSpd = state.max_speed || 7.8;
        const accel = state.accel || 0.16;

        if (keys["w"] || keys["arrowup"]) {
            truck.speed = Math.min(truck.speed + accel, maxSpd);
        } else if (keys["s"] || keys["arrowdown"]) {
            truck.speed = Math.max(truck.speed - accel, -maxSpd * 0.45);
        } else {
            truck.speed *= 0.96;
            if (Math.abs(truck.speed) < 0.02) truck.speed = 0;
        }

        if (Math.abs(truck.speed) > 0.15) {
            const dir = truck.speed >= 0 ? 1 : -1;
            const turnRate = 0.028;
            if (keys["a"] || keys["arrowleft"]) truck.angle -= turnRate * dir;
            if (keys["d"] || keys["arrowright"]) truck.angle += turnRate * dir;
        }

        const nextX = Math.max(80, Math.min(WORLD.width - 80, truck.x + Math.cos(truck.angle) * truck.speed));
        const nextY = Math.max(80, Math.min(WORLD.height - 80, truck.y + Math.sin(truck.angle) * truck.speed));

        if (isCabOnRoad(nextX, nextY, truck.angle)) {
            truck.x = nextX;
            truck.y = nextY;
        } else if (isCabOnRoad(nextX, truck.y, truck.angle)) {
            // Sanft entlang der X-Achse weitergleiten
            truck.x = nextX;
            truck.speed *= 0.85;
        } else if (isCabOnRoad(truck.x, nextY, truck.angle)) {
            // Sanft entlang der Y-Achse weitergleiten
            truck.y = nextY;
            truck.speed *= 0.85;
        } else {
            // Grünfläche blockiert die Zugmaschine -> abbremsen
            truck.speed = 0;
        }

        checkLogisticsCenters();
        updateTrailerPhysics();
    }
    updateLiveTelemetry(dtSec);
}

// Truck sitzt unten im Bild und zeigt fest nach oben (Fahrerhaus vorn); die Welt dreht & scrollt um ihn herum
// Truck sitzt deutlich größer am unteren Bildschirmrand (Fahrerhaus oben, Ladefläche unten)
function drawFirstPersonTopDownView() {
    ctx.fillStyle = lightsOn ? "#1b281a" : "#2b3d28";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const screenPivotX = canvas.width * 0.5;
    const screenPivotY = canvas.height * 0.60;
    const worldForwardAngle = truck.angle + Math.PI / 2;

    // 1. Welt um die Zugmaschine drehen und verschieben
    ctx.save();
    ctx.translate(screenPivotX, screenPivotY);
    ctx.rotate(-worldForwardAngle);
    ctx.translate(-truck.x, -truck.y);
    drawRoadNetwork(ctx, 220, true);
    drawRoadsideTrees(ctx);
    drawCityLanterns(ctx);
    ctx.restore();

    const useNight = Boolean(lightsOn);
    const cabImg = useNight
        ? (cabNightImg.complete && cabNightImg.naturalWidth > 0 ? cabNightImg : cabDayImg)
        : (cabDayImg.complete && cabDayImg.naturalWidth > 0 ? cabDayImg : cabNightImg);
    const trailerImg = useNight
        ? (trailerNightImg.complete && trailerNightImg.naturalWidth > 0 ? trailerNightImg : trailerDayImg)
        : (trailerDayImg.complete && trailerDayImg.naturalWidth > 0 ? trailerDayImg : trailerNightImg);

    const drawW = Math.max(150, Math.min(240, canvas.width * 0.14));
    const refCabRatio = (cabDayImg.complete && cabDayImg.naturalWidth > 0)
        ? cabDayImg.naturalHeight / cabDayImg.naturalWidth
        : 1;
    const baseCabH = refCabRatio * drawW;

    // 2. Anhänger relativ zur Zugmaschine berechnen und zeichnen (liegt hinter der Zugmaschine)
    const relTrailerX = truck.trailerX - truck.x;
    const relTrailerY = truck.trailerY - truck.y;

    // Welt-Differenz in das rotierte Bildschirm-Koordinatensystem umrechnen
    const cosRot = Math.cos(-worldForwardAngle);
    const sinRot = Math.sin(-worldForwardAngle);
    const screenTrailerX = screenPivotX + (relTrailerX * cosRot - relTrailerY * sinRot);
    const screenTrailerY = screenPivotY + (relTrailerX * sinRot + relTrailerY * cosRot);
    const relTrailerAngle = truck.trailerAngle - truck.angle;

    ctx.save();
    ctx.translate(screenTrailerX, screenTrailerY);
    ctx.rotate(relTrailerAngle);
    if (trailerImg.complete && trailerImg.naturalWidth > 0) {
        const trailerH = (trailerImg.naturalHeight / trailerImg.naturalWidth) * drawW;
        // Hinter der Zugmaschine nach unten (+Y) versetzen
        ctx.drawImage(trailerImg, -drawW / 2, baseCabH * 0.22, drawW, trailerH);
    } else {
        ctx.fillStyle = "#d1d5db";
        ctx.fillRect(-drawW * 0.32, baseCabH * 0.25, drawW * 0.64, drawW * 1.45);
    }
    ctx.restore();

    // 3. Zugmaschine (Fahrerhaus) vorne am Drehpunkt zeichnen
    ctx.save();
    ctx.translate(screenPivotX, screenPivotY);
    if (cabImg.complete && cabImg.naturalWidth > 0) {
        const activeCabH = (cabImg.naturalHeight / cabImg.naturalWidth) * drawW;
        const lightConeExtra = useNight ? Math.max(0, activeCabH - baseCabH) : 0;
        const snoutOffset = baseCabH * 0.14;
        const drawTopY = -snoutOffset - lightConeExtra;
        ctx.drawImage(cabImg, -drawW / 2, drawTopY, drawW, activeCabH);
    } else {
        ctx.fillStyle = "#ef4444";
        ctx.fillRect(-drawW * 0.32, -20, drawW * 0.64, baseCabH * 0.55);
    }
    ctx.restore();
}

function drawMinimap() {
    const w = minimapCanvas.width;
    const h = minimapCanvas.height;
    mmCtx.fillStyle = "#233420";
    mmCtx.fillRect(0, 0, w, h);

    const scale = Math.min(w / WORLD.width, h / WORLD.height);
    const offsetX = (w - WORLD.width * scale) / 2;
    const offsetY = (h - WORLD.height * scale) / 2;

    mmCtx.save();
    mmCtx.translate(offsetX, offsetY);
    mmCtx.scale(scale, scale);
    drawRoadNetwork(mmCtx, 220, false);

    mmCtx.fillStyle = "#38bdf8";
    mmCtx.beginPath();
    mmCtx.arc(truck.x, truck.y, 130, 0, Math.PI * 2);
    mmCtx.fill();
    mmCtx.restore();
}

function drawFullMap(targetCtx, w, h, withTruckMarker) {
    targetCtx.fillStyle = "#263824";
    targetCtx.fillRect(0, 0, w, h);

    const scale = Math.min(w / WORLD.width, h / WORLD.height);
    const offsetX = (w - WORLD.width * scale) / 2;
    const offsetY = (h - WORLD.height * scale) / 2;

    targetCtx.save();
    targetCtx.translate(offsetX, offsetY);
    targetCtx.scale(scale, scale);
    drawRoadNetwork(targetCtx, 200, true);

    if (withTruckMarker) {
        targetCtx.fillStyle = "#38bdf8";
        targetCtx.strokeStyle = "#ffffff";
        targetCtx.lineWidth = 10;
        targetCtx.beginPath();
        targetCtx.arc(truck.x, truck.y, 85, 0, Math.PI * 2);
        targetCtx.fill();
        targetCtx.stroke();
    }
    targetCtx.restore();
}

function loop(now) {
    const dtSec = Math.min(0.1, (now - lastFrameTime) / 1000);
    lastFrameTime = now;

    update(dtSec);
    drawFirstPersonTopDownView();
    drawMinimap();
    requestAnimationFrame(loop);
}

updateStaticHUD();
requestAnimationFrame(loop);

function showToast(message, type = "info", durationMs = 3000) {
    const container = document.getElementById("toast-container");
    if (!container) return;

    const toast = document.createElement("div");
    toast.className = `toast ${type}`;
    toast.textContent = message;
    container.appendChild(toast);

    setTimeout(() => {
        toast.classList.add("hide");
        setTimeout(() => toast.remove(), 260);
    }, durationMs);
}

function toggleLights() {
    lightsOn = !lightsOn;
    const labelEl = document.getElementById("hud-lights");
    if (labelEl) labelEl.textContent = lightsOn ? "An" : "Aus";
    showToast(lightsOn ? "Nachtlicht eingeschaltet" : "Tagfahrlicht aktiv", "info", 1800);
}

function buildRoadCollisionPath() {
    const path2d = new Path2D();
    const curveRadius = 340;

    for (const points of ROAD_PATHS) {
        if (!points || points.length === 0) continue;
        path2d.moveTo(points[0][0], points[0][1]);

        if (points.length === 2) {
            path2d.lineTo(points[1][0], points[1][1]);
            continue;
        }

        for (let i = 1; i < points.length - 1; i++) {
            const prev = points[i - 1];
            const curr = points[i];
            const next = points[i + 1];
            const len1 = Math.hypot(curr[0] - prev[0], curr[1] - prev[1]);
            const len2 = Math.hypot(next[0] - curr[0], next[1] - curr[1]);
            const safeRadius = Math.min(curveRadius, len1 * 0.45, len2 * 0.45);
            path2d.arcTo(curr[0], curr[1], next[0], next[1], safeRadius);
        }

        const last = points[points.length - 1];
        path2d.lineTo(last[0], last[1]);
    }
    return path2d;
}

// Prüft, ob ein einzelner Weltpunkt auf Asphalt, im HQ oder in einem Logistikzentrum liegt
function isPointOnDrivableSurface(px, py) {
    if (!roadCollisionPath) {
        roadCollisionPath = buildRoadCollisionPath();
    }

    // 1. Im blauen HQ oder einem roten Logistikzentrum?
    if (isPointInRect(px, py, HQ_ZONE, 20)) return true;
    for (const c of LOGISTICS_CENTERS) {
        if (isPointInRect(px, py, c, 20)) return true;
    }

    // 2. Auf der Straße (Straßenbreite 220 + kleiner Randpuffer für die Vorderräder)
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = 235;
    const onRoad = ctx.isPointInStroke(roadCollisionPath, px, py);
    ctx.restore();

    return onRoad;
}

// Prüft NUR den vorderen Teil des LKWs (Zugmaschine / Fahrerhaus) – der Anhänger dahinter darf auf die Grünfläche
function isCabOnRoad(cabX, cabY, angle) {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    // Seitlicher Vektor (links/rechts der Zugmaschine)
    const sideX = -sin;
    const sideY = cos;

    // 3 Prüfpunkte nur im Bereich der Zugmaschine (Schnauze + linke/rechte Vorderachse)
    const checkPoints = [
        { x: cabX + cos * 22, y: cabY + sin * 22 },                             // Schnauze vorn
        { x: cabX - cos * 15 + sideX * 32, y: cabY - sin * 15 + sideY * 32 },   // Vorderrad rechts
        { x: cabX - cos * 15 - sideX * 32, y: cabY - sin * 15 - sideY * 32 },   // Vorderrad links
    ];

    return checkPoints.every((pt) => isPointOnDrivableSurface(pt.x, pt.y));
}

const lanternImg = new Image();
lanternImg.src = "/static/lantern.png";

// Straßenabschnitte in der Stadt (Bad Wiesnberghofheim & Bydgoszcz - Bromberg)
const CITY_PATH_INDICES = [0, 1, 2, 3, 4, 8, 9, 10, 11];

function generateCityLanterns() {
    const lanterns = [];
    const roadHalfWidth = 115;
    const curbOffset = roadHalfWidth + 42; // Direkt am Straßenrand / Gehweg
    const stepSpacing = 380;

    for (const pathIdx of CITY_PATH_INDICES) {
        const path = ROAD_PATHS[pathIdx];
        if (!path) continue;

        for (let i = 0; i < path.length - 1; i++) {
            const [x1, y1] = path[i];
            const [x2, y2] = path[i + 1];
            const segLen = Math.hypot(x2 - x1, y2 - y1);
            if (segLen < 240) continue;

            const dirX = (x2 - x1) / segLen;
            const dirY = (y2 - y1) / segLen;
            const normX = -dirY;
            const normY = dirX;
            const segAngle = Math.atan2(dirY, dirX);

            for (let dist = 200; dist < segLen - 180; dist += stepSpacing) {
                const baseX = x1 + dirX * dist;
                const baseY = y1 + dirY * dist;

                for (const side of [-1, 1]) {
                    const lx = baseX + normX * side * curbOffset;
                    const ly = baseY + normY * side * curbOffset;

                    const insideHq = isPointInRect(lx, ly, HQ_ZONE, 60);
                    const insideCenter = LOGISTICS_CENTERS.some((c) => isPointInRect(lx, ly, c, 80));
                    if (insideHq || insideCenter) continue;

                    // Etwas größeren Abstand zur Fahrbahnmitte wahren, damit der Mast nicht auf dem Asphalt steht
                    if (isNearAnyRoad(lx, ly, roadHalfWidth + 24)) continue;

                    // Im Sprite zeigt der Lichtkopf nach links (-X) und der Sockel nach rechts (+X):
                    // Für side = -1 (linke Straßenseite) soll der Lichtkopf nach rechts (+norm) zur Straße zeigen (+Math.PI)
                    // Für side = +1 (rechte Straßenseite) soll der Lichtkopf nach links (-norm) zur Straße zeigen (0)
                    const facingAngle = segAngle + (side === -1 ? Math.PI : 0);

                    lanterns.push({
                        x: lx,
                        y: ly,
                        angle: facingAngle,
                        size: 92,
                    });
                }
            }
        }
    }
    return lanterns;
}

const CITY_LANTERNS = generateCityLanterns();

function drawCityLanterns(targetCtx, lanternSizeScale = 1) {
    if (!lanternImg.complete || lanternImg.naturalWidth === 0) return;

    for (const l of CITY_LANTERNS) {
        const w = l.size * lanternSizeScale;
        const h = (lanternImg.naturalHeight / lanternImg.naturalWidth) * w;

        targetCtx.save();
        targetCtx.translate(l.x, l.y);
        targetCtx.rotate(l.angle);
        targetCtx.drawImage(lanternImg, -w / 2, -h / 2, w, h);
        targetCtx.restore();
    }
}