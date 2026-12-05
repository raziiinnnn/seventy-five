/**
 * OnboardingModal — First-Run Setup & Profile Editor (Step 8).
 *
 * Lets the student configure their Name, Department, Branch, and Semester,
 * and provides quick-start action cards to Scan ETLAB screenshots or Paste a template.
 */

import { useState, useEffect } from "react";
import {
  X,
  Camera,
  Share2,
  CheckCircle2,
  Save,
  GraduationCap,
} from "lucide-react";
import { useProfile } from "@/hooks/useAttendanceStore";
import { saveStudentProfile } from "@/db/dlActions";

interface OnboardingModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenSyncModal?: (() => void) | undefined;
  onSwitchToSettings?: (() => void) | undefined;
}

export function OnboardingModal({
  isOpen,
  onClose,
  onOpenSyncModal,
  onSwitchToSettings,
}: OnboardingModalProps) {
  const profile = useProfile();

  const [name, setName] = useState("");
  const [department, setDepartment] = useState("Computer Science & Engineering");
  const [branch, setBranch] = useState("CSE-AI");
  const [semester, setSemester] = useState(5);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (profile) {
      setName(profile.name ?? "");
      setDepartment(profile.department ?? "Computer Science & Engineering");
      setBranch(profile.branch ?? "CSE-AI");
      setSemester(profile.semester ?? 5);
    }
  }, [profile]);

  if (!isOpen) return null;

  async function handleSave(e?: React.FormEvent) {
    if (e) e.preventDefault();
    setSaving(true);
    try {
      await saveStudentProfile({
        name,
        department,
        branch,
        semester,
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      style={{ backgroundColor: "var(--bg-backdrop)" }}
    >
      <div
        className="w-full sm:max-w-[460px] max-h-[90dvh] flex flex-col overflow-hidden"
        style={{
          backgroundColor: "var(--bg-card)",
          border: "1px solid var(--border-hairline)",
          borderRadius: "var(--radius-tile)",
        }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between px-5 py-4 shrink-0"
          style={{ borderBottom: "1px solid var(--divider-inset)" }}
        >
          <div className="flex items-center gap-3">
            <div
              className="w-10 h-10 rounded-full flex items-center justify-center shrink-0"
              style={{
                backgroundColor: "var(--accent-lime)",
                color: "var(--text-on-lime)",
              }}
            >
              <GraduationCap size={18} strokeWidth={1.75} />
            </div>
            <div>
              <h2
                className="font-bold tracking-tight"
                style={{ fontSize: "var(--text-heading)", color: "var(--text-main)" }}
              >
                Student profile
              </h2>
              <p className="text-[13px]" style={{ color: "var(--text-secondary)" }}>
                Stored offline on this device
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile modal"
            className="flex items-center justify-center rounded-full shrink-0 transition-opacity active:opacity-80"
            style={{
              width: "44px",
              height: "44px",
              backgroundColor: "var(--bg-raised)",
              color: "var(--text-main)",
            }}
          >
            <X size={18} strokeWidth={1.75} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          <form onSubmit={handleSave} className="space-y-3.5">
            <div className="space-y-1.5">
              <label
                className="block text-[13px] font-medium"
                style={{ color: "var(--text-secondary)" }}
              >
                Your name (optional)
              </label>
              <input
                type="text"
                placeholder="e.g. Alex"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-2xl px-3.5 font-medium focus:outline-none"
                style={{
                  minHeight: "44px",
                  fontSize: "var(--text-row)",
                  backgroundColor: "var(--bg-raised)",
                  border: "1px solid var(--border-hairline)",
                  color: "var(--text-main)",
                }}
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1.5">
                <label
                  className="block text-[13px] font-medium"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Branch
                </label>
                <input
                  type="text"
                  placeholder="e.g. CSE-AI, ECE"
                  value={branch}
                  onChange={(e) => setBranch(e.target.value)}
                  className="w-full rounded-2xl px-3.5 font-medium focus:outline-none"
                  style={{
                    minHeight: "44px",
                    fontSize: "var(--text-row)",
                    backgroundColor: "var(--bg-raised)",
                    border: "1px solid var(--border-hairline)",
                    color: "var(--text-main)",
                  }}
                />
              </div>

              <div className="space-y-1.5">
                <label
                  className="block text-[13px] font-medium"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Semester (1–8)
                </label>
                <select
                  value={semester}
                  onChange={(e) => setSemester(Number(e.target.value))}
                  className="w-full rounded-2xl px-3.5 font-medium focus:outline-none"
                  style={{
                    minHeight: "44px",
                    fontSize: "var(--text-row)",
                    backgroundColor: "var(--bg-raised)",
                    border: "1px solid var(--border-hairline)",
                    color: "var(--text-main)",
                  }}
                >
                  {[1, 2, 3, 4, 5, 6, 7, 8].map((sem) => (
                    <option key={sem} value={sem}>
                      Semester {sem}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                className="block text-[13px] font-medium"
                style={{ color: "var(--text-secondary)" }}
              >
                Department
              </label>
              <input
                type="text"
                placeholder="e.g. Computer Science & Engineering"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="w-full rounded-2xl px-3.5 font-medium focus:outline-none"
                style={{
                  minHeight: "44px",
                  fontSize: "var(--text-row)",
                  backgroundColor: "var(--bg-raised)",
                  border: "1px solid var(--border-hairline)",
                  color: "var(--text-main)",
                }}
              />
            </div>

            <button
              type="submit"
              disabled={saving}
              className="w-full rounded-full text-[15px] font-bold disabled:opacity-40 transition-opacity active:opacity-85 flex items-center justify-center gap-2"
              style={{
                minHeight: "48px",
                backgroundColor: "var(--accent-lime)",
                color: "var(--text-on-lime)",
              }}
            >
              {saved ? (
                <>
                  <CheckCircle2 size={17} strokeWidth={1.75} />
                  <span>Saved profile</span>
                </>
              ) : (
                <>
                  {!saving && <Save size={16} strokeWidth={1.75} />}
                  <span>{saving ? "Saving…" : "Save profile"}</span>
                </>
              )}
            </button>
          </form>

          {/* Quick-start actions */}
          <div
            className="pt-4 space-y-2.5"
            style={{ borderTop: "1px solid var(--divider-inset)" }}
          >
            <p
              className="text-[13px] font-medium"
              style={{ color: "var(--text-secondary)" }}
            >
              Quick setup options
            </p>

            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenSyncModal?.();
              }}
              className="w-full flex items-center gap-3 p-3.5 text-left transition-opacity active:opacity-80"
              style={{
                borderRadius: "var(--radius-tile)",
                backgroundColor: "var(--bg-raised)",
                border: "1px solid var(--border-hairline)",
              }}
            >
              <div
                className="w-10 h-10 rounded-full flex items-center justify-center shrink-0"
                style={{
                  backgroundColor: "var(--bg-card)",
                  border: "1px solid var(--border-hairline)",
                  color: "var(--text-main)",
                }}
              >
                <Camera size={18} strokeWidth={1.75} />
              </div>
              <div className="min-w-0">
                <p
                  className="font-medium"
                  style={{ fontSize: "var(--text-row)", color: "var(--text-main)" }}
                >
                  Scan ETLAB screenshots
                </p>
                <p className="text-[13px]" style={{ color: "var(--text-secondary)" }}>
                  Auto-extract courses and attendance via in-browser OCR
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                onClose();
                onSwitchToSettings?.();
              }}
              className="w-full flex items-center gap-3 p-3.5 text-left transition-opacity active:opacity-80"
              style={{
                borderRadius: "var(--radius-tile)",
                backgroundColor: "var(--bg-raised)",
                border: "1px solid var(--border-hairline)",
              }}
            >
              <div
                className="w-10 h-10 rounded-full flex items-center justify-center shrink-0"
                style={{
                  backgroundColor: "var(--bg-card)",
                  border: "1px solid var(--border-hairline)",
                  color: "var(--text-main)",
                }}
              >
                <Share2 size={18} strokeWidth={1.75} />
              </div>
              <div className="min-w-0">
                <p
                  className="font-medium"
                  style={{ fontSize: "var(--text-row)", color: "var(--text-main)" }}
                >
                  Paste classmate template
                </p>
                <p className="text-[13px]" style={{ color: "var(--text-secondary)" }}>
                  Import subjects and timetable without personal numbers
                </p>
              </div>
            </button>
          </div>
        </div>

        {/* Footer */}
        <div
          className="shrink-0 px-5 pt-3"
          style={{
            borderTop: "1px solid var(--divider-inset)",
            paddingBottom: "calc(16px + env(safe-area-inset-bottom, 0px))",
          }}
        >
          <button
            type="button"
            onClick={onClose}
            className="w-full rounded-full text-[15px] font-semibold transition-opacity active:opacity-80"
            style={{
              minHeight: "48px",
              backgroundColor: "var(--bg-raised)",
              border: "1px solid var(--border-hairline)",
              color: "var(--text-main)",
            }}
          >
            Continue with current data
          </button>
        </div>
      </div>
    </div>
  );
}
