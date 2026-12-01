import { formatRent } from "./format.js";

export function updatePropertyRentalAction(modal, action) {
  const button = modal.querySelector("[data-rental-action]");
  button.textContent = action.label;
  button.disabled = action.disabled;
  button.classList.toggle("button-disabled", action.disabled);
  button.dataset.rentalAction = action.action;
  modal.querySelector(".modal__availability-note").textContent = action.note;
}

export const createPropertyModal = (property, rentalAction = {
  label: "Подать заявку на аренду", disabled: true, note: "", action: "",
}, onRentalAction) => {
  const modal = document.createElement("div");
  modal.className = "modal is-open";
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-modal", "true");
  modal.setAttribute("aria-labelledby", "property-modal-title");
  modal.innerHTML = `
    <div class="modal__overlay" data-property-modal-close></div>
    <div class="modal__content">
      <button class="modal__close" type="button" aria-label="Закрыть окно" data-property-modal-close>×</button>
      <div class="modal__image">
        <img alt="">
        <span class="badge" data-field="type"></span>
      </div>
      <div class="modal__body">
        <div class="modal__top">
          <div>
            <h2 class="modal__title" id="property-modal-title" data-field="title"></h2>
            <div class="modal__location" data-field="location"></div>
          </div>
          <div>
            <div class="modal__price" data-field="price"></div>
            <div class="modal__price-caption">Арендная плата в месяц</div>
          </div>
        </div>

        <div class="modal__stats">
          <div class="modal__stat"><strong data-field="rooms"></strong><span>Комнаты</span></div>
          <div class="modal__stat"><strong data-field="bathrooms"></strong><span>Санузлы</span></div>
          <div class="modal__stat"><strong data-field="area"></strong><span>м²</span></div>
        </div>

        <section class="modal__section">
          <h3>Описание</h3>
          <p class="modal__text" data-field="description"></p>
        </section>

        <section class="modal__section">
          <h3>Характеристики</h3>
          <div class="modal__details">
            <div class="modal__detail"><div class="modal__detail-label">Год постройки</div><div class="modal__detail-value" data-field="year"></div></div>
            <div class="modal__detail"><div class="modal__detail-label">Этаж</div><div class="modal__detail-value" data-field="floor"></div></div>
            <div class="modal__detail"><div class="modal__detail-label">Состояние</div><div class="modal__detail-value" data-field="condition"></div></div>
            <div class="modal__detail"><div class="modal__detail-label">Парковка</div><div class="modal__detail-value" data-field="parking"></div></div>
          </div>
        </section>

        <section class="modal__benefits">
          <h3>Преимущества</h3>
          <ul></ul>
        </section>

        <p class="modal__availability-note"></p>
        <div class="modal__actions">
          <button class="button button-primary" type="button" data-rental-action>Подать заявку на аренду</button>
          <button class="button modal__secondary-button" type="button" data-property-modal-close>Закрыть</button>
        </div>
      </div>
    </div>
  `;

  const image = modal.querySelector("img");
  image.src = property.image || "/images/property-placeholder.svg";
  image.alt = property.title;
  image.addEventListener("error", () => {
    image.src = "/images/property-placeholder.svg";
  }, { once: true });
  updatePropertyRentalAction(modal, rentalAction);
  const rentalButton = modal.querySelector("[data-rental-action]");
  rentalButton.addEventListener("click", () => {
    if (!rentalButton.disabled) onRentalAction?.(rentalButton.dataset.rentalAction);
  });

  const fields = {
    type: property.type,
    title: property.title,
    location: "⌖ " + property.location,
    price: formatRent(property.monthlyRent),
    rooms: property.rooms,
    bathrooms: property.bathrooms,
    area: property.area,
    description: property.description || "Описание отсутствует.",
    year: property.year,
    floor: property.floor,
    condition: property.condition,
    parking: property.parking,
  };

  for (const [name, value] of Object.entries(fields)) {
    modal.querySelector(`[data-field="${name}"]`).textContent = value ?? "—";
  }

  const benefitsList = modal.querySelector(".modal__benefits ul");
  modal.querySelector(".modal__benefits").hidden = !property.benefits?.length;
  for (const benefit of property.benefits || []) {
    const item = document.createElement("li");
    item.textContent = benefit;
    benefitsList.append(item);
  }

  return modal;
};

export const openPropertyModal = ({ property, rentalAction, onRentalAction, onBeforeOpen }) => {
  if (!property) {
    return null;
  }

  onBeforeOpen?.();

  const modal = createPropertyModal(property, rentalAction, onRentalAction);
  document.body.append(modal);
  document.body.classList.add("modal-lock");
  modal.querySelector(".modal__close").focus();

  return modal;
};

export const closePropertyModal = (modal) => {
  if (!modal) {
    return null;
  }

  modal.remove();
  document.body.classList.remove("modal-lock");
  return null;
};
