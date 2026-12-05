/**
 * DataBackupView — Settings screen matching docs/ui-reference/settings.png.
 */

import { useState, useRef, useEffect, useMemo } from "react";
import {
  ChevronRight,
  X,
  Download,
  Upload,
  Copy,
  Check,
  Bell,
  HardDrive,
} from "lucide-react";
import { db } from "@/db/database";
import { seedDatabase } from "@/db/seed";
import {
  useSubjects,
  useTimetableRows,
  useProfile,
} from "@/hooks/useAttendanceStore";
import {
  exportAppDataJSON,
  importAppDataJSON,
  generateClassTemplateString,
  importClassTemplate,
} from "@/utils/backup";
import {
  downloadDailyCheckInICS,
  getStoragePersistenceStatus,
  ensurePersistentStorage,
} from "@/utils/reminders";
import { useTheme, type ThemePreference } from "@/theme/ThemeProvider";
import { OnboardingModal } from "@/components/OnboardingModal";

interface DataBackupViewProps {
  todayDate: string;
  onOpenSyncModal?: () => void;
  onOpenQuickEdit?: () => void;
  onOpenSchedule?: () => void;
  onSwitchToSettings?: () => void;
}

const MONTH_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

function formatShortDayMonth(dateStr: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
  const day = parseInt(dateStr.slice(8, 10), 10);
  const monthIdx = parseInt(dateStr.slice(5, 7), 10) - 1;
  return `${day} ${MONTH_SHORT[monthIdx] ?? dateStr.slice(5, 7)}`;
}

const THEME_OPTIONS: Array<{ id: ThemePreference; label: string }> = [
  { id: "dark", label: "Dark" },
  { id: "light", label: "Light" },
  { id: "system", label: "System" },
];

export function DataBackupView({
  todayDate,
  onOpenSyncModal,
  onOpenSchedule,
  onSwitchToSettings,
}: DataBackupViewProps) {
  const { theme, setTheme } = useTheme();
  const profile = useProfile();
  const subjectRows = useSubjects();
  const timetableRows = useTimetableRows();

  const [backupSheetOpen, setBackupSheetOpen] = useState(false);
  const [infoSheet, setInfoSheet] = useState<{
    title: string;
    body: string;
  } | null>(null);
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState(false);

  const [status, setStatus] = useState<{
    kind: "idle" | "ok" | "error";
    msg: string;
  }>({ kind: "idle", msg: "" });
  const [copiedTemplate, setCopiedTemplate] = useState(false);
  const [templateInput, setTemplateInput] = useState("");
  const [storageStatus, setStorageStatus] = useState<{
    supported: boolean;
    persisted: boolean;
  }>({ supported: false, persisted: false });

  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    getStoragePersistenceStatus().then(setStorageStatus);
  }, []);

  const latestSyncLabel = useMemo(() => {
    if (!subjectRows || subjectRows.length === 0) return "Not synced";
    const dates = subjectRows
      .map((s) => s.asOfDate)
      .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
      .sort();
    const latest = dates[dates.length - 1];
    return latest ? formatShortDayMonth(latest) : "Not synced";
  }, [subjectRows]);

  async function handleRequestPersistence() {
    const res = await ensurePersistentStorage();
    setStorageStatus(res);
    if (res.persisted) {
      setStatus({ kind: "ok", msg: "Browser granted persistent storage." });
    } else {
      setStatus({
        kind: "error",
        msg: "Persistent storage request was not granted by browser.",
      });
    }
  }

  async function handleExport() {
    try {
      const json = await exportAppDataJSON();
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `75pct-backup-${todayDate}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setStatus({ kind: "ok", msg: "Backup file downloaded." });
    } catch (err) {
      setStatus({
        kind: "error",
        msg: err instanceof Error ? err.message : "Export failed.",
      });
    }
  }

  async function handleImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      await importAppDataJSON(text);
      setStatus({ kind: "ok", msg: "Backup restored successfully." });
    } catch (err) {
      setStatus({
        kind: "error",
        msg: err instanceof Error ? err.message : "Import failed.",
      });
    }
    if (fileRef.current) fileRef.current.value = "";
  }

  async function handleCopyTemplate() {
    if (!subjectRows || !timetableRows) return;
    const str = generateClassTemplateString(subjectRows, timetableRows);
    try {
      await navigator.clipboard.writeText(str);
      setCopiedTemplate(true);
      setTimeout(() => setCopiedTemplate(false), 2000);
      setStatus({
        kind: "ok",
        msg: "Class template copied without personal attendance numbers.",
      });
    } catch {
      setTemplateInput(str);
      setStatus({
        kind: "error",
        msg: "Clipboard blocked — template placed below to copy manually.",
      });
    }
  }

  async function handleImportTemplate() {
    const raw = templateInput.trim();
    if (!raw) return;
    try {
      await importClassTemplate(raw);
      setTemplateInput("");
      setStatus({
        kind: "ok",
        msg: "Class template imported — subjects & timetable updated.",
      });
    } catch (err) {
      setStatus({
        kind: "error",
        msg: err instanceof Error ? err.message : "Invalid template JSON.",
      });
    }
  }

  async function handleClearAllData() {
    try {
      await db.transaction(
        "rw",
        [
          db.profile,
          db.subjects,
          db.timetable,
          db.calendarOverrides,
          db.dailyLogs,
          db.dlRecords,
        ],
        async () => {
          await Promise.all([
            db.profile.clear(),
            db.subjects.clear(),
            db.timetable.clear(),
            db.calendarOverrides.clear(),
            db.dailyLogs.clear(),
            db.dlRecords.clear(),
          ]);
        }
      );
      await seedDatabase();
      setClearConfirmOpen(false);
      setStatus({ kind: "ok", msg: "All data reset to defaults." });
    } catch (err) {
      setClearConfirmOpen(false);
      setStatus({
        kind: "error",
        msg: err instanceof Error ? err.message : "Reset failed.",
      });
    }
  }

  const subjectCount = subjectRows?.length ?? 0;

  return (
    <div className="space-y-6">
      {/* Header — No lime answer card, no primary button */}
      <header>
        <h1
          className="font-bold tracking-tight"
          style={{
            fontSize: "var(--text-page-title)",
            lineHeight: 1.15,
            letterSpacing: "-0.02em",
            color: "var(--text-main)",
          }}
        >
          Settings
        </h1>
      </header>

      {/* Appearance */}
      <section className="space-y-3">
        <h2
          className="font-bold tracking-tight"
          style={{
            fontSize: "var(--text-heading)",
            color: "var(--text-main)",
          }}
        >
          Appearance
        </h2>

        <div
          className="grid grid-cols-3 p-1 rounded-full"
          style={{
            backgroundColor: "var(--bg-raised)",
            border: "1px solid var(--border-hairline)",
          }}
        >
          {THEME_OPTIONS.map((opt) => {
            const active = theme === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                onClick={() => setTheme(opt.id)}
                className="rounded-full text-[14px] font-semibold transition-colors"
                style={{
                  minHeight: "42px",
                  backgroundColor: active ? "var(--accent-lime)" : "transparent",
                  color: active ? "var(--text-on-lime)" : "var(--text-secondary)",
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* Attendance */}
      <section className="space-y-2.5">
        <h2
          className="font-bold tracking-tight"
          style={{
            fontSize: "var(--text-heading)",
            color: "var(--text-main)",
          }}
        >
          Attendance
        </h2>

        <div
          style={{
            backgroundColor: "var(--bg-card)",
            border: "1px solid var(--border-hairline)",
            borderRadius: "var(--radius-tile)",
          }}
        >
          <SettingsRow
            label="Target attendance"
            value="75%"
            onClick={() =>
              setInfoSheet({
                title: "Target attendance",
                body: "KTU requires at least 75% attendance overall and in every individual subject. All safety checks use exact integer math (4 × attended ≥ 3 × total).",
              })
            }
          />
          <SettingsDivider />
          <SettingsRow
            label="Rounding rules"
            value="Strict"
            onClick={() =>
              setInfoSheet({
                title: "Rounding rules",
                body: "Percentages never round up to safety: 74.6% is still below 75%. Only 75.0% or higher passes.",
              })
            }
          />
          <SettingsDivider />
          <SettingsRow
            label="Working days"
            value="Mon–Sat"
            onClick={() =>
              setInfoSheet({
                title: "Working days",
                body: "Monday through Friday plus 1st, 3rd, and 5th Saturdays are default working days. 2nd & 4th Saturdays and Sundays are holidays unless overridden in Schedule.",
              })
            }
          />
        </div>
      </section>

      {/* Timetable */}
      <section className="space-y-2.5">
        <h2
          className="font-bold tracking-tight"
          style={{
            fontSize: "var(--text-heading)",
            color: "var(--text-main)",
          }}
        >
          Timetable
        </h2>

        <div
          style={{
            backgroundColor: "var(--bg-card)",
            border: "1px solid var(--border-hairline)",
            borderRadius: "var(--radius-tile)",
          }}
        >
          <SettingsRow
            label="Edit timetable"
            value={`${subjectCount} ${subjectCount === 1 ? "subject" : "subjects"}`}
            onClick={() => onOpenSchedule?.()}
          />
          <SettingsDivider />
          <SettingsRow
            label="Holidays"
            value="2nd & 4th Sat"
            onClick={() => onOpenSchedule?.()}
          />
        </div>
      </section>

      {/* ETLAB */}
      <section className="space-y-2.5">
        <h2
          className="font-bold tracking-tight"
          style={{
            fontSize: "var(--text-heading)",
            color: "var(--text-main)",
          }}
        >
          ETLAB
        </h2>

        <div
          style={{
            backgroundColor: "var(--bg-card)",
            border: "1px solid var(--border-hairline)",
            borderRadius: "var(--radius-tile)",
          }}
        >
          <SettingsRow
            label="Sync from screenshots"
            value={latestSyncLabel}
            onClick={() => onOpenSyncModal?.()}
          />
        </div>
      </section>

      {/* Data */}
      <section className="space-y-2.5">
        <h2
          className="font-bold tracking-tight"
          style={{
            fontSize: "var(--text-heading)",
            color: "var(--text-main)",
          }}
        >
          Data
        </h2>

        <div
          style={{
            backgroundColor: "var(--bg-card)",
            border: "1px solid var(--border-hairline)",
            borderRadius: "var(--radius-tile)",
          }}
        >
          <SettingsRow
            label="Backup and restore"
            value={profile?.name ? profile.name : undefined}
            onClick={() => {
              setStatus({ kind: "idle", msg: "" });
              setBackupSheetOpen(true);
            }}
          />
          <SettingsDivider />
          <SettingsRow
            label="Export report"
            onClick={handleExport}
          />
          <SettingsDivider />
          <SettingsRow
            label="Clear all data"
            danger
            onClick={() => setClearConfirmOpen(true)}
          />
        </div>
      </section>

      {/* About */}
      <section className="space-y-2.5">
        <h2
          className="font-bold tracking-tight"
          style={{
            fontSize: "var(--text-heading)",
            color: "var(--text-main)",
          }}
        >
          About
        </h2>

        <div
          style={{
            backgroundColor: "var(--bg-card)",
            border: "1px solid var(--border-hairline)",
            borderRadius: "var(--radius-tile)",
          }}
        >
          <div
            className="flex items-center justify-between px-4"
            style={{ minHeight: "56px" }}
          >
            <span
              className="font-medium"
              style={{
                fontSize: "var(--text-row)",
                color: "var(--text-main)",
              }}
            >
              Version
            </span>
            <span
              className="tabular-nums"
              style={{
                fontSize: "var(--text-row)",
                color: "var(--text-secondary)",
              }}
            >
              1.0.0
            </span>
          </div>
        </div>
      </section>

      {/* ====================================================================
          BACKUP, PROFILE, REMINDER & CLASS TEMPLATE SHEET
      ==================================================================== */}
      {backupSheetOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4"
          style={{ backgroundColor: "var(--bg-backdrop)" }}
          onClick={() => setBackupSheetOpen(false)}
        >
          <div
            className="w-full max-w-[460px] max-h-[88dvh] overflow-y-auto p-6 space-y-5"
            style={{
              backgroundColor: "var(--bg-card)",
              border: "1px solid var(--border-hairline)",
              borderRadius: "var(--radius-hero)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3
                className="font-bold"
                style={{ fontSize: "var(--text-heading)" }}
              >
                Backup &amp; tools
              </h3>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setBackupSheetOpen(false)}
                className="flex items-center justify-center rounded-full"
                style={{
                  width: "44px",
                  height: "44px",
                  backgroundColor: "var(--bg-raised)",
                }}
              >
                <X size={18} strokeWidth={1.75} />
              </button>
            </div>

            {status.kind !== "idle" && (
              <p
                className="text-[13px] font-medium px-3.5 py-2.5 rounded-2xl"
                style={{
                  backgroundColor: "var(--bg-raised)",
                  color:
                    status.kind === "error"
                      ? "var(--color-danger)"
                      : "var(--color-success)",
                }}
              >
                {status.msg}
              </p>
            )}

            {/* Profile & Storage */}
            <div
              className="p-4 space-y-3"
              style={{
                backgroundColor: "var(--bg-raised)",
                borderRadius: "var(--radius-tile)",
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[15px] font-semibold truncate">
                    {profile?.name ? `${profile.name} · ` : ""}
                    {profile?.branch ?? "CSE-AI"} · Sem {profile?.semester ?? 5}
                  </p>
                  <p
                    className="text-[13px] truncate"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    {profile?.department ?? "Computer Science & Engineering"}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setBackupSheetOpen(false);
                    setOnboardingOpen(true);
                  }}
                  className="px-3.5 rounded-full text-[13px] font-semibold shrink-0"
                  style={{
                    minHeight: "36px",
                    backgroundColor: "var(--bg-card)",
                    border: "1px solid var(--border-hairline)",
                  }}
                >
                  Edit
                </button>
              </div>

              <div
                className="flex items-center justify-between pt-2.5"
                style={{ borderTop: "1px solid var(--divider-inset)" }}
              >
                <span
                  className="inline-flex items-center gap-1.5 text-[13px]"
                  style={{ color: "var(--text-secondary)" }}
                >
                  <HardDrive size={14} strokeWidth={1.75} />
                  IndexedDB storage
                </span>
                <button
                  type="button"
                  onClick={handleRequestPersistence}
                  className="text-[13px] font-medium"
                  style={{
                    color: storageStatus.persisted
                      ? "var(--color-success)"
                      : "var(--color-warning)",
                  }}
                >
                  {storageStatus.persisted ? "Persisted" : "Best-effort"}
                </button>
              </div>
            </div>

            {/* JSON Backup & Import */}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={handleExport}
                className="flex items-center justify-center gap-2 rounded-full text-[14px] font-semibold"
                style={{
                  minHeight: "46px",
                  backgroundColor: "var(--bg-raised)",
                  border: "1px solid var(--border-hairline)",
                }}
              >
                <Download size={16} strokeWidth={1.75} />
                Export JSON
              </button>

              <label
                className="flex items-center justify-center gap-2 rounded-full text-[14px] font-semibold cursor-pointer"
                style={{
                  minHeight: "46px",
                  backgroundColor: "var(--bg-raised)",
                  border: "1px solid var(--border-hairline)",
                }}
              >
                <Upload size={16} strokeWidth={1.75} />
                Import JSON
                <input
                  ref={fileRef}
                  type="file"
                  accept=".json"
                  className="sr-only"
                  onChange={handleImport}
                />
              </label>
            </div>

            {/* 6:00 PM Reminder */}
            <button
              type="button"
              onClick={() => downloadDailyCheckInICS()}
              className="w-full flex items-center justify-center gap-2 rounded-full text-[14px] font-semibold"
              style={{
                minHeight: "46px",
                backgroundColor: "var(--bg-raised)",
                border: "1px solid var(--border-hairline)",
              }}
            >
              <Bell size={16} strokeWidth={1.75} />
              Download 6:00 PM reminder (.ics)
            </button>

            {/* Class Template Sharing */}
            <div className="space-y-2.5 pt-2" style={{ borderTop: "1px solid var(--divider-inset)" }}>
              <p className="text-[14px] font-semibold">Class template</p>
              <button
                type="button"
                onClick={handleCopyTemplate}
                disabled={!subjectRows || !timetableRows}
                className="w-full flex items-center justify-center gap-2 rounded-full text-[14px] font-semibold"
                style={{
                  minHeight: "44px",
                  backgroundColor: "var(--bg-raised)",
                  border: "1px solid var(--border-hairline)",
                }}
              >
                {copiedTemplate ? (
                  <>
                    <Check size={16} strokeWidth={1.75} />
                    Copied template
                  </>
                ) : (
                  <>
                    <Copy size={16} strokeWidth={1.75} />
                    Copy class template
                  </>
                )}
              </button>

              <textarea
                rows={3}
                value={templateInput}
                onChange={(e) => setTemplateInput(e.target.value)}
                placeholder="Paste classmate's template JSON…"
                className="w-full rounded-2xl p-3 text-[13px] focus:outline-none"
                style={{
                  backgroundColor: "var(--bg-raised)",
                  border: "1px solid var(--border-hairline)",
                  color: "var(--text-main)",
                }}
              />
              <button
                type="button"
                disabled={!templateInput.trim()}
                onClick={handleImportTemplate}
                className="w-full rounded-full text-[14px] font-semibold disabled:opacity-40"
                style={{
                  minHeight: "44px",
                  backgroundColor: "var(--accent-lime)",
                  color: "var(--text-on-lime)",
                }}
              >
                Import template
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          INFO SHEET (Attendance rules)
      ==================================================================== */}
      {infoSheet && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4"
          style={{ backgroundColor: "var(--bg-backdrop)" }}
          onClick={() => setInfoSheet(null)}
        >
          <div
            className="w-full max-w-[420px] p-6 space-y-4"
            style={{
              backgroundColor: "var(--bg-card)",
              border: "1px solid var(--border-hairline)",
              borderRadius: "var(--radius-hero)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3
                className="font-bold"
                style={{ fontSize: "var(--text-heading)" }}
              >
                {infoSheet.title}
              </h3>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setInfoSheet(null)}
                className="flex items-center justify-center rounded-full"
                style={{
                  width: "44px",
                  height: "44px",
                  backgroundColor: "var(--bg-raised)",
                }}
              >
                <X size={18} strokeWidth={1.75} />
              </button>
            </div>
            <p
              className="text-[14px] leading-relaxed"
              style={{ color: "var(--text-secondary)" }}
            >
              {infoSheet.body}
            </p>
          </div>
        </div>
      )}

      {/* ====================================================================
          CLEAR ALL DATA CONFIRMATION SHEET
      ==================================================================== */}
      {clearConfirmOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4"
          style={{ backgroundColor: "var(--bg-backdrop)" }}
          onClick={() => setClearConfirmOpen(false)}
        >
          <div
            className="w-full max-w-[420px] p-6 space-y-4"
            style={{
              backgroundColor: "var(--bg-card)",
              border: "1px solid var(--border-hairline)",
              borderRadius: "var(--radius-hero)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3
              className="font-bold"
              style={{ fontSize: "var(--text-heading)" }}
            >
              Clear all data?
            </h3>
            <p
              className="text-[14px] leading-relaxed"
              style={{ color: "var(--text-secondary)" }}
            >
              This wipes all local logs, duty leaves, and overrides and resets to
              the default S5 CSE-AI dataset.
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setClearConfirmOpen(false)}
                className="rounded-full text-[15px] font-semibold"
                style={{
                  minHeight: "48px",
                  backgroundColor: "var(--bg-raised)",
                  color: "var(--text-main)",
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleClearAllData}
                className="rounded-full text-[15px] font-semibold"
                style={{
                  minHeight: "48px",
                  backgroundColor: "var(--color-danger-pill-bg)",
                  color: "var(--color-danger-pill-text)",
                }}
              >
                Clear data
              </button>
            </div>
          </div>
        </div>
      )}

      <OnboardingModal
        isOpen={onboardingOpen}
        onClose={() => setOnboardingOpen(false)}
        onOpenSyncModal={onOpenSyncModal}
        onSwitchToSettings={onSwitchToSettings}
      />
    </div>
  );
}

function SettingsRow({
  label,
  value,
  danger = false,
  onClick,
}: {
  label: string;
  value?: string | undefined;
  danger?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full flex items-center justify-between gap-3 px-4 text-left transition-opacity active:opacity-75"
      style={{ minHeight: "56px" }}
    >
      <span
        className="font-medium"
        style={{
          fontSize: "var(--text-row)",
          color: danger ? "var(--color-danger)" : "var(--text-main)",
        }}
      >
        {label}
      </span>

      <span className="inline-flex items-center gap-1.5 shrink-0">
        {value && (
          <span
            className="tabular-nums"
            style={{
              fontSize: "var(--text-row)",
              color: "var(--text-secondary)",
            }}
          >
            {value}
          </span>
        )}
        <ChevronRight
          size={16}
          strokeWidth={1.75}
          style={{
            color: danger ? "var(--color-danger)" : "var(--text-secondary)",
          }}
        />
      </span>
    </button>
  );
}

function SettingsDivider() {
  return (
    <div
      className="mx-4"
      style={{ borderTop: "1px solid var(--divider-inset)" }}
    />
  );
}
