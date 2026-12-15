/* mini program local delete list — same semantics as the web app:
 * hidden only on this device, vocabulary source untouched, progress kept. */
const KEY = "efc_deleted";

function getDeletedIds() {
  const stored = wx.getStorageSync(KEY);
  return Array.isArray(stored) ? stored.filter(id => typeof id === "string") : [];
}

function addDeletedId(id) {
  const ids = getDeletedIds();
  if (id && !ids.includes(id)) {
    ids.push(id);
    wx.setStorageSync(KEY, ids);
  }
  return ids;
}

function filterActive(cards) {
  const removed = {};
  getDeletedIds().forEach(id => { removed[id] = true; });
  return (cards || []).filter(card => card && !removed[card.id]);
}

module.exports = { KEY, getDeletedIds, addDeletedId, filterActive };
