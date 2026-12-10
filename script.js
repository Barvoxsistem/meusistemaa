import {
  onAuthStateChanged,
  setPersistence,
  browserLocalPersistence,
  browserSessionPersistence,
  signInWithEmailAndPassword,
  sendPasswordResetEmail
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";
import { auth, firebaseConfigured } from "./firebase.js";

const form = document.querySelector("#login-form");
const emailInput = document.querySelector("#email");
const passwordInput = document.querySelector("#password");
const submitButton = document.querySelector("#submit-button");
const message = document.querySelector("#form-message");
const togglePassword = document.querySelector("#toggle-password");
const forgotPassword = document.querySelector("#forgot-password");
if (auth) {
  onAuthStateChanged(auth, (user) => {
    if (user) {
      window.location.replace("inicio.html");
    }
  });
}

function showMessage(text, type = "error") {
  message.textContent = text;
  message.className = `message visible ${type}`;
}

function getAuthErrorMessage(error) {
  const messages = {
    "auth/invalid-email": "Informe um endereço de e-mail válido.",
    "auth/invalid-credential": "E-mail ou senha incorretos.",
    "auth/user-disabled": "Esta conta está desativada. Fale com o administrador.",
    "auth/too-many-requests": "Muitas tentativas. Aguarde um pouco e tente novamente.",
    "auth/network-request-failed": "Não foi possível conectar. Verifique sua internet e tente novamente."
  };

  return messages[error.code] || "Não foi possível entrar. Verifique os dados e tente novamente.";
}

togglePassword.addEventListener("click", () => {
  const showing = passwordInput.type === "password";
  passwordInput.type = showing ? "text" : "password";
  togglePassword.textContent = showing ? "Ocultar" : "Mostrar";
  togglePassword.setAttribute("aria-label", showing ? "Ocultar senha" : "Mostrar senha");
  togglePassword.setAttribute("aria-pressed", String(showing));
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  message.className = "message";

  if (!firebaseConfigured || !auth) {
    showMessage("O Firebase ainda não está configurado. Adicione os dados do seu projeto no arquivo firebase.js.");
    return;
  }

  submitButton.disabled = true;
  submitButton.textContent = "Entrando...";

  try {
    const persistence = document.querySelector("#remember-me").checked
      ? browserLocalPersistence
      : browserSessionPersistence;

    await setPersistence(auth, persistence);
    await signInWithEmailAndPassword(auth, emailInput.value.trim(), passwordInput.value);
    window.location.replace("inicio.html");
  } catch (error) {
    showMessage(getAuthErrorMessage(error));
  } finally {
    submitButton.disabled = false;
    submitButton.textContent = "Entrar";
  }
});

forgotPassword.addEventListener("click", async () => {
  if (!emailInput.value.trim()) {
    emailInput.focus();
    showMessage("Digite seu e-mail para receber o link de redefinição de senha.");
    return;
  }

  if (!firebaseConfigured || !auth) {
    showMessage("Configure o Firebase no arquivo firebase.js antes de redefinir a senha.");
    return;
  }

  forgotPassword.disabled = true;
  try {
    await sendPasswordResetEmail(auth, emailInput.value.trim());
    showMessage("Se este e-mail estiver cadastrado, você receberá um link para redefinir a senha.", "success");
  } catch (error) {
    showMessage(getAuthErrorMessage(error));
  } finally {
    forgotPassword.disabled = false;
  }
});
