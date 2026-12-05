/**
 * QuickCalibrationDrawer — Bottom-sheet modal for manually entering
 * attendance numbers without OCR.
 *
 * Useful for a 10-second calibration: type the numbers directly from
 * the ETLAB website without taking screenshots.
 *
 * Writes to the database via saveQuickCalibration() which also retires
 * local logs on or before the asOfDate.
 */

import { useState, useEffect } from "react";
import { X, Save, AlertTriangle } from "lucide-react";
import { useSubjects } from "@/hooks/useAttendanceStore";
import { saveQuickCalibration } from "@/db/syncActions";
import type { CalibrationUpdate } from "@/db/syncActions";
import { formatSubjectDisplayName } from "@/utils/attendanceFormat";

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

interface QuickCalibrationDrawerProps {
  isOpen: boolean;
  onClose: () => void;
}

// ---------------------------------------------------------------------------
// Local state shape (one row per subject)
// ---------------------------------------------------------------------------

interface DraftRow {
  id: string;
  code: string;
  name: string;
  kind: "theory" | "lab";
  attended: number;
  total: number;
  missed: number;
  dutyLeave: number;
  leave: number;
}

function todayStr(): string {
  return new Date().toISOString().slice(0, 10);
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function QuickCalibrationDrawer({ isOpen, onClose }: QuickCalibrationDrawerProps) {
  const subjects = useSubjects();
  const [rows, setRows] = useState<DraftRow[]>([]);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Initialise draft when subjects load or drawer opens
  useEffect(() => {
    if (!isOpen || !subjects) return;
    setRows(
      subjects.map((s) => ({
        id: s.id,
        code: s.code,
        name: s.name,
        kind: s.kind,
        attended: s.attended,
        total: s.total,
        missed: s.missed,
        dutyLeave: s.dutyLeave,
        leave: s.leave,
      }))
    );
    setSaveError(null);
  }, [isOpen, subjects]);

  if (!isOpen) return null;

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  function updateRow(idx: number, field: keyof DraftRow, raw: string) {
    const value = parseInt(raw, 10);
    if (isNaN(value)) return;
    setRows((prev) =>
      prev.map((r, i) => {
        if (i !== idx) return r;
        const updated = { ...r, [field]: value };

        // Auto-recalculate missed = max(0, total - attended - dutyLeave - leave)
        if (
          field === "attended" ||
          field === "total" ||
          field === "dutyLeave" ||
          field === "leave"
        ) {
          updated.missed = Math.max(
            0,
            updated.total - updated.attended - updated.dutyLeave - updated.leave
          );
        }

        return updated;
      })
    );
  }

  function isRowInvalid(r: DraftRow): boolean {
    return r.attended < 0 || r.total < 0 || r.attended > r.total;
  }

  const anyInvalid = rows.some(isRowInvalid);

  // ---------------------------------------------------------------------------
  // Save
  // ---------------------------------------------------------------------------

  async function handleSave() {
    if (anyInvalid) return;
    setSaving(true);
    setSaveError(null);

    const updates: CalibrationUpdate[] = rows.map((r) => ({
      id: r.id,
      attended: r.attended,
      total: r.total,
      missed: r.missed,
      dutyLeave: r.dutyLeave,
      leave: r.leave,
    }));

    try {
      await saveQuickCalibration(updates, todayStr());
      onClose();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Save failed.");
    } finally {
      setSaving(false);
    }
  }

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------
  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      style={{ backgroundColor: "var(--bg-backdrop)" }}
    >
      <div
        className="w-full sm:max-w-[460px] max-h-[88dvh] flex flex-col overflow-hidden"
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
          <div>
            <h2
              className="font-bold tracking-tight"
              style={{ fontSize: "var(--text-heading)", color: "var(--text-main)" }}
            >
              Quick calibration
            </h2>
            <p className="text-[13px] mt-0.5" style={{ color: "var(--text-secondary)" }}>
              Type ETLAB numbers · missed updates automatically
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quick calibration"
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

        <p
          className="px-5 pt-3 text-[13px] shrink-0"
          style={{ color: "var(--text-secondary)" }}
        >
          Local logs on or before today will be retired after saving.
        </p>

        {/* Subject list */}
        <div className="flex-1 overflow-y-auto px-5 py-3 space-y-3">
          {rows.length === 0 ? (
            <div className="space-y-3 py-2" aria-label="Loading subjects">
              {[0, 1, 2].map((skeletonIdx) => (
                <div
                  key={skeletonIdx}
                  className="p-4 space-y-3"
                  style={{
                    borderRadius: "var(--radius-tile)",
                    backgroundColor: "var(--bg-raised)",
                    border: "1px solid var(--border-hairline)",
                  }}
                >
                  <div
                    className="h-4 w-2/3 rounded-full"
                    style={{ backgroundColor: "var(--bg-track)" }}
                  />
                  <div className="grid grid-cols-4 gap-2">
                    {[0, 1, 2, 3].map((col) => (
                      <div
                        key={col}
                        className="h-11 rounded-2xl"
                        style={{ backgroundColor: "var(--bg-track)" }}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            rows.map((r, idx) => {
              const invalid = isRowInvalid(r);
              return (
                <div
                  key={r.id}
                  className="p-4 space-y-3"
                  style={{
                    borderRadius: "var(--radius-tile)",
                    backgroundColor: "var(--bg-raised)",
                    border: invalid
                      ? "1px solid var(--color-danger)"
                      : "1px solid var(--border-hairline)",
                  }}
                >
                  {/* Subject label */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p
                        className="font-medium truncate"
                        style={{ fontSize: "var(--text-row)", color: "var(--text-main)" }}
                      >
                        {formatSubjectDisplayName(r.name)}
                      </p>
                      <p className="text-[13px]" style={{ color: "var(--text-secondary)" }}>
                        {r.code} · {r.kind === "lab" ? "Lab" : "Theory"}
                      </p>
                    </div>
                    {invalid && (
                      <AlertTriangle
                        size={16}
                        strokeWidth={1.75}
                        className="shrink-0 mt-1"
                        style={{ color: "var(--color-danger)" }}
                      />
                    )}
                  </div>

                  {/* Input grid: Attended | Total | Duty Leave | Leave */}
                  <div className="grid grid-cols-4 gap-2 text-center">
                    {(
                      [
                        { label: "Attended", field: "attended" as const },
                        { label: "Total", field: "total" as const },
                        { label: "Duty lv", field: "dutyLeave" as const },
                        { label: "Leave", field: "leave" as const },
                      ] as const
                    ).map(({ label, field }) => {
                      const fieldInvalid =
                        invalid && (field === "attended" || field === "total");
                      return (
                        <div key={field} className="space-y-1">
                          <label
                            className="block text-[13px]"
                            style={{ color: "var(--text-secondary)" }}
                          >
                            {label}
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={r[field]}
                            onChange={(e) => updateRow(idx, field, e.target.value)}
                            className="w-full text-center font-semibold tabular-nums rounded-2xl px-1 focus:outline-none"
                            style={{
                              minHeight: "44px",
                              fontSize: "var(--text-key)",
                              backgroundColor: "var(--bg-card)",
                              color: "var(--text-main)",
                              border: fieldInvalid
                                ? "1px solid var(--color-danger)"
                                : "1px solid var(--border-hairline)",
                            }}
                          />
                        </div>
                      );
                    })}
                  </div>

                  {/* Auto-computed missed */}
                  <div className="flex items-center justify-between text-[13px]">
                    <span style={{ color: "var(--text-secondary)" }}>
                      Missed (computed)
                    </span>
                    <span
                      className="font-semibold tabular-nums"
                      style={{ color: "var(--text-main)" }}
                    >
                      {r.missed}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div
          className="shrink-0 px-5 pt-3 space-y-2.5"
          style={{
            borderTop: "1px solid var(--divider-inset)",
            paddingBottom: "calc(16px + env(safe-area-inset-bottom, 0px))",
          }}
        >
          {saveError && (
            <div
              className="flex items-center gap-2 px-3.5 py-2.5 rounded-2xl text-[13px]"
              style={{
                backgroundColor: "var(--color-danger-surface)",
                border: "1px solid var(--color-danger-border)",
                color: "var(--color-danger)",
              }}
            >
              <AlertTriangle size={16} strokeWidth={1.75} className="shrink-0" />
              <span>{saveError}</span>
            </div>
          )}

          <div className="flex gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-full text-[15px] font-semibold transition-opacity active:opacity-80"
              style={{
                minHeight: "48px",
                backgroundColor: "var(--bg-raised)",
                border: "1px solid var(--border-hairline)",
                color: "var(--text-main)",
              }}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving || anyInvalid || rows.length === 0}
              className="flex-1 rounded-full text-[15px] font-bold disabled:opacity-40 disabled:cursor-not-allowed transition-opacity active:opacity-85 flex items-center justify-center gap-2"
              style={{
                minHeight: "48px",
                backgroundColor: "var(--accent-lime)",
                color: "var(--text-on-lime)",
              }}
            >
              {!saving && <Save size={16} strokeWidth={1.75} />}
              <span>{saving ? "Saving…" : "Save all"}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
