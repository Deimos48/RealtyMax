// Преобразуем значения формы в параметры серверного поиска, а не фильтруем массив в браузере.
export function buildSearchFilters({ type = "all", price = "all", rooms = "all", location = "" } = {}) {
  const filters = {};
  if (type !== "all") filters.type = type;
  if (location.trim()) filters.location = location.trim();
  if (price === "low") filters.maxRent = 49999;
  if (price === "medium") {
    filters.minRent = 50000;
    filters.maxRent = 100000;
  }
  if (price === "high") filters.minRent = 100001;
  if (rooms === "3") filters.minRooms = 3;
  else if (rooms !== "all") filters.rooms = Number(rooms);
  return filters;
}

export const getSearchFilters = (formElement) =>
  buildSearchFilters(Object.fromEntries(new FormData(formElement)));

export const setSearchListeners = ({ formElement, showAllButton, onSearch }) => {
  const applyFilters = () => onSearch(getSearchFilters(formElement));

  formElement.addEventListener("submit", (event) => {
    event.preventDefault();
    applyFilters();
  });

  formElement.addEventListener("change", (event) => {
    if (event.target.tagName === "SELECT") applyFilters();
  });

  formElement.addEventListener("reset", () => {
    window.setTimeout(applyFilters, 0);
  });

  showAllButton.addEventListener("click", () => {
    formElement.reset();
    document.querySelector("#properties").scrollIntoView({ behavior: "smooth", block: "start" });
  });
};
