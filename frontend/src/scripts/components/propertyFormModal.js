let activeModal = null;

const template = `
  <div class="modal__overlay" data-property-form-close></div>
  <div class="modal__content property-form-modal">
    <button class="modal__close" type="button" aria-label="Закрыть окно" data-property-form-close>×</button>
    <div class="modal__body">
      <h2 class="property-form__title" id="property-form-title"></h2>
      <p class="property-form__intro">Заполните основные характеристики жилья. Дополнительные параметры можно оставить пустыми.</p>
      <p class="property-form__message" role="status" hidden></p>
      <form class="property-form">
        <div class="property-form__grid">
          <label class="property-form__field property-form__field--wide">
            <span>Название объявления</span>
            <input name="title" required minlength="3" maxlength="120" placeholder="Например, квартира рядом с метро">
          </label>
          <label class="property-form__field property-form__field--wide">
            <span>Адрес или район</span>
            <input name="location" required minlength="3" maxlength="160" placeholder="Город, район, улица">
          </label>
          <label class="property-form__field">
            <span>Тип недвижимости</span>
            <select name="type" required>
              <option value="Квартира">Квартира</option>
              <option value="Студия">Студия</option>
              <option value="Пентхаус">Пентхаус</option>
              <option value="Апартаменты">Апартаменты</option>
            </select>
          </label>
          <label class="property-form__field">
            <span>Аренда в месяц, ₽</span>
            <input name="monthlyRent" type="number" required min="1" max="10000000" step="1">
          </label>
          <label class="property-form__field">
            <span>Количество комнат</span>
            <input name="rooms" type="number" required min="1" max="20" step="1">
          </label>
          <label class="property-form__field">
            <span>Количество санузлов</span>
            <input name="bathrooms" type="number" required min="1" max="10" step="1">
          </label>
          <label class="property-form__field">
            <span>Площадь, м²</span>
            <input name="area" type="number" required min="1" max="10000" step="0.01">
          </label>
          <label class="property-form__field">
            <span>Год постройки</span>
            <input name="year" type="number" min="1800" max="2100" step="1">
          </label>
          <label class="property-form__field">
            <span>Этаж</span>
            <input name="floor" maxlength="50" placeholder="5 из 12">
          </label>
          <label class="property-form__field">
            <span>Состояние</span>
            <input name="condition" maxlength="100" placeholder="После ремонта">
          </label>
          <label class="property-form__field property-form__field--wide">
            <span>Парковка</span>
            <input name="parking" maxlength="100" placeholder="Во дворе">
          </label>
          <label class="property-form__field property-form__field--wide">
            <span>Описание</span>
            <textarea name="description" required minlength="10" maxlength="2000" rows="4" placeholder="Расскажите об объекте и условиях аренды"></textarea>
          </label>
          <label class="property-form__field property-form__field--wide">
            <span>Преимущества</span>
            <textarea name="benefits" maxlength="1010" rows="3" placeholder="До 10 преимуществ, по одному в строке"></textarea>
          </label>
          <label class="property-form__field property-form__field--wide">
            <span>Ссылка на фотографию (необязательно)</span>
            <input name="image" type="url" maxlength="2048" placeholder="https://...">
          </label>
        </div>
        <div class="modal__actions property-form__actions">
          <button class="button button-primary" type="submit"></button>
          <button class="button button-muted" type="button" data-property-form-close>Отмена</button>
        </div>
      </form>
    </div>
  </div>
`;

export function buildPropertyPayload(values) {
  const text = (name) => String(values[name] ?? "").trim();
  const optional = (name) => text(name) || null;
  return {
    title: text("title"),
    location: text("location"),
    type: text("type"),
    monthlyRent: Number(values.monthlyRent),
    rooms: Number(values.rooms),
    bathrooms: Number(values.bathrooms),
    area: Number(values.area),
    year: text("year") ? Number(values.year) : null,
    floor: optional("floor"),
    condition: optional("condition"),
    parking: optional("parking"),
    description: text("description"),
    benefits: String(values.benefits ?? "").split(/\r?\n/).map((item) => item.trim()).filter(Boolean),
    image: optional("image"),
  };
}

function fillForm(form, property) {
  const values = {
    type: "Квартира",
    rooms: 1,
    bathrooms: 1,
    ...property,
    benefits: (property?.benefits || []).join("\n"),
  };
  for (const field of form.elements) {
    if (field.name && Object.hasOwn(values, field.name)) {
      field.value = values[field.name] ?? "";
    }
  }
}

export function openPropertyFormModal({ property = null, onSave, onBeforeOpen } = {}) {
  if (activeModal?.dataset.pending === "true") return;
  onBeforeOpen?.();
  closePropertyFormModal();

  const modal = document.createElement("div");
  modal.className = "modal is-open";
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-modal", "true");
  modal.setAttribute("aria-labelledby", "property-form-title");
  modal.innerHTML = template;
  const form = modal.querySelector(".property-form");
  const submit = form.querySelector("[type=submit]");
  const message = modal.querySelector(".property-form__message");
  const label = property ? "Сохранить изменения" : "Опубликовать объявление";
  modal.querySelector("#property-form-title").textContent =
    property ? "Редактирование объявления" : "Новое объявление";
  submit.textContent = label;
  fillForm(form, property);

  modal.addEventListener("click", (event) => {
    if (event.target.closest("[data-property-form-close]")) closePropertyFormModal();
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (modal.dataset.pending === "true" || !form.reportValidity()) return;
    modal.dataset.pending = "true";
    message.hidden = true;
    submit.disabled = true;
    submit.textContent = "Сохраняем...";
    try {
      await onSave(buildPropertyPayload(Object.fromEntries(new FormData(form))));
      delete modal.dataset.pending;
      closePropertyFormModal();
    } catch (error) {
      message.textContent = error.message || "Не удалось сохранить объявление.";
      message.hidden = false;
      message.scrollIntoView({ block: "nearest" });
    } finally {
      delete modal.dataset.pending;
      submit.disabled = false;
      submit.textContent = label;
    }
  });

  activeModal = modal;
  document.body.append(modal);
  document.body.classList.add("modal-lock");
  form.elements.title.focus();
}

export function closePropertyFormModal() {
  if (!activeModal || activeModal.dataset.pending === "true") return;
  activeModal.remove();
  activeModal = null;
  document.body.classList.remove("modal-lock");
}
