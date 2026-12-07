import mongoose from 'mongoose';

const OutreachSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    founderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Founder', required: true, index: true },
    startupId: { type: mongoose.Schema.Types.ObjectId, ref: 'Startup', required: true, index: true },
    matchScore: { type: Number, default: 0 },
    matchReasons: { type: [String], default: [] },
    usedFacts: { type: [String], default: [] },
    tone: {
      type: String,
      enum: ['DIRECT_BUILDER', 'WARM_PEER', 'ULTRA_SHORT'],
      default: 'DIRECT_BUILDER',
    },
    subject: { type: String, default: '' },
    body: { type: String, default: '' },
    followUpEnabled: { type: Boolean, default: false },
    followUpDelayDays: { type: Number, default: 3 },
    followUpBody: { type: String, default: '' },
    followUpJobId: { type: String, default: null },
    followUpStatus: {
      type: String,
      enum: ['NONE', 'SCHEDULED', 'SENT', 'CANCELLED'],
      default: 'NONE',
    },
    followUpSentAt: { type: Date, default: null },
    status: {
      type: String,
      enum: ['DRAFTING', 'DRAFT', 'SCHEDULED', 'SENT', 'REPLIED', 'MEETING', 'FAILED'],
      default: 'DRAFT',
      index: true,
    },
    jobId: { type: String, default: null },
    sentAt: { type: Date, default: null },
    scheduledFor: { type: Date, default: null },
    actualRecipient: { type: String, default: '' },
    intendedRecipient: { type: String, default: '' },
    previewUrl: { type: String, default: '' },
    errorMessage: { type: String, default: '' },
    dlqRecordedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

export const OutreachModel = mongoose.models.Outreach || mongoose.model('Outreach', OutreachSchema);
