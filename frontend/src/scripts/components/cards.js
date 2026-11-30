import { formatRent } from "./format.js";

export const createPropertyCard = (property) => {
  const card = document.createElement("article");
  card.className = "property-card";
  card.innerHTML = `
    <div class="property-image">
      <img loading="lazy" alt="">
      <span class="badge" data-field="type"></span>
    </div>
    <div class="property-body">
      <h3 data-field="title"></h3>
      <p class="property-location" data-field="location"></p>
      <p class="property-demo" hidden>Демонстрационное объявление</p>
      <div class="property-meta">
        <span data-field="rooms"></span>
        <span data-field="bathrooms"></span>
        <span data-field="area"></span>
      </div>
      <div class="property-footer">
        <div class="price"><span data-field="price"></span><small>в месяц</small></div>
        <button class="button button-primary" type="button" data-property-id>Подробнее</button>
      </div>
    </div>
  `;

  const image = card.querySelector("img");
  image.src = property.image || "/images/property-placeholder.svg";
  image.alt = property.title;
  image.addEventListener("error", () => {
    image.src = "/images/property-placeholder.svg";
  }, { once: true });
  card.querySelector(".property-demo").hidden = !property.isDemo;

  const fields = {
    type: property.type,
    title: property.title,
    location: "⌖ " + property.location,
    rooms: property.rooms + " комн.",
    bathrooms: property.bathrooms + " сануз.",
    area: property.area + " м²",
    price: formatRent(property.monthlyRent),
  };

  for (const [name, value] of Object.entries(fields)) {
    card.querySelector(`[data-field="${name}"]`).textContent = value;
  }

  card.querySelector("[data-property-id]").dataset.propertyId = property.id;

  return card;
};

export const renderProperties = (propertyListElement, emptyStateElement, items) => {
  propertyListElement.replaceChildren(...items.map(createPropertyCard));
  emptyStateElement.hidden = items.length > 0;

  if (items.length === 0) {
    emptyStateElement.textContent = "По выбранным фильтрам ничего не найдено.";
  }
};

export const setPropertyCardListeners = (propertyListElement, onDetailsClick) => {
  propertyListElement.addEventListener("click", (event) => {
    const detailsButton = event.target.closest("[data-property-id]");

    if (detailsButton) {
      onDetailsClick(detailsButton.dataset.propertyId, detailsButton);
    }
  });
};
