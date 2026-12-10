import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";
import { auth, firebaseConfigured } from "./firebase.js";

const logoutButton = document.querySelector("#logout-button");
const accountEmail = document.querySelector("#account-email");

if (!firebaseConfigured || !auth) {
  window.location.replace("index.html");
} else {
  onAuthStateChanged(auth, (user) => {
    if (!user) {
      window.location.replace("index.html");
      return;
    }

    accountEmail.textContent = user.email || "";
  });
}

logoutButton.addEventListener("click", async () => {
  if (!auth) {
    window.location.replace("index.html");
    return;
  }

  logoutButton.disabled = true;
  try {
    await signOut(auth);
    window.location.replace("index.html");
  } catch (error) {
    console.error("Não foi possível encerrar a sessão:", error);
    logoutButton.disabled = false;
  }
});
