// Firebase-Module per CDN importieren
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import { 
    getAuth, 
    createUserWithEmailAndPassword, 
    signInWithEmailAndPassword, 
    signOut, 
    onAuthStateChanged 
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";

// Für Firestore Datenbank
import { 
    getFirestore, 
    doc, 
    getDoc,
    setDoc, 
    updateDoc, 
    addDoc,
    collection,
    query,
    where,
    increment, 
    onSnapshot,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

// Firebase-Konfiguration
const firebaseConfig = {
    apiKey: "AIzaSyBr58JEf83wtJCTwAz1JgFPTa-T7aevHNU",
    authDomain: "eroberer-3000.firebaseapp.com",
    projectId: "eroberer-3000",
    storageBucket: "eroberer-3000.firebasestorage.app",
    messagingSenderId: "941189273111",
    appId: "1:941189273111:web:ed3209a8c3b1df4ba02e52",
    measurementId: "G-29KR79VK6Z"
};

// Firebase, Firestore & Auth initialisieren und exportieren
export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

// DOM-Elemente abgreifen
const emailInput = document.getElementById("email");
const passwordInput = document.getElementById("password");
const loginBtn = document.getElementById("login-btn");
const registerBtn = document.getElementById("register-btn");
const logoutBtn = document.getElementById("logout-btn");
const userStatus = document.getElementById("user-status");

const userEmailSpan = document.getElementById("user-email");
const userPointsSpan = document.getElementById("user-points");
const navLoginBtn = document.getElementById("nav-login-btn");
const navLogoutBtn = document.getElementById("nav-logout-btn");

let unsubscribePoints = null;
let unsubscribeIncomingChallenges = null;
let unsubscribeOutgoingChallenges = null;

let incomingChallengesCache = [];
let outgoingChallengesCache = [];
let currentUserProfileCache = null;

// =========================================================================
// BENACHRICHTIGUNGS-UI IN DER KOPFLEISTE INJECTEN
// =========================================================================
function injectNotificationStyles() {
    if (document.getElementById("e9000-notif-styles")) return;
    const style = document.createElement("style");
    style.id = "e9000-notif-styles";
    style.textContent = `
        .e9000-notif-wrap {
            position: relative;
            display: inline-flex;
            align-items: center;
            margin: 0 8px;
            z-index: 2500;
        }
        .e9000-notif-btn {
            position: relative;
            background-color: #471396;
            color: #FFCC00;
            border: 1.5px solid #FFCC00;
            border-radius: 999px;
            padding: 5px 12px;
            font-size: 0.88rem;
            font-weight: bold;
            cursor: pointer;
            display: inline-flex;
            align-items: center;
            gap: 6px;
        }
        .e9000-notif-btn:hover {
            background-color: #5b1bb8;
        }
        .e9000-notif-badge {
            background-color: #ef4444;
            color: #ffffff;
            border-radius: 999px;
            padding: 1px 6px;
            font-size: 0.75rem;
            font-weight: bold;
        }
        .e9000-notif-dropdown {
            position: absolute;
            top: calc(100% + 8px);
            right: 0;
            width: 330px;
            max-width: 90vw;
            background-color: #090040;
            border: 2px solid #FFCC00;
            border-radius: 12pt;
            padding: 12px;
            box-shadow: 0 10px 28px rgba(0, 0, 0, 0.85);
            color: whitesmoke;
            text-align: left;
            z-index: 2600;
        }
        .e9000-notif-dropdown.hidden {
            display: none !important;
        }
        .e9000-notif-title {
            font-size: 0.92rem;
            font-weight: bold;
            color: #FFCC00;
            margin: 0 0 8px;
            border-bottom: 1px solid #471396;
            padding-bottom: 6px;
        }
        .e9000-notif-item {
            background-color: #030017;
            border: 1px solid #471396;
            border-radius: 9pt;
            padding: 9px 10px;
            margin-bottom: 8px;
            font-size: 0.84rem;
        }
        .e9000-notif-actions {
            display: flex;
            gap: 6px;
            margin-top: 7px;
        }
        .e9000-btn-accept {
            background-color: #10B981;
            color: #030017;
            border: none;
            border-radius: 7pt;
            padding: 5px 10px;
            font-weight: bold;
            cursor: pointer;
            font-size: 0.8rem;
        }
        .e9000-btn-decline {
            background-color: #7f1d1d;
            color: #fecaca;
            border: none;
            border-radius: 7pt;
            padding: 5px 10px;
            cursor: pointer;
            font-size: 0.8rem;
        }
    `;
    document.head.appendChild(style);
}

function ensureNotificationBell() {
    injectNotificationStyles();
    let wrap = document.getElementById("e9000-notif-wrap");
    if (wrap) return wrap;

    wrap = document.createElement("div");
    wrap.id = "e9000-notif-wrap";
    wrap.className = "e9000-notif-wrap";
    wrap.style.display = "none";
    wrap.innerHTML = `
        <button type="button" id="e9000-notif-btn" class="e9000-notif-btn" title="Herausforderungen & Benachrichtigungen">
            <span>🔔</span>
            <span id="e9000-notif-badge" class="e9000-notif-badge" style="display:none;">0</span>
        </button>
        <div id="e9000-notif-dropdown" class="e9000-notif-dropdown hidden">
            <div class="e9000-notif-title">Benachrichtigungen & Duelle</div>
            <div id="e9000-notif-list"></div>
        </div>
    `;

    const anchor = userPointsSpan || navLogoutBtn || document.querySelector(".top-bar") || document.querySelector("header");
    if (anchor && anchor.parentElement && (anchor === userPointsSpan || anchor === navLogoutBtn)) {
        anchor.parentElement.insertBefore(wrap, anchor.nextSibling);
    } else if (anchor) {
        anchor.appendChild(wrap);
    } else {
        wrap.style.position = "fixed";
        wrap.style.top = "12px";
        wrap.style.right = "16px";
        document.body.appendChild(wrap);
    }

    const btn = document.getElementById("e9000-notif-btn");
    const dropdown = document.getElementById("e9000-notif-dropdown");

    btn.addEventListener("click", (e) => {
        e.stopPropagation();
        dropdown.classList.toggle("hidden");
    });

    document.addEventListener("click", (e) => {
        if (!wrap.contains(e.target)) {
            dropdown.classList.add("hidden");
        }
    });

    return wrap;
}

function getTrainingUrl(subjectId, challengeId) {
    const existingLink = document.querySelector('a[href*="training"]')?.getAttribute("href");
    const base = existingLink || (window.location.pathname.endsWith(".html") ? "training.html" : "/training");
    const sep = base.includes("?") ? "&" : "?";
    return `${base}${sep}subject=${encodeURIComponent(subjectId)}&challenge=${encodeURIComponent(challengeId)}`;
}

function renderNotificationDropdown() {
    const wrap = ensureNotificationBell();
    const badge = document.getElementById("e9000-notif-badge");
    const list = document.getElementById("e9000-notif-list");
    if (!badge || !list) return;

    const pendingIncoming = incomingChallengesCache.filter((c) => c.status === "pending");
    const pendingOutgoing = outgoingChallengesCache.filter((c) => c.status === "pending");
    const acceptedOutgoing = outgoingChallengesCache.filter((c) => c.status === "accepted");

    const alertCount = pendingIncoming.length + acceptedOutgoing.length;
    if (alertCount > 0) {
        badge.style.display = "inline-block";
        badge.textContent = String(alertCount);
    } else {
        badge.style.display = "none";
    }

    if (pendingIncoming.length === 0 && pendingOutgoing.length === 0 && acceptedOutgoing.length === 0) {
        list.innerHTML = `<div style="color:#94a3b8; font-size:0.84rem; padding:4px 0;">Keine offenen Herausforderungen.</div>`;
        return;
    }

    let html = "";

    pendingIncoming.forEach((ch) => {
        html += `
            <div class="e9000-notif-item">
                <div><strong>⚔️ ${ch.fromUsername || "Spieler"}</strong> fordert dich in <strong>${(ch.subjectName || ch.subjectId || "").toUpperCase()}</strong> heraus!</div>
                <div class="e9000-notif-actions">
                    <button type="button" class="e9000-btn-accept" data-ch-accept="${ch.id}" data-ch-subj="${ch.subjectId}">Annehmen</button>
                    <button type="button" class="e9000-btn-decline" data-ch-decline="${ch.id}">Ablehnen</button>
                </div>
            </div>
        `;
    });

    acceptedOutgoing.forEach((ch) => {
        html += `
            <div class="e9000-notif-item" style="border-color:#10B981;">
                <div><strong>✅ ${ch.toUsername || "Gegner"}</strong> hat deine Herausforderung in <strong>${(ch.subjectName || ch.subjectId || "").toUpperCase()}</strong> angenommen!</div>
                <div class="e9000-notif-actions">
                    <button type="button" class="e9000-btn-accept" data-ch-play="${ch.id}" data-ch-subj="${ch.subjectId}">Duell starten</button>
                </div>
            </div>
        `;
    });

    pendingOutgoing.forEach((ch) => {
        html += `
            <div class="e9000-notif-item" style="opacity:0.85;">
                <div>⏳ Offene Anfrage an <strong>${ch.toUsername || "Spieler"}</strong> (${(ch.subjectName || ch.subjectId || "").toUpperCase()})</div>
                <div style="color:#94a3b8; font-size:0.78rem; margin-top:2px;">Wartet auf Antwort...</div>
            </div>
        `;
    });

    list.innerHTML = html;

    list.querySelectorAll("[data-ch-accept]").forEach((btn) => {
        btn.addEventListener("click", async () => {
            const id = btn.dataset.chAccept;
            const subj = btn.dataset.chSubj;
            await respondToChallenge(id, "accepted");
            window.location.href = getTrainingUrl(subj, id);
        });
    });

    list.querySelectorAll("[data-ch-decline]").forEach((btn) => {
        btn.addEventListener("click", async () => {
            const id = btn.dataset.chDecline;
            await respondToChallenge(id, "declined");
        });
    });

    list.querySelectorAll("[data-ch-play]").forEach((btn) => {
        btn.addEventListener("click", async () => {
            const id = btn.dataset.chPlay;
            const subj = btn.dataset.chSubj;
            await updateDoc(doc(db, "challenges", id), { status: "started" });
            window.location.href = getTrainingUrl(subj, id);
        });
    });

    wrap.style.display = "inline-flex";
}

// =========================================================================
// HERAUSFORDERUNGEN SENDEN & BEANTWORTEN (EXPORTIERT FÜR MAP.JS)
// =========================================================================
export async function sendChallenge(opponentUserId, opponentUsername, subjectId) {
    const user = auth.currentUser;
    if (!user) {
        return { ok: false, message: "Bitte melde dich an, um Spieler herauszufordern." };
    }
    if (user.uid === opponentUserId) {
        return { ok: false, message: "Du kannst dein eigenes Gebiet nicht herausfordern!" };
    }

    // 1. Prüfen, ob bereits eine offene Anfrage von diesem Spieler an den Gegner existiert
    const existingOpen = outgoingChallengesCache.find(
        (c) => c.toUserId === opponentUserId && c.status === "pending"
    );
    if (existingOpen) {
        return {
            ok: false,
            message: `Offene Anfrage vorhanden: Du hast ${opponentUsername} bereits herausgefordert. Warte, bis die Anfrage angenommen oder abgelehnt wurde.`
        };
    }

    // 2. Prüfen, ob der Gegner Herausforderungen in den Einstellungen erlaubt hat
    try {
        const oppSnap = await getDoc(doc(db, "users", opponentUserId));
        if (oppSnap.exists() && oppSnap.data().allowChallenges === false) {
            return {
                ok: false,
                message: `${opponentUsername} hat Herausforderungen in den Einstellungen deaktiviert.`
            };
        }
    } catch (_) {}

    const myName =
        currentUserProfileCache?.displayName ||
        user.displayName ||
        user.email?.split("@")[0] ||
        "Spieler";

    await addDoc(collection(db, "challenges"), {
        fromUserId: user.uid,
        fromUsername: myName,
        fromColor: currentUserProfileCache?.color || "#EAB308",
        toUserId: opponentUserId,
        toUsername: opponentUsername,
        subjectId: subjectId,
        subjectName: subjectId.toUpperCase(),
        status: "pending",
        createdAt: serverTimestamp()
    });

    return {
        ok: true,
        message: `Herausforderung an ${opponentUsername} in ${subjectId.toUpperCase()} gesendet!`
    };
}

export async function respondToChallenge(challengeId, decision) {
    const challengeRef = doc(db, "challenges", challengeId);
    await updateDoc(challengeRef, {
        status: decision,
        respondedAt: serverTimestamp()
    });
}

// =========================================================================
// AUTH-STATE & ECHTZEIT-LISTENER
// =========================================================================
onAuthStateChanged(auth, (user) => {
    const notifWrap = ensureNotificationBell();

    if (user) {
        const nameToDisplay = user.displayName || user.email;
        if (userEmailSpan) userEmailSpan.innerText = nameToDisplay;
        if (navLoginBtn) navLoginBtn.style.display = "none";
        if (navLogoutBtn) navLogoutBtn.style.display = "inline-block";

        if (userStatus) userStatus.innerText = `Eingeloggt als: ${user.email}`;
        if (loginBtn) loginBtn.style.display = "none";
        if (registerBtn) registerBtn.style.display = "none";
        if (logoutBtn) logoutBtn.style.display = "inline-block";

        notifWrap.style.display = "inline-flex";
        initUserData(user);
        subscribeToChallenges(user);
    } else {
        if (userEmailSpan) userEmailSpan.innerText = "";
        if (userPointsSpan) userPointsSpan.innerText = "";
        if (navLoginBtn) navLoginBtn.style.display = "inline-block";
        if (navLogoutBtn) navLogoutBtn.style.display = "none";

        if (userStatus) userStatus.innerText = "Nicht angemeldet";
        if (loginBtn) loginBtn.style.display = "inline-block";
        if (registerBtn) registerBtn.style.display = "inline-block";
        if (logoutBtn) logoutBtn.style.display = "none";

        notifWrap.style.display = "none";
        incomingChallengesCache = [];
        outgoingChallengesCache = [];
        currentUserProfileCache = null;

        if (unsubscribePoints) {
            unsubscribePoints();
            unsubscribePoints = null;
        }
        if (unsubscribeIncomingChallenges) {
            unsubscribeIncomingChallenges();
            unsubscribeIncomingChallenges = null;
        }
        if (unsubscribeOutgoingChallenges) {
            unsubscribeOutgoingChallenges();
            unsubscribeOutgoingChallenges = null;
        }
    }
});

function subscribeToChallenges(user) {
    if (unsubscribeIncomingChallenges) unsubscribeIncomingChallenges();
    if (unsubscribeOutgoingChallenges) unsubscribeOutgoingChallenges();

    const incomingQ = query(collection(db, "challenges"), where("toUserId", "==", user.uid));
    unsubscribeIncomingChallenges = onSnapshot(incomingQ, (snap) => {
        incomingChallengesCache = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        renderNotificationDropdown();
    });

    const outgoingQ = query(collection(db, "challenges"), where("fromUserId", "==", user.uid));
    unsubscribeOutgoingChallenges = onSnapshot(outgoingQ, (snap) => {
        outgoingChallengesCache = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        renderNotificationDropdown();
    });
}

// Nutzer-Dokument initialisieren & Punkte/Profil live abhören
async function initUserData(user) {
    const userRef = doc(db, "users", user.uid);

    try {
        await setDoc(userRef, {
            displayName: user.displayName || user.email.split("@")[0],
            email: user.email
        }, { merge: true });

        if (unsubscribePoints) unsubscribePoints();
        unsubscribePoints = onSnapshot(userRef, (docSnap) => {
            if (docSnap.exists()) {
                const data = docSnap.data();
                currentUserProfileCache = data;
                const points = data.points || 0;
                if (userPointsSpan) {
                    userPointsSpan.innerText = `${points} Punkte`;
                }
                if (userEmailSpan && data.displayName) {
                    userEmailSpan.innerText = data.displayName;
                }
            }
        });
    } catch (error) {
        console.error("Fehler bei initUserData (Firestore):", error);
    }
}

export async function addPoints(amount) {
    const user = auth.currentUser;
    if (!user) {
        alert("Bitte melde dich an, um Punkte zu sammeln!");
        return;
    }

    const userRef = doc(db, "users", user.uid);
    try {
        await updateDoc(userRef, {
            points: increment(amount)
        });
    } catch (error) {
        console.error("Fehler beim Speichern der Punkte:", error);
    }
}

if (navLogoutBtn) {
    navLogoutBtn.addEventListener("click", () => {
        signOut(auth).then(() => {
            alert("Erfolgreich abgemeldet!");
        });
    });
}

if (registerBtn) {
    registerBtn.addEventListener("click", () => {
        const email = emailInput.value;
        const password = passwordInput.value;

        createUserWithEmailAndPassword(auth, email, password)
            .then(() => {
                alert("Konto erfolgreich erstellt!");
            })
            .catch((error) => {
                alert("Fehler bei Registrierung: " + error.message);
            });
    });
}

if (loginBtn) {
    loginBtn.addEventListener("click", () => {
        const email = emailInput.value;
        const password = passwordInput.value;

        signInWithEmailAndPassword(auth, email, password)
            .then(() => {
                alert("Erfolgreich angemeldet!");
            })
            .catch((error) => {
                alert("Fehler beim Login: " + error.message);
            });
    });
}

if (logoutBtn) {
    logoutBtn.addEventListener("click", () => {
        signOut(auth).then(() => {
            alert("Erfolgreich abgemeldet!");
        });
    });
}

function getRandomTerritoryColor() {
    const colors = ["#FFCC00", "#00E5FF", "#FF4081", "#76FF03", "#FF6E40", "#E040FB", "#1DE9B6"];
    return colors[Math.floor(Math.random() * colors.length)];
}

export async function createUserProfile(user, username) {
    const userRef = doc(db, "users", user.uid);
    await setDoc(userRef, {
        displayName: username,
        color: getRandomTerritoryColor()
    }, { merge: true });
}