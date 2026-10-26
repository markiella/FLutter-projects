const EmergencyContact = require('../models/EmergencyContact');
const FaqItem = require('../models/FaqItem');
const TravelGateway = require('../models/TravelGateway');
const ContentPage = require('../models/ContentPage');
const IssueReport = require('../models/IssueReport');
const { SLUGS } = require('../models/ContentPage');
const { logAudit } = require('../services/audit.service');

// ─── Public (tourist app reads — no auth, active/published only) ─────────────────────────────

exports.listEmergencyContacts = async (req, res, next) => {
  try {
    const data = await EmergencyContact.find({ isActive: true }).sort({ sortOrder: 1, name: 1 });
    res.status(200).json({ success: true, count: data.length, data });
  } catch (error) { next(error); }
};

exports.listFaqs = async (req, res, next) => {
  try {
    const data = await FaqItem.find({ isActive: true }).sort({ sortOrder: 1, createdAt: 1 });
    res.status(200).json({ success: true, count: data.length, data });
  } catch (error) { next(error); }
};

exports.listGateways = async (req, res, next) => {
  try {
    const data = await TravelGateway.find({ isActive: true }).sort({ sortOrder: 1, createdAt: 1 });
    res.status(200).json({ success: true, count: data.length, data });
  } catch (error) { next(error); }
};

exports.getContentPage = async (req, res, next) => {
  try {
    const { slug } = req.params;
    if (!SLUGS.includes(slug)) {
      return res.status(404).json({ success: false, message: 'Page not found' });
    }
    const page = await ContentPage.findOne({ slug, isPublished: true });
    if (!page) {
      return res.status(404).json({ success: false, message: 'This page has not been published yet' });
    }
    res.status(200).json({ success: true, data: page });
  } catch (error) { next(error); }
};

// ─── Tourist: report incorrect info ──────────────────────────────────────────────────────────

const MAX_REPORTS_PER_DAY = 10;

exports.createIssueReport = async (req, res, next) => {
  try {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const recent = await IssueReport.countDocuments({ userId: req.userId, createdAt: { $gte: since } });
    if (recent >= MAX_REPORTS_PER_DAY) {
      return res.status(429).json({
        success: false,
        message: 'You have sent a lot of reports today. Please try again tomorrow.',
      });
    }

    const { targetType, targetId, targetLabel, message } = req.body;
    const report = await IssueReport.create({
      userId: req.userId,
      reporterName: req.user.fullName,
      reporterEmail: req.user.email,
      targetType,
      targetId: targetId || null,
      targetLabel,
      message,
    });

    res.status(201).json({
      success: true,
      message: 'Thanks - your report was sent to the Tourism Office.',
      data: report,
    });
  } catch (error) { next(error); }
};

// ─── Admin: generic CRUD factory for the two list-style collections ─────────────────────────

function crud({ Model, label, auditPrefix, entityType, labelOf }) {
  return {
    list: async (req, res, next) => {
      try {
        const data = await Model.find({}).sort({ sortOrder: 1, createdAt: 1 });
        res.status(200).json({ success: true, count: data.length, data });
      } catch (error) { next(error); }
    },
    create: async (req, res, next) => {
      try {
        const doc = await Model.create({ ...req.body, createdBy: req.userId });
        await logAudit({
          actorId: req.userId, actorName: req.user.fullName,
          action: `created_${auditPrefix}`, entityType, entityId: doc._id,
          entityLabel: labelOf(doc), newValue: doc.toObject(), ipAddress: req.ip,
        });
        res.status(201).json({ success: true, message: `${label} created`, data: doc });
      } catch (error) { next(error); }
    },
    update: async (req, res, next) => {
      try {
        const prev = await Model.findById(req.params.id);
        if (!prev) return res.status(404).json({ success: false, message: `${label} not found` });
        const doc = await Model.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
        await logAudit({
          actorId: req.userId, actorName: req.user.fullName,
          action: `edited_${auditPrefix}`, entityType, entityId: doc._id,
          entityLabel: labelOf(doc), previousValue: prev.toObject(), newValue: doc.toObject(), ipAddress: req.ip,
        });
        res.status(200).json({ success: true, message: `${label} updated`, data: doc });
      } catch (error) { next(error); }
    },
    remove: async (req, res, next) => {
      try {
        const doc = await Model.findByIdAndDelete(req.params.id);
        if (!doc) return res.status(404).json({ success: false, message: `${label} not found` });
        await logAudit({
          actorId: req.userId, actorName: req.user.fullName,
          action: `deleted_${auditPrefix}`, entityType, entityId: doc._id,
          entityLabel: labelOf(doc), previousValue: doc.toObject(), ipAddress: req.ip,
        });
        res.status(200).json({ success: true, message: `${label} deleted` });
      } catch (error) { next(error); }
    },
  };
}

exports.emergencyContacts = crud({
  Model: EmergencyContact, label: 'Emergency contact',
  auditPrefix: 'emergency_contact', entityType: 'emergency_contact', labelOf: (d) => d.name,
});

exports.faqs = crud({
  Model: FaqItem, label: 'FAQ',
  auditPrefix: 'faq', entityType: 'faq', labelOf: (d) => d.question.slice(0, 80),
});

exports.gateways = crud({
  Model: TravelGateway, label: 'Travel guide',
  auditPrefix: 'travel_gateway', entityType: 'travel_gateway', labelOf: (d) => d.name,
});

// ─── Admin: content pages (fixed slugs, upsert) ──────────────────────────────────────────────

exports.listContentPagesAdmin = async (req, res, next) => {
  try {
    const pages = await ContentPage.find({});
    const bySlug = new Map(pages.map((p) => [p.slug, p]));
    // Always return one entry per known slug (an empty stub when never written) so the admin UI
    // can show every editable page, including ones that don't exist yet.
    const data = SLUGS.map((slug) => bySlug.get(slug)
      || { slug, title: '', body: '', meta: {}, isPublished: false, _empty: true });
    res.status(200).json({ success: true, count: data.length, data });
  } catch (error) { next(error); }
};

exports.upsertContentPage = async (req, res, next) => {
  try {
    const { slug } = req.params;
    if (!SLUGS.includes(slug)) {
      return res.status(404).json({ success: false, message: 'Unknown page' });
    }
    const prev = await ContentPage.findOne({ slug });
    const { title, body, meta, isPublished } = req.body;
    const update = { title, updatedBy: req.userId };
    if (body !== undefined) update.body = body;
    if (meta !== undefined) update.meta = meta;
    if (isPublished !== undefined) update.isPublished = isPublished;

    const page = await ContentPage.findOneAndUpdate(
      { slug },
      { $set: update, $setOnInsert: { slug } },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
    );

    await logAudit({
      actorId: req.userId, actorName: req.user.fullName,
      action: 'edited_content_page', entityType: 'content_page', entityId: page._id,
      entityLabel: `${slug}: ${page.title}`,
      previousValue: prev ? prev.toObject() : null, newValue: page.toObject(), ipAddress: req.ip,
    });

    res.status(200).json({ success: true, message: 'Page saved', data: page });
  } catch (error) { next(error); }
};

// ─── Admin: issue reports ────────────────────────────────────────────────────────────────────

exports.listIssueReportsAdmin = async (req, res, next) => {
  try {
    const query = {};
    if (req.query.status) query.status = req.query.status;
    const data = await IssueReport.find(query).sort({ createdAt: -1 }).limit(500);
    res.status(200).json({ success: true, count: data.length, data });
  } catch (error) { next(error); }
};

exports.updateIssueReport = async (req, res, next) => {
  try {
    const report = await IssueReport.findById(req.params.id);
    if (!report) return res.status(404).json({ success: false, message: 'Report not found' });

    const before = report.toObject();
    const { status, adminNote } = req.body;
    if (status !== undefined) {
      report.status = status;
      const closing = status === 'resolved' || status === 'dismissed';
      report.resolvedBy = closing ? req.userId : null;
      report.resolvedAt = closing ? new Date() : null;
    }
    if (adminNote !== undefined) report.adminNote = adminNote;
    await report.save();

    await logAudit({
      actorId: req.userId, actorName: req.user.fullName,
      action: 'updated_issue_report', entityType: 'issue_report', entityId: report._id,
      entityLabel: `${report.targetLabel || report.targetType}: ${report.status}`,
      previousValue: before, newValue: report.toObject(), ipAddress: req.ip,
    });

    res.status(200).json({ success: true, message: 'Report updated', data: report });
  } catch (error) { next(error); }
};
