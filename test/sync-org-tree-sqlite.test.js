'use strict';

const assert = require('node:assert/strict');
const Fastify = require('fastify');

describe('syncOrg 按树分层同步（sqlite）', () => {
  let fastify;
  let tenant;

  before(async () => {
    fastify = Fastify({ logger: false });
    await fastify.register(require('@kne/fastify-sequelize'), {
      db: { dialect: 'sqlite', storage: ':memory:', logging: false },
      sqlPath: './test/__no_sql__'
    });
    await fastify.register(require('@kne/fastify-account'), {});
    await fastify.register(require('../index'), {
      permissionsProfile: null,
      getUserAuthenticate: () => async () => {},
      getAdminUserAuthenticate: () => async () => {}
    });
    await fastify.ready();
    await fastify.sequelize.sync();
    tenant = await fastify.tenant.services.tenant.create({
      name: 'SyncTree',
      accountCount: 50,
      supportLanguage: ['zh-CN'],
      defaultLanguage: 'zh-CN',
      serviceStartTime: new Date().toISOString(),
      serviceEndTime: new Date(Date.now() + 86400000).toISOString()
    });
  });

  after(() => fastify.close());

  const findOrg = sourceId =>
    fastify.tenant.models.org.findOne({
      where: { tenantId: tenant.id, syncSource: 'beisen', sourceId }
    });

  const findUser = sourceId =>
    fastify.tenant.models.user.findOne({
      where: { tenantId: tenant.id, syncSource: 'beisen', sourceId }
    });

  const sync = (orgs, users = []) =>
    fastify.tenant.services.org.syncOrg({
      tenantId: tenant.id,
      syncSource: 'beisen',
      orgs,
      users
    });

  const baseOrgs = [
    { sourceId: 'hr', parentSourceId: 'root', name: '人力资源部' },
    { sourceId: 'root', parentSourceId: null, name: '集团' },
    { sourceId: 'fin', parentSourceId: 'root', name: '财务部' }
  ];

  it('首次同步按层写入，子部门挂到父部门下', async () => {
    await sync(baseOrgs, [{ sourceId: 'u1', orgSourceId: 'hr', name: '张三', email: 'a@example.com' }]);
    const root = await findOrg('root');
    const hr = await findOrg('hr');
    const fin = await findOrg('fin');
    assert.equal(root.parentId, null);
    assert.equal(String(hr.parentId), String(root.id));
    assert.equal(String(fin.parentId), String(root.id));
    const user = await findUser('u1');
    assert.deepEqual(user.tenantOrgIds.map(String), [String(hr.id)]);
  });

  it('再次同步会改名，并把错挂到根上的部门改回上游父级', async () => {
    const hr = await findOrg('hr');
    await hr.update({ name: '旧人力资源', parentId: null });
    await sync(
      [
        { sourceId: 'root', parentSourceId: null, name: '泰尔茂中国集团' },
        { sourceId: 'hr', parentSourceId: 'root', name: '人力资源部' },
        { sourceId: 'fin', parentSourceId: 'root', name: '财务部' }
      ],
      [{ sourceId: 'u1', orgSourceId: 'hr', name: '张三', email: 'a@example.com' }]
    );
    const root = await findOrg('root');
    const updated = await findOrg('hr');
    assert.equal(root.name, '泰尔茂中国集团');
    assert.equal(updated.name, '人力资源部');
    assert.equal(String(updated.parentId), String(root.id));
    assert.equal(String(updated.id), String(hr.id));
  });

  it('部门换父级时只更新 parentId，不新建', async () => {
    await sync(
      baseOrgs.concat([{ sourceId: 'team', parentSourceId: 'hr', name: '小组' }]),
      [{ sourceId: 'u1', orgSourceId: 'hr', name: '张三', email: 'a@example.com' }]
    );
    const team = await findOrg('team');
    await sync(
      baseOrgs.concat([{ sourceId: 'team', parentSourceId: 'fin', name: '小组' }]),
      [{ sourceId: 'u1', orgSourceId: 'hr', name: '张三', email: 'a@example.com' }]
    );
    const moved = await findOrg('team');
    const fin = await findOrg('fin');
    assert.equal(String(moved.id), String(team.id));
    assert.equal(String(moved.parentId), String(fin.id));
  });

  it('上游删除的部门关闭，手工部门保持开启', async () => {
    const manual = await fastify.tenant.models.org.create({
      tenantId: tenant.id,
      name: 'CEO权限',
      parentId: null,
      status: 'open',
      synced: false
    });
    await sync(
      [{ sourceId: 'root', parentSourceId: null, name: '泰尔茂中国集团' }],
      [{ sourceId: 'u1', orgSourceId: 'root', name: '张三', email: 'a@example.com' }]
    );
    assert.equal((await findOrg('hr')).status, 'closed');
    assert.equal((await findOrg('fin')).status, 'closed');
    assert.equal((await findOrg('team')).status, 'closed');
    await manual.reload();
    assert.equal(manual.status, 'open');
  });

  it('父级不在本次数据中的部门不写成根，本地误挂记录关闭', async () => {
    await sync(
      [
        { sourceId: 'root', parentSourceId: null, name: '泰尔茂中国集团' },
        { sourceId: 'hr', parentSourceId: 'root', name: '人力资源部' }
      ],
      [{ sourceId: 'u1', orgSourceId: 'hr', name: '张三', email: 'a@example.com' }]
    );
    const digital = await fastify.tenant.models.org.create({
      tenantId: tenant.id,
      name: '人力资源部-HR数字化',
      parentId: null,
      status: 'open',
      synced: true,
      syncSource: 'beisen',
      sourceId: '3310753'
    });

    await sync(
      [
        { sourceId: 'root', parentSourceId: null, name: '泰尔茂中国集团' },
        { sourceId: 'hr', parentSourceId: 'root', name: '人力资源部' },
        { sourceId: '3310753', parentSourceId: '3469928', name: '人力资源部-HR数字化' }
      ],
      [
        { sourceId: 'u1', orgSourceId: 'hr', name: '张三', email: 'a@example.com' },
        { sourceId: 'u2', orgSourceId: '3310753', name: '李四', email: 'b@example.com' }
      ]
    );

    await digital.reload();
    assert.equal(digital.status, 'closed');
    const list = await fastify.tenant.services.org.list({ tenantId: tenant.id });
    assert.deepEqual(
      list
        .filter(org => !org.parentId)
        .map(org => org.name)
        .sort(),
      ['CEO权限', '泰尔茂中国集团']
    );
    const li = await findUser('u2');
    assert.deepEqual(li.tenantOrgIds || [], []);
  });

  it('用户调到新部门后去掉旧同步部门，手工部门保留；未出现的用户关闭', async () => {
    await sync(
      [
        { sourceId: 'root', parentSourceId: null, name: '泰尔茂中国集团' },
        { sourceId: 'hr', parentSourceId: 'root', name: '人力资源部' },
        { sourceId: 'fin', parentSourceId: 'root', name: '财务部' }
      ],
      [
        { sourceId: 'u1', orgSourceId: 'hr', name: '张三', email: 'a@example.com' },
        { sourceId: 'u3', orgSourceId: 'fin', name: '王五', email: 'c@example.com' }
      ]
    );
    const manual = await fastify.tenant.models.org.findOne({
      where: { tenantId: tenant.id, name: 'CEO权限', synced: false }
    });
    const user = await findUser('u1');
    await user.update({ tenantOrgIds: [...user.tenantOrgIds, manual.id] });

    await sync(
      [
        { sourceId: 'root', parentSourceId: null, name: '泰尔茂中国集团' },
        { sourceId: 'hr', parentSourceId: 'root', name: '人力资源部' },
        { sourceId: 'fin', parentSourceId: 'root', name: '财务部' }
      ],
      [
        { sourceId: 'u1', orgSourceId: 'fin', name: '张三改', email: 'a@example.com' },
        { sourceId: 'u1', orgSourceId: 'hr', name: '张三改', email: 'a@example.com' }
      ]
    );

    const updated = await findUser('u1');
    const hr = await findOrg('hr');
    const fin = await findOrg('fin');
    assert.equal(updated.name, '张三改');
    assert.deepEqual(updated.tenantOrgIds.map(String).sort(), [String(manual.id), String(hr.id), String(fin.id)].sort());
    assert.equal((await findUser('u3')).status, 'closed');
  });

  it('已关闭的部门和用户再次出现时重新开启', async () => {
    const hr = await findOrg('hr');
    const user = await findUser('u1');
    await hr.update({ status: 'closed' });
    await user.update({ status: 'closed' });
    await sync(
      [
        { sourceId: 'root', parentSourceId: null, name: '泰尔茂中国集团' },
        { sourceId: 'hr', parentSourceId: 'root', name: '人力资源部' },
        { sourceId: 'fin', parentSourceId: 'root', name: '财务部' }
      ],
      [{ sourceId: 'u1', orgSourceId: 'hr', name: '张三改', email: 'a@example.com' }]
    );
    assert.equal((await findOrg('hr')).status, 'open');
    assert.equal((await findUser('u1')).status, 'open');
  });
});
