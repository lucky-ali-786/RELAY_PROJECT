import mongoose from 'mongoose';

const OpenRoleSchema = new mongoose.Schema(
  {
    title: { type: String, required: true },
    location: { type: String, default: 'Bengaluru' },
    url: { type: String, default: '' },
    source: { type: String, default: 'curated' },
  },
  { _id: false },
);

const StartupSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, index: true },
    domain: { type: String, required: true, lowercase: true, trim: true },
    website: { type: String, default: '' },
    sector: { type: String, required: true, index: true },
    stage: { type: String, required: true, index: true },
    city: { type: String, required: true, index: true },
    description: { type: String, default: '' },
    atsProvider: { type: String, default: '' },
    atsSlug: { type: String, default: '' },
    openRoles: { type: [OpenRoleSchema], default: [] },
    source: { type: String, enum: ['yc-oss', 'curated'], default: 'curated' },
    mxValid: { type: Boolean, default: true },
    mailProvider: {
      type: String,
      enum: ['google-workspace', 'microsoft-365', 'other', 'unknown'],
      default: 'google-workspace',
    },
  },
  { timestamps: true },
);

export const StartupModel = mongoose.models.Startup || mongoose.model('Startup', StartupSchema);
