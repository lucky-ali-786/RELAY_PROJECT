import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Camera, CheckCircle, FilePdf, Trash, UploadSimple } from '@phosphor-icons/react';
import FactChipsEditor from '../components/FactChipsEditor.jsx';
import UserAvatar from '../components/UserAvatar.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { api, extractApiError } from '../services/api.js';

const INDIAN_HUBS = [
  'Bengaluru',
  'Delhi NCR',
  'Mumbai',
  'Hyderabad',
  'Chennai',
  'Pune',
  'Remote',
];

const AVATAR_PRESETS = [
  { id: 'rohan', label: 'Studio Portrait 1', src: '/avatars/rohan.jpg' },
  { id: 'ananya', label: 'Studio Portrait 2', src: '/avatars/ananya.jpg' },
  { id: 'meera', label: 'Studio Portrait 3', src: '/avatars/meera.jpg' },
  { id: 'initials', label: 'Initials', src: '' },
];

function cropAndResizeAvatar(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Please choose a valid PNG, JPEG, or WebP image.'));
      img.onload = () => {
        const size = 256;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

export default function ProfilePage() {
  const { user, setUser } = useAuth();
  const navigate = useNavigate();
  const fileInputRef = useRef(null);
  const avatarInputRef = useRef(null);

  const initial = user?.profile || {};
  const [name, setName] = useState(user?.name || '');
  const [avatar, setAvatar] = useState(user?.avatar || '');
  const [college, setCollege] = useState(initial.education?.[0] || '');
  const [city, setCity] = useState(initial.city || 'Bengaluru');
  const [targetRole, setTargetRole] = useState(initial.targetRole || '');
  const [education, setEducation] = useState(initial.education || []);
  const [pastCompanies, setPastCompanies] = useState(initial.pastCompanies || []);
  const [skills, setSkills] = useState(initial.skills || []);
  const [interests, setInterests] = useState(initial.interests || []);
  const [projects, setProjects] = useState(initial.projects || []);
  const [resumeFileName, setResumeFileName] = useState(initial.resumeFileName || '');

  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [savingAvatar, setSavingAvatar] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  const syncFromUser = (updatedUser) => {
    setUser(updatedUser);
    const p = updatedUser?.profile || {};
    setName(updatedUser?.name || '');
    setAvatar(updatedUser?.avatar || '');
    setEducation(p.education || []);
    setCollege(p.education?.[0] || '');
    setPastCompanies(p.pastCompanies || []);
    setSkills(p.skills || []);
    setInterests(p.interests || []);
    setProjects(p.projects || []);
    setCity(p.city || 'Bengaluru');
    setTargetRole(p.targetRole || '');
    setResumeFileName(p.resumeFileName || '');
  };

  const persistAvatar = async (nextAvatar) => {
    setAvatar(nextAvatar);
    setSavingAvatar(true);
    setError('');
    try {
      const { data } = await api.put('/api/profile', { avatar: nextAvatar });
      setUser(data.user);
      setAvatar(data.user.avatar || '');
      setFeedback('Profile avatar updated.');
    } catch (err) {
      setError(extractApiError(err, 'Could not update your avatar.'));
    } finally {
      setSavingAvatar(false);
    }
  };

  const handleAvatarFile = async (file) => {
    if (!file) return;
    setError('');
    setFeedback('');

    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError('Please upload a PNG, JPEG, or WebP image (maximum 2 MB).');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setError('Avatar image must be 2 MB or smaller.');
      return;
    }

    try {
      const dataUrl = await cropAndResizeAvatar(file);
      await persistAvatar(dataUrl);
    } catch (err) {
      setError(err.message || 'Could not process that image.');
    } finally {
      if (avatarInputRef.current) avatarInputRef.current.value = '';
    }
  };

  const handleResumeFile = async (file) => {
    if (!file) return;
    setError('');
    setFeedback('');

    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      setError('Please upload a PDF file (maximum 2 MB).');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setError('That PDF is larger than 2 MB. Please upload a smaller file.');
      return;
    }

    const formData = new FormData();
    formData.append('resume', file);
    if (college.trim()) formData.append('college', college.trim());
    if (city.trim()) formData.append('city', city.trim());
    if (targetRole.trim()) formData.append('targetRole', targetRole.trim());

    setUploading(true);
    try {
      const { data } = await api.post('/api/profile/resume', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      syncFromUser(data.user);
      setFeedback(data.message || 'Resume parsed. Review your Fact Chips below.');
    } catch (err) {
      setError(extractApiError(err, 'Could not read that PDF resume.'));
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) handleResumeFile(file);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setError('');
    setFeedback('');
    setSaving(true);

    const mergedEducation =
      college.trim() && !education.some((item) => item.toLowerCase() === college.trim().toLowerCase())
        ? [college.trim(), ...education]
        : education;

    try {
      const { data } = await api.put('/api/profile', {
        name: name.trim() || user?.name,
        avatar,
        education: mergedEducation,
        pastCompanies,
        skills,
        interests,
        projects,
        city,
        targetRole,
        onboardingCompleted: true,
      });
      syncFromUser(data.user);
      setFeedback('Profile saved. Founder matches now reflect your updated background.');
    } catch (err) {
      setError(extractApiError(err, 'Could not save your profile.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-6 md:px-8 py-8 space-y-6">
      <header className="space-y-1">
        <h1 className="font-display text-[26px] font-semibold tracking-[-0.025em] text-[#111827] dark:text-[#F3F4F6]">
          Your Background
        </h1>
        <p className="text-[14px] text-[#4B5563] dark:text-[#9CA3AF] max-w-2xl">
          Customize your profile avatar, upload your resume, or edit the fact chips below. Relay
          uses only these exact facts to rank founders and ground every drafted email.
        </p>
      </header>

      {feedback && (
        <div className="px-4 py-3 rounded-xl bg-[#F0FDF4] dark:bg-[#052E16]/50 border border-[#BBF7D0] dark:border-[#166534] text-[13.5px] text-[#15803D] dark:text-[#86EFAC] flex items-center justify-between gap-4">
          <span className="flex items-center gap-2">
            <CheckCircle size={16} weight="fill" className="shrink-0" />
            <span>{feedback}</span>
          </span>
          <button
            type="button"
            onClick={() => navigate('/discover')}
            className="text-[13px] font-semibold underline whitespace-nowrap"
          >
            View Matches
          </button>
        </div>
      )}

      {error && (
        <div className="px-4 py-3 rounded-xl bg-[#FEF2F2] dark:bg-[#450A0A]/50 border border-[#FECACA] dark:border-[#7F1D1D] text-[13.5px] text-[#B91C1C] dark:text-[#FCA5A5]">
          {error}
        </div>
      )}

      <section className="bg-white dark:bg-[#12151C] border border-[#E2E5EC] dark:border-[#252A36] rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div className="flex items-center gap-4">
            <UserAvatar src={avatar} name={name || user?.name} size="xl" />
            <div className="space-y-1">
              <h2 className="font-display text-[16px] font-semibold text-[#111827] dark:text-[#F3F4F6]">
                Profile Avatar
              </h2>
              <p className="text-[13px] text-[#4B5563] dark:text-[#9CA3AF]">
                Upload a square photo or select one of the studio portraits below.
              </p>
              <p className="font-mono-data text-[12px] text-[#6B7280] dark:text-[#9CA3AF]">
                {user?.email}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <input
              ref={avatarInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              id="avatar-image-upload"
              className="sr-only"
              onChange={(e) => handleAvatarFile(e.target.files?.[0])}
            />
            <label
              htmlFor="avatar-image-upload"
              className="h-9 px-3.5 rounded-lg border border-[#E2E5EC] dark:border-[#252A36] bg-[#F6F7F9] dark:bg-[#1A1E28] hover:bg-[#EEF0F4] dark:hover:bg-[#252A36] text-[13px] font-medium text-[#111827] dark:text-[#F3F4F6] cursor-pointer transition-colors inline-flex items-center gap-2 whitespace-nowrap"
            >
              <Camera size={15} weight="regular" />
              <span>{savingAvatar ? 'Updating...' : 'Upload photo'}</span>
            </label>

            {avatar && (
              <button
                type="button"
                disabled={savingAvatar}
                onClick={() => persistAvatar('')}
                className="h-9 px-3 rounded-lg border border-[#E2E5EC] dark:border-[#252A36] text-[13px] font-medium text-[#6B7280] hover:text-[#B91C1C] dark:hover:text-[#FB7185] transition-colors inline-flex items-center gap-1.5"
              >
                <Trash size={14} weight="regular" />
                <span>Remove</span>
              </button>
            )}
          </div>
        </div>

        <div className="pt-4 border-t border-[#E2E5EC] dark:border-[#252A36] flex flex-wrap items-center gap-3">
          <span className="text-[12.5px] font-medium text-[#6B7280] dark:text-[#9CA3AF] mr-1">
            Presets
          </span>
          {AVATAR_PRESETS.map((preset) => {
            const active = avatar === preset.src;
            return (
              <button
                key={preset.id}
                type="button"
                disabled={savingAvatar}
                onClick={() => persistAvatar(preset.src)}
                aria-label={`Choose ${preset.label}`}
                aria-pressed={active}
                className={`p-1 rounded-full transition-all ${
                  active
                    ? 'ring-2 ring-[#1D4ED8] dark:ring-[#3B82F6] ring-offset-2 ring-offset-white dark:ring-offset-[#12151C]'
                    : 'opacity-80 hover:opacity-100'
                }`}
              >
                <UserAvatar src={preset.src} name={name || user?.name} size="md" />
              </button>
            );
          })}
        </div>
      </section>

      <section className="bg-white dark:bg-[#12151C] border border-[#E2E5EC] dark:border-[#252A36] rounded-xl p-6 space-y-4">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div>
            <h2 className="font-display text-[16px] font-semibold text-[#111827] dark:text-[#F3F4F6]">
              Resume PDF
            </h2>
            <p className="text-[13.5px] text-[#4B5563] dark:text-[#9CA3AF] mt-0.5">
              Drop a PDF (up to 2 MB) to automatically extract education, past roles, skills, and projects.
            </p>
          </div>
          {resumeFileName && (
            <span className="inline-flex items-center gap-1.5 text-[12.5px] text-[#4B5563] dark:text-[#9CA3AF] font-mono-data">
              <FilePdf size={15} weight="regular" className="text-[#1D4ED8] dark:text-[#60A5FA]" />
              {resumeFileName}
            </span>
          )}
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          className={`rounded-xl border border-dashed p-6 text-center transition-colors ${
            dragging
              ? 'border-[#1D4ED8] bg-[#EFF6FF]/60 dark:border-[#3B82F6] dark:bg-[#1E3A8A]/20'
              : 'border-[#CBD2DF] dark:border-[#252A36] bg-[#F6F7F9]/70 dark:bg-[#0B0D12]/60 hover:border-[#94A3B8] dark:hover:border-[#363D4E]'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="application/pdf,.pdf"
            className="sr-only"
            id="resume-pdf-upload"
            onChange={(e) => handleResumeFile(e.target.files?.[0])}
          />
          <UploadSimple size={22} weight="regular" className="mx-auto text-[#6B7280]" />
          <p className="mt-2 text-[14px] font-medium text-[#111827] dark:text-[#F3F4F6]">
            {uploading ? 'Extracting facts from your resume...' : 'Drag and drop your PDF resume here'}
          </p>
          <p className="mt-1 font-mono-data text-[12px] text-[#6B7280]">PDF only · Maximum 2 MB</p>
          <label
            htmlFor="resume-pdf-upload"
            className="mt-4 inline-flex items-center justify-center h-9 px-4 rounded-lg border border-[#E2E5EC] dark:border-[#252A36] bg-white dark:bg-[#1A1E28] hover:bg-[#F0F2F6] dark:hover:bg-[#252A36] text-[13px] font-medium text-[#111827] dark:text-[#F3F4F6] cursor-pointer transition-colors"
          >
            Choose PDF file
          </label>
        </div>
      </section>

      <form onSubmit={handleSave} className="space-y-6">
        <section className="bg-white dark:bg-[#12151C] border border-[#E2E5EC] dark:border-[#252A36] rounded-xl p-6 space-y-5">
          <h2 className="font-display text-[16px] font-semibold text-[#111827] dark:text-[#F3F4F6]">
            Context &amp; Goals
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="profile-name"
                className="text-[13px] font-medium text-[#111827] dark:text-[#E5E7EB]"
              >
                Full name
              </label>
              <input
                id="profile-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-white dark:bg-[#1A1E28] border border-[#E2E5EC] dark:border-[#252A36] text-[14px] text-[#111827] dark:text-[#F3F4F6] focus:border-[#1D4ED8] dark:focus:border-[#3B82F6] focus:outline-none transition-colors"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="profile-college"
                className="text-[13px] font-medium text-[#111827] dark:text-[#E5E7EB]"
              >
                College / Alma Mater
              </label>
              <input
                id="profile-college"
                type="text"
                value={college}
                onChange={(e) => setCollege(e.target.value)}
                placeholder="e.g., IIT Bombay, BITS Pilani"
                className="w-full h-10 px-3 rounded-lg bg-white dark:bg-[#1A1E28] border border-[#E2E5EC] dark:border-[#252A36] text-[14px] text-[#111827] dark:text-[#F3F4F6] placeholder:text-[#6B7280] focus:border-[#1D4ED8] dark:focus:border-[#3B82F6] focus:outline-none transition-colors"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="profile-city"
                className="text-[13px] font-medium text-[#111827] dark:text-[#E5E7EB]"
              >
                City / Preferred Hub
              </label>
              <select
                id="profile-city"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-white dark:bg-[#1A1E28] border border-[#E2E5EC] dark:border-[#252A36] text-[14px] text-[#111827] dark:text-[#F3F4F6] focus:border-[#1D4ED8] dark:focus:border-[#3B82F6] focus:outline-none transition-colors"
              >
                {INDIAN_HUBS.map((hub) => (
                  <option key={hub} value={hub}>
                    {hub}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="profile-goal"
              className="text-[13px] font-medium text-[#111827] dark:text-[#E5E7EB]"
            >
              What you&apos;re building or looking for
            </label>
            <textarea
              id="profile-goal"
              rows={2}
              value={targetRole}
              onChange={(e) => setTargetRole(e.target.value)}
              placeholder="1–2 sentences on the roles, problems, or teams you want to join."
              className="w-full p-3 rounded-lg bg-white dark:bg-[#1A1E28] border border-[#E2E5EC] dark:border-[#252A36] text-[14px] text-[#111827] dark:text-[#F3F4F6] placeholder:text-[#6B7280] focus:border-[#1D4ED8] dark:focus:border-[#3B82F6] focus:outline-none resize-none transition-colors"
            />
          </div>
        </section>

        <section className="bg-white dark:bg-[#12151C] border border-[#E2E5EC] dark:border-[#252A36] rounded-xl p-6 space-y-6">
          <div>
            <h2 className="font-display text-[16px] font-semibold text-[#111827] dark:text-[#F3F4F6]">
              Fact Chips
            </h2>
            <p className="text-[13.5px] text-[#4B5563] dark:text-[#9CA3AF] mt-0.5">
              Only these verified facts are used to compute match scores and personalize outreach.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <FactChipsEditor
              label="Education"
              items={education}
              onChange={setEducation}
              placeholder="e.g., IIT Delhi"
            />
            <FactChipsEditor
              label="Past companies & internships"
              items={pastCompanies}
              onChange={setPastCompanies}
              placeholder="e.g., Razorpay, Swiggy"
            />
            <FactChipsEditor
              label="Skills & stack"
              items={skills}
              onChange={setSkills}
              placeholder="e.g., Rust, Go, PostgreSQL"
            />
            <FactChipsEditor
              label="Interests & domains"
              items={interests}
              onChange={setInterests}
              placeholder="e.g., Distributed Systems, Voice AI"
            />
          </div>

          <div className="pt-5 border-t border-[#E2E5EC] dark:border-[#252A36]">
            <FactChipsEditor
              label="Notable projects"
              helper="Short 1-line descriptions work best in cold emails"
              items={projects}
              onChange={setProjects}
              placeholder="e.g., Built an open-source Postgres query profiler in Go"
              maxItems={6}
            />
          </div>
        </section>

        <div className="flex items-center justify-end">
          <button
            type="submit"
            disabled={saving}
            className="h-10 px-5 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8] text-white text-[14px] font-medium transition-colors disabled:opacity-60"
          >
            {saving ? 'Saving profile...' : 'Save Profile & Update Matches'}
          </button>
        </div>
      </form>
    </div>
  );
}
