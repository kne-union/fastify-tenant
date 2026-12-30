'use strict';

/**
 * 组织同步入参按先父后子排序。北森等上游不保证数组顺序，
 * 子节点若先于父节点写入，parentId 会被落成 null。
 */
const sortSyncOrgsByHierarchy = orgs => {
  const list = Array.isArray(orgs) ? orgs : [];
  const ids = new Set(list.map(org => String(org.sourceId)));
  const byId = new Map();
  list.forEach(org => {
    const id = String(org.sourceId);
    if (!byId.has(id)) {
      byId.set(id, org);
    }
  });
  const sorted = [];
  const visited = new Set();
  const visit = org => {
    if (!org) {
      return;
    }
    const id = String(org.sourceId);
    if (visited.has(id)) {
      return;
    }
    visited.add(id);
    const parentId = org.parentSourceId != null && org.parentSourceId !== '' ? String(org.parentSourceId) : null;
    if (parentId && ids.has(parentId)) {
      visit(byId.get(parentId));
    }
    sorted.push(org);
  };
  list.forEach(visit);
  return sorted;
};

module.exports = {
  sortSyncOrgsByHierarchy
};
