import { initializeApp } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyBs9baLU40W4A0VYV6W2zWhy_gqfz_0h2Q",
  authDomain: "meusistema-e36da.firebaseapp.com",
  projectId: "meusistema-e36da",
  storageBucket: "meusistema-e36da.firebasestorage.app",
  messagingSenderId: "688052771597",
  appId: "1:688052771597:web:3a0874c1d058d13ec3ae44"
};

export const firebaseConfigured = Object.values(firebaseConfig).every(
  (value) => value && !value.startsWith("SUA_") && !value.startsWith("SEU_")
);

const app = firebaseConfigured ? initializeApp(firebaseConfig) : null;

export const auth = app ? getAuth(app) : null;
export const db = app ? getFirestore(app) : null;
