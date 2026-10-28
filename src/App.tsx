import React from 'react';
import { SystemHeader } from './components/SystemHeader';
import { PlaylistManager } from './components/PlaylistManager';
import { DestinationMatrix } from './components/DestinationMatrix';
import { LiveConsoleMonitor } from './components/LiveConsoleMonitor';
import { BottomActionBar } from './components/BottomActionBar';
import { useStreamerTelemetry } from './hooks/useStreamerTelemetry';

export const App: React.FC = () => {
  const {
    theme,
    toggleTheme,
    isProbing,
    systemHealth,
    playlist,
    playlistMode,
    bufferGuard,
    destinations,
    schedule,
    telemetry,
    logs,
    commandPreview,
    lastError,
    setLastError,
    addFilesViaDialog,
    addDroppedFiles,
    addFileByPath,
    reorderPlaylist,
    removePlaylistItem,
    setPlaylistMode,
    setBufferGuard,
    updateDestination,
    addCustomDestination,
    removeDestination,
    configureSchedule,
    startBroadcast,
    stopBroadcast,
    clearLogs,
  } = useStreamerTelemetry();

  return (
    <div
      data-theme={theme}
      className="h-screen w-screen flex flex-col bg-[#090b10] text-slate-100 overflow-hidden transition-colors"
    >
      {/* Top System Telemetry, Binary Status & Dark/Light Theme Header */}
      <SystemHeader
        theme={theme}
        onToggleTheme={toggleTheme}
        health={systemHealth}
        destinations={destinations}
        telemetry={telemetry}
        schedule={schedule}
      />

      {/* Main Split Workspace: Left (Queue + Destinations) | Right (HUD + Live Terminal) */}
      <main className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-3 p-3 overflow-hidden min-h-0">
        {/* Left Column: Playlist Queue Builder + Multi-Platform Destinations & Scheduler */}
        <div className="lg:col-span-5 flex flex-col gap-3 overflow-y-auto pr-1 min-h-0">
          <PlaylistManager
            playlist={playlist}
            playlistMode={playlistMode}
            bufferGuard={bufferGuard}
            telemetry={telemetry}
            isProbing={isProbing}
            onAddViaDialog={addFilesViaDialog}
            onDropFiles={addDroppedFiles}
            onAddByPath={addFileByPath}
            onReorder={reorderPlaylist}
            onRemove={removePlaylistItem}
            onChangeMode={setPlaylistMode}
            onToggleBufferGuard={setBufferGuard}
          />

          <DestinationMatrix
            destinations={destinations}
            commandPreview={commandPreview}
            schedule={schedule}
            onUpdateDestination={updateDestination}
            onAddCustom={addCustomDestination}
            onRemoveCustom={removeDestination}
            onConfigureSchedule={configureSchedule}
          />
        </div>

        {/* Right Column: Live Output Console & Telemetry HUD */}
        <div className="lg:col-span-7 flex flex-col overflow-hidden min-h-0">
          <LiveConsoleMonitor
            telemetry={telemetry}
            destinations={destinations}
            logs={logs}
            onClearLogs={clearLogs}
          />
        </div>
      </main>

      {/* Persistent Bottom Broadcast Action Bar */}
      <BottomActionBar
        playlist={playlist}
        playlistMode={playlistMode}
        destinations={destinations}
        telemetry={telemetry}
        lastError={lastError}
        onDismissError={() => setLastError(null)}
        onStartBroadcast={startBroadcast}
        onStopBroadcast={stopBroadcast}
      />
    </div>
  );
};

export default App;
