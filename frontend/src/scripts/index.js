import { getCatalogData, loginUser, registerUser, getCurrentUser, updateUserProfile, logoutUser } from "./components/api.js";
import { renderProperties, setPropertyCardListeners } from "./components/cards.js";
import { setSearchListeners } from "./components/search.js";
import { closePropertyModal, openPropertyModal } from "./components/propertyModal.js";
import { closeAuthModal, openAuthModal } from "./components/authModal.js";
import { closeProfileModal, openProfileModal } from "./components/profileModal.js";
import { setNavigationListeners } from "./components/navigation.js";

const propertyList = document.querySelector("#property-list");
const emptyState = document.querySelector("#empty-state");
const searchForm = document.querySelector("#search-form");
const showAllButton = document.querySelector("#show-all");
const navToggle = document.querySelector(".nav-toggle");
const mainNav = document.querySelector(".main-nav");
const authOpenButton = document.querySelector("#auth-open-button");

let activePropertyModal = null;
let currentProperties = [];
let currentUser = null;

const renderItems = (items) => renderProperties(propertyList, emptyState, items);

const showCatalogMessage = (message) => {
  propertyList.replaceChildren();
  emptyState.hidden = false;
  emptyState.textContent = message;
};

const saveUser = (user) => {
  currentUser = user;
  renderHeaderUser(user);
};

const clearUser = () => {
  currentUser = null;
  renderAuthButton();
};

const initializeUser = async () => {
  try {
    saveUser(await getCurrentUser());
  } catch (error) {
    clearUser();
    if (error.status !== 401) {
      console.warn("Не удалось восстановить сессию.", error.message);
    }
  }
};

const closeActivePropertyModal = () => {
  activePropertyModal = closePropertyModal(activePropertyModal);
};

const closeAllModals = () => {
  closeActivePropertyModal();
  closeAuthModal();
  closeProfileModal();
};

const openDetailsModal = (propertyId) => {
  activePropertyModal = openPropertyModal({
    propertyId,
    properties: currentProperties,
    onBeforeOpen: closeAllModals,
  });
};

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
  const name = document.createElement("span");
  name.textContent = user.name;

  authOpenButton.replaceChildren(avatar, name);
  authOpenButton.setAttribute("aria-label", "Открыть профиль " + user.name);
}

const processAuthRequest = ({ mode, user }) =>
  mode === "register" ? registerUser(user) : loginUser(user);

const openCurrentUserProfile = () => {
  openProfileModal({
    user: currentUser,
    onSave: async (updatedUser) => {
      try {
        saveUser(await updateUserProfile(updatedUser));
      } catch (error) {
        if (error.status === 401) {
          clearUser();
        }
        throw error;
      }
    },
    onLogout: async () => {
      await logoutUser();
      clearUser();
    },
    onBeforeOpen: closeAllModals,
  });
};

const initializeCatalog = async () => {
  showCatalogMessage("Загружаем предложения...");

  try {
    const catalogData = await getCatalogData();
    currentProperties = catalogData.properties || [];
    renderItems(currentProperties);
  } catch (error) {
    console.error("Не удалось загрузить каталог.", error);
    showCatalogMessage("Не удалось загрузить каталог.");
    return;
  }

  setSearchListeners({
    formElement: searchForm,
    showAllButton,
    properties: currentProperties,
    renderItems,
  });
};

renderAuthButton();
// Не задерживаем отображение каталога при восстановлении серверной сессии.
authOpenButton.disabled = true;
const userInitialization = initializeUser().finally(() => {
  authOpenButton.disabled = false;
});
await initializeCatalog();

setPropertyCardListeners(propertyList, openDetailsModal);
setNavigationListeners(navToggle, mainNav);

authOpenButton.addEventListener("click", () => {
  if (currentUser) {
    openCurrentUserProfile();
    return;
  }

  openAuthModal({
    isLoginMode: true,
    onLogin: saveUser,
    onSubmit: processAuthRequest,
    onBeforeOpen: closeAllModals,
  });
});

document.addEventListener("click", (event) => {
  if (event.target.closest("[data-property-modal-close]")) {
    closeActivePropertyModal();
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    closeAllModals();
  }
});

await userInitialization;
