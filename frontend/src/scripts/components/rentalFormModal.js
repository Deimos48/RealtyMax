import { formatRent } from "./format.js";

let activeModal = null;

const template = `
  <div class="modal__overlay" data-rental-form-close></div>
  <div class="modal__content rental-form-modal">
    <button class="modal__close" type="button" aria-label="Закрыть окно" data-rental-form-close>×</button>
    <div class="modal__body">
      <h2 class="property-form__title" id="rental-form-title">Заявка на аренду</h2>
      <div class="rental-form__property">
        <strong data-field="title"></strong>
        <span data-field="location"></span>
        <b data-field="rent"></b>
      </div>
      <p class="property-form__intro">Добавьте сообщение арендодателю, если хотите уточнить условия или сообщить о желаемом времени заселения.</p>
      <p class="property-form__message" role="status" hidden></p>
      <form class="rental-form">
        <label class="property-form__field">
          <span>Сообщение (необязательно)</span>
          <textarea name="message" maxlength="1000" rows="5" placeholder="Например, хотел бы уточнить условия длительной аренды"></textarea>
        </label>
        <div class="modal__actions property-form__actions">
          <button type="submit" class="button button-primary">Отправить заявку</button>
          <button type="button" class="button button-muted" data-rental-form-close>Отмена</button>
        </div>
      </form>
    </div>
  </div>
`;

export const buildRentalPayload = (propertyId, message) => ({
  propertyId,
  message: String(message ?? "").trim(),
});

export function openRentalFormModal({ property, onSave, onSaved, onBeforeOpen }) {
  if (activeModal?.dataset.pending === "true") return;
  onBeforeOpen?.();
  closeRentalFormModal();

  const modal = document.createElement("div");
  modal.className = "modal is-open";
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-modal", "true");
  modal.setAttribute("aria-labelledby", "rental-form-title");
  modal.innerHTML = template;
  modal.querySelector('[data-field="title"]').textContent = property.title;
  modal.querySelector('[data-field="location"]').textContent = property.location;
  modal.querySelector('[data-field="rent"]').textContent = formatRent(property.monthlyRent) + " / мес.";
  const form = modal.querySelector(".rental-form");
  const submit = form.querySelector("[type=submit]");
  const message = modal.querySelector(".property-form__message");

  modal.addEventListener("click", (event) => {
    if (event.target.closest("[data-rental-form-close]")) closeRentalFormModal();
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (modal.dataset.pending === "true" || !form.reportValidity()) return;
    modal.dataset.pending = "true";
    message.hidden = true;
    submit.disabled = true;
    submit.textContent = "Отправляем...";
    try {
      await onSave(buildRentalPayload(property.id, form.elements.message.value));
      delete modal.dataset.pending;
      closeRentalFormModal();
      onSaved?.();
    } catch (error) {
      message.textContent = error.message || "Не удалось отправить заявку.";
      message.hidden = false;
      message.scrollIntoView({ block: "nearest" });
    } finally {
      delete modal.dataset.pending;
      submit.disabled = false;
      submit.textContent = "Отправить заявку";
    }
  });

  activeModal = modal;
  document.body.append(modal);
  document.body.classList.add("modal-lock");
  form.elements.message.focus();
}

export function closeRentalFormModal() {
  if (!activeModal || activeModal.dataset.pending === "true") return;
  activeModal.remove();
  activeModal = null;
  document.body.classList.remove("modal-lock");
}
