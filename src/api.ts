import { AppNotification, Attendee, ChatMessage, DirectDrinkChat, LiveDrinker, Plan } from './types/plan';

export interface PendingPlanRequest {
  planId: string;
  userId: string;
  userName: string;
  planTitle: string;
}

export interface VenueData {
  name: string;
  neighborhood: string;
  lat: number;
  lng: number;
  landmark: string;
}

export interface BootstrapData {
  user: Attendee;
  plans: Plan[];
  drinkers: LiveDrinker[];
  drinkChats: DirectDrinkChat[];
  messages: ChatMessage[];
  notifications: AppNotification[];
  venues: VenueData[];
  blockedUserIds: string[];
  isUserCheckedIn: boolean;
  pendingRequests: PendingPlanRequest[];
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  const response = await fetch(path, { ...init, headers, credentials: 'same-origin' });
  if (!response.ok) {
    let message = `Request failed (${response.status}).`;
    try {
      const body = await response.json() as { error?: string };
      if (body.error) message = body.error;
    } catch {
      // Keep the HTTP status message when the server does not return JSON.
    }
    throw new Error(message);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export function postJson<T>(path: string, body?: unknown) {
  return apiRequest<T>(path, { method: 'POST', body: JSON.stringify(body ?? {}) });
}
