const INTERVAL_SCHEDULE = {
  daily: { every: 1, unit: 'day' },
  weekly: { every: 1, unit: 'week' },
  monthly: { every: 1, unit: 'month' },
  yearly: { every: 1, unit: 'year' }
};

const SCHEDULE_UNITS = ['day', 'week', 'month', 'year'];
const DISPLAY_TZ = 'Asia/Shanghai';

const intervalFromSchedule = schedule => {
  if (!schedule) {
    return 'off';
  }
  if (schedule.every === 1 && schedule.unit === 'day') {
    return 'daily';
  }
  if (schedule.every === 1 && schedule.unit === 'week') {
    return 'weekly';
  }
  if (schedule.every === 1 && schedule.unit === 'month') {
    return 'monthly';
  }
  if (schedule.every === 1 && schedule.unit === 'year') {
    return 'yearly';
  }
  return 'daily';
};

const normalizeSendAt = value => {
  if (typeof value !== 'string' || !/^\d{1,2}:\d{2}$/.test(value.trim())) {
    return null;
  }
  const [hour, minute] = value.trim().split(':').map(Number);
  if (hour > 23 || minute > 59) {
    return null;
  }
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
};

const normalizeWeekday = value => {
  const weekday = Number(value);
  return Number.isInteger(weekday) && weekday >= 1 && weekday <= 7 ? weekday : null;
};

const normalizeStoredSchedule = schedule => {
  if (!schedule || typeof schedule !== 'object') {
    return null;
  }
  const every = Number(schedule.every);
  if (!Number.isInteger(every) || every < 1 || !SCHEDULE_UNITS.includes(schedule.unit)) {
    return null;
  }
  const next = {
    every,
    unit: schedule.unit,
    timezone: schedule.timezone || DISPLAY_TZ
  };
  const sendAt = normalizeSendAt(schedule.sendAt);
  if (sendAt) {
    next.sendAt = sendAt;
  }
  const weekday = normalizeWeekday(schedule.weekday);
  if (schedule.unit === 'week' && weekday) {
    next.weekday = weekday;
  }
  return next;
};

const resolveOrgSyncSchedule = ({ syncInterval, schedule } = {}) => {
  if (syncInterval === 'off') {
    return { syncInterval: 'off', schedule: null };
  }
  const normalized = normalizeStoredSchedule(schedule);
  if (normalized) {
    return {
      syncInterval: INTERVAL_SCHEDULE[syncInterval] ? syncInterval : intervalFromSchedule(normalized),
      schedule: normalized
    };
  }
  const spec = INTERVAL_SCHEDULE[syncInterval];
  if (!spec) {
    return null;
  }
  return {
    syncInterval,
    schedule: Object.assign({ timezone: DISPLAY_TZ }, spec)
  };
};

const scheduleFromConfig = config => {
  const resolved = resolveOrgSyncSchedule({
    syncInterval: config && config.syncInterval,
    schedule: config && config.schedule
  });
  return resolved ? resolved.schedule : null;
};

module.exports = {
  INTERVAL_SCHEDULE,
  SCHEDULE_UNITS,
  DISPLAY_TZ,
  intervalFromSchedule,
  normalizeStoredSchedule,
  resolveOrgSyncSchedule,
  scheduleFromConfig
};
