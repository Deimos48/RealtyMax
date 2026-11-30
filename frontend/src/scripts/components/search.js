const matchesPrice = (property, range) => {
  if (range === "low") {
    return property.monthlyRent < 50000;
  }

  if (range === "medium") {
    return property.monthlyRent >= 50000 && property.monthlyRent <= 100000;
  }

  if (range === "high") {
    return property.monthlyRent > 100000;
  }

  return true;
};

export const filterProperties = (properties, { type = "all", price = "all", rooms = "all" } = {}) =>
  properties.filter((property) => {
    const typeMatch = type === "all" || property.type === type;
    const priceMatch = matchesPrice(property, price);
    const roomsMatch =
      rooms === "all" ||
      (rooms === "3" ? property.rooms >= 3 : property.rooms === Number(rooms));

    return typeMatch && priceMatch && roomsMatch;
  });

export const getFilteredProperties = (properties, formElement) =>
  filterProperties(properties, Object.fromEntries(new FormData(formElement)));

export const setSearchListeners = ({ formElement, showAllButton, properties, renderItems }) => {
  const applyFilters = () => renderItems(getFilteredProperties(properties, formElement));

  formElement.addEventListener("submit", (event) => {
    event.preventDefault();
    applyFilters();
  });

  formElement.addEventListener("change", applyFilters);

  formElement.addEventListener("reset", () => {
    window.setTimeout(() => renderItems(properties), 0);
  });

  showAllButton.addEventListener("click", () => {
    formElement.reset();
    renderItems(properties);
    document.querySelector("#properties").scrollIntoView({ behavior: "smooth", block: "start" });
  });
};
