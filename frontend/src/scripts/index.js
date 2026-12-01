import {
  getCatalogData, getPropertyById, getMyProperties, createProperty, updateProperty,
  loginUser, registerUser, getCurrentUser, updateUserProfile, logoutUser,
  getRentalAvailability, getMyRentals, getIncomingRentals, createRental, changeRentalStatus,
} from "./components/api.js";
import { renderProperties, setPropertyCardListeners } from "./components/cards.js";
import { setSearchListeners } from "./components/search.js";
import { closePropertyModal, openPropertyModal, updatePropertyRentalAction } from "./components/propertyModal.js";
import { closeAuthModal, openAuthModal } from "./components/authModal.js";
import { closeProfileModal, openProfileModal } from "./components/profileModal.js";
import { setNavigationListeners } from "./components/navigation.js";
import { renderOwnerProperties, setOwnerPropertyListeners } from "./components/propertyManagement.js";
import { closePropertyFormModal, openPropertyFormModal } from "./components/propertyFormModal.js";
import { getRentalAction, renderRentalApplications, setRentalApplicationListeners } from "./components/rentalManagement.js";
import { closeRentalFormModal, openRentalFormModal } from "./components/rentalFormModal.js";

const propertyList = document.querySelector("#property-list");
const emptyState = document.querySelector("#empty-state");
const catalogNotice = document.querySelector("#catalog-notice");
const searchForm = document.querySelector("#search-form");
const showAllButton = document.querySelector("#show-all");
const loadMoreButton = document.querySelector("#load-more");
const navToggle = document.querySelector(".nav-toggle");
const mainNav = document.querySelector(".main-nav");
const authOpenButton = document.querySelector("#auth-open-button");

const ownerPanel = document.querySelector("#my-properties");
const ownerLink = document.querySelector("#my-properties-link");
const ownerList = document.querySelector("#owner-property-list");
const ownerEmpty = document.querySelector("#owner-empty");
const ownerNotice = document.querySelector("#owner-notice");
const newPropertyButton = document.querySelector("#new-property");

const rentalPanel = document.querySelector("#rental-applications");
const rentalLink = document.querySelector("#rental-applications-link");
const rentalHeading = document.querySelector("#rental-heading");
const rentalDescription = document.querySelector("#rental-description");
const rentalList = document.querySelector("#rental-list");
const rentalEmpty = document.querySelector("#rental-empty");
const rentalNotice = document.querySelector("#rental-notice");
const refreshRentalsButton = document.querySelector("#refresh-rentals");

let activePropertyModal = null;
let activeProperty = null;
let activeRentalAvailability = {};
let currentUser = null;
let currentProperties = [];
let currentFilters = {};
let nextOffset = null;
let ownerProperties = [];
let rentalApplications = [];
let catalogRequest = 0;
let detailRequest = 0;
let ownerRequest = 0;
let rentalRequest = 0;
let rentalMutationPending = false;

function showNotice(element, message = "", kind = "info") {
  element.textContent = message;
  element.dataset.kind = kind;
  element.hidden = !message;
}

function renderAuthButton() {
  authOpenButton.classList.add("button", "button-primary");
  authOpenButton.classList.remove("header-user");
  authOpenButton.textContent = "Войти";
  authOpenButton.setAttribute("aria-label", "Войти");
}

function renderHeaderUser(user) {
  authOpenButton.classList.remove("button", "button-primary");
  authOpenButton.classList.add("header-user");

  const avatar = document.createElement("img");
  avatar.src = user.avatar || "/images/avatar-placeholder.svg";
  avatar.alt = "";
  avatar.addEventListener("error", () => {
    avatar.src = "/images/avatar-placeholder.svg";
  }, { once: true });
  const name = document.createElement("span");
  name.textContent = user.name;

  authOpenButton.replaceChildren(avatar, name);
  authOpenButton.setAttribute("aria-label", "Открыть профиль " + user.name);
}

function resetOwnerPanel() {
  ownerRequest++;
  ownerProperties = [];
  ownerPanel.hidden = true;
  ownerLink.hidden = true;
  ownerList.replaceChildren();
  ownerEmpty.hidden = true;
  showNotice(ownerNotice);
}

function resetRentalPanel() {
  rentalRequest++;
  rentalMutationPending = false;
  rentalApplications = [];
  rentalPanel.hidden = true;
  rentalLink.hidden = true;
  rentalList.replaceChildren();
  rentalEmpty.hidden = true;
  refreshRentalsButton.disabled = false;
  showNotice(rentalNotice);
}

function rentalActionFor(property) {
  const related = rentalApplications.filter((rental) => rental.propertyId === property.id);
  return getRentalAction(property, currentUser, {
    ...activeRentalAvailability,
    hasApproved: activeRentalAvailability.hasApproved || related.some((rental) => rental.status === "approved"),
    hasPending: currentUser?.role === "tenant" && related.some((rental) => rental.status === "pending"),
  });
}

function syncPropertyRentalAction() {
  if (activePropertyModal && activeProperty) {
    updatePropertyRentalAction(activePropertyModal, rentalActionFor(activeProperty));
  }
}

function saveUser(user) {
  const previousId = currentUser?.id;
  const previousRole = currentUser?.role;
  currentUser = user;
  renderHeaderUser(user);

  if (user.role === "landlord") {
    ownerPanel.hidden = false;
    ownerLink.hidden = false;
    if (previousId !== user.id || previousRole !== user.role) {
      showNotice(ownerNotice);
      void loadOwnerProperties();
    }
  } else {
    resetOwnerPanel();
  }

  if (previousId !== user.id || previousRole !== user.role) {
    resetRentalPanel();
    const landlord = user.role === "landlord";
    rentalHeading.textContent = landlord ? "Входящие заявки" : "Мои заявки";
    rentalLink.textContent = rentalHeading.textContent;
    rentalDescription.textContent = landlord
      ? "Рассматривайте заявки арендаторов по вашим объявлениям."
      : "Отслеживайте решения по вашим заявкам на аренду.";
    rentalPanel.hidden = false;
    rentalLink.hidden = false;
    void loadRentalApplications();
  }
  syncPropertyRentalAction();
}

function clearUser() {
  currentUser = null;
  renderAuthButton();
  resetOwnerPanel();
  resetRentalPanel();
  closePropertyFormModal();
  closeRentalFormModal();
  syncPropertyRentalAction();
}

async function initializeUser() {
  try {
    saveUser(await getCurrentUser());
  } catch (error) {
    clearUser();
    if (error.status !== 401) console.warn("Не удалось восстановить сессию.", error.message);
  }
}

function closeActivePropertyModal() {
  activePropertyModal = closePropertyModal(activePropertyModal);
  activeProperty = null;
  activeRentalAvailability = {};
}

function closeAllModals() {
  detailRequest++;
  closeActivePropertyModal();
  closeAuthModal();
  closeProfileModal();
  closePropertyFormModal();
  closeRentalFormModal();
}

function hasPendingModal() {
  return Boolean(document.querySelector(".modal[data-pending='true']"));
}

function showCatalogMessage(message) {
  propertyList.replaceChildren();
  emptyState.hidden = false;
  emptyState.textContent = message;
  loadMoreButton.hidden = true;
}

async function loadCatalog(filters = {}, { append = false } = {}) {
  const offset = append ? nextOffset : 0;
  if (append && offset === null) return;

  const requestId = ++catalogRequest;
  if (!append) {
    detailRequest++;
    currentFilters = { ...filters };
    currentProperties = [];
    nextOffset = null;
    showCatalogMessage("Загружаем предложения...");
  }
  loadMoreButton.disabled = true;
  showNotice(catalogNotice);

  try {
    const data = await getCatalogData({ ...filters, offset });
    if (requestId !== catalogRequest) return;
    if (!Array.isArray(data.properties) ||
        (data.nextOffset !== null && (!Number.isInteger(data.nextOffset) || data.nextOffset <= offset))) {
      throw new Error("Получен неожиданный ответ каталога.");
    }

    if (append) {
      const items = new Map(currentProperties.map((item) => [item.id, item]));
      for (const item of data.properties) items.set(item.id, item);
      currentProperties = [...items.values()];
    } else {
      currentProperties = data.properties;
    }
    nextOffset = data.nextOffset;
    renderProperties(propertyList, emptyState, currentProperties);
    loadMoreButton.hidden = nextOffset === null;
  } catch (error) {
    if (requestId !== catalogRequest) return;
    if (append) {
      showNotice(catalogNotice, error.message, "error");
    } else {
      showCatalogMessage("Не удалось загрузить каталог. " + error.message);
    }
  } finally {
    if (requestId === catalogRequest) loadMoreButton.disabled = false;
  }
}

async function openDetailsModal(propertyId, button) {
  const requestId = ++detailRequest;
  button.disabled = true;
  showNotice(catalogNotice);

  try {
    const property = await getPropertyById(propertyId);
    if (requestId !== detailRequest || hasPendingModal()) return;
    closeAllModals();
    activeProperty = property;
    activeRentalAvailability = { checking: !property.isDemo && Boolean(property.ownerId) };
    activePropertyModal = openPropertyModal({
      property,
      rentalAction: rentalActionFor(property),
      onRentalAction: (action) => {
        if (action === "login") openLoginModal();
        if (action === "apply") openTenantRentalForm(property);
      },
    });
    if (activeRentalAvailability.checking) {
      void refreshPropertyAvailability(property.id, activePropertyModal);
    }
  } catch (error) {
    if (requestId === detailRequest) {
      showNotice(catalogNotice, error.message, "error");
      catalogNotice.scrollIntoView({ block: "nearest" });
    }
  } finally {
    button.disabled = false;
  }
}

async function refreshPropertyAvailability(propertyId, modal) {
  try {
    const availability = await getRentalAvailability(propertyId);
    if (modal !== activePropertyModal) return;
    if (typeof availability.hasApproved !== "boolean") throw new Error("Некорректный ответ.");
    activeRentalAvailability = { hasApproved: availability.hasApproved };
  } catch {
    if (modal !== activePropertyModal) return;
    activeRentalAvailability = { unknown: true };
  }
  syncPropertyRentalAction();
}

async function loadRentalApplications() {
  if (!currentUser) return;
  const { id, role } = currentUser;
  const requestId = ++rentalRequest;
  refreshRentalsButton.disabled = true;
  rentalList.replaceChildren();
  rentalEmpty.hidden = false;
  rentalEmpty.textContent = "Загружаем заявки...";

  try {
    const rentals = await (role === "landlord" ? getIncomingRentals() : getMyRentals());
    if (requestId !== rentalRequest || currentUser?.id !== id) return;
    if (!Array.isArray(rentals)) throw new Error("Получен неожиданный ответ сервера.");
    rentalApplications = rentals;
    renderRentalApplications(rentalList, rentalEmpty, rentals, role);
    syncPropertyRentalAction();
  } catch (error) {
    if (requestId !== rentalRequest) return;
    if (error.status === 401) {
      clearUser();
      return;
    }
    rentalEmpty.textContent = "Не удалось загрузить заявки. " + error.message;
  } finally {
    if (requestId === rentalRequest) refreshRentalsButton.disabled = false;
  }
}

function openTenantRentalForm(property) {
  if (currentUser?.role !== "tenant" || hasPendingModal()) return;
  const actorId = currentUser.id;
  openRentalFormModal({
    property,
    onBeforeOpen: closeAllModals,
    onSave: async (payload) => {
      try {
        const rental = await createRental(payload);
        if (currentUser?.id === actorId) {
          rentalApplications = [rental, ...rentalApplications.filter((item) => item.id !== rental.id)];
          showNotice(rentalNotice, "Заявка отправлена арендодателю.", "success");
          void loadRentalApplications();
        }
      } catch (error) {
        if (error.status === 401) clearUser();
        else if (error.status === 409) void loadRentalApplications();
        throw error;
      }
    },
    onSaved: () => {
      if (currentUser?.id === actorId) rentalPanel.scrollIntoView({ behavior: "smooth", block: "start" });
    },
  });
}

async function changeApplicationStatus(id, status) {
  if (!currentUser || rentalMutationPending) return;
  if (status === "approved" &&
      !window.confirm("Одобрить заявку? Остальные ожидающие заявки на этот объект будут отклонены.")) return;
  const actorId = currentUser.id;
  rentalMutationPending = true;
  const buttons = rentalList.querySelectorAll("[data-rental-status]");
  for (const button of buttons) button.disabled = true;
  showNotice(rentalNotice);

  try {
    const rental = await changeRentalStatus(id, status);
    if (currentUser?.id !== actorId) return;
    if (activeProperty?.id === rental.propertyId && status === "approved") {
      activeRentalAvailability = { hasApproved: true };
      syncPropertyRentalAction();
    }
    const messages = {
      approved: "Заявка одобрена. Остальные ожидающие заявки на объект отклонены.",
      rejected: "Заявка отклонена.",
      cancelled: "Заявка отменена.",
    };
    showNotice(rentalNotice, messages[status], "success");
    void loadRentalApplications();
  } catch (error) {
    if (currentUser?.id !== actorId) return;
    if (error.status === 401) clearUser();
    else {
      showNotice(rentalNotice, error.message, "error");
      if (error.status === 409) void loadRentalApplications();
    }
  } finally {
    if (currentUser?.id === actorId) rentalMutationPending = false;
    for (const button of buttons) button.disabled = false;
  }
}

async function loadOwnerProperties() {
  if (currentUser?.role !== "landlord") return;
  const requestId = ++ownerRequest;
  ownerList.replaceChildren();
  ownerEmpty.hidden = false;
  ownerEmpty.textContent = "Загружаем ваши объявления...";

  try {
    const properties = await getMyProperties();
    if (requestId !== ownerRequest || currentUser?.role !== "landlord") return;
    if (!Array.isArray(properties)) throw new Error("Получен неожиданный ответ сервера.");
    ownerProperties = properties;
    renderOwnerProperties(ownerList, ownerEmpty, ownerProperties);
  } catch (error) {
    if (requestId !== ownerRequest) return;
    if (error.status === 401) {
      clearUser();
      return;
    }
    ownerEmpty.textContent = "Не удалось загрузить объявления. " + error.message;
  }
}

function refreshAfterMutation(message) {
  showNotice(ownerNotice, message, "success");
  void loadOwnerProperties();
  void loadCatalog(currentFilters);
}

function openOwnerForm(property = null) {
  if (currentUser?.role !== "landlord" || hasPendingModal()) return;
  openPropertyFormModal({
    property,
    onBeforeOpen: closeAllModals,
    onSave: async (payload) => {
      try {
        if (property) {
          await updateProperty(property.id, payload);
          refreshAfterMutation("Изменения объявления сохранены.");
        } else {
          await createProperty(payload);
          refreshAfterMutation("Объявление опубликовано.");
        }
      } catch (error) {
        if (error.status === 401) clearUser();
        throw error;
      }
    },
  });
}

async function togglePublication(propertyId, button) {
  const property = ownerProperties.find((item) => item.id === propertyId);
  if (!property || currentUser?.role !== "landlord") return;
  const status = property.status === "published" ? "archived" : "published";
  button.disabled = true;
  showNotice(ownerNotice);
  try {
    await updateProperty(propertyId, { status });
    refreshAfterMutation(status === "published" ? "Объявление опубликовано." : "Объявление снято с публикации.");
  } catch (error) {
    if (error.status === 401) clearUser();
    else showNotice(ownerNotice, error.message, "error");
  } finally {
    button.disabled = false;
  }
}

const processAuthRequest = ({ mode, user }) =>
  mode === "register" ? registerUser(user) : loginUser(user);

function openLoginModal() {
  if (hasPendingModal()) return;
  openAuthModal({
    isLoginMode: true,
    onLogin: saveUser,
    onSubmit: processAuthRequest,
    onBeforeOpen: closeAllModals,
  });
}

function openCurrentUserProfile() {
  openProfileModal({
    user: currentUser,
    onSave: async (updatedUser) => {
      try {
        saveUser(await updateUserProfile(updatedUser));
      } catch (error) {
        if (error.status === 401) clearUser();
        throw error;
      }
    },
    onLogout: async () => {
      await logoutUser();
      clearUser();
    },
    onBeforeOpen: closeAllModals,
  });
}

setSearchListeners({ formElement: searchForm, showAllButton, onSearch: loadCatalog });
setPropertyCardListeners(propertyList, openDetailsModal);
setNavigationListeners(navToggle, mainNav);
setOwnerPropertyListeners(ownerList, {
  onEdit: (id) => {
    const property = ownerProperties.find((item) => item.id === id);
    if (property) openOwnerForm(property);
  },
  onToggle: togglePublication,
});
newPropertyButton.addEventListener("click", () => openOwnerForm());
loadMoreButton.addEventListener("click", () => loadCatalog(currentFilters, { append: true }));
setRentalApplicationListeners(rentalList, changeApplicationStatus);
refreshRentalsButton.addEventListener("click", () => loadRentalApplications());

authOpenButton.addEventListener("click", () => {
  if (hasPendingModal()) return;
  if (currentUser) {
    openCurrentUserProfile();
    return;
  }

  openLoginModal();
});

document.addEventListener("click", (event) => {
  if (event.target.closest("[data-property-modal-close]")) closeActivePropertyModal();
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeAllModals();
});

renderAuthButton();
authOpenButton.disabled = true;
void initializeUser().finally(() => { authOpenButton.disabled = false; });
void loadCatalog();
