const numberFormat = new Intl.NumberFormat("ru-RU");

export const formatRent = (monthlyRent) => numberFormat.format(monthlyRent) + " ₽";
