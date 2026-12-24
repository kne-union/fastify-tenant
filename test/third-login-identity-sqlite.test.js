'use strict';

const assert = require('node:assert/strict');
const Fastify = require('fastify');

const createTenant = (fastify, name) =>
  fastify.tenant.services.tenant.create({
    name,
    description: '',
    accountCount: 20,
    supportLanguage: ['zh-CN'],
    defaultLanguage: 'zh-CN',
    serviceStartTime: new Date().toISOString(),
    serviceEndTime: new Date(Date.now() + 86400000).toISOString()
  });

describe('第三方身份核实 resolveThirdLoginIdentity（sqlite）', () => {
  let fastify;
  let tenant;
  let member;
  let identity;
  const changes = [];

  before(async () => {
    fastify = Fastify({ logger: false });
    await fastify.register(require('@kne/fastify-sequelize'), { db: { dialect: 'sqlite', storage: ':memory:', logging: false }, sqlPath: './test/__no_sql__' });
    await fastify.register(require('@kne/fastify-account'), {});
    await fastify.register(require('../index'), {
      permissionsProfile: null,
      // 模拟 fastify-oidc 的租户用户身份：没有平台账号，userInfo 为空对象
      getUserAuthenticate: () => async request => {
        request.userInfo = {};
      },
      onPermissionChange: async payload => {
        changes.push(payload);
      },
      thirdLogin: { getThirdLoginResult: async () => identity }
    });
    await fastify.ready();
    await fastify.sequelize.sync();
    tenant = await createTenant(fastify, '企微租户');
    await fastify.tenant.models.thirdLogin.create({ tenantId: tenant.id, type: 'wecom', config: { targetId: 'agent-1' } });
    member = await fastify.tenant.models.user.create({ tenantId: tenant.id, name: '张三', status: 'open', roles: [], synced: true, syncSource: 'wecom', sourceId: 'zhangsan' });
  });

  beforeEach(() => {
    changes.length = 0;
    identity = { id: 'zhangsan', platform: 'wecom' };
  });

  after(async () => {
    await fastify.close();
  });

  it('没有平台账号的成员也能核实，且不签发 token', async () => {
    const result = await fastify.tenant.services.user.resolveThirdLoginIdentity({ tenantId: tenant.id, platform: 'wecom', redirect: '/' });
    assert.equal(String(result.user.id), String(member.id));
    assert.equal(result.user.userId ?? null, null);
    assert.equal(result.token, undefined);
  });

  it('旧接口行为不变：仍返回 token，未带 redirect 时默认 /tenant', async () => {
    const service = fastify.tenant.services.user;
    const withRedirect = await service.getThirdLoginResult({ tenantId: tenant.id, platform: 'wecom', redirect: '/' });
    assert.ok(withRedirect.token);
    assert.equal(withRedirect.redirectUrl, '/');
    assert.equal((await service.getThirdLoginResult({ tenantId: tenant.id, platform: 'wecom' })).redirectUrl, '/tenant');
  });

  it('其他租户与未知用户不能匹配', async () => {
    const other = await createTenant(fastify, '其他租户');
    await fastify.tenant.models.thirdLogin.create({ tenantId: other.id, type: 'wecom', config: { targetId: 'agent-2' } });
    await assert.rejects(fastify.tenant.services.user.resolveThirdLoginIdentity({ tenantId: other.id, platform: 'wecom' }));
    identity = { id: 'nobody', platform: 'wecom' };
    await assert.rejects(fastify.tenant.services.user.resolveThirdLoginIdentity({ tenantId: tenant.id, platform: 'wecom' }));
  });

  it('账号类接口对租户用户身份返回 403，不返回 401', async () => {
    const requests = [
      { method: 'POST', url: '/api/tenant/parse-join-token', payload: { invite: 'x' } },
      { method: 'GET', url: '/api/tenant/available-list' },
      { method: 'POST', url: '/api/tenant/switch-default-tenant', payload: { tenantId: String(tenant.id) } },
      { method: 'POST', url: '/api/tenant/join', payload: { invite: 'x' } }
    ];
    for (const request of requests) {
      assert.equal((await fastify.inject(request)).statusCode, 403, request.url);
    }
  });

  it('停用没有平台账号的成员时通知 tenantUserIds，并拒绝再次核实', async () => {
    const service = fastify.tenant.services.user;
    await service.setStatus({ tenantId: tenant.id, id: member.id, status: 'closed' });
    assert.deepEqual(changes, [{ tenantId: String(tenant.id), userIds: [], tenantUserIds: [String(member.id)], reason: 'tenant-user-status' }]);
    await assert.rejects(service.resolveThirdLoginIdentity({ tenantId: tenant.id, platform: 'wecom' }));
    await assert.rejects(service.getThirdLoginTenantUserInfo({ id: member.id }));
  });
});
