const crypto = require('crypto');
const express = require('express');
const mongoose = require('mongoose');
const multer = require('multer');
const Inspection = require('../models/Inspection');
const ForestRecord = require('../models/ForestRecord');
const User = require('../models/User');
const { authenticate, authorize } = require('../middleware/auth');
const { createListQuery, findPage, badRequest } = require('../utils/listQuery');
const { onlyFields, parseObjectId, requireText } = require('../utils/request');
const { validateCoordinates } = require('../utils/geo');
const { getEvidenceBucket } = require('../utils/gridfs');

const router = express.Router();
const statuses = ['Scheduled', 'In Progress', 'Completed', 'Cancelled'];
const incidentTypes = ['None', 'Illegal Logging', 'Encroachment', 'Fire', 'Other'];
const severities = ['Low', 'Moderate', 'High', 'Critical'];
const editableFields = ['title', 'forestId', 'inspector', 'scheduledAt', 'status', 'observations', 'findings', 'recommendations', 'incidentType', 'severity', 'coordinates'];
const allowedMimeTypes = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter(req, file, callback) {
    if (!allowedMimeTypes[file.mimetype]) return callback(badRequest('Only JPEG, PNG, and WebP evidence images are allowed'));
    callback(null, true);
  },
});

function validateInspectionInput(input, partial = false, actorRole) {
  if (!partial || input.title !== undefined) input.title = requireText(input.title, 'title');
  if (!partial || input.forestId !== undefined) input.forestId = parseObjectId(input.forestId, 'forestId');
  if (input.inspector === '') input.inspector = undefined;
  if (input.inspector !== undefined && actorRole !== 'Admin') throw badRequest('Only Admin can assign an inspector');
  if (input.inspector !== undefined && input.inspector !== null) input.inspector = parseObjectId(input.inspector, 'inspector');
  if (input.status !== undefined && !statuses.includes(input.status)) throw badRequest('status is invalid');
  if (input.incidentType !== undefined && !incidentTypes.includes(input.incidentType)) throw badRequest('incidentType is invalid');
  if (input.severity !== undefined && !severities.includes(input.severity)) throw badRequest('severity is invalid');
  if (input.scheduledAt !== undefined && input.scheduledAt !== '' && Number.isNaN(Date.parse(input.scheduledAt))) {
    throw badRequest('scheduledAt must be a valid date');
  }
  if (input.scheduledAt === '') input.scheduledAt = undefined;
  if (input.coordinates !== undefined) validateCoordinates(input.coordinates);
  return input;
}

function isValidImageSignature(file) {
  const buffer = file.buffer;
  if (file.mimetype === 'image/jpeg') return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  if (file.mimetype === 'image/png') return buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  return file.mimetype === 'image/webp'
    && buffer.length >= 12
    && buffer.toString('ascii', 0, 4) === 'RIFF'
    && buffer.toString('ascii', 8, 12) === 'WEBP';
}

function getInspectionScope(user, id) {
  if (user.role === 'Forest Inspector') return { _id: id, inspector: user.id };
  return { _id: id };
}

async function uploadBuffer(bucket, filename, buffer, metadata) {
  return new Promise((resolve, reject) => {
    const stream = bucket.openUploadStream(filename, { metadata });
    stream.once('error', reject);
    stream.once('finish', () => resolve(stream.id));
    stream.end(buffer);
  });
}

router.use(authenticate);

router.get('/', authorize('Admin', 'Forest Officer', 'Forest Inspector'), async (req, res, next) => {
  try {
    const options = createListQuery(req.query, {
      searchFields: ['title', 'observations', 'findings', 'recommendations', 'incidentType'],
      filters: {
        status: (value) => (statuses.includes(value) ? value : undefined),
        incidentType: (value) => (incidentTypes.includes(value) ? value : undefined),
        forestId: (value) => (mongoose.isValidObjectId(value) ? value : undefined),
      },
      sortFields: ['title', 'scheduledAt', 'status', 'createdAt'],
      defaultSort: 'scheduledAt',
    });
    if (req.user.role === 'Forest Inspector') options.filter.inspector = req.user.id;
    res.json(await findPage(Inspection, options, { populate: [{ path: 'forestId', select: 'name location' }, { path: 'inspector', select: 'name email role' }] }));
  } catch (error) {
    next(error);
  }
});

router.post('/', authorize('Admin', 'Forest Inspector'), async (req, res, next) => {
  try {
    const input = validateInspectionInput(onlyFields(req.body, editableFields), false, req.user.role);
    if (!await ForestRecord.exists({ _id: input.forestId })) return res.status(400).json({ message: 'forestId does not reference an existing forest' });
    let inspector;
    if (req.user.role === 'Admin') {
      inspector = input.inspector || undefined;
      if (inspector) {
        const assignedUser = await User.findById(inspector).select('role');
        if (!assignedUser || assignedUser.role !== 'Forest Inspector') return res.status(400).json({ message: 'inspector must be an existing Forest Inspector' });
      }
    } else inspector = req.user.id;
    const record = await Inspection.create({ ...input, inspector });
    res.status(201).json(record);
  } catch (error) {
    next(error);
  }
});

router.patch('/:id', authorize('Admin', 'Forest Inspector'), async (req, res, next) => {
  try {
    const id = parseObjectId(req.params.id, 'inspection id');
    const input = validateInspectionInput(onlyFields(req.body, editableFields), true, req.user.role);
    if (!Object.keys(input).length) throw badRequest('At least one editable field is required');
    if (input.forestId && !await ForestRecord.exists({ _id: input.forestId })) {
      return res.status(400).json({ message: 'forestId does not reference an existing forest' });
    }
    if (input.inspector) {
      const assignedUser = await User.findById(input.inspector).select('role');
      if (!assignedUser || assignedUser.role !== 'Forest Inspector') return res.status(400).json({ message: 'inspector must be an existing Forest Inspector' });
    }
    const record = await Inspection.findOne(getInspectionScope(req.user, id));
    if (!record) return res.status(404).json({ message: 'Inspection not found or not assigned to you' });
    Object.assign(record, input);
    await record.save();
    res.json(record);
  } catch (error) {
    next(error);
  }
});

router.delete('/:id', authorize('Admin'), async (req, res, next) => {
  try {
    const id = parseObjectId(req.params.id, 'inspection id');
    const record = await Inspection.findById(id);
    if (!record) return res.status(404).json({ message: 'Inspection not found' });
    const bucket = getEvidenceBucket();
    for (const evidence of record.evidence) {
      await bucket.delete(evidence.fileId);
    }
    await record.deleteOne();
    res.status(204).send();
  } catch (error) {
    next(error);
  }
});

router.post('/:id/evidence', authorize('Admin', 'Forest Officer', 'Forest Inspector'), upload.single('file'), async (req, res, next) => {
  try {
    const id = parseObjectId(req.params.id, 'inspection id');
    if (!req.file) throw badRequest('An evidence image is required');
    if (!isValidImageSignature(req.file)) throw badRequest('The uploaded file content does not match an allowed image type');
    const record = await Inspection.findOne(getInspectionScope(req.user, id));
    if (!record) return res.status(404).json({ message: 'Inspection not found or not assigned to you' });
    if (record.evidence.length >= 10) return res.status(409).json({ message: 'An inspection can have at most 10 evidence images' });

    const filename = `inspection-${id}-${crypto.randomUUID()}.${allowedMimeTypes[req.file.mimetype]}`;
    const bucket = getEvidenceBucket();
    const fileId = await uploadBuffer(bucket, filename, req.file.buffer, {
      inspectionId: record._id,
      uploadedBy: req.user._id,
      contentType: req.file.mimetype,
    });
    record.evidence.push({
      fileId,
      filename,
      contentType: req.file.mimetype,
      size: req.file.size,
      uploadedBy: req.user._id,
    });
    try {
      await record.save();
    } catch (error) {
      await bucket.delete(fileId);
      throw error;
    }
    res.status(201).json(record.evidence[record.evidence.length - 1]);
  } catch (error) {
    next(error);
  }
});

router.get('/:id/evidence/:fileId', authorize('Admin', 'Forest Officer', 'Forest Inspector'), async (req, res, next) => {
  try {
    const id = parseObjectId(req.params.id, 'inspection id');
    const fileId = parseObjectId(req.params.fileId, 'file id');
    const record = await Inspection.findOne(getInspectionScope(req.user, id)).select('evidence');
    const evidence = record?.evidence.find((item) => item.fileId.equals(fileId));
    if (!evidence) return res.status(404).json({ message: 'Evidence image not found' });

    res.set({
      'Content-Type': evidence.contentType,
      'Content-Disposition': `inline; filename="${evidence.filename}"`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store',
    });
    const stream = getEvidenceBucket().openDownloadStream(fileId);
    stream.once('error', (error) => {
      if (res.headersSent) return res.destroy(error);
      next(error);
    });
    stream.pipe(res);
  } catch (error) {
    next(error);
  }
});

router.delete('/:id/evidence/:fileId', authorize('Admin', 'Forest Inspector'), async (req, res, next) => {
  try {
    const id = parseObjectId(req.params.id, 'inspection id');
    const fileId = parseObjectId(req.params.fileId, 'file id');
    const record = await Inspection.findOne(getInspectionScope(req.user, id));
    if (!record) return res.status(404).json({ message: 'Inspection not found or not assigned to you' });
    const evidence = record.evidence.find((item) => item.fileId.equals(fileId));
    if (!evidence) return res.status(404).json({ message: 'Evidence image not found' });
    await getEvidenceBucket().delete(fileId);
    evidence.deleteOne();
    await record.save();
    res.status(204).send();
  } catch (error) {
    next(error);
  }
});

module.exports = router;
