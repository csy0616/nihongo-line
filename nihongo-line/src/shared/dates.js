/* 날짜는 모두 한국 시간의 YYYY-MM-DD 문자열로 다룬다. */
const dateFormat = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' });
/** 한국 시간 기준 날짜 (YYYY-MM-DD) */
const koreaDate = (now = new Date()) => dateFormat.format(now);
const addDays = (date, n) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

module.exports = { koreaDate, addDays };
