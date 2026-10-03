const FieldSurvey = require('../models/FieldSurvey');
const Destination = require('../models/Destination');
const { logAudit } = require('../services/audit.service');

exports.createFieldSurvey = async (req, res, next) => {
  try {
    const surveyData = req.body;
    const survey = await FieldSurvey.create(surveyData);

    await logAudit({
      actorId: req.userId,
      actorName: req.user.fullName,
      action: 'submitted_field_survey',
      entityType: 'field_survey',
      entityId: survey._id,
      entityLabel: survey.destinationName,
      newValue: survey.toObject(),
      ipAddress: req.ip,
    });

    res.status(201).json({
      success: true,
      message: 'Field survey submitted successfully',
      data: survey,
    });
  } catch (error) {
    next(error);
  }
};

exports.getFieldSurveys = async (req, res, next) => {
  try {
    const { status } = req.query;
    const query = {};
    if (status) query.verificationStatus = status;

    const surveys = await FieldSurvey.find(query)
      .populate('destinationId')
      .sort({ surveyDate: -1 });

    res.status(200).json({
      success: true,
      count: surveys.length,
      data: surveys,
    });
  } catch (error) {
    next(error);
  }
};

exports.getFieldSurveyById = async (req, res, next) => {
  try {
    const { id } = req.params;
    const survey = await FieldSurvey.findById(id).populate('destinationId');

    if (!survey) {
      return res.status(404).json({ success: false, message: 'Field survey record not found' });
    }

    res.status(200).json({
      success: true,
      data: survey,
    });
  } catch (error) {
    next(error);
  }
};

exports.approveFieldSurvey = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { reviewNotes, createDestinationIfMissing = false } = req.body;

    const survey = await FieldSurvey.findById(id);
    if (!survey) {
      return res.status(404).json({ success: false, message: 'Field survey record not found' });
    }

    survey.verificationStatus = 'approved';
    survey.reviewedBy = req.user.fullName;
    survey.reviewedAt = new Date();
    if (reviewNotes) survey.reviewNotes = reviewNotes;
    await survey.save();

    // Link or update destination
    let destination = null;
    if (survey.destinationId) {
      destination = await Destination.findById(survey.destinationId);
    } else {
      // Find by slug or name
      destination = await Destination.findOne({ name: new RegExp(`^${survey.destinationName}$`, 'i') });
    }

    if (destination) {
      destination.verificationStatus = 'fieldSurveyed';
      destination.isFieldVerified = true;
      destination.geoJson = survey.gps;
      destination.verification = {
        fieldSurveyId: survey._id,
        surveyDate: survey.surveyDate,
        surveyorTeam: survey.surveyorTeam,
        gpsAccuracyMeters: survey.gpsAccuracyMeters,
        verificationNotes: survey.rawFieldNotes,
        verifiedBy: req.user.fullName,
        verifiedAt: new Date(),
        photoEvidenceUrls: survey.photos ? survey.photos.map((p) => p.url) : [],
      };
      await destination.save();

      // Ensure survey is linked
      survey.destinationId = destination._id;
      await survey.save();
    }

    await logAudit({
      actorId: req.userId,
      actorName: req.user.fullName,
      action: 'approved_field_survey',
      entityType: 'field_survey',
      entityId: survey._id,
      entityLabel: survey.destinationName,
      newValue: { survey: survey.toObject(), linkedDestinationId: destination ? destination._id : null },
      ipAddress: req.ip,
    });

    res.status(200).json({
      success: true,
      message: 'Field survey approved and linked to destination',
      data: { survey, destination },
    });
  } catch (error) {
    next(error);
  }
};

exports.rejectFieldSurvey = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { reviewNotes } = req.body;

    const survey = await FieldSurvey.findById(id);
    if (!survey) {
      return res.status(404).json({ success: false, message: 'Field survey record not found' });
    }

    survey.verificationStatus = 'rejected';
    survey.reviewedBy = req.user.fullName;
    survey.reviewedAt = new Date();
    if (reviewNotes) survey.reviewNotes = reviewNotes;
    await survey.save();

    await logAudit({
      actorId: req.userId,
      actorName: req.user.fullName,
      action: 'rejected_field_survey',
      entityType: 'field_survey',
      entityId: survey._id,
      entityLabel: survey.destinationName,
      newValue: { verificationStatus: 'rejected', reviewNotes },
      ipAddress: req.ip,
    });

    res.status(200).json({
      success: true,
      message: 'Field survey record rejected',
      data: survey,
    });
  } catch (error) {
    next(error);
  }
};
