'use strict';

const assert = require('node:assert/strict');
const { resolveOrgSyncSchedule, scheduleFromConfig } = require('../libs/utils/orgSyncSchedule');

describe('orgSyncSchedule', () => {
  it('maps legacy interval enums onto every/unit', () => {
    assert.deepEqual(resolveOrgSyncSchedule({ syncInterval: 'weekly' }), {
      syncInterval: 'weekly',
      schedule: { every: 1, unit: 'week', timezone: 'Asia/Shanghai' }
    });
    assert.deepEqual(resolveOrgSyncSchedule({ syncInterval: 'off' }), {
      syncInterval: 'off',
      schedule: null
    });
  });

  it('keeps custom every/unit and derives a compatible interval', () => {
    assert.deepEqual(
      resolveOrgSyncSchedule({
        syncInterval: 'daily',
        schedule: { every: 2, unit: 'day' }
      }),
      {
        syncInterval: 'daily',
        schedule: { every: 2, unit: 'day', timezone: 'Asia/Shanghai' }
      }
    );
  });

  it('keeps run time and weekday on stored schedules', () => {
    assert.deepEqual(
      resolveOrgSyncSchedule({
        syncInterval: 'daily',
        schedule: { every: 1, unit: 'day', sendAt: '9:00' }
      }),
      {
        syncInterval: 'daily',
        schedule: { every: 1, unit: 'day', timezone: 'Asia/Shanghai', sendAt: '09:00' }
      }
    );
    assert.deepEqual(
      resolveOrgSyncSchedule({
        syncInterval: 'weekly',
        schedule: { every: 1, unit: 'week', weekday: 3, sendAt: '02:00' }
      }),
      {
        syncInterval: 'weekly',
        schedule: { every: 1, unit: 'week', timezone: 'Asia/Shanghai', sendAt: '02:00', weekday: 3 }
      }
    );
  });

  it('reads stored config and falls back from interval', () => {
    assert.deepEqual(scheduleFromConfig({ syncInterval: 'monthly' }), {
      every: 1,
      unit: 'month',
      timezone: 'Asia/Shanghai'
    });
    assert.equal(scheduleFromConfig({ syncInterval: 'off' }), null);
  });
});
