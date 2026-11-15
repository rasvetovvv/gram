"use client";

/**
 * Lightweight client-side localisation: a locale switch (English / Russian) kept in
 * localStorage and mirrored onto <html lang>, plus a tiny dictionary and a `t()` lookup.
 *
 * The app is authored in English inline, so `t(key, fallback)` always takes the English text
 * as its fallback: an untranslated key renders exactly as before, and a key present in the
 * Russian dictionary is swapped when the locale is `ru`. This lets the switcher work today on
 * the surfaces that opt in (navigation, settings, market) and lets the rest be translated
 * incrementally without ever showing a raw key.
 */
import { useSyncExternalStore } from "react";

export type Locale = "en" | "ru";
export const LOCALES: { value: Locale; label: string; native: string }[] = [
  { value: "en", label: "English", native: "English" },
  { value: "ru", label: "Russian", native: "Русский" }
];

const KEY = "gram.locale";

/**
 * Russian overrides, keyed by the English source string. Only the surfaces wired with `t()`
 * need entries here; anything missing falls back to its English source, so adding a screen to
 * the switcher is just adding its lines below.
 */
const RU: Record<string, string> = {
  // Chats
  "Select a chat to start messaging": "Выберите чат, чтобы начать переписку",
  "Loading history…": "Загружаем историю…",
  "Editing message": "Редактирование",
  "Reply to": "Ответ",
  yourself: "себе",
  "the group": "группе",
  // Profile actions
  Message: "Написать",
  Gift: "Подарок",
  Share: "Поделиться",
  "Anonymous number": "Анонимный номер",
  // Rating
  Rating: "Рейтинг",
  "Rating level": "Уровень рейтинга",
  "Negative rating": "Отрицательный рейтинг",
  Level: "Уровень",
  "Below zero": "Ниже нуля",
  "rating points": "очков рейтинга",
  plus: "плюс",
  minus: "минус",
  "Gifts from the store": "Подарки из магазина",
  "Market, Premium and subscriptions": "Маркет, Premium и подписки",
  "Selling gifts": "Продажа подарков",
  "100% of Stars spent on gifts and their upgrades — for yourself or as a present.": "100% Stars, потраченных на подарки и их улучшение — себе и в подарок.",
  "20% of Stars spent on the market (gifts, usernames, numbers), on Premium and on paid subscriptions.": "20% Stars, потраченных на маркете (подарки, юзернеймы, номера), на Premium и платные подписки.",
  "85% of the price of every gift sold. Only the seller loses it — whoever gave the gift keeps theirs.": "85% цены каждого проданного подарка. Снимается у того, кто продал: подаривший ничего не теряет.",
  "The rating shows how many Stars a person has spent in GRAM. It is affected by:": "Рейтинг показывает, сколько Stars человек потратил в GRAM. На него влияют:",
  // Profile facts and name styling
  Location: "Место",
  Website: "Сайт",
  Birthday: "День рождения",
  Joined: "На GRAM",
  "On GRAM since": "В GRAM с",
  "Name style": "Стиль имени",
  "Name font": "Шрифт имени",
  "Name effect": "Эффект имени",
  None: "Без эффекта",
  Glow: "Свечение",
  Shimmer: "Блик",
  // Desktop navigation
  Feed: "Лента",
  Search: "Поиск",
  Notifications: "Уведомления",
  Messages: "Сообщения",
  Communities: "Сообщества",
  Market: "Маркет",
  Gifts: "Подарки",
  Studio: "Студия",
  Stars: "Звёзды",
  Profile: "Профиль",
  "GRAM Premium": "GRAM Premium",
  Administration: "Администрирование",
  Settings: "Настройки",
  "Help and rules": "Помощь и правила",
  "Log out": "Выйти",
  // Mobile dock
  Home: "Главная",
  Discover: "Поиск",
  Events: "События",
  Chats: "Чаты",
  // Site settings
  "Site settings": "Настройки сайта",
  "Theme, chat color and conversation wallpaper":
    "Тема, цвет чата и фон переписки",
  Language: "Язык",
  "Choose the interface language. It applies across the app and is remembered on this device.":
    "Выберите язык интерфейса. Он применяется во всём приложении и запоминается на этом устройстве.",
  Theme: "Тема",
  "GRAM is dark-only for now. A light theme would mean rebuilding the entire palette — until it exists, the toggle says so honestly.":
    "Пока GRAM только тёмный. Светлая тема потребует пересборки всей палитры — пока её нет, переключатель честно об этом говорит.",
  Dark: "Тёмная",
  "Light — soon": "Светлая — скоро",
  "Chat color": "Цвет чата",
  "Chat wallpaper": "Фон чата",
  "Pattern over the wallpaper": "Узор поверх фона",
  "Help and documents": "Помощь и документы",
  "Guides, terms, privacy and a secure support form.":
    "Руководства, условия, приватность и защищённая форма поддержки.",
  "Help center": "Центр помощи",
  FAQ: "Вопросы и ответы",
  "Terms and policies": "Условия и политики",
  "Report or contact": "Пожаловаться или связаться",
  "Reset appearance": "Сбросить оформление",
  APPEARANCE: "ОФОРМЛЕНИЕ",
  // Market shell
  Usernames: "Юзернеймы",
  Numbers: "Номера",
  MARKET: "МАРКЕТ",
  // Number market
  "An anonymous +888 number": "Анонимный номер +888",
  "Showcase": "Витрина",
  "For sale": "В продаже",
  "Mine": "Мои",
  "Newest lots": "Новые лоты",
  "Price ↑": "Цена ↑",
  "Price ↓": "Цена ↓",
  Check: "Проверить",
  "Checking…": "Проверяем…",
  Buy: "Купить",
  "Buying…": "Покупаем…",
  "Enter the eight digits after +888.": "Введите восемь цифр после +888.",
  yours: "ваши",
  lots: "лоты",
  balance: "баланс",
  "Nothing here yet": "Здесь пока пусто",
  "You sent a gift": "Вы отправили подарок",
  "Gift from": "Подарок от",
  "View gift": "Открыть подарок",
  "Model": "Модель",
  "Rarity": "Редкость",
  "Rare": "Редкий",
  "Epic": "Эпический",
  "Legendary": "Легендарный",
  "Mythic": "Мифический",
  "Standard gift": "Обычный подарок",
  "Can be upgraded": "Можно улучшить",
  "View": "Посмотреть",
  "Offer accepted — the gift is yours": "Предложение принято — подарок ваш",
  "You sold this gift": "Вы продали этот подарок",
  "Offer declined": "Предложение отклонено",
  "You declined this offer": "Вы отклонили предложение",
  "Sold to another buyer": "Продан другому покупателю",
  "You withdrew the offer": "Вы отозвали предложение",
  "The offer was withdrawn": "Предложение отозвано",
  "Gift sold": "Подарок продан",
  "Couldn't accept the offer": "Не удалось принять предложение",
  "Couldn't decline the offer": "Не удалось отклонить предложение",
  "Couldn't withdraw the offer": "Не удалось отозвать предложение",
  "Your offer": "Ваше предложение",
  "offers": "предлагает",
  "for": "за",
  "Waiting for an answer": "Ждём ответа",
  "Withdrawing…": "Отзываем…",
  "Withdraw offer": "Отозвать предложение",
  "Decline": "Отклонить",
  "Accept": "Принять",
  "Sell this gift?": "Продать подарок?",
  "goes to": "перейдёт к",
  "This cannot be undone.": "Это нельзя отменить.",
  "Sell": "Продать",
  "Balance": "Баланс",
  "Top up": "Пополнить",
  "Send a gift": "Сделать подарок",
  "Close": "Закрыть",
  "Profile QR code": "QR-код профиля",
  "Show balance on profile": "Показывать баланс в профиле",
  "Off — visitors no longer see your Stars balance card. You always see your own.": "Выключено — гости не видят карточку вашего баланса. Сами вы видите её всегда.",
  "Flow": "Перелив",
  "Rainbow": "Радуга",
  "Gold": "Золото",
  "Neon": "Неон",
  "Snow": "Снег",
  "Storm": "Гроза",
  "Starry sky": "Звёздное небо",
  "Fireflies": "Светлячки",
  "Embers": "Угли",
  "Sakura": "Сакура",
  "Hearts": "Сердца",
  "Confetti": "Конфетти",
  "Bubbles": "Пузыри",
  "Aurora": "Северное сияние",
  "Petals": "Лепестки",
  "Sparks": "Искры",
  "Snowflakes": "Снежинки",
  "Profile effects": "Эффекты профиля",
  "Animated background": "Анимированный фон",
  "Pointer trail for visitors": "След за курсором гостя",
  "Move the pointer: this is what visitors will see.": "Поводите курсором — так это увидят гости.",
  "Classic": "Классический",
  "Centered": "По центру",
  "Telegram": "Telegram",
  "Discord": "Discord",
  "Steam": "Steam",
  "Colourful": "Цветные",
  "Your colour": "Ваш цвет",
  "Tinted": "Тонированные",
  "Outline": "Контур",
  "Monochrome": "Монохром",
  "No tiles": "Без плиток",
  "Band on top": "Полоса сверху",
  "Whole card": "Вся карточка",
  "Orbit": "Орбита",
  "Double": "Двойная",
  "Dashed": "Пунктир",
  "Profile look": "Вид профиля",
  "Profile layout": "Вид профиля",
  "Profile icons": "Иконки профиля",
  "Card background": "Фон карточки",
  "Level badge colour": "Цвет значка уровня",
  "Avatar ring": "Рамка аватарки",
  "Forbes": "Форбс",
  "Wealth ranking": "Рейтинг состояний",
  "Top-100 fortune": "Состояние топ-100",
  "In dollars": "В долларах",
  "Loading…": "Загрузка…",
  "Nobody here yet.": "Пока никого нет.",
  "Photo or video": "Фото или видео",
  "File": "Файл",
  "Dice": "Кубик",
  "Couldn't throw the die": "Не удалось бросить кубик",
  "Menu": "Меню",
  "No frame": "Без рамки",
  "Baguette": "Багет",
  "Vine": "Лоза",
  "Frost": "Иней",
  "Circuit": "Схема",
  "Pixels": "Пиксели",
  "Plain": "Без узора",
  "Grid": "Сетка",
  "Dots": "Точки",
  "Line": "Линия",
  "Plate": "Плашка",
  "Engraved": "Гравировка",
  "Card frame": "Рамка карточки",
  "Card pattern": "Узор карточки",
  "Name plate": "Подложка имени",
  "Who viewed my profile": "Кто смотрел профиль",
  "People who opened your profile in the last 30 days.": "Люди, которые открывали ваш профиль за последние 30 дней.",
  "Nobody yet — share your profile.": "Пока никого — поделитесь профилем.",
  "Hidden visitor": "Скрытый гость",
  "Keeps their presence private": "Скрывает своё присутствие",
  "Cancel recording": "Отменить запись",
  "Couldn't start recording": "Не удалось начать запись",
  "Couldn't send the voice message": "Не удалось отправить голосовое",
  "Voice message": "Голосовое сообщение",
  "Saved": "Сохранённое",
  "Archive": "Архив",
  "My stories": "Мои истории",
  "Contacts": "Контакты",
  "Upgrade gift": "Улучшить подарок",
  "Upgrading…": "Улучшаем…",
  "Turn": "Превратите",
  "into a unique collectible.": "в уникальный коллекционный подарок.",
  "Unique": "Уникальный",
  "A rolled model, backdrop and symbol, and a serial of its own.": "Случайные модель, фон и узор и собственный номер.",
  "Transferable": "Передаваемый",
  "Send it to anyone, keep its history.": "Отправьте кому угодно — история сохранится.",
  "Tradable": "Продаваемый",
  "Sell it on the market or take offers.": "Продайте на маркете или примите предложение.",
  "Upgrade for": "Улучшить за",
  "Rolling…": "Крутим…",
  "Your gift is now a unique collectible": "Теперь это уникальный коллекционный подарок",
  "Backdrop": "Фон",
  "Symbol": "Узор",
  "Done": "Готово",
  "Craft a gift": "Крафт подарка",
  "Forging…": "Переплавляем…",
  "Melt three gifts into one upgraded collectible. Each trait is rolled three times and the rarest roll wins.": "Переплавьте три подарка в один улучшенный. Каждая черта бросается трижды — побеждает самая редкая.",
  "You have no gifts to craft yet.": "Пока нет подарков для крафта.",
  "Craft for": "Крафт за",
  "Crafted from three gifts": "Создан из трёх подарков",
  "Craft again": "Ещё раз",
  "Gift crafting": "Изготовление подарка",
  "How crafting works": "Как работает изготовление",
  "Remove": "Убрать",
  "Add a gift": "Добавить подарок",
  "The anvil worked — a new collectible is yours": "Получилось — новый коллекционный подарок ваш",
  "The anvil cracked": "Не повезло",
  "No luck this time — the gifts on it are gone.": "В этот раз не вышло — подарки пропали.",
  "Try again": "Попробовать ещё",
  "Add up to 4 gifts to craft": "Добавьте до 4 подарков, чтобы изготовить",
  "a collectible": "коллекционный подарок",
  "If it fails, these gifts are lost.": "В случае неудачи эти подарки пропадут.",
  "One gift gives 20%, two 45%, three 70%, four 95%. Each trait of the new gift is rolled once per gift on the anvil, and the rarest roll is kept.": "Один подарок — 20%, два — 45%, три — 70%, четыре — 95%. Каждая черта нового подарка бросается столько раз, сколько подарков на наковальне, — остаётся самая редкая.",
  "Models you can get": "Модели, которые можно получить",
  "Crafting…": "Изготавливаем…",
  "Craft the gift": "Изготовить подарок",
  "Chance of success": "Вероятность успеха",
  "Choose a gift": "Выберите подарок",
  "You have no more gifts to add.": "Больше нечего добавить.",
  "Stickers": "Наклейки",
  "Drag to move, pull the corner to turn": "Тащите, чтобы двигать, уголок — повернуть и изменить размер",
  "No gifts left to stick on": "Больше нечего наклеить",
  "Up to 8 stickers with GRAM Premium": "С GRAM Premium — до 8 наклеек",
  "Remove sticker": "Убрать наклейку",
  "Cancel": "Отмена",
  "Saving…": "Сохраняем…",
  "Save": "Сохранить",
  "Stickers saved": "Наклейки сохранены",
  "Couldn't save stickers": "Не удалось сохранить наклейки",
  "Decorate": "Украсить",
  "Emoji": "Эмодзи",
  "Chat stickers": "Стикеры",
  "Recently used": "Недавние",
  "GRAM gifts": "Подарки GRAM",
  "Video message": "Видеосообщение",
  "Waiting for the camera…": "Ждём камеру…",
  "Couldn't start the camera": "Не удалось включить камеру",
  "This browser cannot record video": "Этот браузер не умеет записывать видео",
  "Sticker": "Стикер",
  "Play": "Воспроизвести",
  "Pause": "Пауза",
  "Send": "Отправить",
  "Couldn't send the sticker": "Не удалось отправить стикер",
  "Couldn't send the video message": "Не удалось отправить видеосообщение",
  "Forwarded from": "Переслано от",
  "Fortune": "Состояние",
  "Race for the crown": "Гонка за корону",
  "Whoever puts the most Stars into gifts this week — buying, giving, upgrading — wears the crown all of next week.": "Кто за неделю вложит в подарки больше всех звёзд — покупки, подарки друзьям, улучшения, — носит корону всю следующую неделю.",
  "Finish in": "До финиша",
  "Last week's champion": "Победитель прошлой недели",
  "Wears the crown until": "Носит корону до",
  "The crown is free: last week nobody won it.": "Корона свободна: на прошлой неделе её никто не выиграл.",
  "Your balance is hidden, so you are not in the race. Show it in settings to take part.": "Ваш баланс скрыт, поэтому вы не участвуете. Включите его показ в настройках, чтобы бороться за корону.",
  "You are": "Вы на месте",
  "to the lead": "до лидерства",
  "You are not in the race yet — send someone a gift": "Вы ещё не в гонке — подарите кому-нибудь подарок",
  "Nobody has started this week yet.": "На этой неделе пока никто не начал.",
  "you": "вы",
  "d": "д",
  "h": "ч",
  "min": "мин",
  "Purchases": "Покупок",
  "Special check-marks": "Особые галочки",
  "Up to 7 check-marks with GRAM Premium": "С GRAM Premium — до 7 галочек",
  "Moai": "Моаи",
  "Skull": "Череп",
  "Clown": "Клоун",
  "Frog": "Лягушка",
  "Fire": "Огонь",
  "Diamond": "Бриллиант",
  "Ghost": "Призрак",
  "Alien": "Пришелец",
  "Robot": "Робот",
  "Cat": "Кот",
  "GOAT": "Легенда",
  "Big brain": "Гений",
  "Rocket": "Ракета",
  "Gamer": "Геймер",
  "Music": "Музыка",
  "Coffee": "Кофе",
  "Pizza": "Пицца",
  "Heart": "Сердце",
  "Star": "Звезда",
  "Bolt": "Молния",
  "Cap": "Кепка",
  "Eyes": "Глаза",
  "Nerd": "Ботан",
  "Cool": "Крутой",
  "Money": "Деньги",
  "Sparkles": "Блеск",
  "Poll": "Опрос",
  "Checklist": "Чек-лист",
  "Poll · several answers": "Опрос · несколько ответов",
  "voted": "проголосовали",
  "Take back": "Отменить голос",
  "Vote": "Голосовать",
  "Couldn't save your answer": "Не удалось сохранить ответ",
  "New poll": "Новый опрос",
  "New checklist": "Новый чек-лист",
  "Send poll": "Отправить опрос",
  "Send checklist": "Отправить чек-лист",
  "Question": "Вопрос",
  "Title": "Заголовок",
  "What needs doing?": "Что нужно сделать?",
  "Ask something": "Задайте вопрос",
  "Items": "Пункты",
  "Options": "Варианты",
  "Item": "Пункт",
  "Option": "Вариант",
  "Add item": "Добавить пункт",
  "Add option": "Добавить вариант",
  "Options must differ": "Варианты не должны повторяться",
  "Several answers": "Несколько ответов",
  "Replay effect": "Повторить эффект",
  "Send with effect": "Отправить с эффектом",
  "Like": "Класс",
  "Party": "Праздник",
  "Poop": "Какашка",
  "Dislike": "Дизлайк",
  "Couldn't send the poll": "Не удалось отправить опрос",
};

const DICTS: Record<Locale, Record<string, string>> = { en: {}, ru: RU };

let snapshot: Locale | null = null;

export function readLocale(): Locale {
  if (typeof window === "undefined") return "en";
  try {
    const raw = window.localStorage.getItem(KEY);
    return raw === "ru" ? "ru" : "en";
  } catch {
    return "en";
  }
}

export function applyLocale(locale: Locale) {
  if (typeof document === "undefined") return;
  document.documentElement.lang = locale;
}

export function writeLocale(locale: Locale) {
  snapshot = locale;
  applyLocale(locale);
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(KEY, locale);
    window.dispatchEvent(new Event("gram:locale"));
  } catch {
    // Private mode: the choice holds for this session.
  }
}

function subscribe(onChange: () => void) {
  const handle = () => {
    snapshot = null;
    onChange();
  };
  window.addEventListener("gram:locale", handle);
  window.addEventListener("storage", handle);
  return () => {
    window.removeEventListener("gram:locale", handle);
    window.removeEventListener("storage", handle);
  };
}

function getSnapshot(): Locale {
  snapshot ??= readLocale();
  return snapshot;
}

function getServerSnapshot(): Locale {
  return "en";
}

/** Translate the English source string for the current locale, falling back to the source. */
export function translate(locale: Locale, source: string): string {
  return DICTS[locale]?.[source] ?? source;
}

/**
 * Hook returning the active locale and a `t(source)` translator.
 *
 * `t` takes the English text itself as the key, so a component reads naturally and an
 * untranslated string is never shown as a raw identifier.
 */
export function useLocale() {
  const locale = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  return {
    locale,
    setLocale: writeLocale,
    t: (source: string) => translate(locale, source)
  };
}
