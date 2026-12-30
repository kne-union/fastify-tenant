'use strict';

/**
 * 把上游扁平部门收成树。
 * 只有 parentSourceId 为空的节点是根。
 * 父级不在本次数据中的节点不挂到根上，也不改挂到其他部门。
 */
const buildSyncOrgTree = orgs => {
  const nodes = new Map();

  (Array.isArray(orgs) ? orgs : []).forEach(org => {
    if (!org || org.sourceId == null || org.sourceId === '') {
      return;
    }
    const sourceId = String(org.sourceId);
    if (nodes.has(sourceId)) {
      return;
    }
    nodes.set(sourceId, {
      sourceId,
      parentSourceId: org.parentSourceId == null || org.parentSourceId === '' ? null : String(org.parentSourceId),
      data: org,
      children: []
    });
  });

  const roots = [];
  nodes.forEach(node => {
    if (!node.parentSourceId) {
      roots.push(node);
      return;
    }
    const parent = nodes.get(node.parentSourceId);
    if (!parent || parent === node) {
      return;
    }
    parent.children.push(node);
  });

  const placed = new Set();
  const levels = [];
  let current = roots;
  while (current.length) {
    levels.push(current);
    const next = [];
    current.forEach(node => {
      if (placed.has(node.sourceId)) {
        return;
      }
      placed.add(node.sourceId);
      node.children.forEach(child => {
        if (!placed.has(child.sourceId)) {
          next.push(child);
        }
      });
    });
    current = next;
  }

  const unplaced = [];
  nodes.forEach(node => {
    if (!placed.has(node.sourceId)) {
      unplaced.push({
        sourceId: node.sourceId,
        parentSourceId: node.parentSourceId,
        name: node.data.name || ''
      });
    }
  });

  return { levels, placedIds: [...placed], unplaced };
};

module.exports = {
  buildSyncOrgTree
};
