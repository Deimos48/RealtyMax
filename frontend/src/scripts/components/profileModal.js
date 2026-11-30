import { clearValidation, enableValidation, validateForm } from "./validation.js";

const validationSettings = {
  formSelector: ".profile-form",
  inputSelector: ".profile-form__input",
  submitButtonSelector: ".profile-form__submit",
  inactiveButtonClass: "button-disabled",
  inputErrorClass: "is-invalid",
  errorClass: "profile-form__error_visible",
};

let activeProfileModal = null;
let handleSave = null;
let handleLogout = null;

const getProfileModalTemplate = () => `
  <div class="modal__overlay" data-profile-close></div>
  <div class="modal__content profile-modal">
    <button class="modal__close" type="button" aria-label="Закрыть окно" data-profile-close>×</button>
    <div class="profile-modal__body">
      <div class="profile-modal__header">
        <img class="profile-modal__avatar" alt="">
        <div>
          <h2 class="profile-modal__title" id="profile-modal-title">Профиль</h2>
          <p class="profile-modal__email"></p>
        </div>
      </div>

      <p class="profile-modal__message" role="status" hidden></p>
      <form class="profile-form" novalidate>
        <div class="profile-form__field">
          <label for="profile-name">Имя</label>
          <input class="profile-form__input" id="profile-name" type="text" name="name" required minlength="2" maxlength="100">
          <span class="profile-form__error" id="profile-name-error"></span>
        </div>

        <div class="profile-form__field">
          <label for="profile-avatar">Ссылка на аватар</label>
          <input class="profile-form__input" id="profile-avatar" type="url" name="avatar" placeholder="https://...">
          <span class="profile-form__error" id="profile-avatar-error"></span>
        </div>

        <div class="profile-modal__actions">
          <button class="button button-primary profile-form__submit" type="submit">Сохранить</button>
          <button class="button profile-modal__logout" type="button" data-profile-logout>Выйти</button>
        </div>
      </form>
    </div>
  </div>
`;

const createProfileModal = (user) => {
  const modal = document.createElement("div");
  modal.className = "modal is-open";
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-modal", "true");
  modal.setAttribute("aria-labelledby", "profile-modal-title");
  modal.innerHTML = getProfileModalTemplate();

  modal.querySelector(".profile-modal__avatar").src = user.avatar || "/images/avatar-placeholder.svg";
  modal.querySelector(".profile-modal__email").textContent = user.email;
  modal.querySelector("#profile-name").value = user.name;
  modal.querySelector("#profile-avatar").value = user.avatar || "";

  return modal;
};

const prepareValidation = () => {
  const form = activeProfileModal.querySelector(".profile-form");

  enableValidation(validationSettings, activeProfileModal);
  clearValidation(form, validationSettings);
};

const submitProfileForm = async (form) => {
  if (!validateForm(form, validationSettings)) {
    return;
  }

  const submittedModal = activeProfileModal;
  const submitButton = form.querySelector(".profile-form__submit");
  const updatedUser = {
    name: form.elements.name.value.trim(),
    avatar: form.elements.avatar.value.trim(),
  };

  submitButton.disabled = true;

  try {
    await handleSave?.(updatedUser);

    if (activeProfileModal === submittedModal) {
      closeProfileModal();
    }
  } catch (error) {
    if (activeProfileModal === submittedModal) {
      const message = submittedModal.querySelector(".profile-modal__message");
      message.textContent = error instanceof Error ? error.message : String(error);
      message.hidden = false;
      submitButton.disabled = false;
    }
  }
};

const setProfileModalListeners = () => {
  activeProfileModal.addEventListener("click", (event) => {
    if (event.target.closest("[data-profile-close]")) {
      closeProfileModal();
      return;
    }

    if (event.target.closest("[data-profile-logout]")) {
      handleLogout?.();
      closeProfileModal();
    }
  });

  activeProfileModal.addEventListener("submit", (event) => {
    if (event.target.classList.contains("profile-form")) {
      event.preventDefault();
      submitProfileForm(event.target);
    }
  });
};

export const openProfileModal = ({ user, onSave, onLogout, onBeforeOpen } = {}) => {
  if (!user) {
    return;
  }

  onBeforeOpen?.();
  closeProfileModal();

  handleSave = onSave;
  handleLogout = onLogout;
  activeProfileModal = createProfileModal(user);
  document.body.append(activeProfileModal);
  document.body.classList.add("modal-lock");
  setProfileModalListeners();
  prepareValidation();
  activeProfileModal.querySelector("input[name='name']").focus();
};

export const closeProfileModal = () => {
  if (!activeProfileModal) {
    return;
  }

  activeProfileModal.remove();
  activeProfileModal = null;
  handleSave = null;
  handleLogout = null;
  document.body.classList.remove("modal-lock");
};
