export function getBeijingDate(date = new Date()) {
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  })
    .format(date)
    .replace(/\//g, "-");
}

export function getBeijingDateUtcRange(dateString: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateString);

  if (!match) {
    throw new Error(`Invalid Beijing date: ${dateString}`);
  }

  const [, year, month, day] = match;
  const beijingMidnightUtcMs =
    Date.UTC(Number(year), Number(month) - 1, Number(day), 0, 0, 0, 0) - 8 * 60 * 60 * 1000;

  return {
    start: new Date(beijingMidnightUtcMs),
    end: new Date(beijingMidnightUtcMs + 24 * 60 * 60 * 1000),
  };
}
