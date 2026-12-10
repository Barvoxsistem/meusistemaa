import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";
import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";
import { auth, db, firebaseConfigured } from "./firebase.js";

const logoutButton = document.querySelector("#logout-button");
const statusMessage = document.querySelector("#purchase-message");
const purchaseForm = document.querySelector("#purchase-form");
const supplierSelect = document.querySelector("#purchase-supplier");
const supplierHint = document.querySelector("#purchase-supplier-hint");
const productSearch = document.querySelector("#purchase-product-search");
const productSelect = document.querySelector("#purchase-product");
const quantityInput = document.querySelector("#purchase-quantity");
const unitCostInput = document.querySelector("#purchase-unit-cost");
const addItemButton = document.querySelector("#add-purchase-item");
const purchaseItemsBody = document.querySelector("#purchase-items");
const purchaseTotal = document.querySelector("#purchase-total");
const savePurchaseButton = document.querySelector("#save-purchase");
const pricingRows = document.querySelector("#pricing-rows");
const purchaseDate = document.querySelector("#purchase-date");
const purchaseHistoryRows = document.querySelector("#purchase-history-rows");
const purchaseHistoryCount = document.querySelector("#purchase-history-count");

const currencyFormatter = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL"
});

let currentUser = null;
let suppliers = [];
let products = [];
let purchaseLines = [];
let nextLineId = 1;
let isSavingPurchase = false;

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
    setTodayAsPurchaseDate();
    await loadSuppliers();
    subscribeToProducts();
    subscribeToPurchases();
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
  statusMessage.className = "registration-message";
  statusMessage.hidden = true;
}

function setTodayAsPurchaseDate() {
  const now = new Date();
  const localDate = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  purchaseDate.value = localDate.toISOString().slice(0, 10);
}

function roundTo(value, decimalPlaces) {
  const factor = 10 ** decimalPlaces;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

function salePriceFromMarkup(cost, markupPercent) {
  return roundTo(cost * (1 + markupPercent / 100), 2);
}

function getFirestoreErrorMessage(error) {
  if (error.code === "permission-denied") {
    return "O Firestore recusou o acesso. Verifique as regras de segurança do banco.";
  }

  if (error.code === "unavailable") {
    return "Não foi possível conectar ao Firestore. Verifique sua internet e tente novamente.";
  }

  if (error.message === "O produto não foi encontrado no cadastro."
    || error.message === "O fornecedor do produto não corresponde ao fornecedor da compra."
    || error.message === "O estoque ou custo atual do produto é inválido."
    || error.message === "A margem salva no produto é inválida."
    || error.message === "O produto ainda não tem custo para calcular o markup.") {
    return error.message;
  }

  return "Não foi possível concluir a operação. Confira os dados e tente novamente.";
}

async function loadSuppliers() {
  supplierSelect.replaceChildren(new Option("Selecione um fornecedor", ""));

  try {
    const suppliersQuery = query(collection(db, "fornecedores"), orderBy("codigo", "asc"));
    const suppliersSnapshot = await getDocs(suppliersQuery);
    suppliers = suppliersSnapshot.docs.map((supplierDocument) => supplierDocument.data());

    for (const supplier of suppliers) {
      supplierSelect.add(new Option(`${supplier.codigo} - ${supplier.nome}`, String(supplier.codigo)));
    }

    const hasSuppliers = suppliers.length > 0;
    supplierSelect.disabled = !hasSuppliers;
    supplierHint.hidden = hasSuppliers;
    renderPurchaseProducts();
  } catch (error) {
    console.error("Não foi possível carregar os fornecedores:", error);
    supplierSelect.disabled = true;
    showMessage(getFirestoreErrorMessage(error));
  }
}

function subscribeToProducts() {
  const productsQuery = query(collection(db, "produtos"), orderBy("codigo", "asc"));

  onSnapshot(productsQuery, (snapshot) => {
    products = snapshot.docs.map((productDocument) => productDocument.data());
    renderPurchaseProducts();
    renderPricingTable();
  }, (error) => {
    console.error("Não foi possível carregar os produtos:", error);
    purchaseItemsBody.replaceChildren();
    pricingRows.replaceChildren();
    appendEmptyRow(purchaseItemsBody, 6, "Não foi possível carregar os produtos do Firestore.");
    appendEmptyRow(pricingRows, 8, "Não foi possível carregar os produtos do Firestore.");
  });
}

function subscribeToPurchases() {
  const purchasesQuery = query(collection(db, "compras"), orderBy("criadoEm", "desc"), limit(50));

  onSnapshot(purchasesQuery, (snapshot) => {
    purchaseHistoryRows.replaceChildren();

    if (snapshot.empty) {
      appendEmptyRow(purchaseHistoryRows, 4, "Nenhuma compra registrada.");
      purchaseHistoryCount.textContent = "0 compras";
      return;
    }

    for (const purchaseDocument of snapshot.docs) {
      const purchase = purchaseDocument.data();
      const row = document.createElement("tr");
      const values = [
        purchase.dataCompra ?? "",
        purchase.fornecedorNome ?? "",
        Array.isArray(purchase.itens) ? purchase.itens.length : 0,
        currencyFormatter.format(Number(purchase.total ?? 0))
      ];

      for (const value of values) {
        const cell = document.createElement("td");
        cell.textContent = String(value);
        row.append(cell);
      }

      purchaseHistoryRows.append(row);
    }

    purchaseHistoryCount.textContent = `${snapshot.size} ${
      snapshot.size === 1 ? "compra" : "compras"
    } recentes`;
  }, (error) => {
    console.error("Não foi possível carregar o histórico de compras:", error);
    purchaseHistoryRows.replaceChildren();
    appendEmptyRow(purchaseHistoryRows, 4, "Não foi possível carregar o histórico. Verifique a conexão e as regras do Firestore.");
    purchaseHistoryCount.textContent = "";
  });
}

function renderPurchaseProducts() {
  const supplierCode = supplierSelect.value;
  const searchTerm = productSearch.value.trim().toLocaleLowerCase("pt-BR");
  const previouslySelectedCode = productSelect.value;

  productSelect.replaceChildren(new Option("Selecione um produto", ""));

  const availableProducts = products.filter((product) => {
    const matchesSupplier = String(product.fornecedorCodigo) === supplierCode;
    const code = String(product.codigo ?? "");
    const name = String(product.nome ?? "").toLocaleLowerCase("pt-BR");
    return matchesSupplier && (code.includes(searchTerm) || name.includes(searchTerm));
  });

  for (const product of availableProducts) {
    productSelect.add(new Option(`${product.codigo} - ${product.nome}`, String(product.codigo)));
  }

  if (availableProducts.some((product) => String(product.codigo) === previouslySelectedCode)) {
    productSelect.value = previouslySelectedCode;
  }

  productSelect.disabled = isSavingPurchase || availableProducts.length === 0;
  addItemButton.disabled = isSavingPurchase || availableProducts.length === 0;
}

function appendEmptyRow(tableBody, columnCount, message) {
  const row = document.createElement("tr");
  const cell = document.createElement("td");
  cell.className = "inventory-empty";
  cell.colSpan = columnCount;
  cell.textContent = message;
  row.append(cell);
  tableBody.append(row);
}

function renderPurchaseLines() {
  purchaseItemsBody.replaceChildren();

  if (purchaseLines.length === 0) {
    appendEmptyRow(purchaseItemsBody, 6, "Adicione os produtos que chegaram nesta compra.");
  }

  for (const line of purchaseLines) {
    const row = document.createElement("tr");
    const values = [
      line.productCode,
      line.productName,
      line.quantity,
      currencyFormatter.format(line.unitCost),
      currencyFormatter.format(line.subtotal)
    ];

    for (const value of values) {
      const cell = document.createElement("td");
      cell.textContent = String(value);
      row.append(cell);
    }

    const actionCell = document.createElement("td");
    const removeButton = document.createElement("button");
    removeButton.className = "table-action-button";
    removeButton.type = "button";
    removeButton.textContent = "Remover";
    removeButton.setAttribute("aria-label", `Remover ${line.productName} da compra`);
    removeButton.addEventListener("click", () => {
      purchaseLines = purchaseLines.filter((item) => item.id !== line.id);
      updatePurchaseFormState();
      renderPurchaseLines();
    });
    actionCell.append(removeButton);
    row.append(actionCell);
    purchaseItemsBody.append(row);
  }

  const total = roundTo(purchaseLines.reduce((sum, line) => sum + line.subtotal, 0), 2);
  purchaseTotal.textContent = currencyFormatter.format(total);
  updatePurchaseFormState();
}

function updatePurchaseFormState() {
  supplierSelect.disabled = isSavingPurchase || suppliers.length === 0 || purchaseLines.length > 0;
  savePurchaseButton.disabled = purchaseLines.length === 0;
  renderPurchaseProducts();
}

function setPurchaseBusy(isBusy) {
  isSavingPurchase = isBusy;
  purchaseForm.querySelectorAll("input, select, button").forEach((control) => {
    control.disabled = isBusy;
  });

  if (!isBusy) {
    updatePurchaseFormState();
  }
}

function addPurchaseLine() {
  if (isSavingPurchase) {
    return;
  }

  if (!quantityInput.reportValidity() || !unitCostInput.reportValidity()) {
    return;
  }

  const product = products.find((item) => String(item.codigo) === productSelect.value);
  const quantity = Number(quantityInput.value);
  const unitCost = Number(unitCostInput.value);

  if (!product) {
    showMessage("Selecione um produto cadastrado para adicionar à compra.");
    return;
  }

  if (!Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(unitCost) || unitCost <= 0) {
    showMessage("Informe uma quantidade e um valor unitário maiores que zero.");
    return;
  }

  const supplierCode = Number(supplierSelect.value);
  if (!supplierCode || Number(product.fornecedorCodigo) !== supplierCode) {
    showMessage("Selecione um produto vinculado ao fornecedor desta compra.");
    return;
  }

  const subtotal = roundTo(quantity * unitCost, 2);
  purchaseLines.push({
    id: nextLineId++,
    productCode: Number(product.codigo),
    productName: product.nome,
    supplierCode,
    quantity,
    unitCost,
    subtotal
  });

  clearMessage();
  productSearch.value = "";
  productSelect.value = "";
  quantityInput.value = "1";
  unitCostInput.value = "";
  renderPurchaseLines();
}

async function savePurchase() {
  if (!currentUser) {
    showMessage("Sua sessão expirou. Entre novamente para continuar.");
    return;
  }

  if (purchaseLines.length === 0) {
    showMessage("Adicione pelo menos um produto antes de salvar a compra.");
    return;
  }

  const supplierCode = Number(supplierSelect.value);
  const supplier = suppliers.find((item) => Number(item.codigo) === supplierCode);
  if (!supplier || !purchaseDate.value) {
    showMessage("Selecione um fornecedor e informe a data da compra.");
    return;
  }

  const itemsToSave = purchaseLines.map((line) => ({ ...line }));
  const groupedItems = new Map();
  for (const line of itemsToSave) {
    const grouped = groupedItems.get(line.productCode) || {
      quantity: 0,
      totalCost: 0
    };
    grouped.quantity += line.quantity;
    grouped.totalCost += line.subtotal;
    groupedItems.set(line.productCode, grouped);
  }

  const total = roundTo(itemsToSave.reduce((sum, line) => sum + line.subtotal, 0), 2);
  const purchaseReference = doc(collection(db, "compras"));
  setPurchaseBusy(true);
  savePurchaseButton.textContent = "Salvando compra...";

  try {
    await runTransaction(db, async (transaction) => {
      const productsToUpdate = [];

      for (const [productCode, purchaseItem] of groupedItems) {
        const productReference = doc(db, "produtos", String(productCode));
        const productSnapshot = await transaction.get(productReference);

        if (!productSnapshot.exists()) {
          throw new Error("O produto não foi encontrado no cadastro.");
        }

        const product = productSnapshot.data();
        if (Number(product.fornecedorCodigo) !== supplierCode) {
          throw new Error("O fornecedor do produto não corresponde ao fornecedor da compra.");
        }

        const oldQuantity = Number(product.quantidadeEstoque ?? 0);
        const oldAverageCost = Number(product.custoMedio ?? 0);
        if (!Number.isFinite(oldQuantity) || oldQuantity < 0
          || !Number.isFinite(oldAverageCost) || oldAverageCost < 0) {
          throw new Error("O estoque ou custo atual do produto é inválido.");
        }

        const newQuantity = oldQuantity + purchaseItem.quantity;
        const newAverageCost = roundTo(
          (oldQuantity * oldAverageCost + purchaseItem.totalCost) / newQuantity,
          4
        );
        const update = {
          quantidadeEstoque: roundTo(newQuantity, 3),
          custoMedio: newAverageCost,
          ultimoCustoUnitario: roundTo(purchaseItem.totalCost / purchaseItem.quantity, 4),
          atualizadoEm: serverTimestamp()
        };

        if (product.modoPrecoVenda === "markup") {
          const margin = Number(product.margemVenda);
          if (!Number.isFinite(margin) || margin < 0) {
            throw new Error("A margem salva no produto é inválida.");
          }
          update.precoVenda = salePriceFromMarkup(newAverageCost, margin);
        }

        productsToUpdate.push({ reference: productReference, update });
      }

      for (const product of productsToUpdate) {
        transaction.update(product.reference, product.update);
      }

      transaction.set(purchaseReference, {
        fornecedorCodigo: supplierCode,
        fornecedorNome: supplier.nome,
        dataCompra: purchaseDate.value,
        itens: itemsToSave.map((line) => ({
          produtoCodigo: line.productCode,
          produtoNome: line.productName,
          quantidade: line.quantity,
          custoUnitario: line.unitCost,
          subtotal: line.subtotal
        })),
        total,
        criadoPor: currentUser.uid,
        criadoEm: serverTimestamp()
      });
    });

    purchaseLines = [];
    purchaseForm.reset();
    setTodayAsPurchaseDate();
    productSearch.value = "";
    quantityInput.value = "1";
    renderPurchaseLines();
    renderPurchaseProducts();
    showMessage(`Compra registrada. Estoque e custos atualizados. Total: ${currencyFormatter.format(total)}.`, "success");
  } catch (error) {
    console.error("Não foi possível registrar a compra:", error);
    showMessage(getFirestoreErrorMessage(error));
  } finally {
    savePurchaseButton.textContent = "Salvar compra e atualizar estoque";
    setPurchaseBusy(false);
  }
}

function renderPricingTable() {
  pricingRows.replaceChildren();

  if (products.length === 0) {
    appendEmptyRow(pricingRows, 8, "Nenhum produto cadastrado.");
    return;
  }

  for (const product of products) {
    const row = document.createElement("tr");
    const quantity = Number(product.quantidadeEstoque ?? 0);
    const averageCost = Number(product.custoMedio ?? 0);
    const mode = product.modoPrecoVenda === "markup" ? "markup" : "manual";
    const cells = [
      product.codigo ?? "",
      product.nome ?? "",
      quantity,
      currencyFormatter.format(averageCost)
    ];

    for (const value of cells) {
      const cell = document.createElement("td");
      cell.textContent = String(value);
      row.append(cell);
    }

    const modeCell = document.createElement("td");
    const modeSelect = document.createElement("select");
    modeSelect.className = "pricing-control";
    modeSelect.setAttribute("aria-label", `Tipo de preço de venda para ${product.nome}`);
    modeSelect.add(new Option("Manual", "manual"));
    modeSelect.add(new Option("Markup", "markup"));
    modeSelect.value = mode;
    modeCell.append(modeSelect);
    row.append(modeCell);

    const priceCell = document.createElement("td");
    const priceInput = document.createElement("input");
    priceInput.className = "pricing-control";
    priceInput.type = "number";
    priceInput.min = "0.01";
    priceInput.step = "0.01";
    priceInput.value = Number(product.precoVenda ?? 0) > 0
      ? Number(product.precoVenda).toFixed(2)
      : "";
    priceInput.setAttribute("aria-label", `Preço de venda de ${product.nome}`);
    priceCell.append(priceInput);
    row.append(priceCell);

    const marginCell = document.createElement("td");
    const marginInput = document.createElement("input");
    marginInput.className = "pricing-control";
    marginInput.type = "number";
    marginInput.min = "0";
    marginInput.step = "0.01";
    marginInput.value = Number(product.margemVenda ?? 0).toFixed(2);
    marginInput.setAttribute("aria-label", `Markup percentual de ${product.nome}`);
    marginCell.append(marginInput);
    row.append(marginCell);

    const actionCell = document.createElement("td");
    const saveButton = document.createElement("button");
    saveButton.className = "table-action-button primary";
    saveButton.type = "button";
    saveButton.textContent = "Salvar";
    saveButton.addEventListener("click", () => {
      saveProductPricing(product.codigo, modeSelect, priceInput, marginInput, saveButton);
    });
    actionCell.append(saveButton);
    row.append(actionCell);

    function updatePricingControls() {
      const usesMarkup = modeSelect.value === "markup";
      priceInput.disabled = usesMarkup;
      marginInput.disabled = !usesMarkup;

      if (usesMarkup) {
        const margin = Number(marginInput.value);
        priceInput.value = Number.isFinite(margin)
          ? salePriceFromMarkup(averageCost, margin).toFixed(2)
          : "";
      }
    }

    modeSelect.addEventListener("change", updatePricingControls);
    marginInput.addEventListener("input", updatePricingControls);
    updatePricingControls();
    pricingRows.append(row);
  }
}

async function saveProductPricing(productCode, modeSelect, priceInput, marginInput, saveButton) {
  if (!currentUser) {
    showMessage("Sua sessão expirou. Entre novamente para continuar.");
    return;
  }

  const mode = modeSelect.value;
  const margin = Number(marginInput.value);
  const manualPrice = Number(priceInput.value);

  if (mode === "markup" && (!marginInput.value.trim() || !Number.isFinite(margin) || margin < 0)) {
    showMessage("Informe um markup válido, igual ou maior que zero.");
    marginInput.focus();
    return;
  }

  if (mode === "manual" && (!Number.isFinite(manualPrice) || manualPrice <= 0)) {
    showMessage("Informe um preço de venda maior que zero.");
    priceInput.focus();
    return;
  }

  clearMessage();
  saveButton.disabled = true;
  saveButton.textContent = "Salvando...";

  try {
    await runTransaction(db, async (transaction) => {
      const productReference = doc(db, "produtos", String(productCode));
      const productSnapshot = await transaction.get(productReference);
      if (!productSnapshot.exists()) {
        throw new Error("O produto não foi encontrado no cadastro.");
      }

      const product = productSnapshot.data();
      const averageCost = Number(product.custoMedio ?? 0);
      if (mode === "markup" && (!Number.isFinite(averageCost) || averageCost <= 0)) {
        throw new Error("O produto ainda não tem custo para calcular o markup.");
      }
      const salePrice = mode === "markup"
        ? salePriceFromMarkup(averageCost, margin)
        : roundTo(manualPrice, 2);

      transaction.update(productReference, {
        modoPrecoVenda: mode,
        margemVenda: mode === "markup" ? margin : 0,
        precoVenda: salePrice,
        atualizadoEm: serverTimestamp()
      });
    });

    showMessage("Preço de venda salvo.", "success");
  } catch (error) {
    console.error("Não foi possível salvar o preço do produto:", error);
    showMessage(getFirestoreErrorMessage(error));
  } finally {
    saveButton.disabled = false;
    saveButton.textContent = "Salvar";
  }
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

supplierSelect.addEventListener("change", () => {
  productSearch.value = "";
  renderPurchaseProducts();
});
productSearch.addEventListener("input", renderPurchaseProducts);
addItemButton.addEventListener("click", addPurchaseLine);
purchaseForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  await savePurchase();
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
