import { firebaseConfig } from "./firebase-config.js?v=1";

let connection;

export function getAccountAuth() {
  connection ??= connect();
  return connection;
}

async function connect() {
  const [firebaseApp, firebaseAuth] = await Promise.all([
    import("https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js"),
    import("https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js"),
  ]);
  return { auth: firebaseAuth.getAuth(firebaseApp.initializeApp(firebaseConfig)), firebaseAuth };
}
