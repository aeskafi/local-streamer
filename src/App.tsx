import React from 'react';
import { SystemHeader } from './components/SystemHeader';
import { StudioSidebar } from './components/StudioSidebar';
import { PlaylistManager } from './components/PlaylistManager';
import { DestinationMatrix } from './components/DestinationMatrix';
import { LiveConsoleMonitor } from './components/LiveConsoleMonitor';
import { BottomActionBar } from './components/BottomActionBar';
import { StudioToastContainer } from './components/StudioToast';
import { BroadcastHubView } from './views/BroadcastHubView';
import { IntegrationsView } from './views/IntegrationsView';
import { AnalyticsView } from './views/AnalyticsView';
import { SettingsView } from './views/SettingsView';
import { useStreamerTelemetry } from './hooks/useStreamerTelemetry';

export const App: React.FC = () => {
  const {
    theme,
    toggleTheme,
    activeTab,
    setActiveTab,
    isSidebarCollapsed,
    setIsSidebarCollapsed,
    isProbing,
    systemHealth,
    playlist,
    playlistMode,
    bufferGuard,
    destinations,
    schedule,
    metadata,
    metadataPresets,
    accounts,
    oauthCredentials,
    sessionHistory,
    settings,
    telemetry,
    previewFrame,
    audioLevels,
    logs,
    commandPreview,
    lastError,
    setLastError,
    preFlightWarningPrompt,
    setPreFlightWarningPrompt,
    toasts,
    dismissToast,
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
    updateMetadata,
    saveMetadataPreset,
    loadMetadataPreset,
    deleteMetadataPreset,
    selectThumbnailImage,
    syncMetadataNow,
    searchTwitchCategories,
    startOAuthHandshake,
    disconnectOAuthAccount,
    refreshOAuthToken,
    updateOAuthCredentials,
    updateSettings,
    clearSessionHistory,
    startBroadcast,
    stopBroadcast,
    toggleBrbSlate,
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

      {/* Middle Studio Layout: Left Collapsible Sidebar + Active Workspace View */}
      <div className="flex-1 flex overflow-hidden min-h-0">
        <StudioSidebar
          activeTab={activeTab}
          collapsed={isSidebarCollapsed}
          telemetry={telemetry}
          accounts={accounts}
          sessionCount={sessionHistory.length}
          onSelectTab={setActiveTab}
          onToggleCollapse={() => setIsSidebarCollapsed((v) => !v)}
        />

        <div className="flex-1 overflow-hidden min-h-0">
          {activeTab === 'studio' && (
            <main className="h-full grid grid-cols-1 lg:grid-cols-12 gap-4 p-4 overflow-hidden min-h-0">
              {/* Left Column: Playlist Queue Builder + Multi-Platform Destinations & Scheduler */}
              <div className="lg:col-span-5 flex flex-col gap-4 overflow-y-auto pr-1 min-h-0">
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

              {/* Right Column: Upgraded Live Output Console, Preview Canvas, VU Meters & Telemetry HUD */}
              <div className="lg:col-span-7 flex flex-col overflow-hidden min-h-0">
                <LiveConsoleMonitor
                  telemetry={telemetry}
                  previewFrame={previewFrame}
                  audioLevels={audioLevels}
                  destinations={destinations}
                  logs={logs}
                  brbSlateTitle={settings.brbSlateTitle}
                  brbSlateSubtitle={settings.brbSlateSubtitle}
                  onToggleBrbSlate={toggleBrbSlate}
                  onClearLogs={clearLogs}
                />
              </div>
            </main>
          )}

          {activeTab === 'broadcast-hub' && (
            <BroadcastHubView
              metadata={metadata}
              presets={metadataPresets}
              destinations={destinations}
              accounts={accounts}
              onUpdateMetadata={updateMetadata}
              onSavePreset={saveMetadataPreset}
              onLoadPreset={loadMetadataPreset}
              onDeletePreset={deleteMetadataPreset}
              onSelectThumbnail={selectThumbnailImage}
              onSyncMetadataNow={syncMetadataNow}
              onSearchTwitchCategories={searchTwitchCategories}
              onUpdateDestination={updateDestination}
            />
          )}

          {activeTab === 'integrations' && (
            <IntegrationsView
              accounts={accounts}
              oauthCredentials={oauthCredentials}
              destinations={destinations}
              onStartOAuth={startOAuthHandshake}
              onDisconnectOAuth={disconnectOAuthAccount}
              onRefreshOAuth={refreshOAuthToken}
              onUpdateCredentials={updateOAuthCredentials}
              onUpdateDestination={updateDestination}
              onAddCustomDestination={addCustomDestination}
              onRemoveDestination={removeDestination}
            />
          )}

          {activeTab === 'analytics' && (
            <AnalyticsView
              sessionHistory={sessionHistory}
              telemetry={telemetry}
              onClearHistory={clearSessionHistory}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              settings={settings}
              health={systemHealth}
              commandPreview={commandPreview}
              onUpdateSettings={updateSettings}
            />
          )}
        </div>
      </div>

      {/* Studio Toast Micro-Interaction Feedback */}
      <StudioToastContainer toasts={toasts} onDismiss={dismissToast} />

      {/* Persistent Bottom Broadcast Action Bar */}
      <BottomActionBar
        playlist={playlist}
        playlistMode={playlistMode}
        destinations={destinations}
        telemetry={telemetry}
        lastError={lastError}
        preFlightWarningPrompt={preFlightWarningPrompt}
        onDismissError={() => setLastError(null)}
        onDismissPreFlightPrompt={() => setPreFlightWarningPrompt(null)}
        onStartBroadcast={startBroadcast}
        onStopBroadcast={stopBroadcast}
        onToggleBrbSlate={toggleBrbSlate}
      />
    </div>
  );
};

export default App;
