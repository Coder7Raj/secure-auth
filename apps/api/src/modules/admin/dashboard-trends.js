function toUtcDateKey(value) {
  if (typeof value === "string") {
    return value.slice(0, 10);
  }

  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }

  throw new TypeError("Invalid dashboard trend date.");
}

function getDateKeys(startDate, endDate) {
  const start = new Date(startDate);
  const end = new Date(endDate);

  start.setUTCHours(0, 0, 0, 0);
  end.setUTCHours(0, 0, 0, 0);

  const dates = [];

  for (
    let current = start;
    current <= end;
    current.setUTCDate(current.getUTCDate() + 1)
  ) {
    dates.push(current.toISOString().slice(0, 10));
  }

  return dates;
}

export function buildDailyTrends({
  startDate,
  endDate,
  registrations,
  loginActivity,
}) {
  const registrationCounts = new Map(
    registrations.map((item) => [toUtcDateKey(item.date), item.count]),
  );

  const loginCounts = new Map(
    loginActivity.map((item) => [
      toUtcDateKey(item.date),
      {
        successful: item.successful,
        failed: item.failed,
      },
    ]),
  );

  const dates = getDateKeys(startDate, endDate);

  return {
    registrations: dates.map((date) => ({
      date,
      count: registrationCounts.get(date) ?? 0,
    })),

    logins: dates.map((date) => {
      const counts = loginCounts.get(date);

      return {
        date,
        successful: counts?.successful ?? 0,
        failed: counts?.failed ?? 0,
      };
    }),
  };
}
