import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import { 
    getAuth, 
    createUserWithEmailAndPassword, 
    signInWithEmailAndPassword, 
    signOut, 
    onAuthStateChanged 
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";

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

const firebaseConfig = {
    apiKey: "AIzaSyA5PiEUWqVQAAq9uC40It-ps-UkK4Z7Apg",
    authDomain: "trucker-s-empire.firebaseapp.com",
    projectId: "trucker-s-empire",
    storageBucket: "trucker-s-empire.firebasestorage.app",
    messagingSenderId: "273771155980",
    appId: "1:273771155980:web:bfd58347815f34af59d429"
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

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
let currentUserProfileCache = null;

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

export async function createUserProfile(user, username) {
    const userRef = doc(db, "users", user.uid);
    await setDoc(userRef, {
        displayName: username,
        color: getRandomTerritoryColor()
    }, { merge: true });
}