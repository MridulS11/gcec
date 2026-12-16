"use client";

import { useCallback, useEffect, useState } from "react";

interface TranscriptDoc {
  name: string;
  sizeBytes: number;
  mimeType: string;
  url: string;
}

interface SubjectRow {
  subject: string;
  score: string;
}

interface StudentProfile {
  id: number;
  applicantId: string;
  fullName: string;
  email: string;
  isValidated: boolean;
  coursePreference: string;
}

const MAX_FILE_BYTES = 5 * 1024 * 1024;

export function StudentOnboardingForm() {
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Section 1: Personal Information
  const [fullName, setFullName] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [nationality, setNationality] = useState("");
  const [passportNo, setPassportNo] = useState("");
  const [phone, setPhone] = useState("");

  // Section 2: Academic Information
  const [qualificationLevel, setQualificationLevel] = useState<
    "SECONDARY_SCHOOL" | "GRADUATION"
  >("SECONDARY_SCHOOL");
  const [institutionName, setInstitutionName] = useState("");
  const [graduationYear, setGraduationYear] = useState("");
  const [overallScore, setOverallScore] = useState("");
  const [subjects, setSubjects] = useState<SubjectRow[]>([
    { subject: "", score: "" },
  ]);
  const [transcript, setTranscript] = useState<TranscriptDoc | null>(null);
  const [uploading, setUploading] = useState(false);

  const loadProfile = useCallback(async () => {
    try {
      const res = await fetch("/api/student/profile");
      const data = await res.json();
      if (res.ok) {
        setProfile(data.profile ?? null);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  async function handleTranscriptUpload(e: React.ChangeEvent<HTMLInputElement>) {
    setError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > MAX_FILE_BYTES) {
      setError(`"${file.name}" exceeds the 5 MB maximum file size.`);
      e.target.value = "";
      return;
    }

    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/student/upload", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to upload transcript.");
        return;
      }
      setTranscript(data.transcript);
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  function updateSubject(index: number, field: keyof SubjectRow, val: string) {
    setSubjects((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, [field]: val } : row)),
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!transcript) {
      setError("Please upload your report card or transcript (max 5 MB).");
      return;
    }

    const validSubjects = subjects.filter(
      (s) => s.subject.trim() && s.score.trim(),
    );
    if (validSubjects.length === 0) {
      setError("Please enter at least one opted subject and its score.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/student/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          personal: {
            fullName,
            dateOfBirth,
            nationality,
            passportNo,
            phone,
          },
          academic: {
            qualificationLevel,
            institutionName,
            graduationYear,
            overallScore,
            subjects: validSubjects,
            transcript,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to submit student profile.");
        return;
      }
      setProfile(data.profile);
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
        Loading student profile...
      </div>
    );
  }

  if (profile) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span
              className={`rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-wider ${
                profile.isValidated
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-amber-100 text-amber-900"
              }`}
            >
              {profile.isValidated ? "Validated Profile" : "Pending Validation"}
            </span>
            <h2 className="font-display mt-2 text-xl font-semibold text-[#0B1F3A]">
              {profile.fullName}
            </h2>
            <p className="text-xs text-slate-500">{profile.email}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-right">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Applicant ID
            </p>
            <p className="font-mono text-sm font-bold text-[#0B1F3A]">
              {profile.applicantId}
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs sm:p-8"
    >
      <div className="border-b border-slate-100 pb-4">
        <span className="rounded-md bg-blue-50 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-blue-800">
          Student Sign-Up Registration Form
        </span>
        <h2 className="font-display mt-2 text-xl font-semibold text-[#0B1F3A]">
          Complete Personal &amp; Academic Details
        </h2>
        <p className="mt-1 text-xs text-slate-600">
          Submit your personal details, secondary school or graduation scores
          with opted subjects, and your report card/transcript (max 5 MB).
        </p>
      </div>

      {error && (
        <p className="rounded-lg bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700">
          {error}
        </p>
      )}

      {/* Section 1: Personal */}
      <div className="space-y-4">
        <h3 className="text-sm font-bold uppercase tracking-wider text-[#0B1F3A]">
          1. Personal Information
        </h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Full Name
            </label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="As on passport / national ID"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Date of Birth
            </label>
            <input
              type="date"
              required
              value={dateOfBirth}
              onChange={(e) => setDateOfBirth(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Nationality
            </label>
            <input
              type="text"
              required
              value={nationality}
              onChange={(e) => setNationality(e.target.value)}
              placeholder="e.g. Nepal"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Passport / National ID Number
            </label>
            <input
              type="text"
              required
              value={passportNo}
              onChange={(e) => setPassportNo(e.target.value)}
              placeholder="e.g. NP-8842109"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700">
              Contact Phone Number
            </label>
            <input
              type="tel"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+977-9801234567"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Section 2: Academic */}
      <div className="space-y-4 border-t border-slate-200 pt-5">
        <h3 className="text-sm font-bold uppercase tracking-wider text-[#0B1F3A]">
          2. Academic Information (Secondary School / Graduation)
        </h3>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Qualification Level
            </label>
            <select
              value={qualificationLevel}
              onChange={(e) =>
                setQualificationLevel(
                  e.target.value as "SECONDARY_SCHOOL" | "GRADUATION",
                )
              }
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
            >
              <option value="SECONDARY_SCHOOL">Secondary School</option>
              <option value="GRADUATION">Graduation (if applicable)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              School / University Name
            </label>
            <input
              type="text"
              required
              value={institutionName}
              onChange={(e) => setInstitutionName(e.target.value)}
              placeholder="Institution attended"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Passing / Graduation Year
            </label>
            <input
              type="text"
              required
              value={graduationYear}
              onChange={(e) => setGraduationYear(e.target.value)}
              placeholder="e.g. 2025"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Overall Score / GPA / Percentage
            </label>
            <input
              type="text"
              required
              value={overallScore}
              onChange={(e) => setOverallScore(e.target.value)}
              placeholder="e.g. 94.5% or 3.85 / 4.00"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
            />
          </div>
        </div>

        {/* Opted Subjects & Scores */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-slate-700">
              Opted Subjects &amp; Scores
            </label>
            <button
              type="button"
              onClick={() =>
                setSubjects((prev) => [...prev, { subject: "", score: "" }])
              }
              className="text-xs font-bold text-blue-700 hover:underline"
            >
              + Add Subject
            </button>
          </div>

          <div className="space-y-2">
            {subjects.map((row, idx) => (
              <div key={idx} className="flex gap-2">
                <input
                  type="text"
                  required
                  value={row.subject}
                  onChange={(e) =>
                    updateSubject(idx, "subject", e.target.value)
                  }
                  placeholder="Subject (e.g. Mathematics)"
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  required
                  value={row.score}
                  onChange={(e) => updateSubject(idx, "score", e.target.value)}
                  placeholder="Score / Grade (e.g. 98/100)"
                  className="w-36 rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
                {subjects.length > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      setSubjects((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="rounded-lg border border-slate-200 px-2.5 text-xs text-slate-500 hover:bg-slate-50"
                  >
                    ✕
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Report Card / Transcript Upload (max 5 MB) */}
        <div>
          <label className="block text-xs font-semibold text-slate-700">
            Report Card / Transcript Upload (PDF, JPG, PNG — max 5 MB)
          </label>
          <input
            type="file"
            accept=".pdf,image/jpeg,image/png,image/webp"
            onChange={handleTranscriptUpload}
            disabled={uploading}
            className="mt-1.5 block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-blue-50 file:px-4 file:py-2 file:text-xs file:font-semibold file:text-blue-700 hover:file:bg-blue-100"
          />
          {uploading && (
            <p className="mt-1 text-xs text-blue-700">Uploading transcript...</p>
          )}
          {transcript && (
            <p className="mt-1.5 text-xs font-semibold text-emerald-700">
              Uploaded: {transcript.name} (
              {(transcript.sizeBytes / (1024 * 1024)).toFixed(2)} MB)
            </p>
          )}
        </div>
      </div>

      <button
        type="submit"
        disabled={submitting || uploading}
        className="rounded-lg bg-[#0B1F3A] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#14325c] disabled:opacity-50"
      >
        {submitting ? "Submitting Profile..." : "Submit Registration Form"}
      </button>
    </form>
  );
}
