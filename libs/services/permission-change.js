const fp = require('fastify-plugin');

module.exports = fp(async (fastify, options) => {
  const { models } = fastify[options.name];

  const resolveMembers = async ({ tenantId, tenantUserIds, roleKeys }) => {
    const rows = await models.user.findAll({ where: { tenantId }, attributes: ['id', 'userId', 'roles'] });
    const tenantUserIdSet = tenantUserIds && new Set(tenantUserIds.map(String));
    const roleKeySet = roleKeys && new Set(roleKeys.filter(Boolean).map(String));
    const members = rows.filter(row => !tenantUserIdSet || tenantUserIdSet.has(String(row.id))).filter(row => !roleKeySet || (row.roles || []).some(role => roleKeySet.has(String(role))));
    return { userIds: members.map(row => row.userId), tenantUserIds: members.map(row => row.id) };
  };

  /**
   * 角色、成员、租户状态变化后通知调用方（如 fastify-oidc 撤销已签发的令牌）。
   * userIds 为平台账号 id，tenantUserIds 为租户用户 id（第三方登录的会话按租户用户签发，成员可能没有平台账号）。
   * 未配置 options.onPermissionChange 时不做任何事；回调失败只记录日志，不影响业务操作。
   */
  const notify = async ({ tenantId, userIds, tenantUserIds, roleKeys, reason }) => {
    if (typeof options.onPermissionChange !== 'function') {
      return;
    }
    try {
      const targets = userIds ? { userIds, tenantUserIds: tenantUserIds || [] } : await resolveMembers({ tenantId, tenantUserIds, roleKeys });
      const unique = ids => [...new Set(ids.filter(Boolean).map(String))];
      const payload = { tenantId: tenantId && String(tenantId), userIds: unique(targets.userIds), tenantUserIds: unique(targets.tenantUserIds), reason };
      if (payload.userIds.length || payload.tenantUserIds.length) {
        await options.onPermissionChange(payload);
      }
    } catch (e) {
      fastify.log.warn({ err: e, tenantId, reason }, 'fastify-tenant: onPermissionChange 执行失败');
    }
  };

  Object.assign(fastify[options.name].services, {
    permissionChange: { notify }
  });
});
