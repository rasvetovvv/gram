import re
import unicodedata
from datetime import UTC, date, datetime, timedelta

# From the first day of the season. Questions concern features available in GRAM.
QUESTIONS: tuple[tuple[str, str, tuple[str, ...]], ...] = (
    (
        "В каком разделе GRAM читают новые публикации?",
        "Where do new posts appear in GRAM?",
        ("лента", "в ленте", "feed"),
    ),
    (
        "Как называется валюта для покупки подарков в GRAM?",
        "What currency buys gifts in GRAM?",
        ("звезды", "звезд", "stars", "star"),
    ),
    (
        "Что ставят перед именем пользователя в упоминании?",
        "What symbol starts a username mention?",
        ("@", "собака", "собачка", "at"),
    ),
    (
        "Как называется чат, куда можно отправить заметку себе?",
        "Which chat lets you save a note to yourself?",
        ("избранное", "saved", "saved messages"),
    ),
    (
        "Какой раздел GRAM показывает ответы и реакции на ваши публикации?",
        "Where can you see replies and reactions to your posts?",
        ("уведомления", "в уведомлениях", "notifications"),
    ),
    (
        "Как называется более доступная версия зимнего пропуска?",
        "What is the lower-priced version of Winter Pass called?",
        ("lite", "лайт", "winter pass lite"),
    ),
    (
        "Сколько уровней в полном Winter Pass?",
        "How many levels are on the full Winter Pass track?",
        ("100", "сто", "one hundred"),
    ),
    (
        "Что можно создать в чате, чтобы участники проголосовали за один вариант?",
        "What can you create in a chat to let others vote for an option?",
        ("опрос", "голосование", "poll"),
    ),
    (
        "Как называется записанное на микрофон послание в чате?",
        "What is a chat message recorded with the microphone called?",
        ("голосовое", "голосовое сообщение", "voice message", "voice note"),
    ),
    (
        "Какой код в профиле можно показать другу, чтобы он открыл вашу страницу камерой?",
        "What code can you show a friend so they can open your profile with a camera?",
        ("qr", "qr код", "куар код", "qr code"),
    ),
    (
        "Как называется действие, которое добавляет чужую публикацию в вашу ленту от вашего имени?",
        "Which action shares another person's post through your own feed?",
        ("репост", "repost"),
    ),
    (
        "Как называется раздел с публикациями авторов, у которых вы читатель?",
        "What is the feed tab for authors you follow called?",
        ("подписки", "following"),
    ),
    (
        "Как называется сообщение, прикреплённое вверху чата?",
        "What is a message attached to the top of a chat called?",
        ("закреп", "закрепленное", "закрепленное сообщение", "pinned message"),
    ),
    (
        "Что добавляют к публикации с решёткой в начале, чтобы обозначить тему?",
        "What starts with a hash sign and marks a post's topic?",
        ("хештег", "хэштег", "тег", "hashtag", "tag"),
    ),
    (
        "Как называется короткая публикация из вкладки «Истории»?",
        "What is a short update in the Stories tab called?",
        ("история", "сторис", "story"),
    ),
    (
        "Где меняют аватар, имя и описание аккаунта?",
        "Where can you change your avatar, name and bio?",
        (
            "профиль",
            "в профиле",
            "редактор профиля",
            "настройки профиля",
            "profile",
            "profile settings",
            "edit profile",
        ),
    ),
    (
        "Как называют людей, которые читают ваш канал по подписке?",
        "What are the people who follow your channel called?",
        ("подписчики", "subscribers", "followers"),
    ),
    (
        "Какая кнопка в профиле открывает личную переписку?",
        "Which profile action opens a direct conversation?",
        ("чат", "написать", "сообщение", "chat", "message"),
    ),
    (
        "Как называют список пунктов, которые можно отметить выполненными прямо в чате?",
        "What is a list of items you can mark complete inside a chat called?",
        ("чеклист", "чек лист", "список задач", "checklist"),
    ),
    (
        "Как называется попытка создать новый подарок из нескольких одинаковых?",
        "What is combining copies of a gift for a chance at a new one called?",
        ("крафт", "создание", "ковка", "craft", "crafting", "forge"),
    ),
    (
        "Как в GRAM называется платная подписка с дополнительными возможностями?",
        "What is GRAM's subscription with extra features called?",
        ("премиум", "gram premium", "premium"),
    ),
    (
        "Как называется анимация рядом с именем, которую можно выбрать в оформлении?",
        "What is the animation on a display name called in profile customization?",
        ("эффект имени", "эффект", "name effect"),
    ),
    (
        "Где участники сезона смотрят заработанные рамки и значки?",
        "Where can season participants browse earned frames and badges?",
        ("шкаф", "в шкафу", "wardrobe"),
    ),
    (
        "Как подписана вкладка сезонных заданий, которые обновляются раз в неделю?",
        "What is the tab for tasks that refresh weekly called?",
        ("неделя", "week", "weekly"),
    ),
    (
        "Что отображают звёздной кнопкой внизу плитки выставленного на продажу подарка?",
        "What does the star button at the bottom of a resale gift tile show?",
        ("цена", "цену", "цена в звездах", "price"),
    ),
    (
        "Как называется имя после @, по которому можно найти аккаунт?",
        "What is the name after @ that identifies an account called?",
        ("ник", "никнейм", "юзернейм", "имя пользователя", "username", "handle"),
    ),
    (
        "Как называются торги, на которых подарок достаётся участнику с наибольшей ставкой?",
        "What is a sale where the highest bidder wins a gift called?",
        ("аукцион", "auction"),
    ),
    (
        "Какое действие позволяет переслать уже полученное сообщение в другой чат?",
        "Which action sends a message you received on to another chat?",
        ("переслать", "пересылка", "forward", "forward message"),
    ),
    (
        "Как называется картинка позади аватара и имени в шапке профиля?",
        "What do you call the image behind the name and avatar in a profile header?",
        ("обложка", "баннер", "cover", "banner"),
    ),
    (
        "Где в профиле искать снимки и ролики из публикаций?",
        "Which profile tab contains photos and videos from posts?",
        ("медиа", "в медиа", "media"),
    ),
    (
        "Какой символ в GRAM отмечает цены и баланс внутренней валюты?",
        "What symbol is used for prices and balances in GRAM's currency?",
        ("звезда", "звездочка", "star", "★", "⭐"),
    ),
    (
        "Сколько уровней прибавляет вариант «С 15 уровнями сразу»?",
        "How many levels does the pass option with a head start unlock?",
        ("15", "пятнадцать", "fifteen"),
    ),
    (
        "Как называется строка под аватаром, где видно «В сети»?",
        "What information is shown by the 'Online' indicator beneath the avatar?",
        ("статус", "статус сети", "статус онлайна", "онлайн статус", "status", "online status"),
    ),
    (
        "Как называется ваша страница с публикациями, подарками и оформленным именем?",
        "What is your personal page for posts, gifts and a customized name called?",
        ("профиль", "profile"),
    ),
    (
        "Как называют подарок, который оформили редкой моделью, фоном и символом?",
        "What is a gift with an upgraded model, backdrop and symbol called?",
        (
            "коллекционный",
            "коллекционный подарок",
            "улучшенный подарок",
            "collectible",
            "collectible gift",
        ),
    ),
    (
        "Чем отмечают другой пост в ленте, чтобы засчиталось задание «Поставить 2 лайка»?",
        "What reaction counts for the 'Give 2 likes' task?",
        ("лайк", "лайком", "like"),
    ),
    (
        "Как называют список диалогов, где собрано личное и групповое общение?",
        "Which part of the app lists your private and group conversations?",
        ("сообщения", "чаты", "messages", "chats"),
    ),
    (
        "Что используют в настройках оформления, чтобы изменить семейство букв имени?",
        "What customization control changes the typeface of a display name?",
        ("шрифт", "шрифт имени", "font", "name font"),
    ),
    (
        "Какую информацию нужно указать, чтобы отправить полный пропуск другу?",
        "What do you enter to send the full pass to a friend?",
        ("ник", "никнейм", "юзернейм", "имя пользователя", "username", "handle"),
    ),
    (
        "В какую категорию каталога попадают подарки с фиксированным тиражом?",
        "Which catalog category identifies gifts issued in a fixed quantity?",
        ("лимитированные", "лимит", "лимитированные подарки", "limited"),
    ),
    (
        "В каком разделе настроек меняют, что другие видят в вашем профиле?",
        "Which settings section controls what other people can see on your profile?",
        ("приватность", "конфиденциальность", "privacy"),
    ),
    (
        "Как называется цифра после решётки, отличающая один экземпляр подарка от другого?",
        "What is the number after the hash sign that distinguishes one gift copy from another?",
        ("номер", "серийный номер", "serial", "serial number"),
    ),
    (
        "Что можно написать к подарку, чтобы добавить личные слова для получателя?",
        "What can you write with a gift to include a personal note?",
        ("сообщение", "послание", "записка", "message", "note"),
    ),
    (
        "Как называется раздел левого меню, где авторы ведут публичные страницы с подписчиками?",
        "What is the navigation section for public pages with subscribers called?",
        ("каналы", "channels"),
    ),
    (
        "Что дарят за некоторые уровни вместо звёзд, если награда указана в днях?",
        "What is the reward shown in days instead of Stars?",
        ("премиум", "premium", "gram premium"),
    ),
    (
        "Как называется одна отдельная часть ленты, которую автор публикует для читателей?",
        "What is an individual item an author publishes to the feed called?",
        ("пост", "публикация", "post"),
    ),
    (
        "Что отключить, если не хотите получать оповещения о сообщениях чата?",
        "What can you mute so a chat stops sending alerts to your device?",
        ("уведомления", "уведомления чата", "звук", "notifications", "chat notifications"),
    ),
    (
        "Как подписана вкладка заданий, прогресс которых копится до конца Winter Pass?",
        "What is the tab for tasks that accumulate until Winter Pass ends?",
        ("сезон", "season"),
    ),
    (
        "Как обозначается опыт, за который открываются новые уровни пропуска?",
        "What abbreviation represents the experience that unlocks pass levels?",
        ("xp", "хр", "опыт", "experience"),
    ),
    (
        "Как называется ежедневный вопрос с наградой XP в Winter Pass?",
        "What is the daily Winter Pass question that awards XP called?",
        ("клад", "клады", "treasure", "treasure hunt"),
    ),
)


def released_days(starts: datetime, ends: datetime, now: datetime) -> int:
    if now < starts or ends <= starts:
        return 0
    last = min(now, ends - timedelta(microseconds=1))
    return (last.astimezone(UTC).date() - starts.astimezone(UTC).date()).days + 1


def question_for(day: int) -> tuple[str, str, tuple[str, ...]]:
    return QUESTIONS[(day - 1) % len(QUESTIONS)]


def available_on(starts: datetime, day: int) -> date:
    return starts.astimezone(UTC).date() + timedelta(days=day - 1)


def claim_key(starts: datetime, day: int) -> str:
    return f"treasure:{available_on(starts, day).isoformat()}"


def xp_for(day: int) -> int:
    return 100 if day == 1 else 50


def _normalized(value: str) -> str:
    value = unicodedata.normalize("NFKC", value).casefold().replace("ё", "е").strip()
    if value in {"@", "★", "⭐", "⭐️"}:
        return value.rstrip("\ufe0f")
    return " ".join(re.findall(r"[^\W_]+", value))


def matches_answer(day: int, answer: str) -> bool:
    return _normalized(answer) in {_normalized(option) for option in question_for(day)[2]}
