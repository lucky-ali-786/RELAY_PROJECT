import mongoose from 'mongoose';

const UserProfileSchema = new mongoose.Schema(
  {
    education: { type: [String], default: [] },
    pastCompanies: { type: [String], default: [] },
    skills: { type: [String], default: [] },
    projects: { type: [String], default: [] },
    interests: { type: [String], default: [] },
    city: { type: String, default: '' },
    targetRole: { type: String, default: '' },
    rawCvText: { type: String, default: '' },
    resumeFileName: { type: String, default: '' },
  },
  { _id: false },
);

const UserSchema = new mongoose.Schema(
  {
    googleId: { type: String, index: true, sparse: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    avatar: { type: String, default: '' },
    isDemo: { type: Boolean, default: false },
    onboardingCompleted: { type: Boolean, default: false },
    googleTokensEncrypted: { type: String, default: null },
    profile: { type: UserProfileSchema, default: () => ({}) },
    embedding: { type: [Number], default: [] },
  },
  { timestamps: true },
);

export const UserModel = mongoose.models.User || mongoose.model('User', UserSchema);
