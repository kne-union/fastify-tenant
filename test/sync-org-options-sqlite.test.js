'use strict';

const assert = require('node:assert/strict');
const Fastify = require('fastify');
const { getThirdLoginFromOptions, mergeThirdLoginOptions } = require('../libs/utils/thirdLoginBinding');

describe('syncOrg 合并 position 时保留 thirdLogin（sqlite）', () => {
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
      name: 'SyncOptions',
      accountCount: 20,
      supportLanguage: ['zh-CN'],
      defaultLanguage: 'zh-CN',
      serviceStartTime: new Date().toISOString(),
      serviceEndTime: new Date(Date.now() + 86400000).toISOString()
    });
  });

  after(() => fastify.close());

  const syncUsers = users =>
    fastify.tenant.services.org.syncOrg({
      tenantId: tenant.id,
      syncSource: 'beisen',
      orgs: [{ sourceId: 'beisen-root', parentSourceId: null, name: '总部' }],
      users: users.map(user => Object.assign({ orgSourceId: 'beisen-root' }, user))
    });

  const findBySource = sourceId =>
    fastify.tenant.models.user.findOne({
      where: { tenantId: tenant.id, syncSource: 'beisen', sourceId }
    });

  it('首次同步写入 position，并保留未绑定的 thirdLogin 渠道标记', async () => {
    await syncUsers([
      {
        sourceId: '408484302',
        name: '林',
        email: 'lin@example.com',
        options: { position: 'SQE' }
      }
    ]);

    const user = await findBySource('408484302');
    assert.equal(user.sourceId, '408484302');
    assert.equal(user.options.position, 'SQE');
    assert.deepEqual(user.options.thirdLogin, { beisen: {} });
    assert.equal(getThirdLoginFromOptions(user.options, 'beisen'), null);
  });

  it('再次同步更新 position，且不覆盖已绑定的 thirdLogin', async () => {
    const user = await findBySource('408484302');
    user.options = mergeThirdLoginOptions(
      mergeThirdLoginOptions(user.options, 'beisen', 'lin@example.com'),
      'wecom',
      'wx-lin'
    );
    await user.save();

    await syncUsers([
      {
        sourceId: '408484302',
        name: '林更新',
        email: 'lin@example.com',
        options: { position: '高级工程师' }
      }
    ]);

    const updated = await findBySource('408484302');
    assert.equal(updated.name, '林更新');
    assert.equal(updated.options.position, '高级工程师');
    assert.equal(getThirdLoginFromOptions(updated.options, 'beisen').sourceId, 'lin@example.com');
    assert.equal(getThirdLoginFromOptions(updated.options, 'wecom').sourceId, 'wx-lin');
  });

  it('同步传入的 options.thirdLogin 不能改写已有绑定', async () => {
    await syncUsers([
      {
        sourceId: '408484302',
        name: '林更新',
        email: 'lin@example.com',
        options: {
          position: '经理',
          thirdLogin: { beisen: { sourceId: 'hacked' }, dingtalk: { sourceId: 'hacked-dt' } }
        }
      }
    ]);

    const updated = await findBySource('408484302');
    assert.equal(updated.options.position, '经理');
    assert.equal(getThirdLoginFromOptions(updated.options, 'beisen').sourceId, 'lin@example.com');
    assert.equal(getThirdLoginFromOptions(updated.options, 'wecom').sourceId, 'wx-lin');
    assert.equal(getThirdLoginFromOptions(updated.options, 'dingtalk'), null);
  });

  it('同步未传 options 时保留已有 position 和绑定', async () => {
    await syncUsers([
      {
        sourceId: '408484302',
        name: '林更新',
        email: 'lin@example.com'
      }
    ]);

    const updated = await findBySource('408484302');
    assert.equal(updated.options.position, '经理');
    assert.equal(getThirdLoginFromOptions(updated.options, 'beisen').sourceId, 'lin@example.com');
    assert.equal(getThirdLoginFromOptions(updated.options, 'wecom').sourceId, 'wx-lin');
  });

  it('另一名新用户首次同步同样保留 position 与渠道标记', async () => {
    await syncUsers([
      {
        sourceId: '408484302',
        name: '林更新',
        email: 'lin@example.com',
        options: { position: '经理' }
      },
      {
        sourceId: '1002',
        name: '新员工',
        email: 'new@example.com',
        options: { position: '工程师', thirdLogin: { wecom: { sourceId: 'should-ignore' } } }
      }
    ]);

    const created = await findBySource('1002');
    assert.equal(created.options.position, '工程师');
    assert.deepEqual(created.options.thirdLogin, { beisen: {} });
    assert.equal(getThirdLoginFromOptions(created.options, 'wecom'), null);

    const existing = await findBySource('408484302');
    assert.equal(getThirdLoginFromOptions(existing.options, 'beisen').sourceId, 'lin@example.com');
  });
});
