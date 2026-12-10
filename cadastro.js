import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";
import {
  collection,
  doc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";
import { auth, db, firebaseConfigured } from "./firebase.js";

const logoutButton = document.querySelector("#logout-button");
const statusMessage = document.querySelector("#registration-message");
const supplierSelect = document.querySelector("#produto-fornecedor");
const supplierHint = document.querySelector("#supplier-hint");
const productSubmit = document.querySelector("#produto-submit");
const inventorySearch = document.querySelector("#inventory-search");
const inventoryRows = document.querySelector("#inventory-rows");
const inventoryCount = document.querySelector("#inventory-count");
const currencyFormatter = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL"
});

let currentUser = null;
let inventoryProducts = [];

if (!firebaseConfigured || !auth || !db) {
  window.location.replace("index.html");
} else {
  document.body.style.visibility = "hidden";
  onAuthStateChanged(auth, async (user) => {
    if (!user) {
      window.location.replace("index.html");
      return;
    }

    currentUser = user;
    document.body.style.visibility = "visible";
    await loadSuppliers();
    subscribeToInventory();
  }, (error) => {
    console.error("Não foi possível verificar a sessão:", error);
    showMessage("Não foi possível verificar sua sessão. Atualize a página e tente novamente.");
    document.body.style.visibility = "visible";
  });
}

function showMessage(text, type = "error") {
  statusMessage.textContent = text;
  statusMessage.className = `registration-message ${type}`;
  statusMessage.hidden = false;
}

function clearMessage() {
  statusMessage.textContent = "";
  statusMessage.hidden = true;
  statusMessage.className = "registration-message";
}

function getFirestoreErrorMessage(error) {
  if (error.code === "permission-denied") {
    return "O Firestore recusou o acesso. Verifique as regras de segurança do banco no Firebase.";
  }

  if (error.code === "unavailable") {
    return "Não foi possível conectar ao Firestore. Verifique sua internet e tente novamente.";
  }

  return "Não foi possível salvar o cadastro. Confira os dados e tente novamente.";
}

async function saveWithSequentialCode(collectionName, data) {
  const counterRef = doc(db, "_counters", collectionName);

  return runTransaction(db, async (transaction) => {
    const counterSnapshot = await transaction.get(counterRef);
    const lastCode = counterSnapshot.exists()
      ? counterSnapshot.data().lastCode
      : 0;

    if (!Number.isSafeInteger(lastCode) || lastCode < 0) {
      throw new Error("O contador de códigos do cadastro está inválido.");
    }

    const codigo = lastCode + 1;
    const recordRef = doc(db, collectionName, String(codigo));
    const existingRecord = await transaction.get(recordRef);

    if (existingRecord.exists()) {
      throw new Error("O próximo código já está em uso. Verifique o contador no Firestore.");
    }

    transaction.set(counterRef, { lastCode: codigo });
    transaction.set(recordRef, {
      ...data,
      codigo,
      createdBy: currentUser.uid,
      createdAt: serverTimestamp()
    });

    return codigo;
  });
}

async function loadSuppliers() {
  supplierSelect.replaceChildren(new Option("Selecione um fornecedor", ""));

  try {
    const suppliersQuery = query(collection(db, "fornecedores"), orderBy("codigo", "asc"));
    const suppliersSnapshot = await getDocs(suppliersQuery);

    for (const supplierDocument of suppliersSnapshot.docs) {
      const supplier = supplierDocument.data();
      supplierSelect.add(new Option(`${supplier.codigo} - ${supplier.nome}`, String(supplier.codigo)));
    }

    const hasSuppliers = !suppliersSnapshot.empty;
    supplierSelect.disabled = !hasSuppliers;
    productSubmit.disabled = !hasSuppliers;
    supplierHint.hidden = hasSuppliers;
  } catch (error) {
    console.error("Não foi possível carregar os fornecedores:", error);
    showMessage(getFirestoreErrorMessage(error));
  }
}

function renderInventory() {
  const searchTerm = inventorySearch.value.trim().toLocaleLowerCase("pt-BR");
  const filteredProducts = inventoryProducts.filter((product) => {
    const code = String(product.codigo ?? "");
    const name = String(product.nome ?? "").toLocaleLowerCase("pt-BR");
    return code.includes(searchTerm) || name.includes(searchTerm);
  });

  inventoryRows.replaceChildren();

  if (filteredProducts.length === 0) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.className = "inventory-empty";
    cell.colSpan = 7;
    cell.textContent = searchTerm
      ? "Nenhum produto encontrado para essa busca."
      : "Nenhum produto cadastrado.";
    row.append(cell);
    inventoryRows.append(row);
    inventoryCount.textContent = "0 produtos";
    return;
  }

  for (const product of filteredProducts) {
    const row = document.createElement("tr");
    const values = [
      product.codigo ?? "",
      product.nome ?? "",
      product.quantidadeEstoque ?? 0,
      Number(product.precoVenda ?? 0) > 0
        ? currencyFormatter.format(Number(product.precoVenda))
        : "Não definido",
      product.fornecedorNome ?? "",
      product.ncm ?? "",
      product.referencia ?? ""
    ];

    for (const value of values) {
      const cell = document.createElement("td");
      cell.textContent = String(value);
      row.append(cell);
    }

    inventoryRows.append(row);
  }

  inventoryCount.textContent = `${filteredProducts.length} ${
    filteredProducts.length === 1 ? "produto" : "produtos"
  }`;
}

function subscribeToInventory() {
  const productsQuery = query(collection(db, "produtos"), orderBy("codigo", "asc"));

  onSnapshot(productsQuery, (snapshot) => {
    inventoryProducts = snapshot.docs.map((productDocument) => productDocument.data());
    renderInventory();
  }, (error) => {
    console.error("Não foi possível carregar o estoque:", error);
    inventoryRows.replaceChildren();

    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.className = "inventory-empty";
    cell.colSpan = 7;
    cell.textContent = "Não foi possível carregar o estoque. Verifique a conexão e as regras do Firestore.";
    row.append(cell);
    inventoryRows.append(row);
    inventoryCount.textContent = "";
  });
}

function updatePersonLabels(formPrefix) {
  const type = document.querySelector(`#${formPrefix}-tipo`).value;
  const isCompany = type === "juridica";

  document.querySelector(`#${formPrefix}-nome-label`).textContent = isCompany
    ? "Razão social"
    : "Nome completo";
  document.querySelector(`#${formPrefix}-documento-label`).textContent = isCompany
    ? "CNPJ"
    : "CPF";
  document.querySelector(`#${formPrefix}-inscricao-label`).textContent = isCompany
    ? "Inscrição estadual (IE)"
    : "RG";
}

function setActiveTab(tabName) {
  clearMessage();

  document.querySelectorAll(".registration-tab").forEach((tab) => {
    const isActive = tab.dataset.tab === tabName;
    tab.classList.toggle("active", isActive);
    tab.setAttribute("aria-selected", String(isActive));
  });

  document.querySelectorAll(".registration-panel").forEach((panel) => {
    panel.hidden = panel.id !== `${tabName}-panel`;
  });
}

document.querySelectorAll(".registration-tab").forEach((tab) => {
  tab.addEventListener("click", () => setActiveTab(tab.dataset.tab));
});

inventorySearch.addEventListener("input", renderInventory);

document.querySelectorAll("[data-open-tab]").forEach((link) => {
  link.addEventListener("click", (event) => {
    event.preventDefault();
    setActiveTab(link.dataset.openTab);
  });
});

for (const prefix of ["cliente", "fornecedor"]) {
  document.querySelector(`#${prefix}-tipo`).addEventListener("change", () => {
    updatePersonLabels(prefix);
  });
}

for (const prefix of ["cliente", "fornecedor"]) {
  const form = document.querySelector(`#${prefix}-form`);
  const submitButton = form.querySelector('button[type="submit"]');

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearMessage();

    if (!currentUser) {
      showMessage("Sua sessão expirou. Entre novamente para continuar.");
      return;
    }

    const formData = new FormData(form);
    const collectionName = prefix === "cliente" ? "clientes" : "fornecedores";
    const data = {
      nome: formData.get("nome").trim(),
      tipoPessoa: formData.get("tipoPessoa"),
      documento: formData.get("documento").trim(),
      inscricao: formData.get("inscricao").trim(),
      cep: formData.get("cep").trim(),
      cidade: formData.get("cidade").trim(),
      rua: formData.get("rua").trim(),
      email: formData.get("email").trim(),
      telefone: formData.get("telefone").trim() || null
    };

    submitButton.disabled = true;
    submitButton.textContent = "Salvando...";

    try {
      const codigo = await saveWithSequentialCode(collectionName, data);
      form.reset();
      updatePersonLabels(prefix);
      showMessage(`${prefix === "cliente" ? "Cliente" : "Fornecedor"} cadastrado com o código ${codigo}.`, "success");
      if (prefix === "fornecedor") {
        await loadSuppliers();
      }
    } catch (error) {
      console.error("Não foi possível salvar o cadastro:", error);
      showMessage(error.message === "O contador de códigos do cadastro está inválido."
        || error.message === "O próximo código já está em uso. Verifique o contador no Firestore."
        ? error.message
        : getFirestoreErrorMessage(error));
    } finally {
      submitButton.disabled = false;
      submitButton.textContent = prefix === "cliente" ? "Cadastrar cliente" : "Cadastrar fornecedor";
    }
  });
}

document.querySelector("#produto-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  clearMessage();

  if (!currentUser) {
    showMessage("Sua sessão expirou. Entre novamente para continuar.");
    return;
  }

  const form = event.currentTarget;
  const submitButton = document.querySelector("#produto-submit");
  const formData = new FormData(form);
  const supplierCode = Number(formData.get("fornecedorCodigo"));
  const supplier = supplierSelect.selectedOptions[0];
  const initialQuantity = Number(formData.get("quantidadeEstoque"));
  const initialCost = Number(formData.get("custoInicial"));

  if (!Number.isFinite(initialQuantity) || initialQuantity < 0
    || !Number.isFinite(initialCost) || initialCost < 0) {
    showMessage("Informe uma quantidade e um custo inicial válidos.");
    return;
  }

  if (initialQuantity > 0 && initialCost <= 0) {
    showMessage("Informe o custo unitário inicial quando a quantidade em estoque for maior que zero.");
    document.querySelector("#produto-custo-inicial").focus();
    return;
  }

  const data = {
    nome: formData.get("nome").trim(),
    fornecedorCodigo: supplierCode,
    fornecedorNome: supplier.textContent.replace(/^\d+\s-\s/, ""),
    ncm: formData.get("ncm").trim(),
    referencia: formData.get("referencia").trim(),
    quantidadeEstoque: initialQuantity,
    custoMedio: initialCost,
    precoVenda: 0,
    modoPrecoVenda: "manual",
    margemVenda: 0
  };

  submitButton.disabled = true;
  submitButton.textContent = "Salvando...";

  try {
    const codigo = await saveWithSequentialCode("produtos", data);
    form.reset();
    showMessage(`Produto cadastrado com o código ${codigo}.`, "success");
  } catch (error) {
    console.error("Não foi possível salvar o produto:", error);
    showMessage(error.message === "O contador de códigos do cadastro está inválido."
      || error.message === "O próximo código já está em uso. Verifique o contador no Firestore."
      ? error.message
      : getFirestoreErrorMessage(error));
  } finally {
    submitButton.disabled = false;
    submitButton.textContent = "Cadastrar produto";
  }
});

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
    showMessage("Não foi possível sair da conta. Tente novamente.");
    logoutButton.disabled = false;
  }
});
