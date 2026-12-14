import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import {
  Bell,
  BellRing,
  Search,
  MapPin,
  Plus,
  Compass,
  CalendarHeart,
  MessageSquare,
  User,
  Radio,
  Send,
  Sparkles,
  CheckCircle2,
  Map as MapIcon,
  Lock,
  PlusCircle,
  AlertTriangle
} from 'lucide-react';
import {
  DRINK_OPENERS,
  NAIROBI_AREAS,
  NAIROBI_JOINTS
} from './data/mockData';
import {
  AppNotification,
  Attendee,
  Category,
  ChatMessage,
  DirectDrinkChat,
  DrinkShareIntent,
  LiveDrinker,
  NotificationPermissionState,
  Plan,
  SecuritySettings,
  TimeWindow
} from './types/plan';
import { PlanCard } from './components/PlanCard';
import { CreatePlanModal } from './components/CreatePlanModal';
import { AttendeeProfileModal } from './components/AttendeeProfileModal';
import { SameJointDrinkersSection } from './components/SameJointDrinkersSection';
import { VenueMapPanel } from './components/VenueMapPanel';
import { AuthScreen } from './components/AuthScreen';
import { apiRequest, BootstrapData, postJson, VenueData } from './api';
import {
  consumeActionQuota,
  isSuspiciousPayload,
  loadPersistedRateState,
  normalizeAndCleanInvisible,
  sanitizeStrictText,
  MultiBucketRateState,
  RateActionType
} from './utils/security';

type Tab = 'discover' | 'my-plans' | 'chats' | 'profile';

export default function App() {
  const [user, setUser] = useState<Attendee | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [hasAuthLink] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return params.has('verify') || params.has('reset');
  });

  useEffect(() => {
    if (hasAuthLink) {
      setAuthLoading(false);
      return;
    }
    apiRequest<{ user: Attendee | null }>('/api/auth/me')
      .then((result) => setUser(result.user))
      .catch(() => setUser(null))
      .finally(() => setAuthLoading(false));
  }, [hasAuthLink]);

  if (authLoading) {
    return <main className="min-h-screen flex items-center justify-center text-sm text-slate-600">Loading your RoundUp account…</main>;
  }
  if (!user) return <AuthScreen onAuthenticated={setUser} />;
  return <RoundUpApp user={user} onSignOut={() => setUser(null)} />;
}

function RoundUpApp({ user, onSignOut }: { user: Attendee; onSignOut: () => void }) {
  const [activeTab, setActiveTab] = useState<Tab>('discover');
  const [plans, setPlans] = useState<Plan[]>([]);
  const [liveDrinkers, setLiveDrinkers] = useState<LiveDrinker[]>([]);
  const [drinkChats, setDrinkChats] = useState<DirectDrinkChat[]>([]);

  const [currentJoint, setCurrentJoint] = useState<string>('K1 Klub House');
  const [showMap, setShowMap] = useState<boolean>(true);
  const [isUserCheckedIn, setIsUserCheckedIn] = useState<boolean>(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [pendingRequests, setPendingRequests] = useState<BootstrapData['pendingRequests']>([]);
  const [venueData, setVenueData] = useState<VenueData[]>([]);
  const [notifPermission, setNotifPermission] = useState<NotificationPermissionState>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return 'unsupported';
    }
    return Notification.permission;
  });
  const notificationPermissionRef = useRef(notifPermission);

  const [selectedArea, setSelectedArea] = useState<string>('Westlands');
  const [areaPickerOpen, setAreaPickerOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<Category>('All');
  const [selectedTimeWindow, setSelectedTimeWindow] = useState<TimeWindow>('All');
  const [isLiveMode, setIsLiveMode] = useState(false);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [selectedAttendee, setSelectedAttendee] = useState<Attendee | null>(null);
  const [activeThreadId, setActiveThreadId] = useState<string>('');
  const [chatDraft, setChatDraft] = useState('');
  const [securityBanner, setSecurityBanner] = useState<string | null>(null);
  const [rateState, setRateState] = useState<MultiBucketRateState>(() => loadPersistedRateState());
  const [blockedUserIds, setBlockedUserIds] = useState<string[]>([]);
  const socketRef = useRef<Socket | null>(null);

  const [securitySettings, setSecuritySettings] = useState<SecuritySettings>({
    strictInputSanitization: true,
    hideExactSpotUntilAccepted: true
  });

  useEffect(() => {
    notificationPermissionRef.current = notifPermission;
  }, [notifPermission]);

  const handleRequestNotificationPermission = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setNotifPermission('unsupported');
      setSecurityBanner('Browser push API unavailable; in-app alerts are active.');
      return;
    }
    try {
      const result = await window.Notification.requestPermission();
      setNotifPermission(result);
      if (result === 'granted') setSecurityBanner('Browser alerts are enabled while RoundUp is open; in-app alerts remain available.');
    } catch (error) {
      setSecurityBanner(error instanceof Error ? `Unable to enable browser notifications: ${error.message}` : 'Unable to enable browser notifications.');
    }
  };

  const handleApprovePlanRequest = async (planId: string, userId: string) => {
    try {
      await postJson(`/api/plans/${encodeURIComponent(planId)}/members/${encodeURIComponent(userId)}/approve`);
      await refreshWorkspace();
    } catch (error) {
      setSecurityBanner(error instanceof Error ? error.message : 'Unable to approve this plan request.');
    }
  };

  const handleMarkNotificationsRead = async () => {
    try {
      await postJson('/api/notifications/read');
      setNotifications((current) => current.map((item) => ({ ...item, read: true })));
    } catch (error) {
      setSecurityBanner(error instanceof Error ? error.message : 'Unable to update notifications.');
    }
  };

  const handleSignOut = async () => {
    try {
      await postJson('/api/auth/logout');
      onSignOut();
    } catch (error) {
      setSecurityBanner(error instanceof Error ? error.message : 'Unable to sign out.');
    }
  };

  const guardAction = (action: RateActionType, rawText = ''): boolean => {
    if (securitySettings.strictInputSanitization && isSuspiciousPayload(rawText)) {
      setSecurityBanner(`Security block: Potentially unsafe payload rejected on "${action}".`);
      return false;
    }
    const result = consumeActionQuota(rateState, action);
    setRateState(result.nextState);
    if (!result.allowed) { setSecurityBanner(result.reason || 'Rate limit exceeded.'); return false; }
    setSecurityBanner(null);
    return true;
  };

  const refreshWorkspace = useCallback(async () => {
    const data = await apiRequest<BootstrapData>('/api/bootstrap');
    setPlans(data.plans);
    setLiveDrinkers(data.drinkers);
    setDrinkChats(data.drinkChats);
    setMessages(data.messages);
    setNotifications(data.notifications);
    setBlockedUserIds(data.blockedUserIds);
    setIsUserCheckedIn(data.isUserCheckedIn);
    setPendingRequests(data.pendingRequests);
    setVenueData(data.venues);
    setIsLiveMode(data.isUserCheckedIn);
  }, []);

  useEffect(() => {
    refreshWorkspace().catch((error: unknown) => {
      setSecurityBanner(error instanceof Error ? error.message : 'Unable to load RoundUp data.');
    });
  }, [refreshWorkspace]);

  useEffect(() => {
    const socket = io({ withCredentials: true });
    socketRef.current = socket;
    socket.on('message:new', (message: ChatMessage) => {
      setMessages((current) => current.some((item) => item.id === message.id) ? current : [...current, message]);
    });
    socket.on('notification:new', (notification: AppNotification) => {
      setNotifications((current) => current.some((item) => item.id === notification.id) ? current : [notification, ...current]);
      if (notificationPermissionRef.current === 'granted' && typeof window !== 'undefined' && 'Notification' in window) {
        try {
          new window.Notification(notification.title, { body: notification.body });
        } catch (error) {
          setSecurityBanner(error instanceof Error ? `Browser alert unavailable: ${error.message}` : 'Browser alert unavailable.');
        }
      }
    });
    socket.on('checkins:updated', () => {
      refreshWorkspace().catch((error: unknown) => {
        setSecurityBanner(error instanceof Error ? error.message : 'Unable to refresh live check-ins.');
      });
    });
    socket.on('access:updated', () => {
      refreshWorkspace().catch((error: unknown) => {
        setSecurityBanner(error instanceof Error ? error.message : 'Unable to refresh account access.');
      });
    });
    socket.on('account:status', (status: { status: string }) => {
      if (status.status === 'suspended') onSignOut();
    });
    socket.on('connect_error', () => {
      setSecurityBanner('Live updates are reconnecting. Your changes still sync with the server.');
    });
    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [refreshWorkspace]);

  useEffect(() => {
    const socket = socketRef.current;
    if (!socket || !activeThreadId) return;
    socket.emit('thread:join', activeThreadId, (result: { ok: boolean; error?: string }) => {
      if (!result.ok && result.error) setSecurityBanner(result.error);
    });
    return () => {
      socket.emit('thread:leave', activeThreadId);
    };
  }, [activeThreadId]);

  const activeCount = useMemo(() => {
    const visibleDrinkers = liveDrinkers.filter((d) => d.inviteStatus !== 'blocked' && !blockedUserIds.includes(d.attendee.id)).length;
    return visibleDrinkers + (isLiveMode ? 1 : 0);
  }, [liveDrinkers, isLiveMode, blockedUserIds]);

  const unreadNotifications = notifications.filter((n) => !n.read).length;

  const filteredPlans = useMemo(() => {
    return plans.filter((plan) => {
      if (blockedUserIds.includes(plan.host.id)) return false;
      const matchesArea =
        selectedArea === 'All Nairobi' ||
        plan.neighborhood.toLowerCase() === selectedArea.toLowerCase();
      const matchesCategory =
        selectedCategory === 'All' || plan.category === selectedCategory;
      const matchesTime =
        selectedTimeWindow === 'All' || plan.timeWindow === selectedTimeWindow;
      const q = searchQuery.trim().toLowerCase();
      const matchesQuery =
        !q ||
        plan.title.toLowerCase().includes(q) ||
        plan.description.toLowerCase().includes(q) ||
        plan.venue.toLowerCase().includes(q) ||
        plan.neighborhood.toLowerCase().includes(q) ||
        (plan.vibeTag && plan.vibeTag.toLowerCase().includes(q));

      return matchesArea && matchesCategory && matchesTime && matchesQuery;
    });
  }, [plans, selectedArea, selectedCategory, selectedTimeWindow, searchQuery, blockedUserIds]);

  const myPlans = useMemo(
    () => plans.filter((p) => (p.joinStatus !== 'none' || p.saved) && !blockedUserIds.includes(p.host.id)),
    [plans, blockedUserIds]
  );

  // Step 1: Send drink wave (chat stays locked until mutual accept)
  const handleSendDrinkInvite = async (drinkerId: string) => {
    if (!guardAction('drink_invite')) return;
    const target = liveDrinkers.find((d) => d.id === drinkerId);
    if (!target || target.inviteStatus === 'blocked' || blockedUserIds.includes(target.attendee.id)) return;

    try {
      await postJson(`/api/checkins/${encodeURIComponent(drinkerId)}/invites`);
      await refreshWorkspace();
    } catch (error) {
      setSecurityBanner(error instanceof Error ? error.message : 'Unable to send drink wave.');
    }
  };

  const handleAcceptDrinkInvite = async (drinkerId: string) => {
    if (!guardAction('mutual_accept')) return;
    const target = liveDrinkers.find((d) => d.id === drinkerId);
    if (!target?.incomingInviteId || blockedUserIds.includes(target.attendee.id)) return;
    try {
      const result = await postJson<{ threadId: string }>(`/api/invites/${encodeURIComponent(target.incomingInviteId)}/accept`);
      await refreshWorkspace();
      setActiveThreadId(result.threadId);
      setActiveTab('chats');
    } catch (error) {
      setSecurityBanner(error instanceof Error ? error.message : 'Unable to accept drink wave.');
    }
  };

  const handleOpenDrinkChat = (drinkerId: string) => {
    const chat = drinkChats.find((item) => item.drinkerId === drinkerId);
    if (!chat || blockedUserIds.includes(chat.peer.id)) return;
    setActiveThreadId(chat.id);
    setActiveTab('chats');
  };

  const handleUpgradeDrinkMatchToPlan = async (drinkerId: string) => {
    if (!guardAction('create_plan')) return;
    const target = liveDrinkers.find((d) => d.id === drinkerId);
    if (!target || target.inviteStatus !== 'accepted') return;

    try {
      await postJson('/api/plans', {
        category: 'Drinks',
        title: `${target.shareIntent} with ${target.attendee.name}`,
        description: `Coordinated from Drink Radar at ${target.jointName}: ${target.drinkOrder}.`,
        timeLabel: 'Happening now',
        timeWindow: 'Happening Soon',
        neighborhood: target.neighborhood,
        venue: target.jointName,
        maxSpots: 4,
        hostApprovalRequired: false,
        meetingPinNote: target.tableOrSpot,
        vibeTag: 'From Drink Chat'
      });
      await refreshWorkspace();
      setActiveTab('my-plans');
    } catch (error) {
      setSecurityBanner(error instanceof Error ? error.message : 'Unable to create a plan from this drink chat.');
    }
  };

  const handleBlockDrinker = async (drinkerId: string) => {
    const target = liveDrinkers.find((d) => d.id === drinkerId);
    if (!target) return;
    try {
      await postJson(`/api/blocks/${encodeURIComponent(target.attendee.id)}`);
      await refreshWorkspace();
      setSecurityBanner(`Blocked ${target.attendee.name}.`);
    } catch (error) {
      setSecurityBanner(error instanceof Error ? error.message : 'Unable to block this user.');
    }
  };

  const handleReportAttendee = async (targetUserId: string, category: string, details: string) => {
    try {
      await postJson('/api/reports', { targetUserId, category, details });
      setSelectedAttendee(null);
      setSecurityBanner('Report submitted to the moderation queue.');
    } catch (error) {
      setSecurityBanner(error instanceof Error ? error.message : 'Unable to submit report.');
    }
  };

  const handleCheckInSelf = (data: {
    jointName: string;
    drinkOrder: string;
    shareIntent: DrinkShareIntent;
    tableOrSpot: string;
  }) => {
    const cleanDrink = sanitizeStrictText(data.drinkOrder, 80);
    const cleanSpot = sanitizeStrictText(data.tableOrSpot, 60);
    if (!NAIROBI_JOINTS.includes(data.jointName)) { setSecurityBanner('Select an approved public venue.'); return; }
    if (!guardAction('check_in', `${cleanDrink} ${cleanSpot}`)) return;

    postJson('/api/checkins', { ...data, drinkOrder: cleanDrink, tableOrSpot: cleanSpot })
      .then(() => refreshWorkspace())
      .then(() => setIsLiveMode(true))
      .catch((error: unknown) => setSecurityBanner(error instanceof Error ? error.message : 'Unable to check in.'));
  };

  const handleJoinToggle = async (planId: string) => {
    if (!guardAction('create_plan')) return;
    const selectedPlan = plans.find((p) => p.id === planId);
    if (!selectedPlan || blockedUserIds.includes(selectedPlan.host.id)) return;
    try {
      await postJson(`/api/plans/${encodeURIComponent(planId)}/join`);
      await refreshWorkspace();
    } catch (error) {
      setSecurityBanner(error instanceof Error ? error.message : 'Unable to update plan membership.');
    }
  };

  const handleSaveToggle = async (planId: string) => {
    try {
      await postJson(`/api/plans/${encodeURIComponent(planId)}/save`);
      await refreshWorkspace();
    } catch (error) {
      setSecurityBanner(error instanceof Error ? error.message : 'Unable to save this plan.');
    }
  };

  const handleCreatePlan = async (newPlan: Plan): Promise<boolean> => {
    if (!guardAction('create_plan', `${newPlan.title} ${newPlan.description} ${newPlan.meetingPinNote}`)) return false;
    if (!NAIROBI_JOINTS.includes(newPlan.venue)) { setSecurityBanner('Choose an approved public venue.'); return false; }
    try {
      const result = await postJson<{ plan: Plan }>('/api/plans', {
        ...newPlan,
        title: sanitizeStrictText(newPlan.title, 100),
        description: sanitizeStrictText(newPlan.description, 280),
        venue: sanitizeStrictText(newPlan.venue, 80),
        meetingPinNote: sanitizeStrictText(newPlan.meetingPinNote, 140)
      });
      await refreshWorkspace();
      setSelectedArea(result.plan.neighborhood);
      setSelectedCategory('All');
      setSelectedTimeWindow('All');
      setActiveTab('discover');
      return true;
    } catch (error) {
      setSecurityBanner(error instanceof Error ? error.message : 'Unable to create plan.');
      return false;
    }
  };

  const handleOpenPlanChat = (planId: string) => {
    const plan = plans.find((p) => p.id === planId);
    if (!plan || plan.joinStatus !== 'approved' || blockedUserIds.includes(plan.host.id)) return;
    setActiveThreadId(planId);
    setActiveTab('chats');
  };

  const sendChatText = async (raw: string) => {
    if (!guardAction('chat_message', raw)) return;
    const clean = sanitizeStrictText(raw, 300);
    if (!clean) return;

    const activeDrink = drinkChats.find((c) => c.id === activeThreadId);
    const activePlan = plans.find((p) => p.id === activeThreadId);
    const isUnlocked = Boolean(activeDrink && !blockedUserIds.includes(activeDrink.peer.id)) || (activePlan?.joinStatus === 'approved' && !blockedUserIds.includes(activePlan.host.id));

    if (!isUnlocked) {
      setSecurityBanner('Chat locked: Mutual acceptance or plan approval is required first.');
      return;
    }

    try {
      const result = await postJson<{ message: ChatMessage }>(`/api/threads/${encodeURIComponent(activeThreadId)}/messages`, { text: clean });
      setMessages((prev) => prev.some((item) => item.id === result.message.id) ? prev : [...prev, result.message]);
    } catch (error) {
      setSecurityBanner(error instanceof Error ? error.message : 'Unable to send message.');
    }
  };

  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatDraft.trim()) return;
    void sendChatText(chatDraft);
    setChatDraft('');
  };

  const activeDrinkChat = drinkChats.find((c) => c.id === activeThreadId && !blockedUserIds.includes(c.peer.id));
  const activePlanThread = plans.find((p) => p.id === activeThreadId);
  const currentThreadMessages = messages.filter((m) => m.threadId === activeThreadId && (!activeThreadId.startsWith('drink-') || Boolean(activeDrinkChat)));
  const joinedPlanThreads = plans.filter((p) => p.joinStatus !== 'none' && !blockedUserIds.includes(p.host.id));

  return (
    <div className="min-h-screen flex flex-col pb-24">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200/80">
        <div className="max-w-5xl mx-auto px-4 h-16 flex items-center justify-between">
          <button
            type="button"
            onClick={() => setActiveTab('discover')}
            aria-current={activeTab === 'discover' ? 'page' : undefined}
            className="flex items-center gap-2 text-left"
          >
            <span className="w-7 h-7 rounded-full border-2 border-orange-500 flex items-center justify-center">
              <span className="w-2.5 h-2.5 rounded-full bg-orange-500" />
            </span>
            <span className="text-xl font-extrabold tracking-tight text-slate-900">
              round<span className="text-orange-500">up</span>
            </span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowMap((m) => !m)}
              className={`px-3 py-1.5 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                showMap
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <MapIcon className="w-3.5 h-3.5 text-orange-400" />
              <span className="hidden sm:inline">Map</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('profile')}
              aria-label="Notifications"
              className="relative w-10 h-10 rounded-full border border-slate-200 bg-white hover:bg-slate-50 flex items-center justify-center text-slate-700"
            >
              <Bell className="w-4 h-4" />
              {unreadNotifications > 0 && (
                <span className="w-2 h-2 rounded-full bg-orange-500 absolute top-2.5 right-2.5" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('profile')}
              aria-label={`Open ${user.name}'s profile`}
              className="w-10 h-10 rounded-full bg-emerald-100 text-emerald-900 font-bold text-xs flex items-center justify-center border border-emerald-200"
            >
              {user.initials}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 pt-6 space-y-6">
        {securityBanner && (
          <div className="rounded-2xl bg-slate-900 text-amber-200 border border-amber-500/40 px-4 py-3 text-xs flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
              <span>{securityBanner}</span>
            </div>
            <button
              type="button"
              onClick={() => setSecurityBanner(null)}
              className="text-slate-300 hover:text-white font-semibold"
            >
              Dismiss
            </button>
          </div>
        )}

        {activeTab === 'discover' && (
          <>
            {/* Hero / Live Status Card */}
            <section className="bg-white rounded-3xl p-5 sm:p-6 border border-slate-200/80 shadow-xs space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <span className="inline-block text-[11px] font-bold uppercase tracking-wider text-orange-600">
                    Your social life, live
                  </span>
                  <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
                    Find your people. Go do something.
                  </h1>
                  <p className="text-sm text-slate-600">
                    Chat 1-on-1 after a mutual drink wave, or join group plans around Nairobi.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    if (isUserCheckedIn) {
                      apiRequest('/api/checkins', { method: 'DELETE' })
                        .then(() => refreshWorkspace())
                        .catch((error: unknown) => setSecurityBanner(error instanceof Error ? error.message : 'Unable to end check-in.'));
                    } else {
                      document.getElementById('drink-radar')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                      setSecurityBanner('Check in at a public venue in Drink Radar to go live.');
                    }
                  }}
                  className={`self-start sm:self-center inline-flex items-center gap-2 px-4 py-2.5 rounded-full text-xs font-bold transition-all shadow-xs ${
                    isLiveMode
                      ? 'bg-emerald-600 text-white ring-4 ring-emerald-100'
                      : 'bg-slate-900 hover:bg-slate-800 text-white'
                  }`}
                >
                  <Radio className={`w-4 h-4 ${isLiveMode ? 'animate-pulse' : 'text-orange-400'}`} />
                  {isLiveMode ? 'You are Live' : 'Go Live'}
                </button>
              </div>

              <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex -space-x-2">
                    {liveDrinkers.slice(0, 3).map((drinker) => (
                      <button
                        key={drinker.attendee.id}
                        type="button"
                        onClick={() => setSelectedAttendee(drinker.attendee)}
                        title={`${drinker.attendee.name} (Checked in nearby)`}
                        className={`w-8 h-8 rounded-full ${drinker.attendee.color} border-2 border-white flex items-center justify-center text-xs font-bold hover:scale-105 transition-transform`}
                      >
                        {drinker.attendee.initials}
                      </button>
                    ))}
                    {activeCount > 3 && <span className="w-8 h-8 rounded-full bg-slate-900 text-white border-2 border-white flex items-center justify-center text-[11px] font-bold">
                      +{activeCount - 3}
                    </span>}
                  </div>
                  <div className="text-xs text-slate-600">
                    <span className="font-bold text-slate-900">{activeCount} people active</span>{' '}
                    nearby right now
                  </div>
                </div>

                <div className="relative flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700">
                    <MapPin className="w-3.5 h-3.5 text-orange-500" />
                    {selectedArea === 'All Nairobi' ? 'All Nairobi' : `${selectedArea}, Nairobi`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setAreaPickerOpen((o) => !o)}
                    className="text-xs font-semibold text-orange-600 hover:text-orange-700 px-2.5 py-1 rounded-lg bg-orange-50 hover:bg-orange-100 transition-colors"
                  >
                    Change area
                  </button>

                  {areaPickerOpen && (
                    <div className="absolute right-0 top-9 z-20 w-48 bg-white rounded-2xl shadow-lg border border-slate-200 p-1.5">
                      {NAIROBI_AREAS.map((area) => (
                        <button
                          key={area}
                          type="button"
                          onClick={() => {
                            setSelectedArea(area);
                            setAreaPickerOpen(false);
                          }}
                          className={`w-full text-left px-3 py-2 rounded-xl text-xs font-medium transition-colors ${
                            selectedArea === area
                              ? 'bg-orange-50 text-orange-700 font-bold'
                              : 'text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {area}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </section>

            {/* Drink Radar with Pre-Join Chat After Mutual Accept */}
            <SameJointDrinkersSection
              currentJoint={currentJoint}
              onChangeJoint={setCurrentJoint}
              drinkers={liveDrinkers}
              blockedUserIds={blockedUserIds}
              onSendDrinkInvite={handleSendDrinkInvite}
              onAcceptDrinkInvite={handleAcceptDrinkInvite}
              onOpenDrinkChat={handleOpenDrinkChat}
              onUpgradeToPlan={handleUpgradeDrinkMatchToPlan}
              onBlockDrinker={handleBlockDrinker}
              onSelectAttendee={setSelectedAttendee}
              onCheckInSelf={handleCheckInSelf}
              isUserCheckedIn={isUserCheckedIn}
              hideExactSpotUntilAccepted={securitySettings.hideExactSpotUntilAccepted}
            />

            {/* Interactive Map */}
            {showMap && (
              <VenueMapPanel
                selectedArea={selectedArea}
                currentJoint={currentJoint}
                onSelectJoint={setCurrentJoint}
                venueData={venueData}
                drinkers={liveDrinkers}
                blockedUserIds={blockedUserIds}
                plans={plans}
                hideExactSpotUntilAccepted={securitySettings.hideExactSpotUntilAccepted}
              />
            )}

            {/* Search & Filters */}
            <section className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">Group plans around you</h2>
                  <p className="text-xs text-slate-500">
                    Showing {filteredPlans.length} {filteredPlans.length === 1 ? 'plan' : 'plans'} in{' '}
                    {selectedArea}
                  </p>
                </div>

                <div className="relative w-full sm:w-72">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    type="text"
                    aria-label="Search plans, venues or vibes"
                    maxLength={80}
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(normalizeAndCleanInvisible(e.target.value).slice(0, 80))}
                    placeholder="Search plans, venues or vibes..."
                    className="w-full pl-9 pr-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                {(['All', 'Football', 'Drinks', 'Games', 'Coffee', 'Nightlife'] as Category[]).map(
                  (category) => (
                    <button
                      key={category}
                      type="button"
                      onClick={() => setSelectedCategory(category)}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-semibold shrink-0 transition-all ${
                        selectedCategory === category
                          ? 'bg-slate-900 text-white shadow-xs'
                          : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {category}
                    </button>
                  )
                )}
              </div>

              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
                <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider shrink-0">
                  When:
                </span>
                {(['All', 'Happening Soon', 'Today', 'This Weekend'] as TimeWindow[]).map(
                  (windowItem) => (
                    <button
                      key={windowItem}
                      type="button"
                      onClick={() => setSelectedTimeWindow(windowItem)}
                      className={`px-3 py-1 rounded-lg text-xs font-medium shrink-0 transition-colors ${
                        selectedTimeWindow === windowItem
                          ? 'bg-orange-100 text-orange-800 font-semibold'
                          : 'text-slate-500 hover:bg-slate-100'
                      }`}
                    >
                      {windowItem}
                    </button>
                  )
                )}
              </div>
            </section>

            {/* Plans Grid */}
            {filteredPlans.length > 0 ? (
              <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredPlans.map((plan) => (
                  <PlanCard
                    key={plan.id}
                    plan={plan}
                    onJoinToggle={handleJoinToggle}
                    onSaveToggle={handleSaveToggle}
                    onSelectAttendee={setSelectedAttendee}
                    onOpenChat={handleOpenPlanChat}
                  />
                ))}
              </section>
            ) : (
              <div className="bg-white rounded-3xl p-8 border border-slate-200 text-center space-y-3">
                <p className="text-sm font-semibold text-slate-800">
                  No plans match those filters in {selectedArea} yet.
                </p>
                <div className="flex items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedArea('All Nairobi');
                      setSelectedCategory('All');
                      setSelectedTimeWindow('All');
                      setSearchQuery('');
                    }}
                    className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Reset filters
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsCreateOpen(true)}
                    className="px-4 py-2 rounded-xl bg-orange-500 text-white text-xs font-semibold hover:bg-orange-600"
                  >
                    + Create plan
                  </button>
                </div>
              </div>
            )}

            <section className="rounded-3xl bg-orange-50 border border-orange-200/70 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">Nothing catching your eye?</h3>
                <p className="text-xs text-slate-600">
                  Drop a plan in {selectedArea === 'All Nairobi' ? 'Nairobi' : selectedArea} and let people pull up.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsCreateOpen(true)}
                className="self-start sm:self-center inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold shrink-0"
              >
                <Plus className="w-4 h-4" />
                Create plan
              </button>
            </section>
          </>
        )}

        {/* My Plans Tab */}
        {activeTab === 'my-plans' && (
          <section className="space-y-4">
            <div>
              <h1 className="text-xl font-extrabold text-slate-900">My Plans</h1>
              <p className="text-xs text-slate-500">
                Your confirmed plans, requests, and saved meetups.
              </p>
            </div>
            {pendingRequests.length > 0 && (
              <section aria-labelledby="plan-requests-title" className="rounded-2xl bg-amber-50 border border-amber-200 p-4 space-y-3">
                <h2 id="plan-requests-title" className="text-sm font-bold text-amber-950">Requests to your plans</h2>
                {pendingRequests.map((request) => (
                  <div key={`${request.planId}-${request.userId}`} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl bg-white p-3 border border-amber-100">
                    <p className="text-sm text-slate-800"><strong>{request.userName}</strong> wants to join <strong>{request.planTitle}</strong>.</p>
                    <button type="button" onClick={() => void handleApprovePlanRequest(request.planId, request.userId)} className="shrink-0 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700">
                      Confirm guest
                    </button>
                  </div>
                ))}
              </section>
            )}
            {myPlans.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {myPlans.map((plan) => (
                  <PlanCard
                    key={plan.id}
                    plan={plan}
                    onJoinToggle={handleJoinToggle}
                    onSaveToggle={handleSaveToggle}
                    onSelectAttendee={setSelectedAttendee}
                    onOpenChat={handleOpenPlanChat}
                  />
                ))}
              </div>
            ) : (
              <div className="bg-white rounded-3xl p-8 border border-slate-200 text-center space-y-2">
                <p className="text-sm font-semibold text-slate-800">No plans here yet</p>
                <button
                  type="button"
                  onClick={() => setActiveTab('discover')}
                  className="px-4 py-2 rounded-xl bg-orange-500 text-white text-xs font-semibold"
                >
                  Explore Discover
                </button>
              </div>
            )}
          </section>
        )}

        {/* Chats Tab: Pre-Join Drink Chats + Group Plan Threads */}
        {activeTab === 'chats' && (
          <section className="bg-white rounded-3xl border border-slate-200 overflow-hidden grid grid-cols-1 md:grid-cols-3 min-h-[460px]">
            <div className="border-b md:border-b-0 md:border-r border-slate-200 p-3 space-y-3">
              <div className="space-y-1">
                <h2 className="text-xs font-bold uppercase tracking-wider text-amber-700 px-2 py-1">
                  Pre-Join Drink Chats (Mutual Accept)
                </h2>
                {drinkChats.map((dc) => (
                  <button
                    key={dc.id}
                    type="button"
                    onClick={() => setActiveThreadId(dc.id)}
                    className={`w-full text-left p-3 rounded-2xl transition-colors ${
                      activeThreadId === dc.id
                        ? 'bg-amber-50 border border-amber-200'
                        : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900 truncate">
                        {dc.peer.name} · {dc.jointName}
                      </span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 shrink-0">
                        Pre-plan
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                      {dc.shareIntent} · {dc.drinkOrder}
                    </p>
                  </button>
                ))}
              </div>

              <div className="space-y-1">
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400 px-2 py-1">
                  Group Plan Threads
                </h2>
                {joinedPlanThreads.map((plan) => (
                  <button
                    key={plan.id}
                    type="button"
                    onClick={() => setActiveThreadId(plan.id)}
                    className={`w-full text-left p-3 rounded-2xl transition-colors ${
                      activeThreadId === plan.id
                        ? 'bg-orange-50 border border-orange-200'
                        : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900 truncate">{plan.title}</span>
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                          plan.joinStatus === 'approved'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {plan.joinStatus === 'approved' ? 'In' : 'Pending'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {plan.neighborhood} · {plan.venue}
                    </p>
                  </button>
                ))}
              </div>
            </div>

            <div className="md:col-span-2 flex flex-col justify-between p-4">
              {activeDrinkChat || activePlanThread ? (
                <>
                  <div className="pb-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        {activeDrinkChat
                          ? `Drink Chat with ${activeDrinkChat.peer.name} (${activeDrinkChat.jointName})`
                          : activePlanThread?.title}
                      </h3>
                      <p className="text-xs text-slate-500">
                        {activeDrinkChat
                          ? `${activeDrinkChat.shareIntent} · Spot: ${activeDrinkChat.tableOrSpot}`
                          : `${activePlanThread?.venue} · ${activePlanThread?.timeLabel}`}
                      </p>
                    </div>

                    {activeDrinkChat && (
                      <button
                        type="button"
                        onClick={() => handleUpgradeDrinkMatchToPlan(activeDrinkChat.drinkerId)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
                      >
                        <PlusCircle className="w-3.5 h-3.5 text-amber-400" />
                        {activeDrinkChat.upgradedToPlanId ? 'Added to My Plans' : 'Turn into Plan'}
                      </button>
                    )}

                    {activePlanThread?.joinStatus === 'approved' && (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Pin unlocked
                      </span>
                    )}
                  </div>

                  <div className="flex-1 py-4 space-y-3 overflow-y-auto max-h-64">
                    {currentThreadMessages.map((msg) => (
                      <div
                        key={msg.id}
                        className={`text-xs ${
                          msg.isSystem
                            ? 'bg-slate-50 border border-slate-200/80 text-slate-600 rounded-xl p-2.5 text-center'
                            : 'bg-orange-50/70 text-slate-800 rounded-2xl p-3'
                        }`}
                      >
                        {!msg.isSystem && (
                          <div className="font-bold text-slate-900 mb-0.5">
                            {msg.senderName}{' '}
                            <span className="font-normal text-[10px] text-slate-400">
                              {msg.timestamp}
                            </span>
                          </div>
                        )}
                        <p>{msg.text}</p>
                      </div>
                    ))}
                  </div>

                  {/* Quick Drink Openers */}
                  {activeDrinkChat && (
                    <div className="pb-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                      {DRINK_OPENERS.map((opener) => (
                        <button
                          key={opener}
                          type="button"
                          onClick={() => sendChatText(opener)}
                          className="px-2.5 py-1 rounded-full bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-[11px] font-medium shrink-0"
                        >
                          {opener}
                        </button>
                      ))}
                    </div>
                  )}

                  {activePlanThread && activePlanThread.joinStatus !== 'approved' ? (
                    <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center gap-2">
                      <Lock className="w-4 h-4 text-amber-600 shrink-0" />
                      <span>Group chat unlocks once the host approves your request.</span>
                    </div>
                  ) : (
                    <form onSubmit={handleSendMessage} className="pt-2 flex items-center gap-2">
                      <input
                        type="text"
                        aria-label="Chat message"
                        maxLength={300}
                        value={chatDraft}
                        onChange={(e) => setChatDraft(e.target.value)}
                        placeholder="Message before joining or coordinate your spot..."
                        className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-orange-500"
                      />
                      <button
                        type="submit"
                        className="p-2.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white"
                      >
                        <Send className="w-4 h-4" />
                      </button>
                    </form>
                  )}
                </>
              ) : (
                <div className="text-center text-xs text-slate-500 my-auto">
                  Accept a drink wave or join a plan to chat.
                </div>
              )}
            </div>
          </section>
        )}

        {/* Profile Tab: Notifications + Strict Security Controls */}
        {activeTab === 'profile' && (
          <section className="max-w-2xl mx-auto space-y-5">
            <div className="bg-white rounded-3xl p-6 border border-slate-200 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3.5">
                  <div className="w-14 h-14 rounded-2xl bg-emerald-100 text-emerald-900 font-extrabold text-lg flex items-center justify-center">
                    {user.initials}
                  </div>
                  <div>
                    <div className="flex items-center gap-1.5">
                      <h2 className="text-lg font-bold text-slate-900">{user.name}</h2>
                      <Lock className="w-4 h-4 text-emerald-600" />
                    </div>
                    <p className="text-xs text-slate-500">
                      {user.email} · {selectedArea}, Nairobi
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleRequestNotificationPermission}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold"
                >
                  <BellRing className="w-3.5 h-3.5" />
                  Allow Notifications ({notifPermission})
                </button>
              </div>

              <button type="button" onClick={() => void handleSignOut()} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                Sign out
              </button>

              {/* Strict Security Toggles */}
              <div className="pt-3 border-t border-slate-100 space-y-2.5">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Privacy and account safety
                </div>

                <label className="flex items-center justify-between p-3 rounded-2xl bg-slate-50 text-xs cursor-pointer">
                  <div>
                    <div className="font-semibold text-slate-900">Client-side input checks</div>
                    <div className="text-slate-500">The server also validates and limits all submitted content.</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={securitySettings.strictInputSanitization}
                    onChange={(e) =>
                      setSecuritySettings((s) => ({ ...s, strictInputSanitization: e.target.checked }))
                    }
                    className="w-4 h-4 accent-orange-500"
                  />
                </label>

                <label className="flex items-center justify-between p-3 rounded-2xl bg-slate-50 text-xs cursor-pointer">
                  <div>
                    <div className="font-semibold text-slate-900">Mask exact spot until mutual accept</div>
                    <div className="text-slate-500">Prevents unsolicited location scraping before both users accept</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={securitySettings.hideExactSpotUntilAccepted}
                    onChange={(e) =>
                      setSecuritySettings((s) => ({ ...s, hideExactSpotUntilAccepted: e.target.checked }))
                    }
                    className="w-4 h-4 accent-orange-500"
                  />
                </label>

                <label className="flex items-center justify-between p-3 rounded-2xl bg-slate-50 text-xs cursor-pointer">
                  <div>
                    <div className="font-semibold text-slate-900">Identity verification</div>
                    <div className="text-slate-500">Not enabled yet; no profile is marked verified without a verification provider.</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={false}
                    disabled
                    aria-label="Identity verification is not configured"
                    className="w-4 h-4 accent-orange-500"
                  />
                </label>

                <div className="p-3 rounded-2xl bg-slate-50 text-xs">
                  <div>
                    <div className="font-semibold text-slate-900">Server-side rate limits</div>
                    <div className="text-slate-500">Sign-in and chat actions are rate-limited by the API.</div>
                  </div>
                </div>
              </div>
            </div>

            {/* Notifications Feed */}
            <div className="bg-white rounded-3xl p-6 border border-slate-200 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">Recent Alerts</h3>
                <button
                  type="button"
                  onClick={() => void handleMarkNotificationsRead()}
                  className="text-xs font-semibold text-orange-600 hover:underline"
                >
                  Mark all read
                </button>
              </div>
              {notifications.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => {
                    if (!n.read) void handleMarkNotificationsRead();
                    if (n.targetThreadId) setActiveThreadId(n.targetThreadId);
                    setActiveTab(n.targetTab);
                  }}
                  className={`w-full text-left p-3.5 rounded-2xl border text-xs transition-colors ${
                    n.read
                      ? 'bg-slate-50/60 border-slate-100 text-slate-600'
                      : 'bg-orange-50/60 border-orange-200 text-slate-900'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 font-bold">
                    <span>{n.title}</span>
                    <span className="text-[10px] font-normal text-slate-400">{n.timestamp}</span>
                  </div>
                  <p className="mt-0.5 text-slate-600">{n.body}</p>
                </button>
              ))}
            </div>
          </section>
        )}
      </main>

      {/* Bottom Navigation */}
      <nav aria-label="Main navigation" className="fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200">
        <div className="max-w-md mx-auto px-4 h-16 flex items-center justify-between">
          <button
            type="button"
            onClick={() => setActiveTab('discover')}
            aria-current={activeTab === 'discover' ? 'page' : undefined}
            className={`flex flex-col items-center gap-1 text-[11px] font-semibold ${
              activeTab === 'discover' ? 'text-orange-600' : 'text-slate-500'
            }`}
          >
            <Compass className="w-5 h-5" />
            Discover
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('my-plans')}
            aria-current={activeTab === 'my-plans' ? 'page' : undefined}
            className={`relative flex flex-col items-center gap-1 text-[11px] font-semibold ${
              activeTab === 'my-plans' ? 'text-orange-600' : 'text-slate-500'
            }`}
          >
            <CalendarHeart className="w-5 h-5" />
            My Plans
            {myPlans.length > 0 && (
              <span className="absolute -top-0.5 right-1 w-2 h-2 rounded-full bg-orange-500" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setIsCreateOpen(true)}
            aria-label="Create plan"
            className="w-12 h-12 -mt-4 rounded-full bg-orange-500 hover:bg-orange-600 text-white shadow-lg flex items-center justify-center transition-transform active:scale-95"
          >
            <Plus className="w-6 h-6" />
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('chats')}
            aria-current={activeTab === 'chats' ? 'page' : undefined}
            className={`relative flex flex-col items-center gap-1 text-[11px] font-semibold ${
              activeTab === 'chats' ? 'text-orange-600' : 'text-slate-500'
            }`}
          >
            <MessageSquare className="w-5 h-5" />
            Chats
            {drinkChats.length > 0 && (
              <span className="absolute -top-0.5 right-1 w-2 h-2 rounded-full bg-emerald-500" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('profile')}
            aria-current={activeTab === 'profile' ? 'page' : undefined}
            className={`relative flex flex-col items-center gap-1 text-[11px] font-semibold ${
              activeTab === 'profile' ? 'text-orange-600' : 'text-slate-500'
            }`}
          >
            <User className="w-5 h-5" />
            Profile
            {unreadNotifications > 0 && (
              <span className="absolute -top-0.5 right-1 w-2 h-2 rounded-full bg-orange-500" />
            )}
          </button>
        </div>
      </nav>

      {/* Modals */}
      <CreatePlanModal
        isOpen={isCreateOpen}
        defaultNeighborhood={selectedArea}
        currentUser={user}
        venues={venueData}
        onClose={() => setIsCreateOpen(false)}
        onCreatePlan={handleCreatePlan}
      />

      <AttendeeProfileModal
        attendee={selectedAttendee}
        onClose={() => setSelectedAttendee(null)}
        onReport={handleReportAttendee}
      />
    </div>
  );
}

