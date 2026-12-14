export type Category = 'All' | 'Football' | 'Drinks' | 'Games' | 'Coffee' | 'Nightlife';

export type TimeWindow = 'All' | 'Happening Soon' | 'Today' | 'This Weekend';

export type JoinStatus = 'none' | 'requested' | 'approved';

export type DrinkShareIntent =
  | 'Share a drink'
  | 'Buying a round'
  | 'Splitting a bottle'
  | 'Open to company';

export type DrinkInviteStatus = 'none' | 'sent' | 'accepted' | 'declined' | 'blocked';

export type NotificationPermissionState = 'default' | 'granted' | 'denied' | 'unsupported';

export interface VenueCoords {
  lat: number;
  lng: number;
  landmark: string;
}

export interface Attendee {
  id: string;
  email?: string;
  initials: string;
  name: string;
  bio: string;
  verified: boolean;
  meetupsCount: number;
  vibeTag?: string;
  color: string;
}

export interface LiveDrinker {
  id: string;
  attendee: Attendee;
  jointName: string;
  neighborhood: string;
  distanceLabel: string;
  tableOrSpot: string;
  drinkOrder: string;
  shareIntent: DrinkShareIntent;
  checkedInAgo: string;
  isSameJoint: boolean;
  inviteStatus: DrinkInviteStatus;
  incomingInviteId?: string;
  upgradedToPlanId?: string;
  expiresAt?: number;
}

export interface Plan {
  id: string;
  category: Exclude<Category, 'All'>;
  title: string;
  description: string;
  timeLabel: string;
  timeWindow: Exclude<TimeWindow, 'All'>;
  neighborhood: string;
  venue: string;
  distanceLabel?: string;
  host: Attendee;
  attendees: Attendee[];
  goingCount?: number;
  maxSpots: number;
  joinStatus: JoinStatus;
  saved: boolean;
  publicVenueOnly: boolean;
  hostApprovalRequired: boolean;
  meetingPinNote: string;
  vibeTag?: string;
}

export interface DirectDrinkChat {
  id: string;
  drinkerId: string;
  peer: Attendee;
  jointName: string;
  neighborhood: string;
  tableOrSpot: string;
  drinkOrder: string;
  shareIntent: DrinkShareIntent;
  upgradedToPlanId?: string;
}

export interface ChatMessage {
  id: string;
  threadId: string;
  senderName: string;
  senderInitials: string;
  text: string;
  timestamp: string;
  isSystem?: boolean;
}

export interface AppNotification {
  id: string;
  title: string;
  body: string;
  timestamp: string;
  read: boolean;
  targetTab: 'discover' | 'my-plans' | 'chats' | 'profile';
  targetThreadId?: string;
}

export interface SecuritySettings {
  strictInputSanitization: boolean;
  hideExactSpotUntilAccepted: boolean;
}

