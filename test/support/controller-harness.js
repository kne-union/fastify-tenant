'use strict';

const Fastify = require('fastify');
const { createTranslator } = require('../../libs/utils/intl');

const noop = async () => {};

function createControllerServices(overrides = {}) {
  const base = {
    user: {
      parseToken: async () => ({ tenant: {}, company: {}, tenantUser: {} }),
      join: noop,
      tenantList: async () => ({ list: [], defaultTenantId: null }),
      setDefaultTenant: noop,
      create: noop,
      detail: async () => ({ id: 'u1' }),
      save: noop,
      remove: noop,
      list: async () => ({ pageData: [], totalCount: 0 }),
      listByDataPermission: async () => ({ pageData: [], totalCount: 0 }),
      setStatus: noop,
      inviteToken: async () => ({
        invite: 't',
        language: 'en-US',
        inviteUrl: 'http://test.local/join-tenant?invite=t&language=en-US'
      }),
      sendInviteMessage: noop,
      permissionList: async () => ({ codes: [] }),
      getThirdLoginUrl: async () => ({ redirectUrl: '/third-login-result', companyName: 'C', logo: null, configProps: {} }),
      getThirdLoginResult: async () => ({ token: 'jwt', platform: 'wecom', redirectUrl: '/tenant' }),
      thirdLoginBindToken: async () => ({ token: 'bt', url: '/third-login', platform: 'wecom' }),
      thirdLoginUnbind: noop
    },
    company: {
      detail: async () => ({ id: 'c1' }),
      save: async b => b
    },
    org: {
      create: async b => b,
      list: async () => [],
      remove: noop,
      save: noop,
      importFromRows: async () => ({ createdOrgs: 0, createdUsers: 0, reusedUsers: 0, rowCount: 0 })
    },
    setting: {
      appendArgs: noop,
      removeArg: noop,
      appendCustomComponent: noop,
      customComponentDetail: async () => ({ id: 'cc1' }),
      removeCustomComponent: noop,
      saveCustomComponents: noop,
      copyCustomComponent: noop
    },
    tenant: {
      list: async () => ({ pageData: [], totalCount: 0 }),
      detail: async () => ({ id: 't1' }),
      create: async b => Object.assign({ id: 't1' }, b),
      save: async b => b,
      saveLanguages: async b => ({
        supportLanguage: b.supportLanguage || ['zh-CN'],
        defaultLanguage: b.defaultLanguage || 'zh-CN'
      }),
      getLanguages: async () => ({ supportLanguage: ['zh-CN'], defaultLanguage: 'zh-CN' }),
      setStatus: noop,
      remove: noop
    },
    role: {
      create: async b => Object.assign({ id: 'r1' }, b),
      list: async () => ({ pageData: [], totalCount: 0 }),
      remove: noop,
      setStatus: noop,
      save: async b => b,
      permissionList: async () => ({ codes: [], permissions: {} }),
      savePermission: noop
    },
    permission: {
      list: async () => ({ codes: [], permissions: {} }),
      save: noop
    },
    sharedGroup: {
      list: async () => ({ pageData: [], totalCount: 0 }),
      create: async b => Object.assign({ id: 'sg1' }, b),
      save: async b => b,
      setStatus: noop,
      remove: noop
    },
    dataScope: {
      resolveOrgRuleTenantUserIds: async () => ['u1'],
      resolveVisibleTenantUserIds: async () => ['u1', 'u2'],
      resolveTenantUserIdsByPermissionCode: async () => ({
        tenantUserIds: ['u1'],
        moduleCode: 'setting:permission:shared-group',
        type: 'org',
        dataScopeOpen: true
      }),
      resolveDataPermission: async () => ({
        allVisible: false,
        tenantUserIds: ['u1'],
        type: 'owner',
        moduleCode: null
      }),
      resolveDataPermissionByCode: async () => ({
        allVisible: false,
        tenantUserIds: ['u1'],
        moduleCode: 'setting:permission:shared-group',
        type: 'org',
        dataScopeOpen: true
      })
    },
    thirdLogin: {
      list: async () => ({ sourceOptions: [], list: [], allowThirdLoginBind: false }),
      getConfig: async () => ({ enabled: false, source: null, targetId: null, props: {}, sourceOptions: [], allowThirdLoginBind: false }),
      saveConfig: noop,
      cancelConfig: noop,
      isAllowThirdLoginBind: async () => false,
      saveBindSetting: async ({ allowThirdLoginBind }) => ({ allowThirdLoginBind: Boolean(allowThirdLoginBind) })
    },
    orgSync: {
      getConfig: async () => ({ enabled: false, source: null, syncInterval: null, schedule: null, targetId: null, lastSyncTime: null, syncSupported: false, sourceOptions: [] }),
      saveConfig: noop,
      cancelConfig: noop,
      triggerSync: noop,
      sendMessage: async () => ({ count: 0 })
    }
  };
  return Object.assign(base, overrides);
}

function authNoop() {
  return async () => {};
}

/** Controllers that use authenticate.user expect request.userInfo to be set. */
function authUser() {
  return async request => {
    request.userInfo = { id: 'user-1' };
  };
}

async function registerTenantUserController(fastify, name, prefix, services) {
  fastify.decorate(name, {
    services,
    authenticate: {
      user: authUser(),
      tenantUser: async request => {
        request.tenantUserInfo = {
          id: 'tu-1',
          tenantId: 'tid-1',
          tenant: { id: 'tid-1', name: 'Tn', tenantCompany: { name: 'Co' } }
        };
      }
    }
  });
  await fastify.register(require('../../libs/controllers/tenant.js'), {
    name,
    prefix,
    getUserAuthenticate: authUser
  });
}

const translatorFor = (fastify, name) => createTranslator({ fastify, options: { name, intlNamespace: 'intl' } });

async function registerTenantAdminController(fastify, name, prefix, services) {
  fastify.decorate(name, { services, translator: translatorFor(fastify, name) });
  await fastify.register(require('../../libs/controllers/tenant-admin.js'), {
    name,
    prefix,
    getUserAuthenticate: authNoop,
    getAdminUserAuthenticate: authNoop
  });
}

async function registerTenantPermissionController(fastify, name, prefix, services) {
  fastify.decorate(name, {
    services,
    translator: translatorFor(fastify, name),
    authenticate: {
      user: authUser(),
      tenantUser: async request => {
        request.tenantUserInfo = { tenantId: 'tid-1' };
      }
    }
  });
  await fastify.register(require('../../libs/controllers/tenant-permission.js'), {
    name,
    prefix,
    getUserAuthenticate: authUser
  });
}

async function registerTenantAdminPermissionController(fastify, name, prefix, services) {
  fastify.decorate(name, { services, translator: translatorFor(fastify, name) });
  await fastify.register(require('../../libs/controllers/tenant-admin-permission.js'), {
    name,
    prefix,
    getUserAuthenticate: authNoop,
    getAdminUserAuthenticate: authNoop
  });
}

async function registerTenantSharedGroupController(fastify, name, prefix, services) {
  fastify.decorate(name, {
    services,
    authenticate: {
      user: authUser(),
      tenantUser: async request => {
        request.tenantUserInfo = { tenantId: 'tid-1', id: 'tu-1' };
      }
    }
  });
  await fastify.register(require('../../libs/controllers/tenant-shared-group.js'), {
    name,
    prefix,
    getUserAuthenticate: authUser
  });
}

async function registerTenantAdminSharedGroupController(fastify, name, prefix, services) {
  fastify.decorate(name, { services });
  await fastify.register(require('../../libs/controllers/tenant-admin-shared-group.js'), {
    name,
    prefix,
    getUserAuthenticate: authNoop,
    getAdminUserAuthenticate: authNoop
  });
}

module.exports = {
  Fastify,
  createControllerServices,
  registerTenantUserController,
  registerTenantAdminController,
  registerTenantPermissionController,
  registerTenantAdminPermissionController,
  registerTenantSharedGroupController,
  registerTenantAdminSharedGroupController
};
