import { clearValidation, enableValidation, validateForm } from "./validation.js";

const validationSettings = {
  formSelector: ".auth-form",
  inputSelector: ".auth-form__input",
  submitButtonSelector: ".auth-form__submit",
  inactiveButtonClass: "button-disabled",
  inputErrorClass: "is-invalid",
  errorClass: "auth-form__error_visible",
};

let activeAuthModal = null;
let handleLogin = null;
let handleSubmitRequest = null;

const getAuthModalTemplate = (isLoginMode) => `
  <div class="modal__overlay" data-auth-close></div>
  <div class="modal__content auth-modal">
    <button class="modal__close" type="button" aria-label="Закрыть окно" data-auth-close>×</button>
    <div class="auth-modal__body">
      <div class="auth-modal__header">
        <div class="auth-modal__icon" aria-hidden="true">👤</div>
        <h2 class="auth-modal__title" id="auth-modal-title">${isLoginMode ? "Вход" : "Регистрация"}</h2>
        <p class="auth-modal__subtitle">${isLoginMode ? "Войдите в свой аккаунт" : "Создайте новый аккаунт"}</p>
      </div>

      <p class="auth-modal__message" data-auth-message role="status"></p>

      <form class="auth-form" novalidate>
        ${isLoginMode ? "" : `
          <div class="auth-form__field">
            <label for="auth-name">Имя</label>
            <div class="auth-form__input-wrap">
              <span class="auth-form__icon" aria-hidden="true">👤</span>
              <input class="auth-form__input" id="auth-name" type="text" name="name" placeholder="Введите ваше имя" autocomplete="name" required minlength="2" maxlength="100">
            </div>
            <span class="auth-form__error" id="auth-name-error"></span>
          </div>

          <div class="auth-form__field">
            <label for="auth-role">Тип аккаунта</label>
            <select class="auth-form__input" id="auth-role" name="role" required>
              <option value="tenant">Арендатор</option>
              <option value="landlord">Арендодатель</option>
            </select>
            <span class="auth-form__error" id="auth-role-error"></span>
          </div>
        `}

        <div class="auth-form__field">
          <label for="auth-email">Email</label>
          <div class="auth-form__input-wrap">
            <span class="auth-form__icon" aria-hidden="true">@</span>
            <input class="auth-form__input" id="auth-email" type="email" name="email" placeholder="example@mail.com" autocomplete="email" required maxlength="254" data-error-message="Введите email в формате example@mail.com.">
          </div>
          <span class="auth-form__error" id="auth-email-error"></span>
        </div>

        <div class="auth-form__field">
          <label for="auth-password">Пароль</label>
          <div class="auth-form__input-wrap">
            <span class="auth-form__icon" aria-hidden="true">🔒</span>
            <input class="auth-form__input" id="auth-password" type="password" name="password" placeholder="Введите пароль" autocomplete="${isLoginMode ? "current-password" : "new-password"}" required minlength="8" maxlength="128">
            <button class="auth-form__toggle-password" type="button" data-password-toggle aria-label="Показать пароль">👁</button>
          </div>
          <span class="auth-form__error" id="auth-password-error"></span>
        </div>

        <button class="button button-primary auth-form__submit" type="submit">${isLoginMode ? "Войти" : "Зарегистрироваться"}</button>
      </form>

      <p class="auth-modal__switch">
        ${isLoginMode ? "Нет аккаунта?" : "Уже есть аккаунт?"}
        <button class="auth-modal__switch-button" type="button" data-auth-switch>${isLoginMode ? "Зарегистрироваться" : "Войти"}</button>
      </p>
    </div>
  </div>
`;

const createAuthModal = (isLoginMode) => {
  const modal = document.createElement("div");
  modal.className = "modal is-open";
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-modal", "true");
  modal.setAttribute("aria-labelledby", "auth-modal-title");
  modal.dataset.mode = isLoginMode ? "login" : "register";
  modal.innerHTML = getAuthModalTemplate(isLoginMode);
  return modal;
};

const showAuthMessage = (messageText) => {
  const message = activeAuthModal?.querySelector("[data-auth-message]");

  if (message) {
    message.textContent = messageText;
    message.classList.add("is-visible");
  }
};

const prepareValidation = () => {
  const form = activeAuthModal.querySelector(".auth-form");

  enableValidation(validationSettings, activeAuthModal);
  clearValidation(form, validationSettings);
};

const switchAuthMode = () => {
  if (activeAuthModal.dataset.pending === "true") {
    return;
  }
  const nextModeIsLogin = activeAuthModal.dataset.mode !== "login";

  activeAuthModal.dataset.mode = nextModeIsLogin ? "login" : "register";
  activeAuthModal.innerHTML = getAuthModalTemplate(nextModeIsLogin);
  prepareValidation();
  activeAuthModal.querySelector(nextModeIsLogin ? "input[name='email']" : "input[name='name']").focus();
};

const togglePasswordVisibility = (button) => {
  const input = button.parentElement.querySelector("input");
  const shouldShow = input.type === "password";

  input.type = shouldShow ? "text" : "password";
  button.textContent = shouldShow ? "🙈" : "👁";
  button.setAttribute("aria-label", shouldShow ? "Скрыть пароль" : "Показать пароль");
};

const submitAuthForm = async (form) => {
  if (activeAuthModal.dataset.pending === "true" || !validateForm(form, validationSettings)) {
    return;
  }

  const submittedModal = activeAuthModal;
  const mode = submittedModal.dataset.mode;
  const user = {
    email: form.elements.email.value.trim(),
    password: form.elements.password.value,
  };

  if (mode === "register") {
    user.name = form.elements.name.value.trim();
    user.role = form.elements.role.value;
  }

  const submitButton = form.querySelector(".auth-form__submit");
  const defaultButtonText = submitButton.textContent;
  const onLogin = handleLogin;
  const onSubmit = handleSubmitRequest;
  submittedModal.dataset.pending = "true";
  submitButton.textContent = "Отправляем...";
  submitButton.disabled = true;

  try {
    const profile = await onSubmit({ mode, user });

    onLogin?.(profile);
    if (activeAuthModal === submittedModal) {
      submittedModal.dataset.pending = "false";
      closeAuthModal();
    }
  } catch (error) {
    if (activeAuthModal === submittedModal) {
      showAuthMessage(error instanceof Error ? error.message : String(error));
      submitButton.textContent = defaultButtonText;
      submitButton.disabled = false;
    }
  } finally {
    delete submittedModal.dataset.pending;
  }
};

const setAuthModalListeners = () => {
  activeAuthModal.addEventListener("click", (event) => {
    if (event.target.closest("[data-auth-close]")) {
      closeAuthModal();
      return;
    }

    if (event.target.closest("[data-auth-switch]")) {
      switchAuthMode();
      return;
    }

    const passwordToggle = event.target.closest("[data-password-toggle]");
    if (passwordToggle) {
      togglePasswordVisibility(passwordToggle);
    }
  });

  activeAuthModal.addEventListener("submit", (event) => {
    if (event.target.classList.contains("auth-form")) {
      event.preventDefault();
      submitAuthForm(event.target);
    }
  });
};

export const openAuthModal = ({ isLoginMode = true, onLogin, onSubmit, onBeforeOpen } = {}) => {
  onBeforeOpen?.();
  closeAuthModal();

  handleLogin = onLogin;
  handleSubmitRequest = onSubmit;
  activeAuthModal = createAuthModal(isLoginMode);
  document.body.append(activeAuthModal);
  document.body.classList.add("modal-lock");
  setAuthModalListeners();
  prepareValidation();
  activeAuthModal.querySelector(isLoginMode ? "input[name='email']" : "input[name='name']").focus();
};

export const closeAuthModal = () => {
  if (!activeAuthModal || activeAuthModal.dataset.pending === "true") {
    return;
  }

  activeAuthModal.remove();
  activeAuthModal = null;
  handleLogin = null;
  handleSubmitRequest = null;
  document.body.classList.remove("modal-lock");
};
