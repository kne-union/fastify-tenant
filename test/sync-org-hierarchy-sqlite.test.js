'use strict';

const assert = require('node:assert/strict');
const Fastify = require('fastify');

describe('syncOrg 子部门先于父部门时仍挂到正确上级（sqlite）', () => {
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
      name: 'SyncHierarchy',
      accountCount: 20,
      supportLanguage: ['zh-CN'],
      defaultLanguage: 'zh-CN',
      serviceStartTime: new Date().toISOString(),
      serviceEndTime: new Date(Date.now() + 86400000).toISOString()
    });
  });

  after(() => fastify.close());

  const findBySource = sourceId =>
    fastify.tenant.models.org.findOne({
      where: { tenantId: tenant.id, syncSource: 'beisen', sourceId }
    });

  // 北森回包顺序：供应链管理部的子部门排在部门本身前面
  const beisenOrgs = [
    { sourceId: '900107853', parentSourceId: null, name: '泰尔茂中国集团' },
    { sourceId: '915996', parentSourceId: '900107853', name: '泰尔茂（中国）投资有限公司' },
    { sourceId: '3469958', parentSourceId: '3469925', name: '供应链管理部-采购组' },
    { sourceId: '3469959', parentSourceId: '3469925', name: '供应链管理部-客户服务组' },
    { sourceId: '3469960', parentSourceId: '3469925', name: '供应链管理部-物流组' },
    { sourceId: '3469924', parentSourceId: '915996', name: '财务部' },
    { sourceId: '3469925', parentSourceId: '915996', name: '供应链管理部' }
  ];

  const beisenUsers = [
    {
      sourceId: '182146345',
      orgSourceId: '3469925',
      name: '左琦',
      email: 'cherry.zuo@example.com'
    }
  ];

  const syncBeisen = () =>
    fastify.tenant.services.org.syncOrg({
      tenantId: tenant.id,
      syncSource: 'beisen',
      orgs: beisenOrgs,
      users: beisenUsers
    });

  const assertSupplyTree = async () => {
    const root = await findBySource('900107853');
    const company = await findBySource('915996');
    const supply = await findBySource('3469925');
    const purchase = await findBySource('3469958');
    const service = await findBySource('3469959');
    const logistics = await findBySource('3469960');
    const finance = await findBySource('3469924');

    assert.equal(root.parentId, null);
    assert.equal(String(company.parentId), String(root.id));
    assert.equal(String(supply.parentId), String(company.id));
    assert.equal(String(finance.parentId), String(company.id));
    assert.equal(String(purchase.parentId), String(supply.id));
    assert.equal(String(service.parentId), String(supply.id));
    assert.equal(String(logistics.parentId), String(supply.id));

    const list = await fastify.tenant.services.org.list({ tenantId: tenant.id });
    const roots = list.filter(org => !org.parentId).map(org => org.name);
    assert.deepEqual(roots, ['泰尔茂中国集团']);
    assert.ok(list.some(org => org.name === '供应链管理部'));
    const supplyChildren = list
      .filter(org => String(org.parentId) === String(supply.id))
      .map(org => org.name)
      .sort();
    assert.deepEqual(supplyChildren, ['供应链管理部-客户服务组', '供应链管理部-物流组', '供应链管理部-采购组']);

    return { supply };
  };

  it('回包里子部门在前时，供应链管理部及其下级仍保持树形', async () => {
    await syncBeisen();
    const { supply } = await assertSupplyTree();

    const user = await fastify.tenant.models.user.findOne({
      where: { tenantId: tenant.id, syncSource: 'beisen', sourceId: '182146345' }
    });
    assert.deepEqual(user.tenantOrgIds.map(String), [String(supply.id)]);
  });

  it('上次同步把子部门错挂到根节点后，再同步会修回供应链管理部', async () => {
    await syncBeisen();
    const purchase = await findBySource('3469958');
    const service = await findBySource('3469959');
    const logistics = await findBySource('3469960');
    await purchase.update({ parentId: null });
    await service.update({ parentId: null });
    await logistics.update({ parentId: null });

    const broken = await fastify.tenant.services.org.list({ tenantId: tenant.id });
    const brokenRootNames = broken.filter(org => !org.parentId).map(org => org.name);
    assert.ok(brokenRootNames.includes('供应链管理部-采购组'));
    assert.ok(brokenRootNames.includes('供应链管理部-客户服务组'));
    assert.ok(brokenRootNames.includes('供应链管理部-物流组'));

    await syncBeisen();
    await assertSupplyTree();
  });
});
