'use strict';

const assert = require('node:assert/strict');
const { buildSyncOrgTree } = require('../libs/utils/buildSyncOrgTree');

describe('buildSyncOrgTree', () => {
  it('子部门排在父部门前面时，仍按层展开', () => {
    const tree = buildSyncOrgTree([
      { sourceId: '3', parentSourceId: '2', name: '人力资源部-HR数字化' },
      { sourceId: '1', parentSourceId: null, name: '泰尔茂中国集团' },
      { sourceId: '2', parentSourceId: '1', name: '人力资源部' }
    ]);
    assert.deepEqual(
      tree.levels.map(level => level.map(node => node.sourceId)),
      [['1'], ['2'], ['3']]
    );
    assert.deepEqual(tree.unplaced, []);
  });

  it('父级不在本次数据中的部门及其下级都不进树', () => {
    const tree = buildSyncOrgTree([
      { sourceId: '1', parentSourceId: null, name: '泰尔茂中国集团' },
      { sourceId: '2', parentSourceId: '1', name: '人力资源部' },
      { sourceId: '3310753', parentSourceId: '3469928', name: '人力资源部-HR数字化' },
      { sourceId: 'child', parentSourceId: '3310753', name: '数字化小组' }
    ]);
    assert.deepEqual(tree.placedIds, ['1', '2']);
    assert.deepEqual(tree.unplaced.map(node => node.sourceId).sort(), ['3310753', 'child']);
  });

  it('自环和互环不进树', () => {
    const tree = buildSyncOrgTree([
      { sourceId: '1', parentSourceId: null, name: '根' },
      { sourceId: 'self', parentSourceId: 'self', name: '自环' },
      { sourceId: 'x', parentSourceId: 'y', name: '环-x' },
      { sourceId: 'y', parentSourceId: 'x', name: '环-y' }
    ]);
    assert.deepEqual(tree.placedIds, ['1']);
    assert.deepEqual(tree.unplaced.map(node => node.sourceId).sort(), ['self', 'x', 'y']);
  });

  it('空列表或非数组得到空树', () => {
    assert.deepEqual(buildSyncOrgTree([]), { levels: [], placedIds: [], unplaced: [] });
    assert.deepEqual(buildSyncOrgTree(null), { levels: [], placedIds: [], unplaced: [] });
  });
});
