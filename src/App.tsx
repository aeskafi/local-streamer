import React, { useEffect, useState } from 'react';
import { Keyboard, LogOut, Moon, Power, X } from 'lucide-react';
import { SystemHeader } from './components/SystemHeader';
import { StudioSidebar } from './components/StudioSidebar';
import { BottomActionBar } from './components/BottomActionBar';
import { StudioToastContainer } from './components/StudioToast';
import { ChannelConnectWizardModal } from './components/ChannelConnectWizardModal';
import { PlatformProfilesDrawer } from './components/PlatformProfilesDrawer';
import { LiveControlRoomView } from './views/LiveControlRoomView';
import { SchedulerView } from './views/SchedulerView';
import { LayoutDesignerView } from './views/LayoutDesignerView';
import { BroadcastHubView } from './views/BroadcastHubView';
import { IntegrationsView } from './views/IntegrationsView';
import { AnalyticsView } from './views/AnalyticsView';
import { SettingsView } from './views/SettingsView';
import { useStreamerTelemetry } from './hooks/useStreamerTelemetry';
import { OAuthProvider } from './types/ipc';
import { I18nProvider, translate } from './i18n';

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
    inspectRemoteUrl,
    importRemoteMedia,
    clearRemoteMediaCache,
    ensureYtdlp,
    remoteImportProgress,
    reorderPlaylist,
    removePlaylistItem,
    setPlaylistMode,
    setBufferGuard,
    updateDestination,
    addCustomDestination,
    removeDestination,
    configureSchedule,
    runScheduledSlotNow,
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
    quitApplication,
    exportConfigBundle,
    importConfigBundle,
    layoutProfiles,
    activeLayoutProfileId,
    selectLayoutProfile,
    updateLayoutProfile,
    assignDestinationLayout,
    chatMessages,
    chatStatus,
    startChatAggregator,
    stopChatAggregator,
    sendSimulatedChat,
    selectBrbMediaFile,
    uiPreferences,
    updateUiPreferences,
    library,
    updateLibrary,
    ingestFilesToLibrary,
    smartQueue,
    updateSmartQueue,
  } = useStreamerTelemetry();

  const [connectWizard, setConnectWizard] = useState<{
    open: boolean;
    provider: OAuthProvider;
  }>({ open: false, provider: 'youtube' });
  const [exitModalOpen, setExitModalOpen] = useState(false);
  const [shortcutsModalOpen, setShortcutsModalOpen] = useState(false);
  const [platformDrawerOpen, setPlatformDrawerOpen] = useState(false);

  const isStreamingLive = telemetry.state === 'live' || telemetry.state === 'starting';

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'q') {
        e.preventDefault();
        setExitModalOpen(true);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        addFilesViaDialog();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === ',') {
        e.preventDefault();
        setActiveTab('settings');
        return;
      }
      if (e.key === 'F11') {
        e.preventDefault();
        window.streamerAPI?.toggleFullscreen?.();
        return;
      }
      if (e.key === 'Escape') {
        setExitModalOpen(false);
        setShortcutsModalOpen(false);
        return;
      }
      if (!isInput && e.key === '?') {
        e.preventDefault();
        setShortcutsModalOpen((v) => !v);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [addFilesViaDialog, setActiveTab]);

  return (
    <I18nProvider preferences={uiPreferences}>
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
          onRequestExitApp={() => setExitModalOpen(true)}
          onOpenShortcutsModal={() => setShortcutsModalOpen(true)}
          onToggleLocale={() => {
            const nextLocale = uiPreferences.locale === 'fa' ? 'en' : 'fa';
            updateUiPreferences({
              locale: nextLocale,
              calendarSystem: nextLocale === 'fa' ? 'jalali' : 'gregorian',
              weekStartsOn: nextLocale === 'fa' ? 6 : 0,
            });
          }}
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
            armedScheduleCount={
              (Array.isArray(schedule.slots) ? schedule.slots.filter((s) => s.enabled).length : 0) +
              (schedule.enabled ? 1 : 0) +
              (smartQueue.entries || []).filter((e) => e.status === 'queued').length
            }
            onSelectTab={(tab) => {
              if (tab === 'platform-profiles') {
                setPlatformDrawerOpen(true);
                return;
              }
              setActiveTab(tab);
            }}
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
            onRequestExitApp={() => setExitModalOpen(true)}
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
                onInspectRemoteUrl={inspectRemoteUrl}
                onImportRemoteMedia={importRemoteMedia}
                remoteImportProgress={remoteImportProgress}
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
                layoutProfiles={layoutProfiles}
                activeLayoutProfileId={activeLayoutProfileId}
                onSelectLayoutProfile={selectLayoutProfile}
                onUpdateLayoutProfile={updateLayoutProfile}
                onOpenLayoutDesigner={() => setActiveTab('layout-designer')}
              />
            )}

            {(activeTab === 'scheduler' || activeTab === 'calendar') && (
              <SchedulerView
                schedule={schedule}
                playlist={playlist}
                playlistMode={playlistMode}
                destinations={destinations}
                layoutProfiles={layoutProfiles}
                activeLayoutProfileId={activeLayoutProfileId}
                metadata={metadata}
                metadataPresets={metadataPresets}
                telemetry={telemetry}
                smartQueue={smartQueue}
                library={library}
                uiPreferences={uiPreferences}
                initialSubTab={activeTab === 'calendar' ? 'calendar' : 'smart-queue'}
                onConfigureSchedule={configureSchedule}
                onRunSlotNow={runScheduledSlotNow}
                onUpdateSmartQueue={updateSmartQueue}
                onUpdateLibrary={updateLibrary}
                onIngestFilesToLibrary={ingestFilesToLibrary}
                onUpdateUiPreferences={updateUiPreferences}
                onOpenMediaQueue={() => {
                  setActiveTab('studio');
                  setControlRoomTab('media-queue');
                }}
              />
            )}

            {activeTab === 'layout-designer' && (
              <LayoutDesignerView
                layoutProfiles={layoutProfiles}
                activeLayoutProfileId={activeLayoutProfileId}
                destinations={destinations}
                previewFrame={previewFrame}
                chatMessages={chatMessages}
                chatStatus={chatStatus}
                burnOverlaysIntoStream={
                  (layoutProfiles.find((p) => p.id === activeLayoutProfileId) || layoutProfiles[0])
                    ?.burnOverlaysIntoStream ?? true
                }
                onSelectLayoutProfile={selectLayoutProfile}
                onUpdateLayoutProfile={updateLayoutProfile}
                onAssignDestinationLayout={assignDestinationLayout}
                onStartChatAggregator={startChatAggregator}
                onStopChatAggregator={stopChatAggregator}
                onSendSimulatedChat={sendSimulatedChat}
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
                health={systemHealth}
                onClearHistory={clearSessionHistory}
              />
            )}

            {(activeTab === 'settings' || activeTab === 'platform-profiles') && (
              <SettingsView
                settings={settings}
                health={systemHealth}
                commandPreview={commandPreview}
                uiPreferences={uiPreferences}
                destinations={destinations}
                layoutProfiles={layoutProfiles}
                onUpdateSettings={updateSettings}
                onUpdateUiPreferences={updateUiPreferences}
                onUpdateDestination={updateDestination}
                onSelectBrbMedia={selectBrbMediaFile}
                onExportConfig={exportConfigBundle}
                onImportConfig={importConfigBundle}
                onRequestExitApp={() => setExitModalOpen(true)}
                onClearRemoteCache={clearRemoteMediaCache}
                onEnsureYtdlp={ensureYtdlp}
              />
            )}
          </main>
        </div>

      {/* Market-Ready Exit / Quit Studio Confirmation Modal */}
      {exitModalOpen && (
        <div className="fixed inset-0 z-[1200] bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 font-sans">
          <div className="w-full max-w-md rounded-2xl bg-[var(--yt-bg-surface)] border border-gray-200 dark:border-gray-700/50 overflow-hidden">
            <div className="px-5 py-4 border-b border-gray-200 dark:border-gray-700/50 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <LogOut className="w-5 h-5 text-[#FF0000]" />
                <h3 className="text-[16px] font-semibold text-[var(--yt-text-primary)]">
                  {translate(uiPreferences.locale, 'modal.exitTitle')}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setExitModalOpen(false)}
                className="text-[var(--yt-text-secondary)] hover:text-[var(--yt-text-primary)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {isStreamingLive ? (
                <div className="p-3.5 rounded-xl bg-[#CC0000]/15 border border-[#FF0000]/50 text-[12px] text-[var(--yt-text-primary)] leading-relaxed">
                  <strong className="text-[#FF0000] block mb-1 uppercase">
                    {translate(uiPreferences.locale, 'modal.exitActiveStreamWarning')}
                  </strong>
                  {translate(uiPreferences.locale, 'modal.exitActiveStreamDesc')}
                </div>
              ) : (
                <p className="text-[13px] text-[var(--yt-text-secondary)] leading-relaxed">
                  {translate(uiPreferences.locale, 'modal.exitIdleDesc')}
                </p>
              )}

              {/* Optional System Sleep / Shut Down Shortcuts for Fullscreen / Steam Deck Users */}
              <div className="pt-2 border-t border-gray-200 dark:border-gray-700/50 space-y-2">
                <div className="text-[11px] font-medium uppercase tracking-wider text-[var(--yt-text-secondary)]">
                  {translate(uiPreferences.locale, 'modal.powerShortcuts')}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setExitModalOpen(false);
                      executePowerActionNow('sleep');
                    }}
                    className="px-3 py-2 rounded-xl bg-[var(--yt-bg-canvas)] hover:bg-[var(--yt-row-hover)] border border-gray-200 dark:border-gray-700/50 text-[12px] text-[var(--yt-text-primary)] flex items-center justify-center gap-2 cursor-pointer transition"
                  >
                    <Moon className="w-3.5 h-3.5 text-[#0066ff]" />
                    <span>{translate(uiPreferences.locale, 'modal.sleepSystem')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setExitModalOpen(false);
                      executePowerActionNow('shutdown');
                    }}
                    className="px-3 py-2 rounded-xl bg-[var(--yt-bg-canvas)] hover:bg-[#CC0000]/20 border border-gray-200 dark:border-gray-700/50 text-[12px] text-[var(--yt-text-primary)] flex items-center justify-center gap-2 cursor-pointer transition"
                  >
                    <Power className="w-3.5 h-3.5 text-[#FF0000]" />
                    <span>{translate(uiPreferences.locale, 'modal.shutdownOs')}</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="px-5 py-3.5 bg-[var(--yt-bg-header)] border-t border-gray-200 dark:border-gray-700/50 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setExitModalOpen(false)}
                className="yt-btn-secondary !text-[13px]"
              >
                {translate(uiPreferences.locale, 'modal.cancel')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setExitModalOpen(false);
                  quitApplication();
                }}
                className="yt-btn-primary bg-[#FF0000] hover:bg-[#CC0000] text-white !text-[13px] flex items-center gap-2"
              >
                <LogOut className="w-4 h-4" />
                <span>
                  {isStreamingLive
                    ? translate(uiPreferences.locale, 'modal.stopAndExit')
                    : translate(uiPreferences.locale, 'modal.exitNow')}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Studio Keyboard Shortcuts Reference Modal */}
      {shortcutsModalOpen && (
        <div className="fixed inset-0 z-[1200] bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 font-sans">
          <div className="w-full max-w-lg rounded-2xl bg-[var(--yt-bg-surface)] border border-gray-200 dark:border-gray-700/50 overflow-hidden">
            <div className="px-5 py-4 border-b border-gray-200 dark:border-gray-700/50 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Keyboard className="w-5 h-5 text-[#0066ff]" />
                <h3 className="text-[16px] font-semibold text-[var(--yt-text-primary)]">
                  {translate(uiPreferences.locale, 'modal.shortcutsTitle')}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShortcutsModalOpen(false)}
                className="text-[var(--yt-text-secondary)] hover:text-[var(--yt-text-primary)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-2.5 text-[13px]">
              {[
                { label: 'Add Local Video Files to Queue', keys: 'Ctrl + O' },
                { label: 'Toggle Fullscreen / Windowed Mode', keys: 'F11' },
                { label: 'Open Studio Encoder & Power Settings', keys: 'Ctrl + ,' },
                { label: 'Show Keyboard Shortcuts Reference', keys: '?' },
                { label: 'Stop Active Broadcast Pipeline', keys: 'Ctrl + Shift + S' },
                { label: 'Exit / Quit LocalStreamer Studio', keys: 'Ctrl + Q' },
              ].map((item) => (
                <div
                  key={item.keys}
                  className="flex items-center justify-between py-2 px-3 rounded-xl bg-[var(--yt-bg-canvas)] border border-gray-200 dark:border-gray-700/50"
                >
                  <span className="text-[var(--yt-text-primary)]">{item.label}</span>
                  <kbd className="px-2 py-0.5 rounded bg-[var(--yt-bg-surface)] border border-gray-200 dark:border-gray-700/50 font-mono text-[11px] text-[#0066ff]">
                    {item.keys}
                  </kbd>
                </div>
              ))}
            </div>

            <div className="px-5 py-3 bg-[var(--yt-bg-header)] border-t border-gray-200 dark:border-gray-700/50 flex justify-end">
              <button
                type="button"
                onClick={() => setShortcutsModalOpen(false)}
                className="yt-btn-secondary !text-[13px]"
              >
                {translate(uiPreferences.locale, 'modal.close')}
              </button>
            </div>
          </div>
        </div>
      )}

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

      {/* beeHUB / NovinHub Slide-Over Drawer for Multi-Platform FFmpeg & Layout Profiles */}
      <PlatformProfilesDrawer
        isOpen={platformDrawerOpen}
        onClose={() => setPlatformDrawerOpen(false)}
        destinations={destinations}
        layoutProfiles={layoutProfiles}
        settings={settings}
        onUpdateDestination={updateDestination}
        onUpdateSettings={updateSettings}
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
    </I18nProvider>
  );
};

export default App;
