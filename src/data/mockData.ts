import {
  AppNotification,
  Attendee,
  ChatMessage,
  LiveDrinker,
  Plan,
  VenueCoords
} from '../types/plan';

export const NAIROBI_AREAS = [
  'All Nairobi',
  'Westlands',
  'Kilimani',
  'Karen',
  'Lavington',
  'CBD / Upper Hill',
  'Ruiru / Thika Rd',
  'Limuru / Tigoni'
];

export const NAIROBI_JOINTS = [
  'K1 Klub House',
  'Tribe Hotel Rooftop',
  'The Alchemist',
  'The Nairobi Street Kitchen',
  'Artcaffe Oval',
  'Anza Tigoni'
];

export const VENUE_COORDS: Record<string, VenueCoords> = {
  'K1 Klub House': {
    lat: -1.2647,
    lng: 36.8035,
    landmark: 'Ojijo Rd / Ring Rd Westlands · Public Bar Zone'
  },
  'Tribe Hotel Rooftop': {
    lat: -1.2429,
    lng: 36.8012,
    landmark: 'Limuru Rd, Gigiri / Westlands Corridor · Public Lounge'
  },
  'The Alchemist': {
    lat: -1.2634,
    lng: 36.8002,
    landmark: 'Parklands Rd, Westlands · Courtyard & Pool Zone'
  },
  'The Nairobi Street Kitchen': {
    lat: -1.2896,
    lng: 36.7875,
    landmark: 'Mpaka / Woodvale & Kilimani Hub · Public Food & Bar Deck'
  },
  'Artcaffe Oval': {
    lat: -1.2673,
    lng: 36.8021,
    landmark: 'The Oval, Westlands · Patio & Coffee Area'
  },
  'Anza Tigoni': {
    lat: -1.1894,
    lng: 36.6821,
    landmark: 'Limuru / Tigoni Tea Corridor · Garden Venue'
  }
};

export const DRINK_OPENERS = [
  'Pulling up to your spot in 5',
  'Down to split that bottle',
  'Cheers! First round on me',
  'Same joint—where are you seated?'
];

export const ACTIVE_USERS: Attendee[] = [
  {
    id: 'u-wj',
    initials: 'WJ',
    name: 'Wanjiru M.',
    bio: 'Always down for chill sundowners, road trips, and good music.',
    verified: true,
    meetupsCount: 14,
    vibeTag: 'At K1 Klub House',
    color: 'bg-amber-100 text-amber-800'
  },
  {
    id: 'u-jn',
    initials: 'JN',
    name: 'Juma N.',
    bio: 'Arsenal fan, weekend pool player & Westlands regular.',
    verified: true,
    meetupsCount: 9,
    vibeTag: 'Live in Westlands',
    color: 'bg-sky-100 text-sky-800'
  },
  {
    id: 'u-ak',
    initials: 'AK',
    name: 'Amina K.',
    bio: 'Specialty coffee lover & startup builder in Kilimani.',
    verified: true,
    meetupsCount: 19,
    vibeTag: 'Looking for coffee',
    color: 'bg-emerald-100 text-emerald-800'
  },
  {
    id: 'u-tn',
    initials: 'TN',
    name: 'Trevor N.',
    bio: 'Live DJ sets, street food runs, and rooftop vibes.',
    verified: true,
    meetupsCount: 11,
    color: 'bg-purple-100 text-purple-800'
  },
  {
    id: 'u-km',
    initials: 'KM',
    name: 'Kevin M.',
    bio: 'Premier League weekends & nyama choma.',
    verified: true,
    meetupsCount: 7,
    color: 'bg-orange-100 text-orange-800'
  },
  {
    id: 'u-bk',
    initials: 'BK',
    name: 'Brenda K.',
    bio: 'Product designer. Down for board games & brunch.',
    verified: true,
    meetupsCount: 12,
    color: 'bg-rose-100 text-rose-800'
  },
  {
    id: 'u-sn',
    initials: 'SN',
    name: 'Sam N.',
    bio: 'Exploring Nairobi nightlife with good people.',
    verified: true,
    meetupsCount: 8,
    color: 'bg-indigo-100 text-indigo-800'
  },
  {
    id: 'u-mw',
    initials: 'MW',
    name: 'Mercy W.',
    bio: '8-ball pool & casual Friday hangouts.',
    verified: true,
    meetupsCount: 6,
    color: 'bg-teal-100 text-teal-800'
  }
];

export const INITIAL_LIVE_DRINKERS: LiveDrinker[] = [
  {
    id: 'ld-1',
    attendee: ACTIVE_USERS[0],
    jointName: 'K1 Klub House',
    neighborhood: 'Westlands',
    distanceLabel: 'Same joint · ~25m',
    tableOrSpot: 'Garden deck · Table 6',
    drinkOrder: 'Mzinga ya KC Pineapple & tonic',
    shareIntent: 'Splitting a bottle',
    checkedInAgo: '12m ago',
    isSameJoint: true,
    inviteStatus: 'none'
  },
  {
    id: 'ld-2',
    attendee: ACTIVE_USERS[1],
    jointName: 'K1 Klub House',
    neighborhood: 'Westlands',
    distanceLabel: 'Same joint · Main bar',
    tableOrSpot: 'High stools near the screen',
    drinkOrder: 'Tusker Lager / Gin & Tonic',
    shareIntent: 'Share a drink',
    checkedInAgo: '24m ago',
    isSameJoint: true,
    inviteStatus: 'none'
  },
  {
    id: 'ld-3',
    attendee: ACTIVE_USERS[7],
    jointName: 'K1 Klub House',
    neighborhood: 'Westlands',
    distanceLabel: 'Same joint · Courtyard',
    tableOrSpot: 'Booth 2 by the pool table',
    drinkOrder: 'Sweet red wine / Cocktails',
    shareIntent: 'Open to company',
    checkedInAgo: '5m ago',
    isSameJoint: true,
    inviteStatus: 'none'
  },
  {
    id: 'ld-4',
    attendee: ACTIVE_USERS[3],
    jointName: 'The Alchemist',
    neighborhood: 'Westlands',
    distanceLabel: '300m away',
    tableOrSpot: 'Container bar upstairs',
    drinkOrder: 'Whiskey neat & ginger',
    shareIntent: 'Buying a round',
    checkedInAgo: '18m ago',
    isSameJoint: false,
    inviteStatus: 'none'
  },
  {
    id: 'ld-5',
    attendee: ACTIVE_USERS[6],
    jointName: 'The Nairobi Street Kitchen',
    neighborhood: 'Kilimani',
    distanceLabel: '3.2 km away',
    tableOrSpot: 'Rooftop terrace',
    drinkOrder: 'Tequila & lime',
    shareIntent: 'Splitting a bottle',
    checkedInAgo: '30m ago',
    isSameJoint: false,
    inviteStatus: 'none'
  }
];

export const INITIAL_PLANS: Plan[] = [
  {
    id: 'plan-1',
    category: 'Drinks',
    title: 'Spontaneous Friday drinks & sundowners',
    description:
      'Unwinding after work with cold drinks, good music, and zero awkwardness. Pull up if you are around Westlands!',
    timeLabel: 'Starting now',
    timeWindow: 'Happening Soon',
    neighborhood: 'Westlands',
    venue: 'Tribe Hotel Rooftop',
    distanceLabel: '300m away',
    host: ACTIVE_USERS[0],
    attendees: [ACTIVE_USERS[0], ACTIVE_USERS[1]],
    maxSpots: 6,
    joinStatus: 'requested',
    saved: true,
    publicVenueOnly: true,
    hostApprovalRequired: true,
    meetingPinNote: 'Main rooftop lounge bar near the terrace entrance.',
    vibeTag: 'BYO / Split bill'
  },
  {
    id: 'plan-2',
    category: 'Football',
    title: 'Football & a few cold drinks',
    description:
      'Watching the big match on the giant outdoor screen. Come through if you enjoy football banter and good company.',
    timeLabel: 'Starts in 45 min',
    timeWindow: 'Happening Soon',
    neighborhood: 'Westlands',
    venue: 'K1 Klub House',
    distanceLabel: 'Same joint',
    host: ACTIVE_USERS[4],
    attendees: [ACTIVE_USERS[4], ACTIVE_USERS[2], ACTIVE_USERS[3]],
    maxSpots: 6,
    joinStatus: 'none',
    saved: false,
    publicVenueOnly: true,
    hostApprovalRequired: true,
    meetingPinNote: 'Table 4 right in front of the main garden screen.',
    vibeTag: 'Matchday vibe'
  },
  {
    id: 'plan-3',
    category: 'Games',
    title: 'Casual 8-ball pool & chill',
    description:
      'Friendly doubles pool tournament and bites. Beginners welcome—no pressure, just meet new people.',
    timeLabel: 'Starts in 1 hour',
    timeWindow: 'Today',
    neighborhood: 'Westlands',
    venue: 'The Alchemist',
    distanceLabel: '950m away',
    host: ACTIVE_USERS[7],
    attendees: [ACTIVE_USERS[7], ACTIVE_USERS[1]],
    maxSpots: 5,
    joinStatus: 'none',
    saved: false,
    publicVenueOnly: true,
    hostApprovalRequired: false,
    meetingPinNote: 'Pool tables next to the back courtyard bar.',
    vibeTag: 'Instant join'
  },
  {
    id: 'plan-4',
    category: 'Coffee',
    title: 'Saturday coffee & creative convos',
    description:
      'Slow morning pour-overs, pastries, and easy conversations about tech, books, and life in Nairobi.',
    timeLabel: 'Tomorrow · 11:00 AM',
    timeWindow: 'This Weekend',
    neighborhood: 'Westlands',
    venue: 'Artcaffe Oval',
    distanceLabel: '1.5 km away',
    host: ACTIVE_USERS[5],
    attendees: [ACTIVE_USERS[5], ACTIVE_USERS[2], ACTIVE_USERS[3], ACTIVE_USERS[0]],
    maxSpots: 6,
    joinStatus: 'approved',
    saved: true,
    publicVenueOnly: true,
    hostApprovalRequired: true,
    meetingPinNote: 'Outdoor patio long table under the umbrellas.',
    vibeTag: '1 spot left'
  }
];

export const INITIAL_MESSAGES: ChatMessage[] = [
  {
    id: 'm-3', threadId: 'plan-4', senderName: 'RoundUp Safety', senderInitials: 'RU',
    text: 'Approved! Exact meeting spot unlocked: Outdoor patio long table under the umbrellas.',
    timestamp: '10:15 AM', isSystem: true
  },
  {
    id: 'm-4', threadId: 'plan-4', senderName: 'Brenda K.', senderInitials: 'BK',
    text: 'Karibu! Looking forward to tomorrow morning. I will be in a beige jacket.',
    timestamp: '10:18 AM'
  }
];

export const INITIAL_NOTIFICATIONS: AppNotification[] = [
  {
    id: 'notif-2',
    title: 'Plan Approved · Saturday coffee',
    body: 'Brenda K. approved your spot. Table pin unlocked.',
    timestamp: '1h ago',
    read: false,
    targetTab: 'my-plans'
  }
];

export const PLAN_TEMPLATES = [
  {
    label: 'Quick Drinks',
    category: 'Drinks' as const,
    title: 'Spontaneous drinks & good vibes',
    description: 'Grabbing a couple of drinks and unwinding. Pull up if you are nearby!',
    maxSpots: 6,
    timeLabel: 'Starting now',
    timeWindow: 'Happening Soon' as const
  },
  {
    label: 'Watch the Match',
    category: 'Football' as const,
    title: 'Live match screening & banter',
    description: 'Watching the game on the big screen with cold drinks. All fans welcome.',
    maxSpots: 6,
    timeLabel: 'Starts in 45 min',
    timeWindow: 'Happening Soon' as const
  },
  {
    label: 'Grab Coffee',
    category: 'Coffee' as const,
    title: 'Casual coffee & catch-up',
    description: 'Chill coffee session and easy conversation. No pressure, just good company.',
    maxSpots: 4,
    timeLabel: 'Tomorrow · 11:00 AM',
    timeWindow: 'This Weekend' as const
  },
  {
    label: 'Pool & Games',
    category: 'Games' as const,
    title: '8-ball pool & board games',
    description: 'Friendly games, bites, and meeting new people around town.',
    maxSpots: 5,
    timeLabel: 'Tonight · 7:30 PM',
    timeWindow: 'Today' as const
  }
];

