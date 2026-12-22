/** Публічна адреса сайту — єдине місце, де записаний домен. */
export const SITE_URL = 'https://agency.abect.com';

/** Контакти студії — єдине місце (футер, «Контакти», заклики до дії, політика конфіденційності) */
export const CONTACTS = {
  email: 'agency@abect.com',
  emailUrl: 'mailto:agency@abect.com',
  phone: '+38 (098) 027-58-19',
  phoneUrl: 'tel:+380980275819',
  telegram: '@dayana_melay',
  telegramUrl: 'https://t.me/dayana_melay',
  viberUrl: 'viber://chat/?number=%2B380980275819',
} as const;

/** Часовий пояс студії: дати й графік однакові на сервері (UTC) і в браузері */
export const TIME_ZONE = 'Europe/Kyiv';
