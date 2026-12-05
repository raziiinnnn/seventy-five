/**
 * App.tsx — Mobile App Shell, Floating Pill Tab Bar, and Splash Screen.
 */

import { useEffect, useState } from "react";
import { seedDatabase } from "@/db/seed";
import {
  useAppCatchUpQueue,
  useDLRecords,
} from "@/hooks/useAttendanceStore";
import { ensurePersistentStorage } from "@/utils/reminders";
import { FloatingTabBar, type ActiveTab } from "@/components/FloatingTabBar";
import { SplashScreen } from "@/components/SplashScreen";
import { DashboardView } from "@/components/DashboardView";
import { ScheduleView } from "@/components/ScheduleView";
import { SimulatorView } from "@/components/SimulatorView";
import { DutyLeaveView } from "@/components/DutyLeaveView";
import { DataBackupView } from "@/components/DataBackupView";
import { EtlSyncModal } from "@/components/EtlSyncModal";
import { QuickCalibrationDrawer } from "@/components/QuickCalibrationDrawer";
import { CatchUpModal } from "@/components/CatchUpModal";

function localTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

const TODAY = localTodayIso();

export default function App() {
  const [seeded, setSeeded] = useState(false);
  const [activeTab, setActiveTab] = useState<ActiveTab>("dashboard");
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [calibOpen, setCalibOpen] = useState(false);
  const [catchUpOpen, setCatchUpOpen] = useState(false);

  const catchUpQueue = useAppCatchUpQueue(TODAY);
  const catchUpCount = catchUpQueue?.length ?? 0;

  const dlRecords = useDLRecords();
  const pendingDLCount =
    dlRecords?.filter((d) => d.status !== "reflected").length ?? 0;

  useEffect(() => {
    seedDatabase()
      .then(() => {
        setSeeded(true);
        ensurePersistentStorage().catch(console.error);
      })
      .catch((err) => {
        console.error(err);
        setSeeded(true);
      });
  }, []);

  return (
    <div
      className="min-h-dvh w-full"
      style={{
        backgroundColor: "var(--bg-canvas)",
        color: "var(--text-main)",
      }}
    >
      <SplashScreen ready={seeded} />

      <div
        className="max-w-[500px] mx-auto min-h-dvh px-4 pt-4"
        style={{
          paddingBottom: "calc(108px + env(safe-area-inset-bottom, 0px))",
        }}
      >
        {seeded && (
          <main>
            {activeTab === "dashboard" && (
              <DashboardView
                todayDate={TODAY}
                onOpenCatchUp={() => setCatchUpOpen(true)}
                onOpenSchedule={() => setActiveTab("schedule")}
                onOpenSyncModal={() => setSyncModalOpen(true)}
                onOpenQuickEdit={() => setCalibOpen(true)}
                onOpenSimulator={() => setActiveTab("simulator")}
              />
            )}
            {activeTab === "schedule" && (
              <ScheduleView
                todayDate={TODAY}
                onOpenCatchUp={() => setCatchUpOpen(true)}
              />
            )}
            {activeTab === "simulator" && <SimulatorView todayDate={TODAY} />}
            {activeTab === "dutyleave" && <DutyLeaveView todayDate={TODAY} />}
            {activeTab === "settings" && (
              <DataBackupView
                todayDate={TODAY}
                onOpenSyncModal={() => setSyncModalOpen(true)}
                onOpenQuickEdit={() => setCalibOpen(true)}
                onOpenSchedule={() => setActiveTab("schedule")}
                onSwitchToSettings={() => setActiveTab("settings")}
              />
            )}
          </main>
        )}
      </div>

      <FloatingTabBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        catchUpCount={catchUpCount}
        pendingDLCount={pendingDLCount}
      />

      <EtlSyncModal
        isOpen={syncModalOpen}
        onClose={() => setSyncModalOpen(false)}
      />
      <QuickCalibrationDrawer
        isOpen={calibOpen}
        onClose={() => setCalibOpen(false)}
      />
      <CatchUpModal
        isOpen={catchUpOpen}
        onClose={() => setCatchUpOpen(false)}
        todayDate={TODAY}
      />
    </div>
  );
}
