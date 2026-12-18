module.exports = ({ DataTypes, options }) => {
  return {
    model: {
      avatar: {
        type: DataTypes.STRING,
        comment: '头像'
      },
      name: {
        type: DataTypes.STRING,
        comment: '姓名'
      },
      gender: {
        type: DataTypes.ENUM('F', 'M'),
        comment: '性别'
      },
      email: {
        type: DataTypes.STRING,
        comment: '邮箱'
      },
      phone: {
        type: DataTypes.STRING,
        comment: '手机号'
      },
      description: {
        type: DataTypes.TEXT,
        comment: '描述'
      },
      status: {
        type: DataTypes.ENUM('open', 'closed'),
        comment: '状态',
        defaultValue: 'open'
      },
      // 由是否绑定账号 userId 推导：pending 待加入，joined 已加入（不落库）
      inviteStatus: {
        type: DataTypes.VIRTUAL,
        get() {
          return this.getDataValue('userId') ? 'joined' : 'pending';
        }
      },
      roles: {
        type: DataTypes.JSONB,
        comment: '角色',
        defaultValue: []
      },
      tenantOrgIds: {
        type: DataTypes.JSONB,
        comment: '所属组织（可多选）',
        defaultValue: []
      },
      synced: {
        type: DataTypes.BOOLEAN,
        comment: '是否通过同步进入系统',
        defaultValue: false
      },
      syncSource: {
        type: DataTypes.STRING,
        comment: '同步源标识',
        allowNull: true
      },
      sourceId: {
        type: DataTypes.STRING,
        comment: '同步源中的原始ID',
        allowNull: true
      },
      options: {
        type: DataTypes.JSONB,
        comment: '扩展字段'
      }
    },
    associate: ({ user: tenantUser, tenant }) => {
      tenantUser.belongsTo(options.getUserModel());
      tenantUser.belongsTo(tenant, {
        allowNull: false
      });
    },
    options: {
      comment: '租户用户',
      indexes: [
        {
          fields: ['tenant_id', 'user_id'],
          unique: true,
          where: {
            deleted_at: null
          }
        },
        {
          fields: ['tenant_id', 'email', 'sync_source'],
          unique: true,
          where: {
            deleted_at: null
          }
        },
        {
          fields: ['tenant_id', 'sync_source', 'source_id'],
          unique: true,
          where: {
            deleted_at: null,
            synced: true
          }
        }
      ]
    }
  };
};
