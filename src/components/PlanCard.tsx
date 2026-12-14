import React from 'react';
import {
  Clock,
  MapPin,
  Heart,
  ShieldCheck,
  CheckCircle2,
  MessageCircle,
  Lock,
  Sparkles,
  Beer,
  Trophy,
  Gamepad2,
  Coffee,
  Music
} from 'lucide-react';
import { Attendee, Plan } from '../types/plan';

interface PlanCardProps {
  plan: Plan;
  onJoinToggle: (planId: string) => void;
  onSaveToggle: (planId: string) => void;
  onSelectAttendee: (attendee: Attendee) => void;
  onOpenChat: (planId: string) => void;
}

const CATEGORY_STYLES: Record<
  Plan['category'],
  { gradient: string; badgeBg: string; icon: React.ReactNode }
> = {
  Drinks: {
    gradient: 'from-amber-600 via-orange-600 to-rose-700',
    badgeBg: 'bg-amber-50 text-amber-900',
    icon: <Beer className="w-9 h-9 text-amber-200/90" />
  },
  Football: {
    gradient: 'from-emerald-700 via-teal-700 to-slate-800',
    badgeBg: 'bg-emerald-50 text-emerald-900',
    icon: <Trophy className="w-9 h-9 text-emerald-200/90" />
  },
  Games: {
    gradient: 'from-indigo-700 via-blue-700 to-slate-800',
    badgeBg: 'bg-indigo-50 text-indigo-900',
    icon: <Gamepad2 className="w-9 h-9 text-indigo-200/90" />
  },
  Coffee: {
    gradient: 'from-stone-700 via-amber-800 to-orange-900',
    badgeBg: 'bg-stone-100 text-stone-900',
    icon: <Coffee className="w-9 h-9 text-amber-200/90" />
  },
  Nightlife: {
    gradient: 'from-purple-800 via-fuchsia-800 to-rose-800',
    badgeBg: 'bg-purple-50 text-purple-900',
    icon: <Music className="w-9 h-9 text-fuchsia-200/90" />
  }
};

export const PlanCard: React.FC<PlanCardProps> = ({
  plan,
  onJoinToggle,
  onSaveToggle,
  onSelectAttendee,
  onOpenChat
}) => {
  const style = CATEGORY_STYLES[plan.category];
  const goingCount = plan.goingCount ?? plan.attendees.length + (plan.joinStatus === 'approved' ? 1 : 0);
  const spotsLeft = Math.max(0, plan.maxSpots - goingCount);
  const isAlmostFull = spotsLeft > 0 && spotsLeft <= 2;

  return (
    <article className="bg-white rounded-2xl border border-slate-200/80 shadow-sm hover:shadow-md transition-shadow overflow-hidden flex flex-col">
      {/* Category Visual Banner */}
      <div className={`relative h-32 bg-gradient-to-br ${style.gradient} p-4 flex flex-col justify-between`}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <span className={`px-2.5 py-1 rounded-full text-xs font-semibold shadow-sm ${style.badgeBg}`}>
              {plan.category}
            </span>
            {plan.vibeTag && (
              <span className="px-2.5 py-1 rounded-full text-xs font-medium bg-black/30 text-white backdrop-blur-sm">
                {plan.vibeTag}
              </span>
            )}
          </div>
          <button
            onClick={() => onSaveToggle(plan.id)}
            aria-label={plan.saved ? 'Remove from saved plans' : 'Save plan'}
            className="w-8 h-8 rounded-full bg-white/90 hover:bg-white flex items-center justify-center shadow-sm transition-transform active:scale-90"
          >
            <Heart
              className={`w-4 h-4 ${
                plan.saved ? 'fill-rose-500 text-rose-500' : 'text-slate-700'
              }`}
            />
          </button>
        </div>

        <div className="flex items-end justify-between">
          <div className="flex items-center gap-1.5 text-white/95 text-xs font-medium bg-black/25 px-2.5 py-1 rounded-lg backdrop-blur-sm">
            <MapPin className="w-3.5 h-3.5 text-orange-300 shrink-0" />
            <span>
              {plan.neighborhood} · <strong>{plan.venue}</strong>
            </span>
            {plan.distanceLabel && (
              <span className="text-white/75">({plan.distanceLabel})</span>
            )}
          </div>
          <div className="opacity-85">{style.icon}</div>
        </div>
      </div>

      {/* Card Body */}
      <div className="p-4 flex-1 flex flex-col justify-between space-y-4">
        <div className="space-y-2">
          {/* Time + Urgency */}
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-medium text-slate-600">
              <Clock className="w-3.5 h-3.5 text-orange-500" />
              {plan.timeLabel}
            </span>
            {isAlmostFull && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 font-semibold">
                <Sparkles className="w-3 h-3" />
                {spotsLeft} {spotsLeft === 1 ? 'spot' : 'spots'} left
              </span>
            )}
          </div>

          {/* Title & Description */}
          <h3 className="text-base font-bold text-slate-900 leading-snug">{plan.title}</h3>
          <p className="text-sm text-slate-600 line-clamp-2 leading-relaxed">{plan.description}</p>

          {/* Host & Safety Cues */}
          <div className="pt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <button
              type="button"
              onClick={() => onSelectAttendee(plan.host)}
              className="inline-flex items-center gap-1 font-medium text-slate-700 hover:text-orange-600 transition-colors"
            >
              <span>Host: {plan.host.name}</span>
              {plan.host.verified && <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />}
            </button>
            <span>·</span>
            <span className="inline-flex items-center gap-1 text-slate-500">
              Public venue {plan.hostApprovalRequired ? '· Host approval' : '· Open join'}
            </span>
          </div>
        </div>

        {/* Join Status Info Banner */}
        {plan.joinStatus === 'requested' && (
          <div className="rounded-xl bg-amber-50/90 border border-amber-200/80 p-2.5 text-xs text-amber-900 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span>
                Waiting for <strong>{plan.host.name}</strong> to approve. Exact table pin unlocks on approval.
              </span>
            </div>
            <button
              onClick={() => onOpenChat(plan.id)}
              className="shrink-0 font-semibold text-amber-800 underline hover:text-amber-950"
            >
              Status
            </button>
          </div>
        )}

        {plan.joinStatus === 'approved' && (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-2.5 text-xs text-emerald-900 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>
                <strong>You&apos;re in!</strong> {plan.meetingPinNote}
              </span>
            </div>
            <button
              onClick={() => onOpenChat(plan.id)}
              className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700"
            >
              <MessageCircle className="w-3 h-3" />
              Chat
            </button>
          </div>
        )}

        {/* Footer: Attendees & Action Button */}
        <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex -space-x-2">
              {plan.attendees.slice(0, 4).map((person) => (
                <button
                  key={person.id}
                  type="button"
                  onClick={() => onSelectAttendee(person)}
                  title={`${person.name} — tap to view profile`}
                  className={`w-8 h-8 rounded-full ${person.color} border-2 border-white flex items-center justify-center text-xs font-bold hover:scale-105 transition-transform`}
                >
                  {person.initials}
                </button>
              ))}
              {plan.joinStatus === 'approved' && (
                <div
                  title="You"
                  className="w-8 h-8 rounded-full bg-orange-600 text-white border-2 border-white flex items-center justify-center text-xs font-bold"
                >
                  YO
                </div>
              )}
            </div>
            <span className="text-xs font-medium text-slate-600">
              {goingCount}/{plan.maxSpots} going
            </span>
          </div>

          {plan.joinStatus === 'none' && (
            <button
              onClick={() => onJoinToggle(plan.id)}
              className="px-4 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 active:scale-95 text-white text-xs font-semibold shadow-sm transition-all"
            >
              Join plan
            </button>
          )}

          {plan.joinStatus === 'requested' && (
            <button
              onClick={() => onJoinToggle(plan.id)}
              title="Click to cancel request"
              className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors"
            >
              Requested ✓
            </button>
          )}

          {plan.joinStatus === 'approved' && (
            <button
              onClick={() => onOpenChat(plan.id)}
              className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors"
            >
              Open thread
            </button>
          )}
        </div>
      </div>
    </article>
  );
};
