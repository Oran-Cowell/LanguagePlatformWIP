const fs = require("fs");
const path = require("path");
const admin = require("firebase-admin");

function initFirestoreAdmin() {
  if (admin.apps.length) return admin.firestore();
  const jsonEnv = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  const explicitPath = process.env.FIREBASE_SERVICE_ACCOUNT_PATH;
  const gac = process.env.GOOGLE_APPLICATION_CREDENTIALS;

  try {
    if (jsonEnv && jsonEnv.trim()) {
      const cred = JSON.parse(jsonEnv);
      admin.initializeApp({ credential: admin.credential.cert(cred) });
    } else if (explicitPath && fs.existsSync(explicitPath)) {
      const raw = fs.readFileSync(explicitPath, "utf8");
      admin.initializeApp({ credential: admin.credential.cert(JSON.parse(raw)) });
    } else if (gac && fs.existsSync(gac)) {
      const raw = fs.readFileSync(path.resolve(gac), "utf8");
      admin.initializeApp({ credential: admin.credential.cert(JSON.parse(raw)) });
    } else {
      admin.initializeApp();
    }
    return admin.firestore();
  } catch (e) {
    console.error("[firestoreAdmin] Failed to initialize Firebase Admin:", e.message);
    throw e;
  }
}

function tryInitFirestoreAdmin() {
  if (admin.apps.length) return admin.firestore();
  try {
    return initFirestoreAdmin();
  } catch {
    return null;
  }
}

module.exports = {
  admin,
  initFirestoreAdmin,
  tryInitFirestoreAdmin,
};
