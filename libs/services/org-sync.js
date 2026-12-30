const fp = require('fastify-plugin');
const get = require('lodash/get');
const { resolveLinkedTargetProps } = require('../utils/resolveLinkedTargetProps');
const { resolveOrgSyncSchedule, scheduleFromConfig } = require('../utils/orgSyncSchedule');
const { createError } = require('../utils/intl');

module.exports = fp(async (fastify, options) => {
  const { models, services } = fastify[options.name];

  const syncSupported = typeof options.syncOrgTask === 'function';

  const parseSourceOptions = typeStr => {
    if (!typeStr) return [];
    return typeStr.split(',').map(item => {
      const [value, label] = item.split(':');
      return { value: value?.trim(), label: (label || value)?.trim() };
    });
  };

  const sourceOptions = parseSourceOptions(options.syncOrgType);

  const getConfig = async ({ tenantId }) => {
    const record = await models.orgSync.findOne({
      where: { tenantId }
    });
    if (!record) {
      return { enabled: false, source: null, syncInterval: null, schedule: null, targetId: null, lastSyncTime: null, syncSupported, sourceOptions };
    }
    const tenantSetting = await fastify.tenant.services.setting.detail({ tenantId });
    const tenantProps = resolveLinkedTargetProps(tenantSetting, record.config.targetId);

    return {
      enabled: true,
      source: record.type,
      syncInterval: (record.config && record.config.syncInterval) || null,
      schedule: scheduleFromConfig(record.config),
      targetId: (record.config && record.config.targetId) || null,
      lastSyncTime: record.lastSyncAt,
      status: record.status,
      props: tenantProps,
      syncSupported,
      sourceOptions
    };
  };

  const saveConfig = async ({ tenantId, source, syncInterval, targetId, schedule }) => {
    await services.managed?.assertNotManaged(tenantId);
    const resolved = resolveOrgSyncSchedule({ syncInterval, schedule });
    if (!resolved) {
      throw createError(null, 'orgSyncScheduleInvalid');
    }
    const nextConfig = { syncInterval: resolved.syncInterval, targetId, schedule: resolved.schedule };
    const [record, created] = await models.orgSync.findOrCreate({
      where: { tenantId },
      defaults: {
        tenantId,
        type: source,
        config: nextConfig,
        status: 'running'
      }
    });
    const previous = created
      ? null
      : {
          type: record.type,
          targetId: record.config && record.config.targetId
        };
    if (!created) {
      await record.update({
        type: source,
        config: nextConfig
      });
    }
    await services.thirdLogin.saveConfig({ tenantId, source, targetId });

    const shouldTrigger = created || previous.type !== source || previous.targetId !== targetId;
    if (shouldTrigger && typeof options.syncOrgTask === 'function') {
      await triggerSync({ tenantId });
    }
    return record;
  };

  const cancelConfig = async ({ tenantId }) => {
    await services.managed?.assertNotManaged(tenantId);
    const record = await models.orgSync.findOne({
      where: { tenantId }
    });
    if (record) {
      await models.org.update({ status: 'closed' }, { where: { tenantId, synced: true } });
      await models.user.update({ status: 'closed' }, { where: { tenantId, synced: true } });
      await record.destroy();
    }
    return {};
  };

  const markFailed = async ({ tenantId, syncSource }) => {
    // 独立 autocommit，避免落在已 aborted 的事务里写不进去
    await models.orgSync.update(
      { status: 'failed' },
      {
        where: {
          tenantId,
          ...(syncSource ? { type: syncSource } : {})
        }
      }
    );
  };

  const triggerSync = async ({ tenantId }) => {
    await services.managed?.assertNotManaged(tenantId);
    if (typeof options.syncOrgTask !== 'function') {
      throw createError(null, 'orgSyncTaskNotConfigured');
    }
    const record = await models.orgSync.findOne({
      where: { tenantId }
    });
    if (!record || !record.type) {
      throw createError(null, 'orgSyncConfigNotFound');
    }
    const config = await getConfig({ tenantId });
    await record.update({ status: 'running' });
    try {
      await options.syncOrgTask({ tenantId, syncSource: record.type, config });
    } catch (e) {
      await markFailed({ tenantId, syncSource: record.type });
      throw e;
    }
    return {};
  };

  const sendMessage = async ({ tenantId, userIds, content, msgtype = 'text' }) => {
    if (typeof options.sendOrgMessage !== 'function') {
      throw createError(null, 'orgMessageSenderNotConfigured');
    }

    const config = await getConfig({ tenantId });
    if (!config.enabled) {
      throw createError(null, 'orgSyncConfigInvalid');
    }

    const { Op } = fastify.sequelize.Sequelize;
    const users = await models.user.findAll({
      where: {
        id: { [Op.in]: userIds },
        tenantId,
        synced: true,
        sourceId: { [Op.ne]: null }
      },
      attributes: ['id', 'name', 'sourceId', 'syncSource']
    });

    if (users.length === 0) {
      throw createError(null, 'orgMessageNoExternalUser');
    }

    const touser = users.map(u => u.sourceId);

    await options.sendOrgMessage({
      tenantId,
      syncSource: config.source,
      config,
      touser,
      msgtype,
      content
    });

    return { count: users.length };
  };

  Object.assign(fastify[options.name].services, {
    orgSync: { getConfig, saveConfig, cancelConfig, triggerSync, sendMessage, markFailed }
  });
});
