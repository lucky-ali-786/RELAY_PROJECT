import mongoose from 'mongoose';

const FounderSchema = new mongoose.Schema(
  {
    startupId: { type: mongoose.Schema.Types.ObjectId, ref: 'Startup', required: true, index: true },
    name: { type: String, required: true, trim: true },
    role: { type: String, required: true, trim: true },
    bio: { type: String, default: '' },
    educationTags: { type: [String], default: [] },
    pastCompanies: { type: [String], default: [] },
    interestTags: { type: [String], default: [] },
    city: { type: String, required: true, index: true },
    inferredEmail: { type: String, required: true, lowercase: true, trim: true },
    emailConfidence: {
      type: String,
      enum: ['VERIFIED_MX', 'CATCH_ALL', 'PATTERN_INFERRED'],
      default: 'VERIFIED_MX',
    },
    embedding: { type: [Number], default: [] },
  },
  { timestamps: true },
);

export const FounderModel = mongoose.models.Founder || mongoose.model('Founder', FounderSchema);
