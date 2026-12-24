# fastify-tenant

### 描述

用于实现一个租户系统

### 安装

```shell
npm i --save @kne/fastify-tenant
```

### 概述

#### 项目概述

`@kne/fastify-tenant` 是基于 Fastify 框架的多租户系统插件，提供完整的租户管理能力，包括租户创建与配置、用户管理、组织架构、角色权限、共享组与数据范围、公司信息、租户设置等。

#### 主要特性

##### 租户管理

- 租户 CRUD、状态管理（open / closed）
- 基本配置：名称、主题色、Logo、账号数量限制、多语言、服务时间
- 管理员侧完整管理接口

##### 用户管理

- 用户通过邀请链接 / 邀请码加入租户
- 可用租户列表查询、默认租户切换
- 租户用户 CRUD、状态管理（启用 / 禁用）
- 用户邀请与消息发送

##### 组织架构

- 树形组织结构管理（创建、编辑、删除）
- 组织负责人（leaderUserId）设置
- 批量导入组织与用户（JSON 行数据，前端解析 Excel 后提交）

##### 角色权限

- 角色 CRUD、状态管理（open / closed）
- 系统角色（system）与自定义角色（custom），系统角色不可修改 / 删除
- 角色权限配置与查询

##### 共享组与数据范围

- 共享组 CRUD、状态管理
- 共享组包含数据来源（dataSourceTenantUserIds）和成员（memberTenantUserIds）
- 共享模块（sharedModules）配置模块编码与访问权限（read / write）
- 数据范围（dataScope）支持 self / owner / org / orgSubtree 四种模式
- 按权限码自动解析可见租户用户 ID（含共享组扩展）

##### 公司信息

- 公司基本信息（名称、全称、行业、规模、地址等）
- 公司介绍（Banner、团队介绍、发展历程、联系方式）

##### 租户设置

- 环境变量管理（支持密钥类型，密钥值以 `******` 展示）
- 自定义组件管理（增删改查、复制）
- 租户权限配置
- MFA 设置：按租户开启短信多因素认证并设置有效期 `maxAge`，由 @kne/fastify-oidc 在登录交互中读取

##### 消息设置

- SMTP 设置：租户自定义 SMTP（密码只写不读，可测试连接 / 发送测试邮件），本租户邮件通过租户 SMTP 发送
- 消息模版：复制全局模版后编辑、启用 / 停用、恢复默认、预览；可定制范围为 @kne/fastify-message 的模版白名单 ∩ 平台开放开关
- 权限分 SMTP 设置 / 消息模版两个子模块；租户端按权限管理，平台管理端可代租户配置（不受开放开关限制）

##### 外部权限与托管租户

- `setPermissionSource` 按 key 注册外部权限树（如子应用权限），可设为新租户默认不开通
- `onChange` 订阅租户、成员、角色、组织、租户权限变化，供宿主向子应用推送同步
- 托管租户：由宿主同步的租户在本地只读，通过 `services.managed.applySnapshot` 一次性写入基本信息、租户权限、角色、组织架构与成员；与本地租户重名时自动追加 `（宿主）` 后缀

#### 使用场景

| 场景 | 说明 |
|------|------|
| SaaS 多租户平台 | 为每个客户创建独立租户，实现数据隔离与权限管控 |
| 企业内部系统 | 按部门 / 项目组划分租户，配合组织架构与角色权限管理 |
| 协同办公平台 | 利用共享组跨组织共享数据，结合数据范围控制可见性 |
| 管理后台 | 管理员通过 `/admin` 接口统一管理所有租户 |


### 示例

### API

#### 插件注册

| 属性名 | 类型 | 默认值 | 说明 |
|--------|------|--------|------|
| dbTableNamePrefix | string | `t_` | 数据库表名前缀 |
| name | string | `tenant` | 插件命名空间名称 |
| prefix | string | `/api/tenant` | API 路由前缀 |
| clientTokenHeader | string | `x-client-user-token` | 客户端用户令牌请求头 |
| tenantUserContextName | string | `tenantUserInfo` | 租户用户上下文名称 |
| getUserModel | function | 使用 fastify-account 的 user 模型 | 获取用户模型函数 |
| getUserAuthenticate | function | 使用 fastify-account 的用户认证 | 获取用户认证函数 |
| getAdminUserAuthenticate | function | 使用 fastify-account 的管理员认证 | 获取管理员认证函数 |
| permissionsProfile | string | `./libs/permissions.js` | 权限配置文件路径（支持 .js / .yml / .json） |
| intlNamespace | string | `intl` | @kne/fastify-intl 的命名空间；未注册时错误文案固定返回内置中文 |
| excludeMessageCodes | array\<string\> | `[]` | 消息设置中不允许租户自定义的模版编码（如账号验证码等拿不到租户上下文的邮件）；在 fastify-message 白名单之外再排除 |
| onPermissionChange | function | `null` | 成员角色、成员状态、成员移除、角色权限 / 状态、租户状态 / 权限变化后回调，参数 `{ tenantId, userIds, tenantUserIds, reason }`（`userIds` 为账号用户 id，`tenantUserIds` 为租户用户 id，成员没有平台账号时只有后者）；回调异常只记录日志。接入 fastify-oidc 时设为 `payload => fastify.oidc.onPermissionChange(payload)` |

> **当前租户来源**：`authenticate.tenantUser` 与 `services.user.getTenantUserInfo` 优先使用 `authenticatePayload.tenantId`（如 OIDC access_token 中的租户），没有时才回退到用户的默认租户（`userDefault`）。

#### 国际化

插件抛出的错误文案（含 `BusinessError` 的 `message`）通过 [@kne/fastify-intl](https://www.npmjs.com/package/@kne/fastify-intl) 按请求语言返回，内置 `zh-CN` / `en-US` 语言包。

- 语言来源由 @kne/fastify-intl 决定：query `lang` / `language` → cookie / 请求头 `x-user-locale`、`x-client-language` → `accept-language` → `defaultLocale`
- 查找顺序：请求语言 → fastify-intl 的 `defaultLocale` → 内置中文
- 翻译在 `onError` 钩子中完成；批量导入「第 N 条：…」这类包装错误，内层原因一并翻译
- 语言包可通过 `fastify.tenant.locale` 读取，`fastify.tenant.translator.t(request, messageId, values)` 可按请求语言获取文案
- 权限列表、角色权限列表、租户用户权限列表接口返回的权限树名称按请求语言翻译：以完整 code（如 `setting:org:view`）查找 `permission.setting:org:view`，查不到时保留原名，因此 `permissionsProfile` 中业务自定义的权限名称原样返回
- `fastify.tenant.translator.withTranslatedPermissions(request, result)` 可翻译任意带 `permissions` 权限树的结果
- 创建租户时写入的默认角色名属于数据，不翻译

```js
fastify.register(require('@kne/fastify-intl'), { defaultLocale: 'zh-CN' });
fastify.register(require('@kne/fastify-account'));
fastify.register(require('@kne/fastify-tenant'));
```

#### 数据模型

##### tenant（租户）

| 字段 | 类型 | 说明 |
|------|------|------|
| name | STRING | 租户名称（唯一） |
| status | ENUM | 状态：open / closed |
| themeColor | STRING | 主题色 |
| logo | STRING | Logo |
| accountCount | INTEGER | 最大账号数量，默认 10 |
| description | TEXT | 描述 |
| supportLanguage | JSON | 支持语言，默认 ['zh-CN', 'en-US'] |
| defaultLanguage | STRING | 默认语言，默认 zh-CN |
| serviceStartTime | DATE | 服务开始时间 |
| serviceEndTime | DATE | 服务结束时间 |
| options | JSONB | 扩展字段 |

##### user（租户用户）

| 字段 | 类型 | 说明 |
|------|------|------|
| avatar | STRING | 头像 |
| name | STRING | 姓名 |
| gender | ENUM | 性别：F / M |
| email | STRING | 邮箱（租户内唯一） |
| phone | STRING | 手机号 |
| description | TEXT | 描述 |
| status | ENUM | 状态：open / closed |
| tenantOrgId | STRING | 主组织 ID（兼容，推荐使用 tenantOrgIds） |
| tenantOrgIds | JSON | 所属组织 ID 列表 |
| roles | JSON | 角色 ID 列表 |
| options | JSONB | 扩展字段 |

##### role（角色）

| 字段 | 类型 | 说明 |
|------|------|------|
| name | STRING | 名称 |
| code | STRING | 编码（租户内唯一） |
| type | ENUM | 类型：system / custom |
| permissions | JSON | 权限编码列表 |
| description | TEXT | 描述 |
| status | ENUM | 状态：open / closed |
| options | JSONB | 扩展字段 |

##### org（组织）

| 字段 | 类型 | 说明 |
|------|------|------|
| name | STRING | 名称 |
| description | TEXT | 描述 |
| index | INTEGER | 排序 |
| parentId | STRING | 父级 ID |
| leaderUserId | STRING | 部门负责人（租户用户 ID） |
| options | JSONB | 扩展字段 |

##### company（公司信息）

| 字段 | 类型 | 说明 |
|------|------|------|
| name | STRING | 名称 |
| fullName | STRING | 全称 |
| logo | STRING | Logo |
| industry | STRING | 行业 |
| scale | STRING | 规模 |
| address | STRING | 地址 |
| phone | STRING | 电话 |
| email | STRING | 邮箱 |
| foundedDate | DATEONLY | 成立日期 |
| companyTags | JSON | 公司标签 |
| website | STRING | 主页 |
| description | TEXT | 描述 |
| banners | JSON | Banner 图片列表 |
| teamDescription | JSON | 团队介绍 |
| developmentHistory | JSON | 发展历程 |
| contact | JSON | 联系方式 |
| options | JSONB | 扩展字段 |

##### setting（租户设置）

| 字段 | 类型 | 说明 |
|------|------|------|
| args | JSON | 环境变量 |
| secrets | JSON | 密钥（不通过 API 返回） |
| customComponents | JSON | 自定义组件 |
| permissions | JSON | 租户权限 |
| options | JSON | 配置项 |

##### smtp_config（租户 SMTP 配置）

| 字段 | 类型 | 说明 |
|------|------|------|
| enabled | BOOLEAN | 是否启用，默认 true；关闭后使用系统邮箱发送 |
| host | STRING | SMTP 服务器地址 |
| port | INTEGER | 端口，默认 465 |
| secure | BOOLEAN | 是否使用 SSL/TLS，默认 true |
| user | STRING | SMTP 账号 |
| pass | STRING | 密码 / 授权码（不通过 API 返回） |
| fromName | STRING | 发件人名称 |
| fromAddress | STRING | 发件人地址，为空时使用 SMTP 账号 |
| options | JSONB | 扩展字段 |

##### shared_group（共享组）

| 字段 | 类型 | 说明 |
|------|------|------|
| name | STRING | 共享组名称 |
| description | TEXT | 说明 |
| sharedModules | JSON | 共享模块列表 `[{ moduleCode, access }]`，access 为 read / write |
| createdTenantUserId | STRING | 创建人（租户用户 ID） |
| status | ENUM | 状态：open / closed |
| options | JSONB | 扩展字段 |

##### shared_group_data_source（共享组数据来源）

| 字段 | 类型 | 说明 |
|------|------|------|
| sharedGroupId | STRING | 共享组 ID |
| tenantUserId | STRING | 数据来源租户用户 ID |

##### shared_group_member（共享组成员）

| 字段 | 类型 | 说明 |
|------|------|------|
| sharedGroupId | STRING | 共享组 ID |
| tenantUserId | STRING | 共享组成员租户用户 ID |

#### 权限模块

默认权限配置包含以下模块：

| 子模块 | 权限 | dataScope |
|--------|------|-----------|
| 公司信息 (company-setting) | view, edit | - |
| 组织架构 (org) | create, view, edit, remove | - |
| 角色管理 (role) | create, view, edit, remove | - |
| 共享组 (shared-group) | create, view, edit, remove | open: true, list: [read, write], type: org |
| 用户管理 (user-manager) | create, view, edit, remove, invite | - |
| 消息设置 (mail-setting) | - | SMTP 设置 (smtp)：view, edit；消息模版 (template)：view, edit |
| MFA 设置 (mfa-setting) | view, edit | - |

#### 程序化 API

插件注册后通过 `fastify[options.name]` 访问命名空间，提供以下子模块：

| 子模块 | 说明 |
|--------|------|
| `services.tenant` | 租户管理服务 |
| `services.user` | 用户管理服务 |
| `services.org` | 组织架构服务 |
| `services.role` | 角色管理服务 |
| `services.permission` | 权限管理服务 |
| `services.company` | 公司信息服务 |
| `services.setting` | 租户设置服务 |
| `services.sharedGroup` | 共享组服务 |
| `services.mail` | 租户 SMTP 与邮件模版服务（依赖 @kne/fastify-message） |
| `services.dataScope` | 数据范围服务 |
| `services.managed` | 托管租户服务（见下方「托管租户」） |
| `authenticate.tenantUser` | 租户用户认证中间件 |
| `utils.mergePermissions` | 合并权限配置 |
| `utils.flattenPermissions` | 展平权限配置 |
| `appendPermissions(outside)` | 运行时追加权限配置（累加合并进基础权限） |
| `setPermissionSource(key, tree, { defaultDisabled })` | 设置一个外部权限来源，同一 `key` 再次设置为替换；`defaultDisabled: true` 时新建租户默认不开通该来源下的权限 |
| `removePermissionSource(key)` | 移除外部权限来源 |
| `getDefaultDisabledPermissionCodes()` | 所有 `defaultDisabled` 来源下的权限 code（`Set`） |
| `onChange(listener)` | 订阅租户数据变化，返回取消订阅函数；`listener({ tenantId, type })` |

##### onChange 事件

监听器异步执行，异常只记录日志，不影响业务操作。

| type | 触发 |
|------|------|
| `tenant` | 租户编辑、语言设置、状态变化、删除 |
| `tenant-permission` | 租户权限保存 |
| `role` | 角色创建、编辑、状态变化、删除、权限保存 |
| `member` | 租户用户创建、编辑、状态变化、删除、加入租户 |
| `org` | 组织创建、编辑、删除、批量导入、第三方组织同步完成 |
| `snapshot` | 托管租户 `applySnapshot` 完成 |

##### 第三方登录身份核实

| 方法 | 参数 | 返回值 | 说明 |
|------|------|--------|------|
| `services.user.resolveThirdLoginIdentity` | 同 `getThirdLoginResult` | `{ user, thirdLoginResult }` | 核实第三方身份并匹配租户用户，不签发 token，由调用方建立会话；`thirdLoginResult` 为宿主 `thirdLogin.getThirdLoginResult` 的返回值 |
| `services.user.getThirdLoginResult` | `{ tenantId, platform, targetId, redirect, ... }` | `{ token, platform, redirectUrl, name, avatar, email, phone }` | 核实身份后签发 7 天有效的 token；`redirectUrl` 默认 `/tenant` |

##### 托管租户

由宿主系统（如 `@kne/fastify-oidc` 主系统）同步过来的租户称为托管租户，标记记录在 `tenant.options.managedBy = { issuer, hostTenantId, syncedAt, files }`（`files` 为宿主文件 id 到本地文件 id 的映射，由同步方传入），`getUserInfo` 与管理端租户详情 / 列表返回的 tenant 中都带有该字段。

托管租户的基本信息与状态、公司信息、租户权限、角色及角色权限、组织架构、成员（含所属组织与部门负责人）只能通过 `services.managed.applySnapshot` 写入，以下操作返回 403（`tenantManaged`）：

| 模块 | 被拒绝的操作 |
|------|--------------|
| 租户 | `tenant.save` / `saveLanguages` / `setStatus` / `remove` |
| 公司信息 | `company.save` |
| 租户权限 | `permission.save` |
| 角色 | `role.create` / `save` / `remove` / `setStatus` / `savePermission` |
| 成员 | `user.create` / `save` / `remove` / `setStatus` / `inviteToken` / `associate` / `join` |
| 组织 | `org.create` / `save` / `remove` / `importFromRows` / `syncOrg` |
| 第三方组织同步 | `orgSync.saveConfig` / `cancelConfig` / `triggerSync` |
| 第三方登录 | `thirdLogin.saveConfig` / `cancelConfig` / `saveBindSetting`、`user.thirdLoginBindToken` / `thirdLoginUnbind` |

环境变量、自定义组件等不在托管范围内，仍可本地维护。本地自建租户没有 `managedBy`，不受影响。

| 方法 | 参数 | 返回值 | 说明 |
|------|------|--------|------|
| `isManagedTenant(tenant)` | 租户实例或对象 | `boolean` | 是否托管租户 |
| `assertNotManaged(tenantOrId)` | 租户实例或 id | - | 托管租户抛 `tenantManaged` |
| `findByHostTenantId` | `{ issuer, hostTenantId }` | 租户实例 / `null` | 按宿主租户 id 查找本地托管租户 |
| `applySnapshot` | `{ issuer, snapshot }` | 租户实例 / `null` | 在一个事务内按快照 upsert 托管租户；宿主未开通且本地不存在时返回 `null`。只对访问数据（租户状态 / 权限、角色状态 / 权限、成员状态 / 角色 / 组织）实际变化的成员触发 `onPermissionChange`（`reason: 'managed-snapshot'`）：租户状态或权限变化通知全部成员，新建租户与新加入成员不通知，快照不变时不通知 |

`snapshot` 结构（id 均为宿主侧 id，权限 code 为本地 code）：

| 字段 | 说明 |
|------|------|
| `tenant` | `{ id, name, status, logo, themeColor, description, accountCount, supportLanguage, defaultLanguage, serviceStartTime, serviceEndTime, companyName, company }`；`company` 为公司信息（`name`、`fullName`、`logo`、`banners`、`teamDescription` 等），有则整体覆盖本地公司信息，没有时只在首次创建用 `companyName` 建公司信息 |
| `files` | 可选，`{ 宿主文件 id: 本地文件 id }`，记入 `managedBy.files`；不传时保留上次的映射 |
| `enabled` | 宿主是否为该租户开通了本应用；`false` 时本地租户置为 `closed`，其余数据不变 |
| `permissions` | 租户权限 code 数组 |
| `roles` | `[{ code, name, description, type, status, permissions }]`，按 `code` 对应本地角色，快照中没有的自定义角色置为 `closed` |
| `orgs` | `[{ id, parentId, name, description, index, status, leaderTenantUserId }]`，按 `syncSource = oidc:{issuer}` + `sourceId` 对应本地组织，先父后子写入，快照中没有的组织置为 `closed` |
| `members` | `[{ id, userId, name, email, phone, avatar, status, roleCodes, tenantOrgIds }]`，`userId` 为本地账号用户 id；所属组织整体替换（支持多组织），角色按 code 映射；快照中没有的成员置为 `closed`；成员没有默认租户时设为该租户 |

同步规则：

- 租户名与本地其它租户重名（租户名唯一）时，依次追加后缀 `（宿主）`、`（宿主2）`、`（宿主3）`…，直到不冲突
- 每个成员单独使用 SAVEPOINT，单个成员写入失败只记录日志，不影响整体同步
- 部门负责人在成员写入后回填，宿主的 `leaderTenantUserId` 映射为本地租户用户 id

##### dataScope 服务方法

| 方法 | 参数 | 返回值 | 说明 |
|------|------|--------|------|
| `resolveOrgRuleTenantUserIds` | `{ tenantId, currentTenantUserId, scope?, type?, transaction? }` | `string[]` | 按组织范围解析可见租户用户 ID |
| `resolveOwnerScopeTenantUserIds` | `{ tenantId, currentTenantUserId, transaction? }` | `string[]` | 本人 + 作为负责人所辖部门内用户 |
| `resolveSharedGroupDataSourceUserIds` | `{ tenantId, currentTenantUserId, moduleCode, transaction? }` | `string[]` | 共享组数据来源用户 ID |
| `resolveVisibleTenantUserIds` | `{ tenantId, currentTenantUserId, scope?, type?, moduleCode?, transaction? }` | `string[]` | 合并组织规则与共享组数据来源 |
| `resolveDataPermission` | `{ tenantId, currentTenantUserId, roleDetails?, type?, moduleCode?, transaction? }` | `{ allVisible, tenantUserIds, type, moduleCode }` | 数据权限入口；租户管理员 `allVisible=true` 且 `tenantUserIds=[]` |
| `resolveDataPermissionByCode` | `{ tenantId, currentTenantUserId, roleDetails?, permissionCode, permissions?, transaction? }` | `{ allVisible, tenantUserIds, moduleCode, type, dataScopeOpen }` | 按权限码；管理员同上 |
| `buildRowScopeWhere` | `{ tenantId, currentTenantUserId, roleDetails?, scope?, type?, fieldKey?, moduleCode?, transaction? }` | `{ allVisible, tenantUserIds, where }` | 生成 Sequelize where；管理员 `where={}` |
| `resolveTenantUserIdsByPermissionCode` | `{ tenantId, currentTenantUserId, permissionCode, permissions?, transaction? }` | `{ tenantUserIds, moduleCode, type, dataScopeOpen }` | 按权限码解析可见用户（不含管理员短路） |

dataScope type 取值：`self`（仅本人）、`owner`（本人 + 负责部门）、`org`（同组织）、`orgSubtree`（组织子树）。

`allVisible`：`true` 表示全部可见、不过滤数据（忽略空的 `tenantUserIds`）；接口与 `buildRowScopeWhere` 默认 / 普通用户为 `false`。

---

#### 租户用户 API

以下接口需用户认证，租户侧接口自动从上下文获取 `tenantId`。

解析租户邀请数据、加入租户、用户可用租户列表、切换用户默认租户只支持平台账号；以租户用户身份登录（没有平台账号 id）时返回 403。

##### 解析租户邀请数据

POST `/api/tenant/parse-join-token`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| token | body | string | 是 | 邀请令牌 |

##### 加入租户

POST `/api/tenant/join`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| token | body | string | 是 | 邀请令牌 |

##### 用户可用租户列表

GET `/api/tenant/available-list`

无参数

##### 切换用户默认租户

POST `/api/tenant/switch-default-tenant`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| tenantId | body | string | 是 | 租户 ID |

##### 获取登录租户用户信息

GET `/api/tenant/getUserInfo`

无参数。返回 `{ userInfo, tenantUserInfo, company, tenant }`。

##### 获取当前租户系统语言设置

GET `/api/tenant/languages`

无参数。返回 `{ supportLanguage: string[], defaultLanguage: string }`（取自当前登录租户）。

##### 获取当前用户数据权限（可见租户用户）

GET `/api/tenant/data-permission`

按组织范围规则解析当前登录租户用户可见的租户用户 ID 列表。传入非空 `moduleCode` 时额外合并该模块下共享组数据来源；不传或空则忽略共享组。

租户管理员（系统角色 `type=system` 且 `code=admin`）返回 `allVisible: true` 且 `tenantUserIds: []`（未计算，不是无人可见）；调用方应跳过数据范围过滤。普通用户默认 `allVisible: false`。

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| type | query | string | 否 | 数据范围：`self` / `owner` / `org` / `orgSubtree`，默认 `owner` |
| moduleCode | query | string | 否 | 非空时合并共享组；不传或空则忽略共享组 |

返回 `{ allVisible: boolean, tenantUserIds: string[], type: string, moduleCode: string | null }`。

##### 按权限码获取当前用户数据权限（可见租户用户）

GET `/api/tenant/data-permission-by-code`

根据功能权限码从权限树定位所属模块的 `dataScope`：已开启时按配置的 `type` 解析组织范围并合并该模块共享组数据来源；未开启时回退为仅本人（`self`）。租户管理员同样返回 `allVisible: true`（默认普通用户为 `false`）。

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| permissionCode | query | string | 是 | 功能权限码，如 `setting:permission:shared-group:view` |

返回 `{ allVisible: boolean, tenantUserIds: string[], moduleCode: string | null, type: string, dataScopeOpen: boolean }`。

##### 获取公司信息

GET `/api/tenant/company-detail`

无参数

##### 保存公司信息

POST `/api/tenant/company-save`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| name | body | string | 否 | 公司名称 |
| fullName | body | string | 否 | 公司全称 |
| logo | body | string | 否 | Logo |
| industry | body | string | 否 | 行业 |
| scale | body | string | 否 | 规模 |
| address | body | string | 否 | 地址 |
| phone | body | string | 否 | 电话 |
| email | body | string | 否 | 邮箱 |
| foundedDate | body | string | 否 | 成立日期 |
| companyTags | body | array\<object\> | 否 | 公司标签 |
| website | body | string | 否 | 主页 |
| description | body | string | 否 | 描述 |
| banners | body | array\<object\> | 否 | Banner 图片列表 |
| teamDescription | body | object | 否 | 团队介绍 |
| developmentHistory | body | object | 否 | 发展历程 |
| contact | body | object | 否 | 联系方式 |
| options | body | object | 否 | 扩展字段 |

---

#### 组织架构 API（租户侧）

##### 创建组织节点

POST `/api/tenant/org-create`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| name | body | string | 是 | 名称 |
| parentId | body | string | 否 | 父级 ID |
| description | body | string | 否 | 描述 |
| leaderUserId | body | string \| null | 否 | 部门负责人（租户用户 ID） |

##### 获取租户组织

GET `/api/tenant/org-list`

无参数

##### 删除组织节点

POST `/api/tenant/org-remove`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| id | body | string | 是 | 组织节点 ID |

##### 编辑组织节点

POST `/api/tenant/org-save`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| id | body | string | 是 | 组织节点 ID |
| name | body | string | 否 | 名称 |
| description | body | string | 否 | 描述 |
| leaderUserId | body | string \| null | 否 | 部门负责人（传 null 清空） |

##### 批量导入组织与用户

POST `/api/tenant/org-batch-import`

需登录租户用户上下文，无需传 tenantId。

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| parentOrgId | body | string | 否 | 锚点组织节点 ID |
| rows | body | array | 是 | 行对象列表，至少 1 条 |

`rows[]` 每项字段：

| 字段 | 类型 | 必填 | 说明 |
|------|------|------|------|
| rowType | string | 是 | 枚举：org / user |
| orgName | string \| null | 否 | 组织名称 |
| parentOrgName | string \| null | 否 | 上级组织名称 |
| userName | string \| null | 否 | 负责人姓名 |
| email | string \| null | 否 | 邮箱 |
| phone | string \| null | 否 | 手机 |
| description | string \| null | 否 | 描述 |
| isLeader | boolean \| null | 否 | 是否为部门负责人 |

返回值：

| 字段 | 类型 | 说明 |
|------|------|------|
| createdOrgs | number | 新建组织数 |
| createdUsers | number | 新建租户用户数 |
| rowCount | number | 有效导入行数 |

---

#### 租户用户管理 API（租户侧）

##### 创建租户用户

POST `/api/tenant/user-create`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| name | body | string | 是 | 姓名 |
| tenantOrgId | body | string | 否 | 组织 ID（兼容） |
| tenantOrgIds | body | array\<string\> | 否 | 所属组织 ID 列表 |
| avatar | body | string | 否 | 头像 |
| email | body | string | 否 | 邮箱 |
| phone | body | string | 否 | 手机号 |
| description | body | string | 否 | 描述 |

##### 获取租户用户详情

GET `/api/tenant/user-detail`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| id | query | string | 是 | 用户 ID |

##### 编辑租户用户

POST `/api/tenant/user-save`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| id | body | string | 是 | 用户 ID |
| name | body | string | 是 | 姓名 |
| tenantOrgId | body | string | 否 | 组织 ID（兼容） |
| tenantOrgIds | body | array\<string\> | 否 | 所属组织 ID 列表 |
| avatar | body | string | 否 | 头像 |
| email | body | string | 否 | 邮箱 |
| phone | body | string | 否 | 手机号 |
| description | body | string | 否 | 描述 |

##### 删除租户用户

POST `/api/tenant/user-remove`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| id | body | string | 是 | 用户 ID |

##### 租户用户列表

GET `/api/tenant/user-list`

| 参数 | 位置 | 类型 | 必填 | 默认值 | 说明 |
|------|------|------|------|--------|------|
| filter | query | object | 否 | - | 过滤条件 |
| filter.keyword | query | string | 否 | - | 姓名 / 邮箱 / 手机 / 描述模糊搜索 |
| filter.email | query | string | 否 | - | 邮箱模糊搜索 |
| filter.phone | query | string | 否 | - | 手机号模糊搜索（兼容 `138…` / `+86 138…` / `+86138…`） |
| filter.status | query | string | 否 | - | 状态：open / closed |
| filter.inviteStatus | query | string | 否 | - | 邀请状态：pending 待加入 / joined 已加入 |
| filter.tenantOrgId | query | string | 否 | - | 组织 ID（含下级） |
| filter.roles | query | string \| string[] | 否 | - | 角色 ID |
| filter.id / filter.ids | query | string \| string[] | 否 | - | 用户 ID |
| perPage | query | number | 否 | 20 | 每页数量 |
| currentPage | query | number | 否 | 1 | 当前页码 |

##### 租户用户列表（数据权限）

GET `/api/tenant/user-list-by-data-permission`

带数据权限过滤的用户列表：租户管理员（系统角色 `admin`）可见全部；普通用户默认仅本部门及以下（`orgSubtree`）。传入非空 `moduleCode`，或传入 `permissionCode`（会校验菜单权限并解析所属模块）时，额外合并该模块共享组数据来源。

| 参数 | 位置 | 类型 | 必填 | 默认值 | 说明 |
|------|------|------|------|--------|------|
| filter | query | object | 否 | - | 过滤条件（同 user-list） |
| perPage | query | number | 否 | 20 | 每页数量 |
| currentPage | query | number | 否 | 1 | 当前页码 |
| type | query | string | 否 | orgSubtree | 数据范围：`self` / `owner` / `org` / `orgSubtree` |
| moduleCode | query | string | 否 | - | 非空时合并该模块下共享组数据来源 |
| permissionCode | query | string | 否 | - | 功能权限码：校验当前用户是否拥有该权限，并用于定位模块以合并共享组 |

##### 修改租户用户状态

POST `/api/tenant/user-set-status`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| id | body | string | 是 | 用户 ID |
| status | body | string | 是 | 状态：open / closed |

##### 获取用户邀请链接

GET `/api/tenant/user-invite-token`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| id | query | string | 是 | 用户 ID |

##### 发送邀请租户消息

POST `/api/tenant/send-invite-message`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| id | body | string | 是 | 用户 ID |

---

#### 自定义组件 API（租户侧）

##### 自定义组件详情

GET `/api/tenant/custom-component-detail`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| key | query | string | 是 | 组件标识 |

---

#### 角色管理 API（租户侧）

##### 创建租户角色

POST `/api/tenant/role/create`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| name | body | string | 是 | 名称 |
| code | body | string | 是 | 编码 |
| description | body | string | 否 | 描述，默认空 |
| status | body | string | 否 | 状态：open / closed，默认 open |
| type | body | string | 否 | 类型：system / custom，默认 custom |
| options | body | object | 否 | 扩展配置 |
| createdTenantUserId | body | string | 否 | 创建者 ID |

##### 租户角色列表

GET `/api/tenant/role/list`

| 参数 | 位置 | 类型 | 必填 | 默认值 | 说明 |
|------|------|------|------|--------|------|
| filter | query | object | 否 | {} | 过滤条件 |
| filter.keyword | query | string | 否 | - | 名称 / 编码 / 描述模糊搜索 |
| filter.type | query | string | 否 | - | 角色类型：system / custom |
| filter.status | query | string | 否 | - | 状态：open / closed |
| perPage | query | number | 否 | 20 | 每页数量 |
| currentPage | query | number | 否 | 1 | 当前页码 |

##### 删除租户角色

POST `/api/tenant/role/remove`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| id | body | string | 是 | 角色 ID |

##### 修改租户角色状态

POST `/api/tenant/role/set-status`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| id | body | string | 是 | 角色 ID |
| status | body | string | 是 | 状态：open / closed |

##### 编辑租户角色

POST `/api/tenant/role/save`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| id | body | string | 是 | 角色 ID |
| name | body | string | 否 | 名称 |
| code | body | string | 否 | 编码 |
| description | body | string | 否 | 描述 |
| status | body | string | 否 | 状态 |
| type | body | string | 否 | 类型 |
| options | body | object | 否 | 扩展配置 |

##### 租户角色权限列表

GET `/api/tenant/role/permission-list`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| id | query | string | 是 | 角色 ID |

##### 保存租户角色权限

POST `/api/tenant/role/save-permission`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| id | body | string | 是 | 角色 ID |
| permissions | body | array\<string\> | 是 | 权限编码列表 |

---

#### 权限 API（租户侧）

##### 租户权限列表

GET `/api/tenant/permission/list`

无参数

---

#### 共享组 API（租户侧）

##### 共享组列表

GET `/api/tenant/shared_group/list`

| 参数 | 位置 | 类型 | 必填 | 默认值 | 说明 |
|------|------|------|------|--------|------|
| filter | query | object | 否 | {} | 过滤条件 |
| perPage | query | number | 否 | 20 | 每页数量 |
| currentPage | query | number | 否 | 1 | 当前页码 |

##### 创建共享组

POST `/api/tenant/shared_group/create`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| name | body | string | 是 | 共享组名称 |
| description | body | string | 否 | 说明 |
| sharedModules | body | array | 否 | 共享模块列表，默认 [] |
| sharedModules[].moduleCode | body | string | 是 | 模块编码 |
| sharedModules[].access | body | string | 是 | 访问权限：read / write |
| dataSourceTenantUserIds | body | array\<string\> | 否 | 数据来源租户用户 ID 列表，默认 [] |
| memberTenantUserIds | body | array\<string\> | 否 | 成员租户用户 ID 列表，默认 [] |
| status | body | string | 否 | 状态：open / closed |
| options | body | object | 否 | 扩展字段 |

##### 编辑共享组

POST `/api/tenant/shared_group/save`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| id | body | string | 是 | 共享组 ID |
| name | body | string | 否 | 共享组名称 |
| description | body | string | 否 | 说明 |
| sharedModules | body | array | 否 | 共享模块列表 |
| dataSourceTenantUserIds | body | array\<string\> | 否 | 数据来源租户用户 ID 列表 |
| memberTenantUserIds | body | array\<string\> | 否 | 成员租户用户 ID 列表 |
| status | body | string | 否 | 状态 |
| options | body | object | 否 | 扩展字段 |

##### 修改共享组状态

POST `/api/tenant/shared_group/set-status`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| id | body | string | 是 | 共享组 ID |
| status | body | string | 是 | 状态：open / closed |

##### 删除共享组

POST `/api/tenant/shared_group/remove`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| id | body | string | 是 | 共享组 ID |

---

#### 租户消息设置

租户可以配置自己的 SMTP，并自定义邮件模版；本租户的邮件（调用 `fastify.message.services.sendMessage` 时传 `tenantId`）优先使用租户模版和租户 SMTP，未配置或停用时回退到全局模版和系统邮箱。邀请加入租户邮件（`INVITETENANT`）已自动传 `tenantId`。

依赖 [@kne/fastify-message](https://www.npmjs.com/package/@kne/fastify-message)（支持 tenantId 的版本），需要把租户 SMTP 解析器接到 fastify-message：

```js
fastify.register(require('@kne/fastify-message'), {
  emailConfig: { host, port, secure, user, pass },
  getEmailConfig: ({ tenantId }) => fastify.tenant.services.mail.resolveEmailConfig({ tenantId }),
  mailSettingTemplateCodes: ['INVITETENANT'] // 可开放给租户定制的系统模版白名单（代码配置）
});
fastify.register(require('@kne/fastify-tenant'), {
  excludeMessageCodes: ['VERIFY_CODE'] // 账号相关等拿不到租户的模版，不在租户模版列表中展示
});
```

- 租户模版：把全局邮件模版复制为本租户模版后编辑，停用或恢复默认即回退到全局模版；只开放邮件类型（type 0）的模版
- 可定制范围：fastify-message ≥ 2.1 时为其 `mailSettingTemplateCodes` 白名单 ∩ 平台在消息管理中设置的「开放给租户」（`services.tenantTemplate`），白名单内默认开放；租户端只看到已开放的模版，管理端代管只受白名单限制。旧版 fastify-message 为全部全局邮件模版。两种情况都再排除 `excludeMessageCodes`
- 账号注册、登录验证码等邮件发送时没有租户上下文，不会使用租户模版与 SMTP，建议通过 `excludeMessageCodes` 隐藏
- 权限：租户端接口要求租户管理员，或拥有对应子模块权限：SMTP 接口为 `setting:mail-setting:smtp:view` / `:edit`，模版接口为 `setting:mail-setting:template:view` / `:edit`（edit 含 view）；不分子模块的 `setting:mail-setting:view` / `:edit` 同时作用于两者；无权限返回 403

##### services.mail 方法

| 方法 | 参数 | 返回值 | 说明 |
|------|------|--------|------|
| `getSmtpConfig` | `{ tenantId }` | `{ configured, enabled, host, port, secure, user, fromName, fromAddress, hasPassword }` | 不返回密码 |
| `saveSmtpConfig` | `{ tenantId, enabled?, host, port?, secure?, user, pass?, fromName?, fromAddress? }` | 同上 | `pass` 为空时保留原密码；首次保存必填 |
| `removeSmtpConfig` | `{ tenantId }` | - | 清除配置，恢复系统邮箱 |
| `testSmtpConfig` | `{ tenantId, to?, ...SMTP 字段 }` | `{ success }` | 用传入配置（未填项取已保存值）连接登录，传 `to` 时发送测试邮件；失败 400 |
| `resolveEmailConfig` | `{ tenantId }` | `{ host, port, secure, user, pass, fromName, fromAddress } \| null` | 仅返回启用中的配置（含密码），供 fastify-message `getEmailConfig` 使用，不要通过接口暴露 |
| `templateList` | `{ tenantId, includeTenantClosed? }` | `{ list: [{ code, type, name, description, systemTemplateId, customized, templateId, status, updatedAt }] }` | 可定制的全局邮件模版及本租户自定义状态；以下模版方法都接受 `includeTenantClosed`（管理端代管时为 `true`），范围外的编码报模版不存在 |
| `templateDetail` | `{ tenantId, code }` | `{ customized, template }` | 已自定义返回租户模版，否则返回当前生效的全局模版 |
| `templateCustomize` | `{ tenantId, code }` | 租户模版 | 复制全局模版为本租户模版并启用；已自定义时直接返回 |
| `templateSave` | `{ tenantId, code, name?, subject?, content?, description?, variables? }` | 租户模版 | 须先自定义；Liquid 语法错误返回 400 |
| `templateSetStatus` | `{ tenantId, code, status }` | 租户模版 | `status`：0 启用，1 停用（停用后使用全局模版） |
| `templateReset` | `{ tenantId, code }` | - | 删除租户模版，恢复全局模版 |
| `templatePreview` | `{ tenantId, code, template?, props? }` | `{ subject, html, text, props }` | 传 `template` 预览未保存内容，否则预览当前生效模版 |

##### 租户端接口

前缀 `/api/tenant/mail-setting`，需用户认证 + 租户用户上下文，`tenantId` 取自登录态。

| 方法 | 路径 | 权限 | 参数 | 对应服务 |
|------|------|------|------|----------|
| GET | `/smtp-detail` | smtp:view | - | `getSmtpConfig` |
| POST | `/smtp-save` | smtp:edit | body：`host`、`user` 必填，`enabled`、`port`、`secure`、`pass`、`fromName`、`fromAddress` | `saveSmtpConfig` |
| POST | `/smtp-remove` | smtp:edit | - | `removeSmtpConfig` |
| POST | `/smtp-test` | smtp:edit | body：SMTP 字段 + `to` | `testSmtpConfig` |
| GET | `/template-list` | template:view | - | `templateList` |
| GET | `/template-detail` | template:view | query：`code` | `templateDetail` |
| POST | `/template-customize` | template:edit | body：`code` | `templateCustomize` |
| POST | `/template-save` | template:edit | body：`code` 必填，`name`、`subject`、`content`、`description`、`variables` | `templateSave` |
| POST | `/template-set-status` | template:edit | body：`code`、`status`（0 / 1） | `templateSetStatus` |
| POST | `/template-reset` | template:edit | body：`code` | `templateReset` |
| POST | `/template-preview` | template:view | body：`code` 必填，`template`、`props` | `templatePreview` |

##### 管理端接口

前缀 `/api/tenant/admin/mail-setting`，需用户认证 + 管理员认证，路径与参数同租户端，另需显式传 `tenantId`（GET 在 query，POST 在 body）；模版范围只受白名单限制，不受「开放给租户」开关限制。

---

#### 租户 MFA 设置

租户可开启多因素认证（MFA）。配置存在 `setting.options.mfa`，本插件只负责存取允许的方式，验证本身由 [@kne/fastify-oidc](https://www.npmjs.com/package/@kne/fastify-oidc) 在登录交互中完成。`methods` 可以是 `sms`、`email`、`totp`、`webauthn`，默认仍是 `['sms']`。验证器密钥和本机凭证按账号存在 OIDC，不按租户各存一份。

| 字段 | 类型 | 默认值 | 说明 |
|------|------|--------|------|
| enabled | boolean | `false` | 是否开启 MFA |
| methods | string[] | `['sms']` | 允许的验证方式：`sms`、`email`、`totp`、`webauthn`。默认只有短信，已有租户不会自动多出方式 |
| maxAge | integer | `86400` | MFA 有效期（秒）：距上次验证超过该时长需重新验证，与是否退出登录无关。`0` 按默认 `86400` |

- 权限：租户端接口要求租户管理员，或拥有 `setting:mfa-setting:view` / `:edit`（edit 含 view）；无权限返回 403

##### services.setting MFA 方法

| 方法 | 参数 | 返回值 | 说明 |
|------|------|--------|------|
| `getMfa` | `{ tenantId }` | `{ enabled, methods, maxAge }` | 未保存过时返回默认值 |
| `saveMfa` | `{ tenantId, mfa }` | `{ enabled, methods, maxAge }` | 只合并 `mfa` 中的上述字段，不影响 `options` 里的其他配置 |

##### 租户端接口

前缀 `/api/tenant/mfa-setting`，需用户认证 + 租户用户上下文，`tenantId` 取自登录态。

| 方法 | 路径 | 权限 | 参数 | 对应服务 |
|------|------|------|------|----------|
| GET | `/detail` | view | - | `getMfa` |
| POST | `/save` | edit | body：`enabled`、`methods`、`maxAge`（均可选） | `saveMfa` |

##### 管理端接口

前缀 `/api/tenant/admin/mfa-setting`，需用户认证 + 管理员认证，路径与参数同租户端，另需显式传 `tenantId`（GET 在 query，POST 在 body）。

---

#### 管理员 - 租户管理 API

以下接口需用户认证 + 管理员认证，body 中须显式传 `tenantId`。

##### 租户列表

GET `/api/tenant/admin/list`

| 参数 | 位置 | 类型 | 必填 | 默认值 | 说明 |
|------|------|------|------|--------|------|
| filter | query | object | 否 | - | 过滤条件 |
| perPage | query | number | 否 | 20 | 每页数量 |
| currentPage | query | number | 否 | 1 | 当前页码 |

##### 租户详情

GET `/api/tenant/admin/detail`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| id | query | string | 是 | 租户 ID |

##### 添加租户

POST `/api/tenant/admin/create`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| name | body | string | 是 | 租户名称 |
| themeColor | body | string | 是 | 主题色 |
| logo | body | string | 是 | Logo |
| serviceStartTime | body | string | 是 | 服务开始时间 |
| serviceEndTime | body | string | 是 | 服务结束时间 |
| status | body | string | 否 | 状态：open / closed |
| accountCount | body | number | 否 | 最大账号数量 |
| description | body | string | 否 | 描述 |
| supportLanguage | body | array\<string\> | 否 | 支持语言 |
| defaultLanguage | body | string | 否 | 默认语言 |

##### 保存租户

POST `/api/tenant/admin/save`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| id | body | string | 是 | 租户 ID |
| name | body | string | 否 | 租户名称 |
| themeColor | body | string | 否 | 主题色 |
| logo | body | string | 否 | Logo |
| status | body | string | 否 | 状态 |
| accountCount | body | number | 否 | 最大账号数量 |
| description | body | string | 否 | 描述 |
| supportLanguage | body | array\<string\> | 否 | 支持语言 |
| defaultLanguage | body | string | 否 | 默认语言 |
| serviceStartTime | body | string | 否 | 服务开始时间 |
| serviceEndTime | body | string | 否 | 服务结束时间 |

##### 保存租户系统语言设置

POST `/api/tenant/admin/save-languages`

仅管理员可写。更新租户 `supportLanguage` / `defaultLanguage`。

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| tenantId | body | string | 是 | 租户 ID |
| supportLanguage | body | array\<string\> | 是 | 支持语言列表，至少 1 项 |
| defaultLanguage | body | string | 是 | 默认语言，必须在 supportLanguage 内 |

返回 `{ supportLanguage, defaultLanguage }`。

##### 设置租户状态

POST `/api/tenant/admin/set-status`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| id | body | string | 是 | 租户 ID |
| status | body | string | 是 | 状态 |

##### 删除租户

POST `/api/tenant/admin/remove`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| id | body | string | 是 | 租户 ID |

---

#### 管理员 - 环境变量管理 API

##### 设置租户环境变量

POST `/api/tenant/admin/append-args`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| tenantId | body | string | 是 | 租户 ID |
| args | body | array | 是 | 环境变量列表，至少 1 条 |

`args[]` 每项字段：

| 字段 | 类型 | 必填 | 说明 |
|------|------|------|------|
| key | string | 是 | 变量名 |
| value | string | 是 | 变量值 |
| secret | boolean | 否 | 是否为密钥，默认 false |

##### 删除环境变量

POST `/api/tenant/admin/remove-arg`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| tenantId | body | string | 是 | 租户 ID |
| key | body | string | 是 | 变量名 |

---

#### 管理员 - 自定义组件管理 API

##### 设置租户自定义组件

POST `/api/tenant/admin/append-custom-component`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| tenantId | body | string | 是 | 租户 ID |
| customComponent | body | object | 是 | 自定义组件 |

`customComponent` 结构：

| 字段 | 类型 | 必填 | 说明 |
|------|------|------|------|
| key | string | 是 | 组件标识 |
| name | string | 是 | 组件名称 |
| type | string | 是 | 组件类型 |
| content | string | 是 | 组件内容 |
| description | string | 否 | 组件描述 |

##### 自定义组件详情

GET `/api/tenant/admin/custom-component-detail`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| tenantId | query | string | 是 | 租户 ID |
| key | query | string | 是 | 组件标识 |

##### 删除自定义组件

POST `/api/tenant/admin/remove-custom-component`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| tenantId | body | string | 是 | 租户 ID |
| key | body | string | 是 | 组件标识 |

##### 保存自定义组件

POST `/api/tenant/admin/save-custom-component`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| tenantId | body | string | 是 | 租户 ID |
| customComponent | body | object | 是 | 自定义组件（结构同上） |

##### 复制自定义组件

POST `/api/tenant/admin/copy-custom-component`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| tenantId | body | string | 是 | 租户 ID |
| key | body | string | 是 | 组件标识 |

---

#### 管理员 - 公司信息 API

##### 查询公司信息

GET `/api/tenant/admin/company-detail`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| tenantId | query | string | 是 | 租户 ID |

##### 保存公司信息

POST `/api/tenant/admin/company-save`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| tenantId | body | string | 是 | 租户 ID |
| name | body | string | 否 | 公司名称 |
| fullName | body | string | 否 | 公司全称 |
| logo | body | string | 否 | Logo |
| industry | body | string | 否 | 行业 |
| scale | body | string | 否 | 规模 |
| address | body | string | 否 | 地址 |
| phone | body | string | 否 | 电话 |
| email | body | string | 否 | 邮箱 |
| foundedDate | body | string | 否 | 成立日期 |
| companyTags | body | array\<object\> | 否 | 公司标签 |
| website | body | string | 否 | 主页 |
| description | body | string | 否 | 描述 |
| banners | body | array\<object\> | 否 | Banner 图片列表 |
| teamDescription | body | object | 否 | 团队介绍 |
| developmentHistory | body | object | 否 | 发展历程 |
| contact | body | object | 否 | 联系方式 |
| options | body | object | 否 | 扩展字段 |

---

#### 管理员 - 组织架构 API

##### 创建组织节点

POST `/api/tenant/admin/org-create`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| tenantId | body | string | 是 | 租户 ID |
| name | body | string | 是 | 名称 |
| parentId | body | string | 否 | 父级 ID |
| description | body | string | 否 | 描述 |
| leaderUserId | body | string \| null | 否 | 部门负责人（租户用户 ID） |

##### 获取租户组织

GET `/api/tenant/admin/org-list`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| tenantId | query | string | 是 | 租户 ID |

##### 删除组织节点

POST `/api/tenant/admin/org-remove`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| tenantId | body | string | 是 | 租户 ID |
| id | body | string | 是 | 组织节点 ID |

##### 编辑组织节点

POST `/api/tenant/admin/org-save`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| tenantId | body | string | 是 | 租户 ID |
| id | body | string | 是 | 组织节点 ID |
| name | body | string | 否 | 名称 |
| description | body | string | 否 | 描述 |
| leaderUserId | body | string \| null | 否 | 部门负责人（传 null 清空） |

##### 批量导入组织与用户

POST `/api/tenant/admin/org-batch-import`

body 须含 tenantId。

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| tenantId | body | string | 是 | 租户 ID |
| parentOrgId | body | string | 否 | 锚点组织节点 ID |
| rows | body | array | 是 | 行对象列表，字段同租户侧批量导入 |

返回值同租户侧批量导入。

---

#### 管理员 - 用户管理 API

##### 创建租户用户

POST `/api/tenant/admin/user-create`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| tenantId | body | string | 是 | 租户 ID |
| name | body | string | 是 | 姓名 |
| tenantOrgId | body | string \| null | 否 | 组织 ID（兼容），默认 null |
| tenantOrgIds | body | array\<string\> | 否 | 所属组织 ID 列表，默认 [] |
| roles | body | array\<string\> | 否 | 角色 ID 列表，默认 [] |
| avatar | body | string | 否 | 头像，默认空 |
| email | body | string \| null | 否 | 邮箱，默认 null |
| phone | body | string | 否 | 手机号，默认空 |
| description | body | string | 否 | 描述，默认空 |

##### 编辑租户用户

POST `/api/tenant/admin/user-save`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| id | body | string | 是 | 用户 ID |
| tenantId | body | string | 是 | 租户 ID |
| name | body | string | 是 | 姓名 |
| tenantOrgId | body | string \| null | 否 | 组织 ID（兼容） |
| tenantOrgIds | body | array\<string\> | 否 | 所属组织 ID 列表 |
| roles | body | array\<string\> | 否 | 角色 ID 列表 |
| avatar | body | string | 否 | 头像 |
| email | body | string \| null | 否 | 邮箱 |
| phone | body | string | 否 | 手机号 |
| description | body | string | 否 | 描述 |

##### 删除租户用户

POST `/api/tenant/admin/user-remove`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| id | body | string | 是 | 用户 ID |
| tenantId | body | string | 是 | 租户 ID |

##### 租户用户列表

GET `/api/tenant/admin/user-list`

| 参数 | 位置 | 类型 | 必填 | 默认值 | 说明 |
|------|------|------|------|--------|------|
| tenantId | query | string | 是 | - | 租户 ID |
| filter | query | object | 否 | - | 过滤条件 |
| perPage | query | number | 否 | 20 | 每页数量 |
| currentPage | query | number | 否 | 1 | 当前页码 |

##### 获取租户用户详情

GET `/api/tenant/admin/user-detail`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| id | query | string | 是 | 用户 ID |
| tenantId | query | string | 是 | 租户 ID |

##### 修改租户用户状态

POST `/api/tenant/admin/user-set-status`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| tenantId | body | string | 是 | 租户 ID |
| id | body | string | 是 | 用户 ID |
| status | body | string | 是 | 状态：open / closed |

##### 查看租户用户权限列表

GET `/api/tenant/admin/user-permission-list`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| tenantId | query | string | 是 | 租户 ID |
| id | query | string | 是 | 用户 ID |

##### 获取用户邀请链接

GET `/api/tenant/admin/user-invite-token`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| tenantId | query | string | 是 | 租户 ID |
| id | query | string | 是 | 用户 ID |

##### 发送邀请租户消息

POST `/api/tenant/admin/send-invite-message`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| tenantId | body | string | 是 | 租户 ID |
| id | body | string | 是 | 用户 ID |

---

#### 管理员 - 角色管理 API

##### 创建租户角色

POST `/api/tenant/admin/role/create`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| tenantId | body | string | 是 | 租户 ID |
| name | body | string | 是 | 名称 |
| code | body | string | 是 | 编码 |
| description | body | string | 否 | 描述，默认空 |
| status | body | string | 否 | 状态：open / closed，默认 open |
| type | body | string | 否 | 类型：system / custom，默认 custom |
| options | body | object | 否 | 扩展配置 |
| createdTenantUserId | body | string | 否 | 创建者 ID |

##### 租户角色列表

GET `/api/tenant/admin/role/list`

| 参数 | 位置 | 类型 | 必填 | 默认值 | 说明 |
|------|------|------|------|--------|------|
| tenantId | query | string | 是 | - | 租户 ID |
| filter | query | object | 否 | {} | 过滤条件 |
| filter.keyword | query | string | 否 | - | 名称 / 编码 / 描述模糊搜索 |
| filter.type | query | string | 否 | - | 角色类型：system / custom |
| filter.status | query | string | 否 | - | 状态：open / closed |
| perPage | query | number | 否 | 20 | 每页数量 |
| currentPage | query | number | 否 | 1 | 当前页码 |

##### 删除租户角色

POST `/api/tenant/admin/role/remove`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| tenantId | body | string | 是 | 租户 ID |
| id | body | string | 是 | 角色 ID |

##### 修改租户角色状态

POST `/api/tenant/admin/role/set-status`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| tenantId | body | string | 是 | 租户 ID |
| id | body | string | 是 | 角色 ID |
| status | body | string | 是 | 状态：open / closed |

##### 编辑租户角色

POST `/api/tenant/admin/role/save`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| id | body | string | 是 | 角色 ID |
| tenantId | body | string | 是 | 租户 ID |
| name | body | string | 否 | 名称 |
| code | body | string | 否 | 编码 |
| description | body | string | 否 | 描述 |
| status | body | string | 否 | 状态 |
| type | body | string | 否 | 类型 |
| options | body | object | 否 | 扩展配置 |

##### 租户角色权限列表

GET `/api/tenant/admin/role/permission-list`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| tenantId | query | string | 是 | 租户 ID |
| id | query | string | 是 | 角色 ID |

##### 保存租户角色权限

POST `/api/tenant/admin/role/save-permission`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| tenantId | body | string | 是 | 租户 ID |
| id | body | string | 是 | 角色 ID |
| permissions | body | array\<string\> | 是 | 权限编码列表 |

---

#### 管理员 - 权限管理 API

##### 租户权限列表

GET `/api/tenant/admin/permission/list`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| tenantId | query | string | 是 | 租户 ID |

##### 保存租户权限

POST `/api/tenant/admin/permission/save`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| tenantId | body | string | 是 | 租户 ID |
| permissions | body | array\<string\> | 是 | 权限编码列表 |

---

#### 管理员 - 共享组 API

##### 租户共享组列表

GET `/api/tenant/admin/shared_group/list`

| 参数 | 位置 | 类型 | 必填 | 默认值 | 说明 |
|------|------|------|------|--------|------|
| tenantId | query | string | 是 | - | 租户 ID |
| filter | query | object | 否 | {} | 过滤条件 |
| perPage | query | number | 否 | 20 | 每页数量 |
| currentPage | query | number | 否 | 1 | 当前页码 |

##### 创建租户共享组

POST `/api/tenant/admin/shared_group/create`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| tenantId | body | string | 是 | 租户 ID |
| name | body | string | 是 | 共享组名称 |
| description | body | string | 否 | 说明 |
| sharedModules | body | array | 否 | 共享模块列表 |
| sharedModules[].moduleCode | body | string | 是 | 模块编码 |
| sharedModules[].access | body | string | 是 | 访问权限：read / write |
| dataSourceTenantUserIds | body | array\<string\> | 否 | 数据来源租户用户 ID 列表 |
| memberTenantUserIds | body | array\<string\> | 否 | 成员租户用户 ID 列表 |
| status | body | string | 否 | 状态 |
| options | body | object | 否 | 扩展字段 |

##### 编辑租户共享组

POST `/api/tenant/admin/shared_group/save`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| tenantId | body | string | 是 | 租户 ID |
| id | body | string | 是 | 共享组 ID |
| name | body | string | 否 | 共享组名称 |
| description | body | string | 否 | 说明 |
| sharedModules | body | array | 否 | 共享模块列表 |
| dataSourceTenantUserIds | body | array\<string\> | 否 | 数据来源租户用户 ID 列表 |
| memberTenantUserIds | body | array\<string\> | 否 | 成员租户用户 ID 列表 |
| status | body | string | 否 | 状态 |
| options | body | object | 否 | 扩展字段 |

##### 修改租户共享组状态

POST `/api/tenant/admin/shared_group/set-status`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| tenantId | body | string | 是 | 租户 ID |
| id | body | string | 是 | 共享组 ID |
| status | body | string | 是 | 状态：open / closed |

##### 删除租户共享组

POST `/api/tenant/admin/shared_group/remove`

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| tenantId | body | string | 是 | 租户 ID |
| id | body | string | 是 | 共享组 ID |

---

#### 错误响应

业务错误使用统一格式返回：

| 字段 | 类型 | 说明 |
|------|------|------|
| code | string | 错误码，如 `USER_EMAIL_DUPLICATE` |
| message | string | 错误描述 |

常见错误码：

| 错误码 | HTTP 状态 | 说明 |
|--------|-----------|------|
| USER_EMAIL_DUPLICATE | 400 | 邮箱在租户内已存在 |
| USER_PHONE_DUPLICATE | 400 | 手机号在租户内已存在 |
| USER_CONTACT_REQUIRED | 400 | 手机号或邮箱不能同时为空 |
| ROLE_NOT_FOUND | 404 | 角色不存在 |
| ROLE_SYSTEM_IMMUTABLE | 400 | 系统角色不可修改 / 删除 |
| ROLE_IN_USE | 400 | 角色已被用户关联，不能删除 |
