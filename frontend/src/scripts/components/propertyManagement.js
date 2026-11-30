import { createPropertyCard } from "./cards.js";

function ownerButton(property, action, label, className) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "button " + className;
  button.dataset.ownerAction = action;
  button.dataset.propertyId = property.id;
  button.textContent = label;
  return button;
}

export function createOwnerPropertyCard(property) {
  const card = createPropertyCard(property);
  card.classList.add("owner-card");
  const status = document.createElement("p");
  status.className = "owner-card-status";
  status.dataset.status = property.status;
  status.textContent = property.status === "published" ? "Опубликовано" : "В архиве";
  const footer = card.querySelector(".property-footer");
  footer.before(status);
  footer.querySelector("button").remove();

  const actions = document.createElement("div");
  actions.className = "owner-card-actions";
  actions.append(
    ownerButton(property, "edit", "Редактировать", "button-primary"),
    ownerButton(property, "toggle",
      property.status === "published" ? "Снять с публикации" : "Опубликовать",
      "button-muted",
    ),
  );
  footer.append(actions);
  return card;
}

export function renderOwnerProperties(container, empty, properties) {
  container.replaceChildren(...properties.map(createOwnerPropertyCard));
  empty.textContent = "У вас пока нет объявлений.";
  empty.hidden = properties.length > 0;
}

export function setOwnerPropertyListeners(container, { onEdit, onToggle }) {
  container.addEventListener("click", (event) => {
    const button = event.target.closest("[data-owner-action]");
    if (!button) return;
    if (button.dataset.ownerAction === "edit") {
      onEdit(button.dataset.propertyId);
    } else if (button.dataset.ownerAction === "toggle") {
      onToggle(button.dataset.propertyId, button);
    }
  });
}
