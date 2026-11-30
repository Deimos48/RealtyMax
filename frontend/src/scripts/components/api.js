import { demoProperties } from "../../data/demoProperties.js";

// На первом этапе используется локальный каталог. Позднее адаптер будет обращаться к REST API.
export const getCatalogData = async () => ({
  properties: demoProperties,
});

const serverNotConnected = async () => {
  throw new Error("Серверная часть ещё не подключена. Данные не сохранены.");
};

export const loginUser = serverNotConnected;
export const registerUser = serverNotConnected;
export const updateUserProfile = serverNotConnected;
