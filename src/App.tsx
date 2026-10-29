import React from 'react';
import { SystemHeader } from './components/SystemHeader';
import { StudioSidebar } from './components/StudioSidebar';
import { BottomActionBar } from './components/BottomActionBar';
import { StudioToastContainer } from './components/StudioToast';
import { LiveControlRoomView } from './views/LiveControlRoomView';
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
    controlRoomTab,
    setControlRoomTab,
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
    preFlightResult,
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
      className="h-screen w-screen flex flex-col bg-[#090b10] text-zinc-100 overflow-hidden transition-colors"
    >
      {/* Top YouTube Studio Live Control Room Header & Persistent Global Action Bar */}
      <SystemHeader
        theme={theme}
        onToggleTheme={toggleTheme}
        health={systemHealth}
        destinations={destinations}
        telemetry={telemetry}
        schedule={schedule}
        accounts={accounts}
        playlist={playlist}
        onStartBroadcast={startBroadcast}
        onStopBroadcast={stopBroadcast}
        onOpenChannelSettings={() => {
          setActiveTab('studio');
          setControlRoomTab('stream-settings');
        }}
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
            <LiveControlRoomView
              controlRoomTab={controlRoomTab}
              onSelectControlRoomTab={setControlRoomTab}
              playlist={playlist}
              playlistMode={playlistMode}
              bufferGuard={bufferGuard}
              isProbing={isProbing}
              destinations={destinations}
              schedule={schedule}
              metadata={metadata}
              presets={metadataPresets}
              accounts={accounts}
              oauthCredentials={oauthCredentials}
              telemetry={telemetry}
              previewFrame={previewFrame}
              audioLevels={audioLevels}
              logs={logs}
              commandPreview={commandPreview}
              brbSlateTitle={settings.brbSlateTitle}
              brbSlateSubtitle={settings.brbSlateSubtitle}
              onAddViaDialog={addFilesViaDialog}
              onDropFiles={addDroppedFiles}
              onAddByPath={addFileByPath}
              onReorder={reorderPlaylist}
              onRemove={removePlaylistItem}
              onChangeMode={setPlaylistMode}
              onToggleBufferGuard={setBufferGuard}
              onUpdateDestination={updateDestination}
              onAddCustomDestination={addCustomDestination}
              onRemoveDestination={removeDestination}
              onConfigureSchedule={configureSchedule}
              onUpdateMetadata={updateMetadata}
              onSavePreset={saveMetadataPreset}
              onLoadPreset={loadMetadataPreset}
              onDeletePreset={deleteMetadataPreset}
              onSelectThumbnail={selectThumbnailImage}
              onSyncMetadataNow={syncMetadataNow}
              onSearchTwitchCategories={searchTwitchCategories}
              onStartOAuth={startOAuthHandshake}
              onDisconnectOAuth={disconnectOAuthAccount}
              onRefreshOAuth={refreshOAuthToken}
              onUpdateCredentials={updateOAuthCredentials}
              onToggleBrbSlate={toggleBrbSlate}
              onClearLogs={clearLogs}
            />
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
        preFlightResult={preFlightResult}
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
