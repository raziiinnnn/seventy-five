/**
 * EtlSyncModal — Three-stage ETLAB screenshot sync modal.
 *
 * Stage 1: Select screenshots (file input or drag-drop) + instant-test button.
 * Stage 2: OCR scanning progress bar.
 * Stage 3: Editable Overall Header, per-card confirmation table (with live
 *          recomputed checksum + "+ Add Card Manually"), and collapsible
 *          "View Raw OCR Text (Debug)" panel with Copy button.
 */

import { useState, useCallback, useRef, useMemo } from "react";
import {
  X,
  Upload,
  CheckCircle2,
  AlertTriangle,
  Zap,
  ChevronLeft,
  ChevronDown,
  ChevronRight,
  Plus,
  Copy,
  Check,
} from "lucide-react";
import { mergeAndValidateOcrExtracts } from "@/engine/ocrParser";
import type { MultiOcrParseResult, ParsedEtlabCard } from "@/engine/ocrParser";
import { validateEtlExtract } from "@/engine/checksum";
import type { ChecksumResult, EtlabOverallHeader } from "@/engine/types2";
import { runMultiImageOcr } from "@/utils/ocrRunner";
import type { OcrProgress } from "@/utils/ocrRunner";
import { previewEtlabSync, commitEtlabSync } from "@/db/syncActions";
import type { SyncPreviewItem } from "@/db/syncActions";
import { SAMPLE_S5_OCR_TEXT } from "@/utils/sampleOcr";

// ---------------------------------------------------------------------------
// Props & internal types
// ---------------------------------------------------------------------------

interface EtlSyncModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface EditableCard extends ParsedEtlabCard {
  _uid: string;
  _deleted?: boolean;
}

function todayStr(): string {
  return new Date().toISOString().slice(0, 10);
}

let uidCounter = 0;
function nextUid(): string {
  uidCounter += 1;
  return `card-${uidCounter}`;
}

function toEditableCards(cards: ParsedEtlabCard[]): EditableCard[] {
  return cards.map((c) => ({ ...c, _uid: nextUid() }));
}

function toCleanCard(card: EditableCard): ParsedEtlabCard {
  const code = card.code.trim().toUpperCase();
  const name = card.name.trim() || code;
  const clean: ParsedEtlabCard = {
    subjectId: code,
    code,
    slotLetter: card.slotLetter.trim().toUpperCase(),
    name,
    kind: card.kind,
    hoursPerSession: card.kind === "lab" ? Math.max(1, card.hoursPerSession || 3) : 1,
    attended: card.attended,
    total: card.total,
    missed: card.missed,
    leave: card.leave,
    dutyLeave: card.dutyLeave,
    displayedPercent:
      card.total > 0
        ? Math.floor((card.attended * 200 + card.total) / (2 * card.total))
        : 0,
  };
  if (card.creditWise !== undefined) {
    clean.creditWise = card.creditWise;
  }
  return clean;
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function ChecksumBanner({
  checksum,
  duplicatesRemoved,
  warnings,
}: {
  checksum: ChecksumResult | null;
  duplicatesRemoved: number;
  warnings: string[];
}) {
  return (
    <div className="space-y-2">
      {/* Checksum */}
      {checksum ? (
        checksum.valid ? (
          <div
            className="flex items-center gap-2 px-3.5 py-2.5 text-[13px] font-medium"
            style={{
              borderRadius: "16px",
              backgroundColor: "var(--lime-present-tint)",
              border: "1px solid var(--border-hairline)",
              color: "var(--lime-present-text)",
            }}
          >
            <CheckCircle2 size={16} strokeWidth={1.75} className="shrink-0" />
            <span>Checksum verified — all card totals match ETLAB header</span>
          </div>
        ) : (
          <div className="space-y-2">
            {checksum.headerMismatch &&
              (checksum.headerMismatch.missingTotal !== 0 ||
                checksum.headerMismatch.missingAttended !== 0) && (
                <div
                  className="flex items-start gap-2 px-3.5 py-2.5 text-[13px]"
                  style={{
                    borderRadius: "16px",
                    backgroundColor: "var(--bg-raised)",
                    border: "1px solid var(--border-hairline)",
                    color: "var(--color-warning)",
                  }}
                >
                  <AlertTriangle
                    size={16}
                    strokeWidth={1.75}
                    className="shrink-0 mt-0.5"
                  />
                  <span className="tabular-nums">
                    Header delta:{" "}
                    {checksum.headerMismatch.missingAttended >= 0 ? "+" : ""}
                    {checksum.headerMismatch.missingAttended} attended /{" "}
                    {checksum.headerMismatch.missingTotal >= 0 ? "+" : ""}
                    {checksum.headerMismatch.missingTotal} total hrs — possible cut-off
                    card
                  </span>
                </div>
              )}
            {checksum.cardErrors.length > 0 && (
              <div
                className="px-3.5 py-2.5 text-[13px] space-y-1"
                style={{
                  borderRadius: "16px",
                  backgroundColor: "var(--color-danger-surface)",
                  border: "1px solid var(--color-danger-border)",
                  color: "var(--color-danger)",
                }}
              >
                {checksum.cardErrors.map((e, i) => (
                  <div key={i} className="flex items-start gap-2">
                    <AlertTriangle
                      size={15}
                      strokeWidth={1.75}
                      className="shrink-0 mt-0.5"
                    />
                    <span>
                      {e.subjectId || "Card"}: {e.detail}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )
      ) : (
        <div
          className="flex items-start gap-2 px-3.5 py-2.5 text-[13px]"
          style={{
            borderRadius: "16px",
            backgroundColor: "var(--bg-raised)",
            border: "1px solid var(--border-hairline)",
            color: "var(--text-secondary)",
          }}
        >
          <AlertTriangle size={16} strokeWidth={1.75} className="shrink-0 mt-0.5" />
          <span>
            No overall header set — enter ETLAB totals below to verify checksum
          </span>
        </div>
      )}

      {/* Duplicates */}
      {duplicatesRemoved > 0 && (
        <div
          className="px-3.5 py-2 text-[13px]"
          style={{
            borderRadius: "16px",
            backgroundColor: "var(--bg-raised)",
            border: "1px solid var(--border-hairline)",
            color: "var(--text-main)",
          }}
        >
          Duplicates removed: {duplicatesRemoved} (overlapping screenshot cards
          merged)
        </div>
      )}

      {/* Warnings */}
      {warnings.length > 0 && (
        <div
          className="px-3.5 py-2.5 text-[13px] space-y-1"
          style={{
            borderRadius: "16px",
            backgroundColor: "var(--bg-raised)",
            border: "1px solid var(--border-hairline)",
            color: "var(--text-secondary)",
          }}
        >
          {warnings.map((w, i) => (
            <div key={i} className="flex items-start gap-2">
              <AlertTriangle
                size={15}
                strokeWidth={1.75}
                className="shrink-0 mt-0.5"
                style={{ color: "var(--color-warning)" }}
              />
              <span>{w}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export function EtlSyncModal({ isOpen, onClose }: EtlSyncModalProps) {
  const [stage, setStage] = useState<1 | 2 | 3>(1);
  const [files, setFiles] = useState<File[]>([]);
  const [ocrProgress, setOcrProgress] = useState<OcrProgress | null>(null);
  const [ocrError, setOcrError] = useState<string | null>(null);
  const [ocrResult, setOcrResult] = useState<MultiOcrParseResult | null>(null);
  const [overallHeader, setOverallHeader] = useState<EtlabOverallHeader>({
    attended: 0,
    total: 0,
  });
  const [editableCards, setEditableCards] = useState<EditableCard[]>([]);
  const [previewItems, setPreviewItems] = useState<SyncPreviewItem[]>([]);
  const [committing, setCommitting] = useState(false);
  const [commitError, setCommitError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [showRawDebug, setShowRawDebug] = useState(false);
  const [copiedRaw, setCopiedRaw] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // ---------------------------------------------------------------------------
  // Live checksum over current editable header + active cards
  // ---------------------------------------------------------------------------
  const activeCards = useMemo(
    () => editableCards.filter((c) => !c._deleted).map(toCleanCard),
    [editableCards]
  );

  const liveChecksum = useMemo<ChecksumResult | null>(() => {
    if (overallHeader.total <= 0) return null;
    return validateEtlExtract(overallHeader, activeCards);
  }, [overallHeader, activeCards]);

  // ---------------------------------------------------------------------------
  // Reset / close
  // ---------------------------------------------------------------------------
  function handleClose() {
    setStage(1);
    setFiles([]);
    setOcrProgress(null);
    setOcrError(null);
    setOcrResult(null);
    setOverallHeader({ attended: 0, total: 0 });
    setEditableCards([]);
    setPreviewItems([]);
    setCommitting(false);
    setCommitError(null);
    setShowRawDebug(false);
    setCopiedRaw(false);
    onClose();
  }

  // ---------------------------------------------------------------------------
  // File selection
  // ---------------------------------------------------------------------------
  function acceptFiles(incoming: File[]) {
    const images = incoming.filter((f) => f.type.startsWith("image/"));
    if (images.length === 0) return;
    setFiles((prev) => [...prev, ...images].slice(0, 4));
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    if (e.target.files) acceptFiles(Array.from(e.target.files));
  }

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    acceptFiles(Array.from(e.dataTransfer.files));
  }, []);

  function removeFile(idx: number) {
    setFiles((prev) => prev.filter((_, i) => i !== idx));
  }

  // ---------------------------------------------------------------------------
  // Instant test (no OCR — directly parses sample text)
  // ---------------------------------------------------------------------------
  async function handleInstantTest() {
    const result = mergeAndValidateOcrExtracts([SAMPLE_S5_OCR_TEXT]);
    await enterStage3(result);
  }

  // ---------------------------------------------------------------------------
  // Real OCR scan
  // ---------------------------------------------------------------------------
  async function handleScan() {
    setOcrError(null);
    setStage(2);
    setOcrProgress({
      imageIndex: 1,
      totalImages: files.length,
      progress: 0,
      status: `Scanning screenshot 1 of ${files.length}…`,
    });

    try {
      const result = await runMultiImageOcr(files, (info) => setOcrProgress(info));
      await enterStage3(result);
    } catch (err) {
      setOcrError(err instanceof Error ? err.message : "OCR failed. Please try again.");
      setStage(1);
    }
  }

  // ---------------------------------------------------------------------------
  // Enter stage 3: load preview data
  // ---------------------------------------------------------------------------
  async function enterStage3(result: MultiOcrParseResult) {
    setOcrResult(result);
    setOverallHeader(
      result.overallHeader
        ? { ...result.overallHeader }
        : { attended: 0, total: 0 }
    );
    setShowRawDebug(false);
    setCopiedRaw(false);

    let preview: SyncPreviewItem[];
    try {
      preview = await previewEtlabSync(result.cards, todayStr());
    } catch {
      preview = result.cards.map((c) => ({ card: c, isNew: false }));
    }

    const cardsWithPreservedNames = result.cards.map((card, idx) => {
      const item = preview[idx];
      if (item && !item.isNew && item.existingName && item.existingName.trim()) {
        return { ...card, name: item.existingName };
      }
      return card;
    });

    setEditableCards(toEditableCards(cardsWithPreservedNames));
    setPreviewItems(preview);
    setStage(3);
  }

  // ---------------------------------------------------------------------------
  // Editable card & manual add helpers
  // ---------------------------------------------------------------------------
  function updateCard<K extends keyof EditableCard>(
    uid: string,
    field: K,
    value: EditableCard[K]
  ) {
    setEditableCards((prev) =>
      prev.map((c) => {
        if (c._uid !== uid) return c;
        const next: EditableCard = { ...c, [field]: value };
        if (field === "code" && typeof value === "string") {
          next.subjectId = value.toUpperCase();
        }
        if (field === "kind") {
          next.hoursPerSession = value === "lab" ? 3 : 1;
        }
        return next;
      })
    );
  }

  function deleteCard(uid: string) {
    setEditableCards((prev) =>
      prev.map((c) => (c._uid === uid ? { ...c, _deleted: true } : c))
    );
  }

  function addManualCard() {
    const newCard: EditableCard = {
      _uid: nextUid(),
      subjectId: "",
      code: "",
      slotLetter: "",
      name: "",
      kind: "theory",
      hoursPerSession: 1,
      attended: 0,
      total: 0,
      missed: 0,
      leave: 0,
      dutyLeave: 0,
      displayedPercent: 0,
    };
    setEditableCards((prev) => [...prev, newCard]);
  }

  // ---------------------------------------------------------------------------
  // Copy raw debug OCR text
  // ---------------------------------------------------------------------------
  async function handleCopyRawText() {
    const texts = ocrResult?.rawTexts ?? [];
    if (texts.length === 0) return;
    const joined =
      texts.length === 1
        ? texts[0]!
        : texts.map((t, i) => `--- Screenshot ${i + 1} ---\n${t}`).join("\n\n");
    try {
      await navigator.clipboard.writeText(joined);
      setCopiedRaw(true);
      setTimeout(() => setCopiedRaw(false), 2000);
    } catch {
      // Clipboard API unavailable in non-HTTPS contexts
    }
  }

  // ---------------------------------------------------------------------------
  // Commit
  // ---------------------------------------------------------------------------
  const visibleCards = editableCards.filter((c) => !c._deleted);
  const hasBlankCode = visibleCards.some((c) => c.code.trim().length === 0);

  async function handleCommit() {
    if (visibleCards.length === 0 || hasBlankCode) return;
    setCommitting(true);
    setCommitError(null);
    const toSync = visibleCards.map(toCleanCard);
    try {
      await commitEtlabSync(toSync, todayStr());
      handleClose();
    } catch (err) {
      setCommitError(err instanceof Error ? err.message : "Sync failed.");
      setCommitting(false);
    }
  }

  function getPreviewItem(code: string): SyncPreviewItem | undefined {
    if (!code) return undefined;
    return previewItems.find((p) => p.card.code === code.toUpperCase());
  }

  if (!isOpen) return null;

  const rawTexts = ocrResult?.rawTexts ?? [];

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------
  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      style={{ backgroundColor: "var(--bg-backdrop)" }}
    >
      <div
        className="w-full sm:max-w-[540px] max-h-[90dvh] flex flex-col overflow-hidden"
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
          <div className="flex items-center gap-2.5">
            {stage === 3 && (
              <button
                type="button"
                onClick={() => setStage(1)}
                aria-label="Back to screenshot selection"
                className="flex items-center justify-center rounded-full shrink-0 transition-opacity active:opacity-80"
                style={{
                  width: "44px",
                  height: "44px",
                  backgroundColor: "var(--bg-raised)",
                  color: "var(--text-main)",
                }}
              >
                <ChevronLeft size={18} strokeWidth={1.75} />
              </button>
            )}
            <h2
              className="font-bold tracking-tight"
              style={{ fontSize: "var(--text-heading)", color: "var(--text-main)" }}
            >
              {stage === 1
                ? "Sync ETLAB"
                : stage === 2
                ? "Scanning…"
                : "Review & confirm"}
            </h2>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close ETLAB sync"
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
        <div className="flex-1 overflow-y-auto">
          {/* ----------------------------------------------------------------
              STAGE 1 — Select screenshots
          ---------------------------------------------------------------- */}
          {stage === 1 && (
            <div className="p-5 space-y-4">
              <p className="text-[13px]" style={{ color: "var(--text-secondary)" }}>
                Take 1–4 screenshots of ETLAB&apos;s{" "}
                <strong style={{ color: "var(--text-main)" }}>By Course</strong> page
                (overlapping is fine — duplicates are merged automatically).
              </p>

              {/* Drag-drop zone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className="flex flex-col items-center justify-center gap-2 p-6 cursor-pointer transition-opacity active:opacity-85"
                style={{
                  borderRadius: "var(--radius-tile)",
                  backgroundColor: "var(--bg-raised)",
                  border: dragging
                    ? "1.5px dashed var(--accent-lime)"
                    : "1.5px dashed var(--border-strong)",
                }}
              >
                <Upload
                  size={28}
                  strokeWidth={1.75}
                  style={{ color: "var(--text-secondary)" }}
                />
                <p
                  className="font-medium text-center"
                  style={{ fontSize: "var(--text-row)", color: "var(--text-main)" }}
                >
                  Tap to select or drag screenshots here
                </p>
                <p className="text-[13px]" style={{ color: "var(--text-secondary)" }}>
                  Max 4 images · PNG, JPG, WEBP
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="sr-only"
                  onChange={handleFileChange}
                />
              </div>

              {/* Selected files list */}
              {files.length > 0 && (
                <ul className="space-y-2">
                  {files.map((f, i) => (
                    <li
                      key={i}
                      className="flex items-center justify-between px-4 py-2.5 text-[14px]"
                      style={{
                        borderRadius: "16px",
                        backgroundColor: "var(--bg-raised)",
                        border: "1px solid var(--border-hairline)",
                      }}
                    >
                      <span
                        className="truncate max-w-[82%] font-medium"
                        style={{ color: "var(--text-main)" }}
                      >
                        {f.name}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeFile(i)}
                        aria-label={`Remove ${f.name}`}
                        className="flex items-center justify-center rounded-full shrink-0 transition-opacity active:opacity-80"
                        style={{
                          width: "36px",
                          height: "36px",
                          backgroundColor: "var(--bg-card)",
                          color: "var(--text-secondary)",
                        }}
                      >
                        <X size={16} strokeWidth={1.75} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              {/* Error from last scan */}
              {ocrError && (
                <div
                  className="flex items-center gap-2 px-3.5 py-2.5 rounded-2xl text-[13px]"
                  style={{
                    backgroundColor: "var(--color-danger-surface)",
                    border: "1px solid var(--color-danger-border)",
                    color: "var(--color-danger)",
                  }}
                >
                  <AlertTriangle size={16} strokeWidth={1.75} className="shrink-0" />
                  <span>{ocrError}</span>
                </div>
              )}

              {/* Instant test button */}
              <button
                type="button"
                onClick={handleInstantTest}
                className="w-full flex items-center justify-center gap-2 rounded-full text-[14px] font-semibold transition-opacity active:opacity-80"
                style={{
                  minHeight: "44px",
                  backgroundColor: "var(--bg-raised)",
                  border: "1px solid var(--border-hairline)",
                  color: "var(--text-main)",
                }}
              >
                <Zap
                  size={16}
                  strokeWidth={1.75}
                  style={{ color: "var(--color-warning)" }}
                />
                <span>Load sample S5 data (instant test)</span>
              </button>
            </div>
          )}

          {/* ----------------------------------------------------------------
              STAGE 2 — Static skeleton + progress bar (no spinner)
          ---------------------------------------------------------------- */}
          {stage === 2 && (
            <div className="p-5 space-y-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[13px]">
                  <span
                    className="font-medium"
                    style={{ color: "var(--text-main)" }}
                  >
                    {ocrProgress?.status ?? "Initializing OCR engine…"}
                  </span>
                  <span
                    className="tabular-nums font-semibold"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    {((ocrProgress?.progress ?? 0) * 100).toFixed(0)}%
                  </span>
                </div>

                {/* Progress bar */}
                <div
                  className="w-full rounded-full h-2 overflow-hidden"
                  style={{ backgroundColor: "var(--bg-track)" }}
                >
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${((ocrProgress?.progress ?? 0) * 100).toFixed(0)}%`,
                      backgroundColor: "var(--accent-lime)",
                    }}
                  />
                </div>

                <p
                  className="text-[13px] tabular-nums"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Screenshot {ocrProgress?.imageIndex ?? 1} of{" "}
                  {ocrProgress?.totalImages ?? files.length}
                </p>
              </div>

              {/* Neutral static skeleton placeholders */}
              <div className="space-y-3" aria-hidden="true">
                {[0, 1].map((idx) => (
                  <div
                    key={idx}
                    className="p-4 space-y-3"
                    style={{
                      borderRadius: "var(--radius-tile)",
                      backgroundColor: "var(--bg-raised)",
                      border: "1px solid var(--border-hairline)",
                    }}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div
                        className="h-4 w-2/3 rounded-full"
                        style={{ backgroundColor: "var(--bg-track)" }}
                      />
                      <div
                        className="h-4 w-14 rounded-full"
                        style={{ backgroundColor: "var(--bg-track)" }}
                      />
                    </div>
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
            </div>
          )}

          {/* ----------------------------------------------------------------
              STAGE 3 — Editable confirmation table
          ---------------------------------------------------------------- */}
          {stage === 3 && ocrResult && (
            <div className="p-5 space-y-4">
              {/* Live Checksum banner */}
              <ChecksumBanner
                checksum={liveChecksum}
                duplicatesRemoved={ocrResult.duplicatesRemoved}
                warnings={ocrResult.warnings}
              />

              {/* Inline Editable Overall Header */}
              <div
                className="p-4 flex flex-wrap items-center justify-between gap-3"
                style={{
                  borderRadius: "var(--radius-tile)",
                  backgroundColor: "var(--bg-raised)",
                  border: "1px solid var(--border-hairline)",
                }}
              >
                <div>
                  <p
                    className="font-medium"
                    style={{ fontSize: "var(--text-row)", color: "var(--text-main)" }}
                  >
                    ETLAB overall header
                  </p>
                  <p className="text-[13px]" style={{ color: "var(--text-secondary)" }}>
                    Used as checksum against subject totals
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={0}
                    aria-label="Overall attended hours"
                    value={overallHeader.attended}
                    onChange={(e) =>
                      setOverallHeader((prev) => ({
                        ...prev,
                        attended: Math.max(0, parseInt(e.target.value, 10) || 0),
                      }))
                    }
                    className="w-20 text-center font-semibold tabular-nums rounded-2xl px-2 focus:outline-none"
                    style={{
                      minHeight: "44px",
                      fontSize: "var(--text-key)",
                      backgroundColor: "var(--bg-card)",
                      border: "1px solid var(--border-hairline)",
                      color: "var(--text-main)",
                    }}
                  />
                  <span style={{ color: "var(--text-secondary)" }}>/</span>
                  <input
                    type="number"
                    min={0}
                    aria-label="Overall total hours"
                    value={overallHeader.total}
                    onChange={(e) =>
                      setOverallHeader((prev) => ({
                        ...prev,
                        total: Math.max(0, parseInt(e.target.value, 10) || 0),
                      }))
                    }
                    className="w-20 text-center font-semibold tabular-nums rounded-2xl px-2 focus:outline-none"
                    style={{
                      minHeight: "44px",
                      fontSize: "var(--text-key)",
                      backgroundColor: "var(--bg-card)",
                      border: "1px solid var(--border-hairline)",
                      color: "var(--text-main)",
                    }}
                  />
                  <span
                    className="text-[13px]"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    hrs
                  </span>
                </div>
              </div>

              {/* Per-card rows */}
              <div className="space-y-3">
                {visibleCards.length === 0 && (
                  <div
                    className="text-center py-6 px-4 text-[13px]"
                    style={{
                      borderRadius: "var(--radius-tile)",
                      backgroundColor: "var(--bg-raised)",
                      border: "1px dashed var(--border-strong)",
                      color: "var(--text-secondary)",
                    }}
                  >
                    No subject cards extracted. Tap{" "}
                    <strong style={{ color: "var(--text-main)" }}>
                      Add card manually
                    </strong>{" "}
                    below or inspect the raw OCR text.
                  </div>
                )}

                {visibleCards.map((card) => {
                  const preview = getPreviewItem(card.code);
                  const isNew = preview?.isNew ?? false;
                  const mismatch = preview?.reconcileResult?.mismatch;

                  return (
                    <div
                      key={card._uid}
                      className="p-4 relative space-y-3"
                      style={{
                        borderRadius: "var(--radius-tile)",
                        backgroundColor: "var(--bg-raised)",
                        border: "1px solid var(--border-hairline)",
                      }}
                    >
                      {/* Delete button */}
                      <button
                        type="button"
                        onClick={() => deleteCard(card._uid)}
                        aria-label={`Remove ${card.code || "card"}`}
                        className="absolute top-3 right-3 flex items-center justify-center rounded-full transition-opacity active:opacity-80"
                        style={{
                          width: "36px",
                          height: "36px",
                          backgroundColor: "var(--bg-card)",
                          color: "var(--text-secondary)",
                        }}
                      >
                        <X size={16} strokeWidth={1.75} />
                      </button>

                      {/* Header row */}
                      <div className="pr-11 space-y-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <input
                            type="text"
                            placeholder="CODE"
                            value={card.code}
                            onChange={(e) =>
                              updateCard(card._uid, "code", e.target.value)
                            }
                            className="w-28 text-[13px] font-semibold uppercase rounded-xl px-2.5 focus:outline-none"
                            style={{
                              minHeight: "36px",
                              backgroundColor: "var(--bg-card)",
                              color: "var(--text-main)",
                              border: !card.code.trim()
                                ? "1px solid var(--color-warning)"
                                : "1px solid var(--border-hairline)",
                            }}
                          />
                          <input
                            type="text"
                            placeholder="Slot"
                            maxLength={2}
                            value={card.slotLetter}
                            onChange={(e) =>
                              updateCard(
                                card._uid,
                                "slotLetter",
                                e.target.value
                              )
                            }
                            className="w-12 text-center text-[13px] uppercase rounded-xl px-1.5 focus:outline-none"
                            style={{
                              minHeight: "36px",
                              backgroundColor: "var(--bg-card)",
                              color: "var(--text-main)",
                              border: "1px solid var(--border-hairline)",
                            }}
                          />
                          <select
                            value={card.kind}
                            onChange={(e) =>
                              updateCard(
                                card._uid,
                                "kind",
                                e.target.value as "theory" | "lab"
                              )
                            }
                            className="text-[13px] rounded-xl px-2.5 focus:outline-none"
                            style={{
                              minHeight: "36px",
                              backgroundColor: "var(--bg-card)",
                              color: "var(--text-main)",
                              border: "1px solid var(--border-hairline)",
                            }}
                          >
                            <option value="theory">Theory</option>
                            <option value="lab">Lab</option>
                          </select>
                          {isNew && (
                            <span
                              className="text-[12px] font-medium px-2.5 py-1 rounded-full"
                              style={{
                                backgroundColor: "var(--lime-present-tint)",
                                color: "var(--lime-present-text)",
                              }}
                            >
                              New subject
                            </span>
                          )}
                          {mismatch && (
                            <span
                              className="text-[12px] font-medium px-2.5 py-1 rounded-full tabular-nums"
                              style={{
                                backgroundColor: "var(--color-danger-surface)",
                                border: "1px solid var(--color-danger-border)",
                                color: "var(--color-danger)",
                              }}
                            >
                              Mismatch: logged {mismatch.expectedMissed}h missed vs
                              ETLAB {mismatch.etlabMissed}h
                            </span>
                          )}
                        </div>

                        {/* Editable name */}
                        <input
                          type="text"
                          placeholder="Subject name"
                          value={card.name}
                          onChange={(e) =>
                            updateCard(card._uid, "name", e.target.value)
                          }
                          className="w-full rounded-xl px-2.5 font-medium focus:outline-none"
                          style={{
                            minHeight: "40px",
                            fontSize: "var(--text-row)",
                            backgroundColor: "var(--bg-card)",
                            border: "1px solid var(--border-hairline)",
                            color: "var(--text-main)",
                          }}
                        />
                      </div>

                      {/* Numbers row */}
                      <div className="grid grid-cols-4 gap-2 text-center">
                        {(
                          [
                            { label: "Attended", field: "attended" as const },
                            { label: "Total", field: "total" as const },
                            { label: "Missed", field: "missed" as const },
                            {
                              label: "Duty lv",
                              field: "dutyLeave" as const,
                            },
                          ] as const
                        ).map(({ label, field }) => (
                          <div key={field} className="space-y-1">
                            <p
                              className="text-[13px]"
                              style={{ color: "var(--text-secondary)" }}
                            >
                              {label}
                            </p>
                            <input
                              type="number"
                              min={0}
                              value={card[field]}
                              onChange={(e) =>
                                updateCard(
                                  card._uid,
                                  field,
                                  Math.max(
                                    0,
                                    parseInt(e.target.value, 10) || 0
                                  )
                                )
                              }
                              className="w-full text-center font-semibold tabular-nums rounded-2xl px-1 focus:outline-none"
                              style={{
                                minHeight: "44px",
                                fontSize: "var(--text-key)",
                                backgroundColor: "var(--bg-card)",
                                border: "1px solid var(--border-hairline)",
                                color: "var(--text-main)",
                              }}
                            />
                          </div>
                        ))}
                      </div>

                      {/* ETLAB delta info */}
                      {!isNew && preview?.oldAnchor && (
                        <p
                          className="text-[13px] tabular-nums"
                          style={{ color: "var(--text-secondary)" }}
                        >
                          ETLAB as of ~
                          {preview.reconcileResult?.newAnchor.asOfDate ??
                            preview.oldAnchor.asOfDate}
                          {" · "}
                          {card.attended - preview.oldAnchor.attended >= 0
                            ? "+"
                            : ""}
                          {card.attended - preview.oldAnchor.attended}h attended
                          {" / "}
                          {card.total - preview.oldAnchor.total >= 0 ? "+" : ""}
                          {card.total - preview.oldAnchor.total}h total
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* + Add Card Manually button */}
              <button
                type="button"
                onClick={addManualCard}
                className="w-full flex items-center justify-center gap-2 rounded-full text-[14px] font-semibold transition-opacity active:opacity-80"
                style={{
                  minHeight: "48px",
                  border: "1px dashed var(--border-strong)",
                  color: "var(--text-main)",
                }}
              >
                <Plus size={16} strokeWidth={1.75} />
                <span>Add card manually</span>
              </button>

              {/* Collapsible View Raw OCR Text (Debug) */}
              <div
                className="overflow-hidden"
                style={{
                  borderRadius: "var(--radius-tile)",
                  backgroundColor: "var(--bg-raised)",
                  border: "1px solid var(--border-hairline)",
                }}
              >
                <button
                  type="button"
                  onClick={() => setShowRawDebug((v) => !v)}
                  className="w-full flex items-center justify-between px-4 py-3 text-[13px] transition-opacity active:opacity-80"
                  style={{ color: "var(--text-secondary)" }}
                >
                  <span className="flex items-center gap-1.5 font-medium">
                    {showRawDebug ? (
                      <ChevronDown size={15} strokeWidth={1.75} />
                    ) : (
                      <ChevronRight size={15} strokeWidth={1.75} />
                    )}
                    <span>View raw OCR text (debug)</span>
                  </span>
                  <span className="tabular-nums">
                    {rawTexts.length} {rawTexts.length === 1 ? "image" : "images"}
                  </span>
                </button>

                {showRawDebug && (
                  <div
                    className="p-4 space-y-2.5"
                    style={{ borderTop: "1px solid var(--divider-inset)" }}
                  >
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={handleCopyRawText}
                        disabled={rawTexts.length === 0}
                        className="flex items-center gap-1.5 text-[13px] font-medium px-3 py-1.5 rounded-full disabled:opacity-40 transition-opacity active:opacity-80"
                        style={{
                          backgroundColor: "var(--bg-card)",
                          border: "1px solid var(--border-hairline)",
                          color: "var(--text-main)",
                        }}
                      >
                        {copiedRaw ? (
                          <>
                            <Check
                              size={14}
                              strokeWidth={1.75}
                              style={{ color: "var(--color-success)" }}
                            />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy size={14} strokeWidth={1.75} />
                            <span>Copy raw text</span>
                          </>
                        )}
                      </button>
                    </div>

                    {rawTexts.length === 0 ? (
                      <p
                        className="text-[13px]"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        (No raw OCR text captured)
                      </p>
                    ) : (
                      <div className="max-h-48 overflow-y-auto space-y-3">
                        {rawTexts.map((txt, i) => (
                          <div key={i}>
                            {rawTexts.length > 1 && (
                              <p
                                className="text-[12px] font-medium mb-1"
                                style={{ color: "var(--text-secondary)" }}
                              >
                                Screenshot {i + 1}
                              </p>
                            )}
                            <pre
                              className="text-[12px] leading-relaxed whitespace-pre-wrap break-words p-3 rounded-2xl select-all"
                              style={{
                                fontFamily: "inherit",
                                backgroundColor: "var(--bg-card)",
                                border: "1px solid var(--border-hairline)",
                                color: "var(--text-main)",
                              }}
                            >
                              {txt}
                            </pre>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Commit error */}
              {commitError && (
                <div
                  className="flex items-center gap-2 px-3.5 py-2.5 rounded-2xl text-[13px]"
                  style={{
                    backgroundColor: "var(--color-danger-surface)",
                    border: "1px solid var(--color-danger-border)",
                    color: "var(--color-danger)",
                  }}
                >
                  <AlertTriangle size={16} strokeWidth={1.75} className="shrink-0" />
                  <span>{commitError}</span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          className="shrink-0 px-5 pt-3 flex gap-2.5"
          style={{
            borderTop: "1px solid var(--divider-inset)",
            paddingBottom: "calc(16px + env(safe-area-inset-bottom, 0px))",
          }}
        >
          {stage === 1 && (
            <>
              <button
                type="button"
                onClick={handleClose}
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
                onClick={handleScan}
                disabled={files.length === 0}
                className="flex-1 rounded-full text-[15px] font-bold disabled:opacity-40 disabled:cursor-not-allowed transition-opacity active:opacity-85"
                style={{
                  minHeight: "48px",
                  backgroundColor: "var(--accent-lime)",
                  color: "var(--text-on-lime)",
                }}
              >
                Scan screenshots
              </button>
            </>
          )}

          {stage === 2 && (
            <button
              type="button"
              disabled
              className="flex-1 rounded-full text-[15px] font-semibold cursor-not-allowed"
              style={{
                minHeight: "48px",
                backgroundColor: "var(--bg-raised)",
                border: "1px solid var(--border-hairline)",
                color: "var(--text-secondary)",
              }}
            >
              Scanning…
            </button>
          )}

          {stage === 3 && (
            <>
              <button
                type="button"
                onClick={() => setStage(1)}
                className="flex-1 rounded-full text-[15px] font-semibold transition-opacity active:opacity-80"
                style={{
                  minHeight: "48px",
                  backgroundColor: "var(--bg-raised)",
                  border: "1px solid var(--border-hairline)",
                  color: "var(--text-main)",
                }}
              >
                Back
              </button>
              <button
                type="button"
                onClick={handleCommit}
                disabled={committing || visibleCards.length === 0 || hasBlankCode}
                className="flex-1 rounded-full text-[15px] font-bold disabled:opacity-40 disabled:cursor-not-allowed transition-opacity active:opacity-85"
                style={{
                  minHeight: "48px",
                  backgroundColor: "var(--accent-lime)",
                  color: "var(--text-on-lime)",
                }}
              >
                {committing ? "Syncing…" : "Confirm & sync"}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
