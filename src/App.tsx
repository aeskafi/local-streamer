import React, { useState } from 'react';
import { SystemHeader } from './components/SystemHeader';
import { StudioSidebar } from './components/StudioSidebar';
import { BottomActionBar } from './components/BottomActionBar';
import { StudioToastContainer } from './components/StudioToast';
import { ChannelConnectWizardModal } from './components/ChannelConnectWizardModal';
import { LiveControlRoomView } from './views/LiveControlRoomView';
import { BroadcastHubView } from './views/BroadcastHubView';
import { IntegrationsView } from './views/IntegrationsView';
import { AnalyticsView } from './views/AnalyticsView';
import { SettingsView } from './views/SettingsView';
import { useStreamerTelemetry } from './hooks/useStreamerTelemetry';
import { OAuthProvider } from './types/ipc';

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
    connectWithAccessToken,
    disconnectOAuthAccount,
    refreshOAuthToken,
    updateOAuthCredentials,
    updateSettings,
    clearSessionHistory,
    startBroadcast,
    stopBroadcast,
    toggleBrbSlate,
    clearLogs,
    postStreamCountdown,
    cancelPostStreamPowerAction,
    executePowerActionNow,
  } = useStreamerTelemetry();

  const [connectWizard, setConnectWizard] = useState<{
    open: boolean;
    provider: OAuthProvider;
  }>({ open: false, provider: 'youtube' });

  return (
    <div
      data-theme={theme}
      className="h-screen w-screen flex flex-col yt-canvas overflow-hidden transition-colors"
    >
      {/* Top YouTube Studio Global App Header (56px fixed height) */}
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
        onToggleSidebar={() => setIsSidebarCollapsed((v) => !v)}
        onAddLocalVideos={addFilesViaDialog}
        onNavigateTab={(tab, subTab) => {
          setActiveTab(tab);
          if (subTab) {
            setControlRoomTab(subTab);
          }
        }}
        onOpenChannelSettings={() =>
          setConnectWizard({
            open: true,
            provider: accounts.youtube?.connected
              ? 'youtube'
              : accounts.twitch?.connected
                ? 'twitch'
                : 'youtube',
          })
        }
      />

      {/* Middle Studio Layout: Left Collapsible Navigation Drawer (256px / 72px) + Main Work Area */}
      <div className="flex-1 flex overflow-hidden min-h-0">
        <StudioSidebar
          activeTab={activeTab}
          controlRoomTab={controlRoomTab}
          collapsed={isSidebarCollapsed}
          telemetry={telemetry}
          accounts={accounts}
          sessionCount={sessionHistory.length}
          onSelectTab={setActiveTab}
          onSelectControlRoomTab={setControlRoomTab}
          onToggleCollapse={() => setIsSidebarCollapsed((v) => !v)}
          onOpenChannelSettings={() =>
            setConnectWizard({
              open: true,
              provider: accounts.youtube?.connected
                ? 'youtube'
                : accounts.twitch?.connected
                  ? 'twitch'
                  : 'youtube',
            })
          }
        />

        <main className="flex-1 overflow-hidden min-h-0 yt-canvas">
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
              settings={settings}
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
              onUpdateSettings={updateSettings}
              onSavePreset={saveMetadataPreset}
              onLoadPreset={loadMetadataPreset}
              onDeletePreset={deleteMetadataPreset}
              onSelectThumbnail={selectThumbnailImage}
              onSyncMetadataNow={syncMetadataNow}
              onSearchTwitchCategories={searchTwitchCategories}
              onStartOAuth={startOAuthHandshake}
              onOpenConnectWizard={(provider) => setConnectWizard({ open: true, provider })}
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
              onOpenConnectWizard={(provider) => setConnectWizard({ open: true, provider })}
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
        </main>
      </div>

      {/* 3-Path Guided Channel Connection Wizard Modal */}
      <ChannelConnectWizardModal
        isOpen={connectWizard.open}
        initialProvider={connectWizard.provider}
        accounts={accounts}
        oauthCredentials={oauthCredentials}
        onClose={() => setConnectWizard((prev) => ({ ...prev, open: false }))}
        onConnectWithToken={connectWithAccessToken}
        onStartBrowserOAuth={startOAuthHandshake}
        onUpdateCredentials={updateOAuthCredentials}
      />

      {/* Studio Toast Micro-Interaction Feedback */}
      <StudioToastContainer toasts={toasts} onDismiss={dismissToast} />

      {/* Persistent Bottom Broadcast Action Bar */}
      <BottomActionBar
        playlist={playlist}
        playlistMode={playlistMode}
        destinations={destinations}
        telemetry={telemetry}
        settings={settings}
        postStreamCountdown={postStreamCountdown}
        lastError={lastError}
        preFlightWarningPrompt={preFlightWarningPrompt}
        preFlightResult={preFlightResult}
        onDismissError={() => setLastError(null)}
        onDismissPreFlightPrompt={() => setPreFlightWarningPrompt(null)}
        onStartBroadcast={startBroadcast}
        onStopBroadcast={stopBroadcast}
        onToggleBrbSlate={toggleBrbSlate}
        onUpdateSettings={updateSettings}
        onCancelPostStreamPower={cancelPostStreamPowerAction}
        onExecutePostStreamPowerNow={executePowerActionNow}
      />
    </div>
  );
};

export default App;
