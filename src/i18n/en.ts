/**
 * English dictionary — the source of truth for all translation keys.
 * `fa.ts` must provide every key declared here (enforced by the type system).
 */
export const en = {
  // Navigation
  'nav.dashboard': 'Dashboard',
  'nav.content': 'Content',
  'nav.schedule': 'Smart Queue Board',
  'nav.calendar': 'Content Calendar',
  'nav.platformProfiles': 'Platform Profiles',
  'nav.layout': 'Layout & Chat Overlay',
  'nav.analytics': 'Analytics',
  'nav.comments': 'Comments & Logs',
  'nav.subtitles': 'Subtitles & Metadata',
  'nav.integrations': 'Stream Keys & OAuth',
  'nav.settings': 'Settings',
  'nav.feedback': 'Send feedback',
  'nav.exit': 'Exit Studio',
  'sidebar.switchChannel': 'Switch Channel',
  'sidebar.yourChannel': 'Your channel',
  'sidebar.linkOauth': 'Click avatar to link OAuth 2.0',

  // Header
  'header.searchPlaceholder': 'Search across your studio',
  'header.create': 'Create',
  'header.goLive': 'Go Live',
  'header.endStream': 'End Stream',
  'header.language': 'Language',
  'header.next': 'NEXT',

  // Scheduler tabs
  'sched.tab.queue': 'Smart Queue',
  'sched.tab.calendar': 'Content Calendar',
  'sched.tab.slots': 'One-off Broadcasts',

  // Smart Queue
  'queue.title': 'Smart Queue',
  'queue.subtitle':
    'Define weekly time slots once, then just drop videos in. Each video airs in the next free slot automatically.',
  'queue.slots': 'Weekly time slots',
  'queue.addSlot': 'Add time slot',
  'queue.slotLabel': 'Name',
  'queue.slotTime': 'Time',
  'queue.slotDays': 'Days',
  'queue.slotDuration': 'Duration (min, 0 = until the video ends)',
  'queue.slotEnd': 'When it ends',
  'queue.everyDay': 'Every day',
  'queue.weekdays': 'Weekdays',
  'queue.weekends': 'Weekends',
  'queue.endStop': 'Stop stream',
  'queue.endBrb': 'Switch to BRB',
  'queue.endKeep': 'Keep streaming',
  'queue.remove': 'Remove',
  'queue.noSlots': 'No time slots yet. Add one to start filling your queue.',
  'queue.upcoming': 'Upcoming slots',
  'queue.emptySlot': 'Drop a video here',
  'queue.addToNext': 'Add to next free slot',
  'queue.queueFull': 'No free slot in the next {days} days. Add a time slot or extend the look-ahead.',
  'queue.autoFill': 'Auto-fill: dropped videos go to the next free slot',
  'queue.lookahead': 'Look ahead (days)',
  'queue.library': 'Media library',
  'queue.libraryEmpty': 'Your library is empty.',
  'queue.dropFiles': 'Drop video files here (or click) to add them to your library',
  'queue.addFiles': 'Add videos',
  'queue.dragHint': 'Drag a video onto a slot, or use "Add to next free slot".',
  'queue.status.queued': 'Queued',
  'queue.status.running': 'On air',
  'queue.status.aired': 'Aired',
  'queue.status.skipped': 'Skipped',
  'queue.status.missed': 'Missed',
  'queue.asset.scheduled': 'Scheduled',
  'queue.asset.ready': 'Ready',
  'queue.asset.aired': 'Aired',
  'queue.asset.draft': 'Draft',
  'queue.asset.timesAired': 'Aired {count}×',
  'queue.history': 'Recent history',
  'queue.noHistory': 'Nothing has aired from the queue yet.',
  'queue.removeFromLibrary': 'Remove from library',
  'queue.slotDisabled': 'Disabled',
  'queue.selectAll': 'All',
  'queue.search': 'Search library…',

  // Calendar
  'calendar.title': 'Content Calendar',
  'calendar.today': 'Today',
  'calendar.gregorian': 'Gregorian',
  'calendar.jalali': 'Jalali',
  'calendar.noEvents': 'Nothing scheduled',
  'calendar.more': '+{count} more',
  'calendar.moveHint': 'Drag a queued video to another day to reschedule it into that day’s first free slot.',
  'calendar.dayFull': 'No free slot on that day.',
  'calendar.selectedDay': 'Selected day',

  // Settings
  'settings.title': 'Studio Settings — FFmpeg Engine, Hardware & Audio',
  'settings.language': 'Language & Region',
  'settings.languageHint': 'Switches the interface language and layout direction.',
  'settings.calendar': 'Calendar system',
  'settings.weekStart': 'Week starts on',
  'settings.english': 'English',
  'settings.persian': 'فارسی (Persian)',
  'settings.saturday': 'Saturday',
  'settings.sunday': 'Sunday',
  'settings.monday': 'Monday',
  'settings.platformProfilesTitle': 'Platform-Specific FFmpeg & Layout Profiles',
  'settings.platformProfilesSubtitle':
    'Assign per-platform aspect ratios (e.g., Instagram 9:16 vertical padding vs. YouTube 16:9 4K) and one-click CBR presets.',

  // Analytics & Stream Health
  'analytics.title': 'Channel Analytics & Stream Health',
  'analytics.subtitle':
    'Past broadcast sessions, delivery success logs, and real-time local CPU/RAM/encoder resource usage.',
  'analytics.cpuUsage': 'Local CPU Load',
  'analytics.ramUsage': 'Studio Memory (RAM)',
  'analytics.droppedFrames': 'Dropped Frames & Stability',
} as const;

export type TranslationKey = keyof typeof en;
