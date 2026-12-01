import { formatRent } from "./format.js";

const statuses = {
  pending: "На рассмотрении",
  approved: "Одобрена",
  rejected: "Отклонена",
  cancelled: "Отменена",
};

export const rentalStatusLabel = (status) => statuses[status] || status;

export function getRentalAction(property, user, { hasApproved = false, hasPending = false, checking = false, unknown = false } = {}) {
  const disabled = (note, label = "Подать заявку на аренду") => ({ disabled: true, label, note, action: "" });
  if (property.isDemo || !property.ownerId) {
    return disabled("Это демонстрационное объявление без арендодателя.");
  }
  if (property.status && property.status !== "published") {
    return disabled("Объявление снято с публикации.");
  }
  if (hasApproved) {
    return disabled("По этому объекту уже одобрена заявка. Новые заявки не принимаются.");
  }
  if (user?.role === "landlord") {
    return disabled("Подача заявки доступна пользователям с ролью арендатора.");
  }
  if (hasPending) {
    return disabled("У вас уже есть заявка на этот объект. Её статус доступен в разделе «Мои заявки».");
  }
  if (checking) {
    return disabled("Проверяем возможность подачи заявки...", "Проверяем...");
  }
  if (!user) {
    return {
      disabled: false, label: "Войти для подачи заявки",
      note: "Для отправки заявки нужен аккаунт арендатора.", action: "login",
    };
  }
  return {
    disabled: false, label: "Подать заявку на аренду",
    note: unknown ? "Доступность будет проверена сервером при отправке заявки."
      : "Арендодатель получит вашу заявку и сможет принять решение.",
    action: "apply",
  };
}

export function getRentalActions(role, status) {
  if (status !== "pending") return [];
  if (role === "tenant") return [{ status: "cancelled", label: "Отменить заявку", primary: false }];
  if (role === "landlord") return [
    { status: "approved", label: "Одобрить", primary: true },
    { status: "rejected", label: "Отклонить", primary: false },
  ];
  return [];
}

const dateFormat = new Intl.DateTimeFormat("ru-RU", { dateStyle: "medium", timeStyle: "short" });
const displayDate = (value) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : dateFormat.format(date);
};

export function createRentalCard(rental, role) {
  const card = document.createElement("article");
  card.className = "rental-card";
  card.innerHTML = `
    <div class="rental-card__header">
      <div>
        <h3 data-field="title"></h3>
        <p data-field="location"></p>
      </div>
      <span class="rental-status" data-field="status"></span>
    </div>
    <dl class="rental-card__details">
      <div><dt>Аренда при подаче</dt><dd data-field="rent"></dd></div>
      <div><dt>Дата подачи</dt><dd data-field="date"></dd></div>
      <div data-applicant hidden><dt>Арендатор</dt><dd data-field="tenant"></dd></div>
    </dl>
    <div class="rental-card__message" hidden>
      <strong>Сообщение арендатора</strong>
      <p data-field="message"></p>
    </div>
    <p class="rental-card__note" hidden></p>
    <div class="rental-card__actions" hidden></div>
  `;
  const fields = {
    title: rental.propertyTitle,
    location: rental.propertyLocation,
    status: rentalStatusLabel(rental.status),
    rent: formatRent(rental.monthlyRent) + " / мес.",
    date: displayDate(rental.createdAt),
    tenant: rental.tenantName,
    message: rental.message,
  };
  for (const [name, value] of Object.entries(fields)) {
    card.querySelector(`[data-field="${name}"]`).textContent = value ?? "—";
  }
  card.querySelector(".rental-status").dataset.status = rental.status;
  card.querySelector("[data-applicant]").hidden = role !== "landlord";
  card.querySelector(".rental-card__message").hidden = !rental.message;

  const note = card.querySelector(".rental-card__note");
  if (rental.decisionReason === "another_approved") {
    note.textContent = "По этому объекту одобрена другая заявка.";
  } else if (rental.status === "approved" && role === "landlord") {
    note.textContent = "Новые заявки на объект закрыты. Если жильё больше не предлагается, снимите объявление с публикации в разделе «Мои объявления».";
  } else if (rental.status === "approved") {
    note.textContent = "Арендодатель одобрил вашу заявку.";
  }
  note.hidden = !note.textContent;

  const actions = card.querySelector(".rental-card__actions");
  for (const action of getRentalActions(role, rental.status)) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "button " + (action.primary ? "button-primary" : "button-muted");
    button.dataset.rentalId = rental.id;
    button.dataset.rentalStatus = action.status;
    button.textContent = action.label;
    actions.append(button);
  }
  actions.hidden = !actions.children.length;
  return card;
}

export function renderRentalApplications(container, empty, rentals, role) {
  container.replaceChildren(...rentals.map((rental) => createRentalCard(rental, role)));
  empty.textContent = role === "landlord" ? "Пока нет входящих заявок." : "У вас пока нет заявок на аренду.";
  empty.hidden = rentals.length > 0;
}

export function setRentalApplicationListeners(container, onChangeStatus) {
  container.addEventListener("click", (event) => {
    const button = event.target.closest("[data-rental-status]");
    if (button && !button.disabled) {
      onChangeStatus(button.dataset.rentalId, button.dataset.rentalStatus);
    }
  });
}
