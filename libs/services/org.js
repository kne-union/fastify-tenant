const fp = require('fastify-plugin');
const { mergeThirdLoginTypeOptions } = require('../utils/thirdLoginBinding');
const { getSequelize } = require('../utils/sequelize');
const { ROW_TYPE_ORG, ROW_TYPE_USER, normalizeImportRows } = require('../utils/orgImportRows');
const { orgLevelKey, collectOrgIdsByName } = require('../utils/orgLevel');
const { buildSyncOrgTree } = require('../utils/buildSyncOrgTree');
const { buildOrgSubtreeUserCounts } = require('../utils/orgUserCount');
const { buildUserOrgMembershipWhere, userBelongsToOrg, pickOrgIdsFromInput } = require('../utils/tenantOrgIds');
const { normalizeLeaderUserId } = require('../utils/normalizeLeaderUserId');
const { createError } = require('../utils/intl');
const { withTransaction } = require('../utils/withTransaction');

/** 同步只合并普通扩展字段，例如 position；不能用传入的 options 整份覆盖 thirdLogin。 */
const mergeSyncedUserOptions = (baseOptions, incomingOptions) => {
  const next = Object.assign({}, baseOptions || {});
  if (!incomingOptions || typeof incomingOptions !== 'object' || Array.isArray(incomingOptions)) {
    return next;
  }
  Object.keys(incomingOptions).forEach(key => {
    if (key !== 'thirdLogin') {
      next[key] = incomingOptions[key];
    }
  });
  return next;
};

module.exports = fp(async (fastify, options) => {
  const { models, services } = fastify[options.name];
  const { Op } = fastify.sequelize.Sequelize;

  const leaderInclude = {
    model: models.user,
    as: 'leader',
    attributes: ['id', 'name', 'email', 'phone', 'avatar', 'status']
  };

  /**
   * @param {{ tenantId: string, leaderUserId?: string|null, orgId?: string|null, autoEnroll?: boolean, transaction?: import('sequelize').Transaction }} p
   */
  const assertLeaderUser = async ({ tenantId, leaderUserId, orgId, autoEnroll = false, transaction }) => {
    if (leaderUserId == null || leaderUserId === '') {
      return;
    }
    const u = await models.user.findByPk(leaderUserId, { transaction });
    if (!u || u.tenantId !== tenantId) {
      throw createError(null, 'orgLeaderNotInTenant');
    }
    if (!orgId) {
      return;
    }
    const orgIdStr = String(orgId);
    if (userBelongsToOrg(u, orgIdStr)) {
      return;
    }
    if (autoEnroll) {
      const newOrgIds = [...(Array.isArray(u.tenantOrgIds) ? u.tenantOrgIds : []), orgIdStr];
      const tenantOrgIds = pickOrgIdsFromInput({ tenantOrgIds: newOrgIds });
      await u.update({ tenantOrgIds }, { transaction });
      return;
    }
    throw createError(null, 'orgLeaderNotMember');
  };

  const list = async ({ tenantId, status }) => {
    const where = { tenantId };
    if (status !== undefined) {
      where.status = status;
    } else {
      where.status = 'open';
    }
    const orgs = await models.org.findAll({
      where,
      include: [leaderInclude],
      order: [['createdAt', 'ASC']]
    });
    const orgRows = orgs.map(o => ({ id: o.id, parentId: o.parentId }));
    const userWhere = { tenantId };
    if (status !== undefined) {
      userWhere.status = status;
    } else {
      userWhere.status = 'open';
    }
    const users = await models.user.findAll({
      where: userWhere,
      attributes: ['tenantOrgIds'],
      raw: true
    });
    const userCountMap = buildOrgSubtreeUserCounts(orgRows, users);
    orgs.forEach(org => {
      const userCount = userCountMap.get(String(org.id)) || 0;
      if (typeof org.setDataValue === 'function') {
        org.setDataValue('userCount', userCount);
      }
      org.userCount = userCount;
    });
    return orgs;
  };

  const detail = async ({ id, transaction } = {}) => {
    const org = await models.org.findByPk(id, { include: [leaderInclude], transaction });
    if (!org) {
      throw createError(null, 'orgNotFound');
    }
    return org;
  };

  const assertUniqueOrgNameAtLevel = async ({ tenantId, parentId, name, excludeOrgId, transaction }) => {
    const where = {
      tenantId,
      name: String(name).trim(),
      parentId: parentId || null
    };
    if (excludeOrgId) {
      where.id = { [Op.ne]: excludeOrgId };
    }
    const count = await models.org.count({ where, transaction });
    if (count > 0) {
      throw createError(null, 'orgNameDuplicate');
    }
  };

  const resolveParentIdByOrgName = async ({ tenantId, parentOrgName, orgPathToId, transaction }) => {
    const batchIds = collectOrgIdsByName(orgPathToId, parentOrgName);
    if (batchIds.length > 1) {
      throw createError(null, 'importParentOrgAmbiguousInBatch', { name: parentOrgName });
    }
    if (batchIds.length === 1) {
      return batchIds[0];
    }
    const dbParents = await models.org.findAll({
      where: { tenantId, name: parentOrgName, status: 'open' },
      transaction
    });
    if (dbParents.length === 0) {
      throw createError(null, 'importParentOrgNotFound', { name: parentOrgName });
    }
    if (dbParents.length > 1) {
      throw createError(null, 'importParentOrgAmbiguousInTenant', { name: parentOrgName });
    }
    return dbParents[0].id;
  };

  const emitChange = tenantId => fastify[options.name].emitChange?.({ tenantId, type: 'org' });

  const create = async ({ tenantId, parentId, name, description, leaderUserId: leaderUserIdRaw }) => {
    const leaderUserId = normalizeLeaderUserId(leaderUserIdRaw);
    const tenant = await services.tenant.detail({ id: tenantId, withTenantSetting: false });
    await services.managed?.assertNotManaged(tenant);
    if (parentId) {
      await detail({ id: parentId });
    }
    await assertUniqueOrgNameAtLevel({ tenantId, parentId, name });
    await assertLeaderUser({ tenantId, leaderUserId });
    const org = await models.org.create({
      tenantId,
      parentId,
      name,
      description,
      leaderUserId: null
    });
    if (leaderUserId) {
      await assertLeaderUser({ tenantId, leaderUserId, orgId: org.id, autoEnroll: true });
      await org.update({ leaderUserId });
    }
    emitChange(tenantId);
    return org;
  };

  const remove = async ({ tenantId, id }) => {
    const tenant = await services.tenant.detail({ id: tenantId, withTenantSetting: false });
    await services.managed?.assertNotManaged(tenant);
    const org = await detail({ id });
    if (org.tenantId !== tenantId) {
      throw createError(null, 'operationFailed');
    }
    if ((await models.org.count({ where: { tenantId, parentId: id } })) > 0) {
      throw createError(null, 'orgHasChildren');
    }
    const orgMembershipWhere = buildUserOrgMembershipWhere([id], Op, getSequelize(fastify));
    if (
      orgMembershipWhere &&
      (await models.user.count({
        where: { tenantId, ...orgMembershipWhere }
      })) > 0
    ) {
      throw createError(null, 'orgHasUsers');
    }
    await org.destroy();
    emitChange(tenantId);
  };

  const save = async ({ tenantId, id, ...data }) => {
    const tenant = await services.tenant.detail({ id: tenantId, withTenantSetting: false });
    await services.managed?.assertNotManaged(tenant);
    const org = await detail({ id });
    if (org.tenantId !== tenantId) {
      throw createError(null, 'operationFailed');
    }
    const patch = { ...data };
    if (Object.prototype.hasOwnProperty.call(data, 'leaderUserId')) {
      patch.leaderUserId = normalizeLeaderUserId(data.leaderUserId);
      await assertLeaderUser({ tenantId, leaderUserId: patch.leaderUserId, orgId: id, autoEnroll: true });
    }
    const nextName = Object.prototype.hasOwnProperty.call(patch, 'name') ? patch.name : org.name;
    const nextParentId = Object.prototype.hasOwnProperty.call(patch, 'parentId') ? patch.parentId : org.parentId;
    if (nextName !== org.name || nextParentId !== org.parentId) {
      await assertUniqueOrgNameAtLevel({
        tenantId,
        parentId: nextParentId,
        name: nextName,
        excludeOrgId: id
      });
    }
    const result = await org.update(patch);
    emitChange(tenantId);
    return result;
  };

  const enums = async (authenticatePayload, { ids, names }) => {
    const { tenantId } = authenticatePayload;
    const whereQuery = {
      tenantId,
      status: 'open',
      [Op.or]: [{ id: { [Op.in]: ids || [] } }, { name: { [Op.in]: names || [] } }]
    };
    const positions = await models.org.findAll({
      where: whereQuery
    });

    return positions.map(item => {
      return {
        value: item.id,
        description: item.name
      };
    });
  };

  const resolveOrgIdByName = async ({ tenantId, orgName, orgPathToId, transaction }) => {
    const ids = new Set(collectOrgIdsByName(orgPathToId, orgName));
    const dbOrgs = await models.org.findAll({
      where: { tenantId, name: orgName, status: 'open' },
      transaction
    });
    dbOrgs.forEach(o => {
      if (o.name === orgName) {
        ids.add(o.id);
      }
    });
    if (ids.size === 0) {
      throw createError(null, 'importOrgNotFound', { name: orgName });
    }
    if (ids.size > 1) {
      throw createError(null, 'importOrgNameAmbiguous', { name: orgName });
    }
    return [...ids][0];
  };

  const assertImportUserContactUnique = async ({ tenantId, row, batchEmails, batchPhones, transaction }) => {
    if (row.email) {
      if (batchEmails.has(row.email)) {
        throw createError(null, 'importEmailDuplicateInBatch', { row: row.sourceIndex, email: row.email });
      }
      batchEmails.add(row.email);
      const emailUsed = await models.user.findOne({
        where: { tenantId, email: row.email },
        transaction
      });
      if (emailUsed) {
        throw createError(null, 'importEmailUsed', { row: row.sourceIndex, email: row.email });
      }
    }
    if (row.phone) {
      if (batchPhones.has(row.phone)) {
        throw createError(null, 'importPhoneDuplicateInBatch', { row: row.sourceIndex, phone: row.phone });
      }
      batchPhones.add(row.phone);
      const phoneUsed = await models.user.findOne({
        where: { tenantId, phone: row.phone },
        transaction
      });
      if (phoneUsed) {
        throw createError(null, 'importPhoneUsed', { row: row.sourceIndex, phone: row.phone });
      }
    }
  };

  const createTenantUserForOrg = async ({ tenantId, row, orgId, batchEmails, batchPhones, transaction }) => {
    await assertImportUserContactUnique({ tenantId, row, batchEmails, batchPhones, transaction });
    const created = await services.user.create({
      tenantId,
      name: row.userName,
      email: row.email || undefined,
      phone: row.phone || undefined,
      tenantOrgIds: [orgId],
      roles: [],
      description: row.description || null,
      transaction
    });
    return created.id;
  };

  const importFromRows = async ({ tenantId, parentOrgId, rows }) => {
    const tenant = await services.tenant.detail({ id: tenantId, withTenantSetting: false });
    await services.managed?.assertNotManaged(tenant);
    const anchorParentId = parentOrgId || null;
    const effective = normalizeImportRows(rows);
    const orgRows = effective.filter(r => r.rowType === ROW_TYPE_ORG);
    const userRows = effective.filter(r => r.rowType === ROW_TYPE_USER);

    const sq = getSequelize(fastify);
    const t = await sq.transaction();

    if (anchorParentId) {
      const p = await detail({ id: anchorParentId, transaction: t });
      if (p.tenantId !== tenantId) {
        throw createError(null, 'importAnchorOrgInvalid');
      }
    }

    const orgPathToId = new Map();
    const batchEmails = new Set();
    const batchPhones = new Set();
    let createdOrgs = 0;
    let createdUsers = 0;

    try {
      for (const row of orgRows) {
        const orgName = row.orgName;
        let parentId = anchorParentId;
        if (row.parentOrgName) {
          try {
            parentId = await resolveParentIdByOrgName({
              tenantId,
              parentOrgName: row.parentOrgName,
              orgPathToId,
              transaction: t
            });
          } catch (e) {
            throw createError(null, 'importRowError', { row: row.sourceIndex, reason: e });
          }
        }

        const levelKey = orgLevelKey(parentId, orgName);
        if (orgPathToId.has(levelKey)) {
          throw createError(null, 'importOrgNameDuplicateInBatch', { row: row.sourceIndex, name: orgName });
        }
        try {
          await assertUniqueOrgNameAtLevel({ tenantId, parentId, name: orgName, transaction: t });
        } catch (e) {
          throw createError(null, 'importRowError', { row: row.sourceIndex, reason: e });
        }

        const orgRow = await models.org.create(
          {
            tenantId,
            parentId,
            name: orgName,
            description: row.description,
            leaderUserId: null
          },
          { transaction: t }
        );
        orgPathToId.set(levelKey, orgRow.id);
        createdOrgs++;
      }

      for (const row of userRows) {
        let orgId;
        try {
          orgId = await resolveOrgIdByName({ tenantId, orgName: row.orgName, orgPathToId, transaction: t });
        } catch (e) {
          throw createError(null, 'importRowOrgMissing', { row: row.sourceIndex, reason: e });
        }

        const userId = await createTenantUserForOrg({
          tenantId,
          row,
          orgId,
          batchEmails,
          batchPhones,
          transaction: t
        });
        createdUsers++;

        if (row.isLeader) {
          const orgRow = await models.org.findByPk(orgId, { transaction: t });
          if (orgRow.leaderUserId && orgRow.leaderUserId !== userId) {
            throw createError(null, 'importOrgLeaderExists', { row: row.sourceIndex, name: row.orgName });
          }
          await assertLeaderUser({ tenantId, leaderUserId: userId, orgId, transaction: t });
          await orgRow.update({ leaderUserId: userId }, { transaction: t });
        }
      }

      await t.commit();
    } catch (e) {
      await t.rollback();
      throw e;
    }
    emitChange(tenantId);

    return {
      createdOrgs,
      createdUsers,
      rowCount: effective.length
    };
  };

  const syncOrg = async ({ tenantId, syncSource, orgs, users }, outerTransaction) => {
    await services.managed?.assertNotManaged(tenantId);
    try {
      const result = await withTransaction(
        fastify,
        async transaction => {
          const trans = outerTransaction || transaction;
          const sourceIdToLocalId = new Map();
          let syncedOrgs = 0;
          let syncedUsers = 0;

          // 1. 原始数据收成树：子部门即使排在父部门前面，也按层处理
          const tree = buildSyncOrgTree(orgs);
          if (tree.unplaced.length) {
            fastify.log.warn({ tenantId, syncSource, unplaced: tree.unplaced }, '上游部门的父级不在本次数据中，未写入组织树');
          }

          const incomingUserSourceIds = new Set((users || []).map(user => user.sourceId));

          // 2. 按层新增 / 修改组织
          for (const level of tree.levels) {
            for (const node of level) {
              const { sourceId, parentSourceId, name, description, ...rest } = node.data;
              const parentId = node.parentSourceId ? sourceIdToLocalId.get(node.parentSourceId) || null : null;
              let org = await models.org.findOne({
                where: { tenantId, syncSource, sourceId: node.sourceId },
                transaction: trans
              });

              if (org) {
                await org.update(
                  {
                    name,
                    description,
                    parentId,
                    status: 'open',
                    ...rest
                  },
                  { transaction: trans }
                );
              } else {
                org = await models.org.create(
                  {
                    tenantId,
                    parentId,
                    name,
                    description,
                    status: 'open',
                    synced: true,
                    syncSource,
                    sourceId: node.sourceId,
                    ...rest
                  },
                  { transaction: trans }
                );
              }

              sourceIdToLocalId.set(node.sourceId, org.id);
              syncedOrgs++;
            }
          }

          // 关闭本次树上没有的同步组织：上游已删除，或父级不在本次数据中
          const placedSourceIds = [...sourceIdToLocalId.keys()];
          await models.org.update(
            { status: 'closed' },
            {
              where: Object.assign({ tenantId, syncSource, status: 'open' }, placedSourceIds.length ? { sourceId: { [Op.notIn]: placedSourceIds } } : {}),
              transaction: trans
            }
          );

          const tenantOrgs = await models.org.findAll({
            where: { tenantId },
            attributes: ['id', 'syncSource'],
            transaction: trans,
            raw: true
          });
          const syncSourceByOrgId = new Map(tenantOrgs.map(org => [String(org.id), org.syncSource || null]));

          // 3. 处理用户（每人一个 SAVEPOINT：单条 SQL 失败只回滚该用户，不污染外层事务）
          const sq = getSequelize(fastify);
          const usersBySourceId = new Map();
          (users || []).forEach(userData => {
            if (!userData || userData.sourceId == null || userData.sourceId === '') {
              return;
            }
            const sourceId = String(userData.sourceId);
            if (!usersBySourceId.has(sourceId)) {
              usersBySourceId.set(sourceId, Object.assign({}, userData, { sourceId, orgSourceIds: [] }));
            }
            const grouped = usersBySourceId.get(sourceId);
            if (userData.orgSourceId != null && userData.orgSourceId !== '') {
              const orgSourceId = String(userData.orgSourceId);
              if (!grouped.orgSourceIds.includes(orgSourceId)) {
                grouped.orgSourceIds.push(orgSourceId);
              }
            }
          });

          for (const userData of usersBySourceId.values()) {
            let userTrans;
            try {
              userTrans = await sq.transaction({ transaction: trans });
              const { sourceId, orgSourceId, orgSourceIds, name, email, phone, options: incomingOptions, ...rest } = userData;
              const syncedOrgIds = orgSourceIds.map(id => sourceIdToLocalId.get(id)).filter(Boolean);

              let tenantUser = await models.user.findOne({
                where: { tenantId, syncSource, sourceId },
                transaction: userTrans
              });

              if (tenantUser) {
                const keptOrgIds = (Array.isArray(tenantUser.tenantOrgIds) ? tenantUser.tenantOrgIds : []).filter(orgId => syncSourceByOrgId.get(String(orgId)) !== syncSource);
                const updateData = {
                  name,
                  status: 'open',
                  // org-sync should only sync org/user data; third-party id binding happens in third-login-result
                  // after OAuth verification.
                  options: mergeSyncedUserOptions(mergeThirdLoginTypeOptions(tenantUser.options, syncSource), incomingOptions),
                  ...rest,
                  tenantOrgIds: [...new Set(keptOrgIds.map(String).concat(syncedOrgIds.map(String)))]
                };
                await tenantUser.update(updateData, { transaction: userTrans });
              } else {
                tenantUser = await services.user.create({
                  tenantId,
                  name,
                  email: email || undefined,
                  phone: phone || undefined,
                  tenantOrgIds: syncedOrgIds,
                  synced: true,
                  syncSource,
                  sourceId,
                  // Only store the channel type; keep sourceId binding empty until OAuth/bind.
                  options: mergeSyncedUserOptions(mergeThirdLoginTypeOptions(null, syncSource), incomingOptions),
                  transaction: userTrans,
                  ...rest
                });
              }

              await userTrans.commit();
              syncedUsers++;
            } catch (e) {
              if (userTrans) {
                try {
                  await userTrans.rollback();
                } catch (_) {
                  // ignore rollback errors after aborted savepoint
                }
              }
              fastify.log.error(`同步用户失败: ${JSON.stringify(userData)}, 错误: ${e.message}`);
            }
          }

          // 4. 关闭不在本次同步数据中的用户
          const incomingUserIds = [...incomingUserSourceIds];
          await models.user.update(
            { status: 'closed' },
            {
              where: Object.assign({ tenantId, syncSource, status: 'open' }, incomingUserIds.length ? { sourceId: { [Op.notIn]: incomingUserIds } } : {}),
              transaction: trans
            }
          );

          // 5. 更新同步记录
          await models.orgSync.update(
            { status: 'success', lastSyncAt: new Date() },
            {
              where: { tenantId, type: syncSource },
              transaction: trans
            }
          );

          return { syncedOrgs, syncedUsers };
        },
        outerTransaction
      );
      emitChange(tenantId);
      return result;
    } catch (e) {
      try {
        await services.orgSync.markFailed({ tenantId, syncSource });
      } catch (statusError) {
        fastify.log.error(`同步失败后更新状态失败: ${statusError.message}`);
      }
      throw e;
    }
  };

  Object.assign(fastify[options.name].services, {
    org: { list, detail, create, remove, save, enums, importFromRows, syncOrg }
  });
});
