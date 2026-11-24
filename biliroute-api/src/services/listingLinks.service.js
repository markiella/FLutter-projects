const mongoose = require('mongoose');
const Destination = require('../models/Destination');

/**
 * "Same place as…": listings of one place under different types (Go / Eat / Stay) are linked both ways. Setting a
 * listing's links makes the listing and every listing it names one group (each points to all the others); a listing
 * dropped from the links no longer points back. The app shows a group as one map pin and "Also listed under".
 */

/** Checks the ids an admin picked: existing destinations, not the listing itself. */
async function validLinkIds(selfId, ids) {
  if (!Array.isArray(ids)) throw Object.assign(new Error('relatedListingIds must be a list'), { statusCode: 400 });
  const unique = [...new Set(ids.map(String))].filter((id) => id !== String(selfId));
  if (unique.some((id) => !mongoose.isValidObjectId(id))) throw Object.assign(new Error('Pick the linked listings from the list'), { statusCode: 400 });
  const found = await Destination.countDocuments({ _id: { $in: unique } });
  if (found !== unique.length) throw Object.assign(new Error('A linked listing no longer exists'), { statusCode: 400 });
  return unique;
}

/** Makes [selfId] + [ids] one group, and unlinks the listings that were linked before but are not any more. */
async function setLinks(selfId, ids) {
  const self = String(selfId);
  const before = await Destination.findById(self).select('relatedListingIds').lean();
  const previous = (before && before.relatedListingIds ? before.relatedListingIds : []).map(String);
  const group = [self, ...ids.map(String)];
  for (const id of group) {
    await Destination.updateOne({ _id: id }, { $set: { relatedListingIds: group.filter((g) => g !== id) } }, { runValidators: false });
  }
  const dropped = previous.filter((id) => !group.includes(id));
  if (dropped.length) {
    await Destination.updateMany({ _id: { $in: dropped } }, { $pull: { relatedListingIds: { $in: group } } }, { runValidators: false });
  }
  return { group, dropped };
}

/** A deleted listing disappears from the links of the others. */
async function unlinkDeleted(id) {
  await Destination.updateMany({ relatedListingIds: id }, { $pull: { relatedListingIds: id } }, { runValidators: false });
}

module.exports = { validLinkIds, setLinks, unlinkDeleted };
