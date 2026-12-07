import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { isMongoConnected } from './db.js';
import { UserModel } from '../models/User.js';
import { StartupModel } from '../models/Startup.js';
import { FounderModel } from '../models/Founder.js';
import { OutreachModel } from '../models/Outreach.js';

const DATA_DIR = path.resolve(process.cwd(), '.data');
const STORE_FILE = path.join(DATA_DIR, 'relay-store.json');

let memoryStore = null;

function createEmptyStore() {
  return {
    users: [],
    startups: [],
    founders: [],
    outreaches: [],
    dlq: [],
  };
}

function loadLocalStore() {
  if (memoryStore) return memoryStore;
  try {
    if (fs.existsSync(STORE_FILE)) {
      const raw = fs.readFileSync(STORE_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      memoryStore = {
        ...createEmptyStore(),
        ...parsed,
      };
      return memoryStore;
    }
  } catch {
  }
  memoryStore = createEmptyStore();
  return memoryStore;
}

function persistLocalStore() {
  if (!memoryStore) return;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmpFile = `${STORE_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(memoryStore, null, 2), 'utf8');
    fs.renameSync(tmpFile, STORE_FILE);
  } catch {
  }
}

function generateId() {
  return crypto.randomBytes(12).toString('hex');
}

function normalizeDoc(doc) {
  if (!doc) return null;
  const plain = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  if (plain._id) plain._id = String(plain._id);
  if (plain.startupId && typeof plain.startupId === 'object' && plain.startupId._id) {
    plain.startupId = normalizeDoc(plain.startupId);
  } else if (plain.startupId) {
    plain.startupId = String(plain.startupId);
  }
  if (plain.founderId && typeof plain.founderId === 'object' && plain.founderId._id) {
    plain.founderId = normalizeDoc(plain.founderId);
  } else if (plain.founderId) {
    plain.founderId = String(plain.founderId);
  }
  if (plain.userId) plain.userId = String(plain.userId);
  return plain;
}

export const UsersRepo = {
  async findById(id) {
    if (!id) return null;
    if (isMongoConnected()) {
      const doc = await UserModel.findById(id).lean();
      return normalizeDoc(doc);
    }
    const store = loadLocalStore();
    return store.users.find((u) => String(u._id) === String(id)) || null;
  },

  async findByEmail(email) {
    const clean = String(email || '').toLowerCase().trim();
    if (!clean) return null;
    if (isMongoConnected()) {
      const doc = await UserModel.findOne({ email: clean }).lean();
      return normalizeDoc(doc);
    }
    const store = loadLocalStore();
    return store.users.find((u) => u.email === clean) || null;
  },

  async findByGoogleId(googleId) {
    if (!googleId) return null;
    if (isMongoConnected()) {
      const doc = await UserModel.findOne({ googleId }).lean();
      return normalizeDoc(doc);
    }
    const store = loadLocalStore();
    return store.users.find((u) => u.googleId === googleId) || null;
  },

  async create(data) {
    if (isMongoConnected()) {
      const doc = await UserModel.create(data);
      return normalizeDoc(doc);
    }
    const store = loadLocalStore();
    const now = new Date().toISOString();
    const record = {
      _id: generateId(),
      googleId: null,
      avatar: '',
      isDemo: false,
      onboardingCompleted: false,
      googleTokensEncrypted: null,
      embedding: [],
      ...data,
      email: String(data.email || '').toLowerCase().trim(),
      profile: {
        education: [],
        pastCompanies: [],
        skills: [],
        projects: [],
        interests: [],
        city: '',
        targetRole: '',
        rawCvText: '',
        resumeFileName: '',
        ...(data.profile || {}),
      },
      createdAt: now,
      updatedAt: now,
    };
    store.users.push(record);
    persistLocalStore();
    return record;
  },

  async updateById(id, patch) {
    if (isMongoConnected()) {
      const doc = await UserModel.findByIdAndUpdate(id, { $set: patch }, { new: true }).lean();
      return normalizeDoc(doc);
    }
    const store = loadLocalStore();
    const idx = store.users.findIndex((u) => String(u._id) === String(id));
    if (idx === -1) return null;
    const existing = store.users[idx];
    const updated = {
      ...existing,
      ...patch,
      profile: patch.profile
        ? { ...existing.profile, ...patch.profile }
        : existing.profile,
      updatedAt: new Date().toISOString(),
    };
    store.users[idx] = updated;
    persistLocalStore();
    return updated;
  },
};

export const StartupsRepo = {
  async count() {
    if (isMongoConnected()) {
      return StartupModel.countDocuments();
    }
    return loadLocalStore().startups.length;
  },

  async findAll() {
    if (isMongoConnected()) {
      const docs = await StartupModel.find({}).lean();
      return docs.map(normalizeDoc);
    }
    return [...loadLocalStore().startups];
  },

  async findById(id) {
    if (isMongoConnected()) {
      const doc = await StartupModel.findById(id).lean();
      return normalizeDoc(doc);
    }
    return loadLocalStore().startups.find((s) => String(s._id) === String(id)) || null;
  },

  async findBySlug(slug) {
    if (isMongoConnected()) {
      const doc = await StartupModel.findOne({ slug }).lean();
      return normalizeDoc(doc);
    }
    return loadLocalStore().startups.find((s) => s.slug === slug) || null;
  },

  async upsertBySlug(slug, data) {
    if (isMongoConnected()) {
      const doc = await StartupModel.findOneAndUpdate(
        { slug },
        { $set: { ...data, slug } },
        { upsert: true, new: true },
      ).lean();
      return normalizeDoc(doc);
    }
    const store = loadLocalStore();
    const idx = store.startups.findIndex((s) => s.slug === slug);
    const now = new Date().toISOString();
    if (idx === -1) {
      const record = {
        _id: generateId(),
        openRoles: [],
        source: 'curated',
        mxValid: true,
        mailProvider: 'google-workspace',
        ...data,
        slug,
        createdAt: now,
        updatedAt: now,
      };
      store.startups.push(record);
      persistLocalStore();
      return record;
    }
    store.startups[idx] = {
      ...store.startups[idx],
      ...data,
      slug,
      updatedAt: now,
    };
    persistLocalStore();
    return store.startups[idx];
  },
};

export const FoundersRepo = {
  async count() {
    if (isMongoConnected()) {
      return FounderModel.countDocuments();
    }
    return loadLocalStore().founders.length;
  },

  async findAllWithStartup() {
    if (isMongoConnected()) {
      const docs = await FounderModel.find({}).populate('startupId').lean();
      return docs.map((d) => {
        const norm = normalizeDoc(d);
        return {
          ...norm,
          startup: norm.startupId && typeof norm.startupId === 'object' ? norm.startupId : null,
          startupId: norm.startupId && typeof norm.startupId === 'object' ? norm.startupId._id : norm.startupId,
        };
      });
    }
    const store = loadLocalStore();
    const startupMap = new Map(store.startups.map((s) => [String(s._id), s]));
    return store.founders.map((f) => ({
      ...f,
      startup: startupMap.get(String(f.startupId)) || null,
    }));
  },

  async findByIdWithStartup(id) {
    if (isMongoConnected()) {
      const doc = await FounderModel.findById(id).populate('startupId').lean();
      if (!doc) return null;
      const norm = normalizeDoc(doc);
      return {
        ...norm,
        startup: norm.startupId && typeof norm.startupId === 'object' ? norm.startupId : null,
        startupId: norm.startupId && typeof norm.startupId === 'object' ? norm.startupId._id : norm.startupId,
      };
    }
    const store = loadLocalStore();
    const founder = store.founders.find((f) => String(f._id) === String(id));
    if (!founder) return null;
    const startup = store.startups.find((s) => String(s._id) === String(founder.startupId)) || null;
    return { ...founder, startup };
  },

  async upsertByEmail(inferredEmail, data) {
    const cleanEmail = String(inferredEmail || '').toLowerCase().trim();
    if (isMongoConnected()) {
      const doc = await FounderModel.findOneAndUpdate(
        { inferredEmail: cleanEmail },
        { $set: { ...data, inferredEmail: cleanEmail } },
        { upsert: true, new: true },
      ).lean();
      return normalizeDoc(doc);
    }
    const store = loadLocalStore();
    const idx = store.founders.findIndex((f) => f.inferredEmail === cleanEmail);
    const now = new Date().toISOString();
    if (idx === -1) {
      const record = {
        _id: generateId(),
        educationTags: [],
        pastCompanies: [],
        interestTags: [],
        emailConfidence: 'VERIFIED_MX',
        embedding: [],
        ...data,
        inferredEmail: cleanEmail,
        createdAt: now,
        updatedAt: now,
      };
      store.founders.push(record);
      persistLocalStore();
      return record;
    }
    store.founders[idx] = {
      ...store.founders[idx],
      ...data,
      inferredEmail: cleanEmail,
      updatedAt: now,
    };
    persistLocalStore();
    return store.founders[idx];
  },
};

export const OutreachRepo = {
  async findByUser(userId) {
    if (isMongoConnected()) {
      const docs = await OutreachModel.find({ userId })
        .populate('founderId')
        .populate('startupId')
        .sort({ updatedAt: -1 })
        .lean();
      return docs.map((d) => {
        const norm = normalizeDoc(d);
        return {
          ...norm,
          founder: norm.founderId && typeof norm.founderId === 'object' ? norm.founderId : null,
          founderId: norm.founderId && typeof norm.founderId === 'object' ? norm.founderId._id : norm.founderId,
          startup: norm.startupId && typeof norm.startupId === 'object' ? norm.startupId : null,
          startupId: norm.startupId && typeof norm.startupId === 'object' ? norm.startupId._id : norm.startupId,
        };
      });
    }
    const store = loadLocalStore();
    const founderMap = new Map(store.founders.map((f) => [String(f._id), f]));
    const startupMap = new Map(store.startups.map((s) => [String(s._id), s]));
    return store.outreaches
      .filter((o) => String(o.userId) === String(userId))
      .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt))
      .map((o) => ({
        ...o,
        founder: founderMap.get(String(o.founderId)) || null,
        startup: startupMap.get(String(o.startupId)) || null,
      }));
  },

  async findById(id) {
    if (isMongoConnected()) {
      const doc = await OutreachModel.findById(id).populate('founderId').populate('startupId').lean();
      if (!doc) return null;
      const norm = normalizeDoc(doc);
      return {
        ...norm,
        founder: norm.founderId && typeof norm.founderId === 'object' ? norm.founderId : null,
        founderId: norm.founderId && typeof norm.founderId === 'object' ? norm.founderId._id : norm.founderId,
        startup: norm.startupId && typeof norm.startupId === 'object' ? norm.startupId : null,
        startupId: norm.startupId && typeof norm.startupId === 'object' ? norm.startupId._id : norm.startupId,
      };
    }
    const store = loadLocalStore();
    const item = store.outreaches.find((o) => String(o._id) === String(id));
    if (!item) return null;
    const founder = store.founders.find((f) => String(f._id) === String(item.founderId)) || null;
    const startup = store.startups.find((s) => String(s._id) === String(item.startupId)) || null;
    return { ...item, founder, startup };
  },

  async findByUserAndFounder(userId, founderId) {
    if (isMongoConnected()) {
      const doc = await OutreachModel.findOne({ userId, founderId }).lean();
      return normalizeDoc(doc);
    }
    const store = loadLocalStore();
    return (
      store.outreaches.find(
        (o) => String(o.userId) === String(userId) && String(o.founderId) === String(founderId),
      ) || null
    );
  },

  async create(data) {
    if (isMongoConnected()) {
      const doc = await OutreachModel.create(data);
      return this.findById(doc._id);
    }
    const store = loadLocalStore();
    const now = new Date().toISOString();
    const record = {
      _id: generateId(),
      matchScore: 0,
      matchReasons: [],
      usedFacts: [],
      tone: 'DIRECT_BUILDER',
      subject: '',
      body: '',
      followUpEnabled: false,
      followUpDelayDays: 3,
      followUpBody: '',
      followUpJobId: null,
      followUpStatus: 'NONE',
      followUpSentAt: null,
      status: 'DRAFT',
      jobId: null,
      sentAt: null,
      scheduledFor: null,
      actualRecipient: '',
      intendedRecipient: '',
      previewUrl: '',
      errorMessage: '',
      dlqRecordedAt: null,
      ...data,
      createdAt: now,
      updatedAt: now,
    };
    store.outreaches.push(record);
    persistLocalStore();
    return this.findById(record._id);
  },

  async updateById(id, patch) {
    if (isMongoConnected()) {
      await OutreachModel.findByIdAndUpdate(id, { $set: patch }, { new: true }).lean();
      return this.findById(id);
    }
    const store = loadLocalStore();
    const idx = store.outreaches.findIndex((o) => String(o._id) === String(id));
    if (idx === -1) return null;
    store.outreaches[idx] = {
      ...store.outreaches[idx],
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    persistLocalStore();
    return this.findById(id);
  },

  async deleteById(id, userId) {
    if (isMongoConnected()) {
      const res = await OutreachModel.deleteOne({ _id: id, userId });
      return res.deletedCount > 0;
    }
    const store = loadLocalStore();
    const before = store.outreaches.length;
    store.outreaches = store.outreaches.filter(
      (o) => !(String(o._id) === String(id) && String(o.userId) === String(userId)),
    );
    persistLocalStore();
    return store.outreaches.length < before;
  },
};

export const DlqRepo = {
  record(entry) {
    const store = loadLocalStore();
    store.dlq.push({
      id: generateId(),
      recordedAt: new Date().toISOString(),
      ...entry,
    });
    if (store.dlq.length > 200) {
      store.dlq = store.dlq.slice(-200);
    }
    persistLocalStore();
  },
};
