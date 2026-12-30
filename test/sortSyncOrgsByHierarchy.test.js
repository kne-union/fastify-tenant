'use strict';

const assert = require('node:assert/strict');
const { sortSyncOrgsByHierarchy } = require('../libs/utils/sortSyncOrgsByHierarchy');

describe('sortSyncOrgsByHierarchy', () => {
  it('子节点排在父节点前面时，排序后父节点先出现', () => {
    const sorted = sortSyncOrgsByHierarchy([
      { sourceId: 'child', parentSourceId: 'parent', name: '采购组' },
      { sourceId: 'parent', parentSourceId: 'company', name: '供应链管理部' },
      { sourceId: 'company', parentSourceId: 'root', name: '投资公司' },
      { sourceId: 'root', parentSourceId: null, name: '集团' }
    ]);
    assert.deepEqual(
      sorted.map(item => item.sourceId),
      ['root', 'company', 'parent', 'child']
    );
  });

  it('北森回包里供应链管理部的子部门排在部门本身前面时，仍先输出部门', () => {
    const sorted = sortSyncOrgsByHierarchy([
      { sourceId: '900107853', parentSourceId: null, name: '泰尔茂中国集团' },
      { sourceId: '915996', parentSourceId: '900107853', name: '泰尔茂（中国）投资有限公司' },
      { sourceId: '3469958', parentSourceId: '3469925', name: '供应链管理部-采购组' },
      { sourceId: '3469959', parentSourceId: '3469925', name: '供应链管理部-客户服务组' },
      { sourceId: '3469960', parentSourceId: '3469925', name: '供应链管理部-物流组' },
      { sourceId: '3469925', parentSourceId: '915996', name: '供应链管理部' }
    ]);
    const ids = sorted.map(item => item.sourceId);
    assert.ok(ids.indexOf('3469925') < ids.indexOf('3469958'));
    assert.ok(ids.indexOf('3469925') < ids.indexOf('3469959'));
    assert.ok(ids.indexOf('3469925') < ids.indexOf('3469960'));
    assert.ok(ids.indexOf('915996') < ids.indexOf('3469925'));
  });

  it('上级不在本次同步列表中时，节点仍保留', () => {
    const sorted = sortSyncOrgsByHierarchy([{ sourceId: 'orphan', parentSourceId: 'missing', name: '孤儿部门' }]);
    assert.equal(sorted.length, 1);
    assert.equal(sorted[0].sourceId, 'orphan');
  });

  it('空数组或非数组返回空列表', () => {
    assert.deepEqual(sortSyncOrgsByHierarchy([]), []);
    assert.deepEqual(sortSyncOrgsByHierarchy(null), []);
  });
});
