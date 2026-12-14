import React, { useState } from 'react';
import {
  Wine,
  MapPin,
  ShieldCheck,
  Sparkles,
  Check,
  Send,
  Radio,
  Users,
  MessageCircle,
  PlusCircle,
  UserCheck,
  Ban
} from 'lucide-react';
import { Attendee, DrinkShareIntent, LiveDrinker } from '../types/plan';
import { NAIROBI_JOINTS } from '../data/mockData';

interface SameJointDrinkersSectionProps {
  currentJoint: string;
  onChangeJoint: (joint: string) => void;
  drinkers: LiveDrinker[];
  blockedUserIds: string[];
  onSendDrinkInvite: (drinkerId: string) => void;
  onAcceptDrinkInvite: (drinkerId: string) => void;
  onOpenDrinkChat: (drinkerId: string) => void;
  onUpgradeToPlan: (drinkerId: string) => void;
  onBlockDrinker: (drinkerId: string) => void;
  onSelectAttendee: (attendee: Attendee) => void;
  onCheckInSelf: (data: {
    jointName: string;
    drinkOrder: string;
    shareIntent: DrinkShareIntent;
    tableOrSpot: string;
  }) => void;
  isUserCheckedIn: boolean;
  hideExactSpotUntilAccepted: boolean;
}

export const SameJointDrinkersSection: React.FC<SameJointDrinkersSectionProps> = ({
  currentJoint,
  onChangeJoint,
  drinkers,
  blockedUserIds,
  onSendDrinkInvite,
  onAcceptDrinkInvite,
  onOpenDrinkChat,
  onUpgradeToPlan,
  onBlockDrinker,
  onSelectAttendee,
  onCheckInSelf,
  isUserCheckedIn,
  hideExactSpotUntilAccepted
}) => {
  const [filterScope, setFilterScope] = useState<'same-joint' | 'nearby'>('same-joint');
  const [showCheckInForm, setShowCheckInForm] = useState(false);
  const [drinkOrder, setDrinkOrder] = useState('Mzinga ya KC Pineapple & tonic');
  const [shareIntent, setShareIntent] = useState<DrinkShareIntent>('Share a drink');
  const [tableOrSpot, setTableOrSpot] = useState('Near the main bar');

  const activeDrinkers = drinkers.filter((d) => d.inviteStatus !== 'blocked' && !blockedUserIds.includes(d.attendee.id) && (!d.expiresAt || d.expiresAt > Date.now()));

  const visibleDrinkers = activeDrinkers.filter((d) =>
    filterScope === 'same-joint'
      ? d.jointName.toLowerCase() === currentJoint.toLowerCase()
      : true
  );

  const sameJointCount = activeDrinkers.filter(
    (d) => d.jointName.toLowerCase() === currentJoint.toLowerCase()
  ).length;

  const handleCheckInSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onCheckInSelf({
      jointName: NAIROBI_JOINTS.includes(currentJoint) ? currentJoint : NAIROBI_JOINTS[0],
      drinkOrder: drinkOrder.normalize('NFKC').replace(/[\\u0000-\\u001F\\u007F-\\u009F\\u200B-\\u200F\\u202A-\\u202E\\u2066-\\u2069\\uFEFF]/g, '').trim().slice(0, 80),
      shareIntent,
      tableOrSpot: tableOrSpot.normalize('NFKC').replace(/[\\u0000-\\u001F\\u007F-\\u009F\\u200B-\\u200F\\u202A-\\u202E\\u2066-\\u2069\\uFEFF]/g, '').trim().slice(0, 60)
    });
    setShowCheckInForm(false);
  };

  return (
    <section
      id="drink-radar"
      className="bg-gradient-to-br from-slate-900 via-slate-900 to-amber-950 text-white rounded-3xl p-5 sm:p-6 shadow-md border border-slate-800 space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/30 text-amber-300 text-[11px] font-bold uppercase tracking-wider">
            <Wine className="w-3.5 h-3.5" />
            Drink Radar · Pre-Join Chat After Mutual Accept
          </div>
          <h2 className="text-lg sm:text-xl font-extrabold tracking-tight">
            People drinking at{' '}
            <span className="text-amber-400 underline decoration-amber-500/50 underline-offset-4">
              {currentJoint}
            </span>
          </h2>
          <p className="text-xs text-slate-300">
            Wave to share a drink. Once both accept, unlock 1-on-1 Drink Chat immediately—no need to join a full group plan first.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
          <select
            aria-label="Select current joint"
            value={currentJoint}
            onChange={(e) => onChangeJoint(e.target.value)}
            className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-white focus:outline-none focus:ring-2 focus:ring-amber-400"
          >
            {NAIROBI_JOINTS.map((joint) => (
              <option key={joint} value={joint} className="bg-slate-900 text-white">
                {joint}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setShowCheckInForm((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all ${
              isUserCheckedIn
                ? 'bg-emerald-500 text-slate-950'
                : 'bg-amber-400 hover:bg-amber-300 text-slate-950'
            }`}
          >
            <Radio className="w-3.5 h-3.5" />
            {isUserCheckedIn ? 'Checked in here' : 'Check in for a drink'}
          </button>
        </div>
      </div>

      {showCheckInForm && (
        <form
          onSubmit={handleCheckInSubmit}
          className="rounded-2xl bg-white/10 border border-white/15 p-4 space-y-3"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-amber-300">
              Post what you are having at {currentJoint}
            </span>
            <button
              type="button"
              onClick={() => setShowCheckInForm(false)}
              className="text-xs text-slate-300 hover:text-white"
            >
              Cancel
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              type="text"
              maxLength={80}
              value={drinkOrder}
              onChange={(e) => setDrinkOrder(e.target.value)}
              placeholder="Drink (e.g. KC Pineapple & tonic)"
              className="px-3 py-2 rounded-xl bg-slate-950/70 border border-white/15 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-400"
            />
            <select
              value={shareIntent}
              onChange={(e) => setShareIntent(e.target.value as DrinkShareIntent)}
              className="px-3 py-2 rounded-xl bg-slate-950/70 border border-white/15 text-xs text-white focus:outline-none focus:ring-2 focus:ring-amber-400"
            >
              <option value="Share a drink">Share a drink</option>
              <option value="Splitting a bottle">Splitting a bottle</option>
              <option value="Buying a round">Buying a round</option>
              <option value="Open to company">Open to company</option>
            </select>
            <input
              type="text"
              maxLength={60}
              value={tableOrSpot}
              onChange={(e) => setTableOrSpot(e.target.value)}
              placeholder="General zone (e.g. Garden deck)"
              className="px-3 py-2 rounded-xl bg-slate-950/70 border border-white/15 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-400"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold"
            >
              Go visible at {currentJoint}
            </button>
          </div>
        </form>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="inline-flex rounded-xl bg-white/10 p-1">
          <button
            type="button"
            onClick={() => setFilterScope('same-joint')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              filterScope === 'same-joint'
                ? 'bg-white text-slate-900'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            In {currentJoint} ({sameJointCount})
          </button>
          <button
            type="button"
            onClick={() => setFilterScope('nearby')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              filterScope === 'nearby'
                ? 'bg-white text-slate-900'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Nearby joints ({activeDrinkers.length})
          </button>
        </div>

        <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
          Chat unlocks only after mutual accept · Exact spot protected
        </span>
      </div>

      {visibleDrinkers.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {visibleDrinkers.map((item) => {
            const isHere = item.jointName.toLowerCase() === currentJoint.toLowerCase();
            const spotDisplay = item.inviteStatus === 'accepted' ? item.tableOrSpot : 'Spot revealed after mutual accept';

            return (
              <div
                key={item.id}
                className="rounded-2xl bg-white/10 hover:bg-white/[0.13] border border-white/15 p-3.5 flex flex-col justify-between gap-3 transition-colors"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectAttendee(item.attendee)}
                      className="flex items-center gap-2.5 text-left group"
                    >
                      <div
                        className={`w-10 h-10 rounded-xl ${item.attendee.color} flex items-center justify-center text-xs font-extrabold shrink-0 group-hover:scale-105 transition-transform`}
                      >
                        {item.attendee.initials}
                      </div>
                      <div>
                        <div className="flex items-center gap-1">
                          <span className="text-sm font-bold text-white group-hover:text-amber-300">
                            {item.attendee.name}
                          </span>
                          {item.attendee.verified && (
                            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                          )}
                        </div>
                        <div className="text-[11px] text-slate-300 flex items-center gap-1">
                          <MapPin className="w-3 h-3 text-amber-400 shrink-0" />
                          <span>
                            {isHere
                              ? `Same joint · ${item.checkedInAgo}`
                              : `${item.jointName} · ${item.distanceLabel}`}
                          </span>
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => onBlockDrinker(item.id)}
                      title="Block user"
                      aria-label={`Block ${item.attendee.name}`}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-300 hover:bg-white/10 transition-colors"
                    >
                      <Ban className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="rounded-xl bg-slate-950/50 border border-white/10 p-2.5 space-y-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-300">
                        <Sparkles className="w-3 h-3" />
                        {item.shareIntent}
                      </span>
                      <span className="text-[10px] text-slate-400">{spotDisplay}</span>
                    </div>
                    <p className="text-xs font-semibold text-white">{item.drinkOrder}</p>
                  </div>
                </div>

                {item.inviteStatus === 'none' && (
                  <button
                    type="button"
                    onClick={() => onSendDrinkInvite(item.id)}
                    className="w-full py-2 px-3 rounded-xl bg-amber-400 hover:bg-amber-300 active:scale-[0.99] text-slate-950 text-xs font-bold flex items-center justify-center gap-1.5 transition-all"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Cheers / Share a drink
                  </button>
                )}

                {item.inviteStatus === 'sent' && (
                  <div className="space-y-1.5">
                    <div className="w-full py-1.5 px-3 rounded-xl bg-amber-500/20 border border-amber-400/30 text-amber-200 text-[11px] font-semibold flex items-center justify-center gap-1.5">
                      <Check className="w-3.5 h-3.5 text-amber-300" />
                      Invite sent · Chat locked until accept
                    </div>
                    {item.incomingInviteId && <button
                      type="button"
                      onClick={() => onAcceptDrinkInvite(item.id)}
                      className="w-full py-1.5 px-3 rounded-xl bg-white/15 hover:bg-white/25 text-white text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <UserCheck className="w-3.5 h-3.5 text-emerald-400" />
                      Accept drink wave
                    </button>}
                  </div>
                )}

                {item.inviteStatus === 'accepted' && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onOpenDrinkChat(item.id)}
                      className="flex-1 py-2 px-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      Drink Chat
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpgradeToPlan(item.id)}
                      className="py-2 px-2.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors"
                      title="Optional: turn this drink match into a tracked plan"
                    >
                      <PlusCircle className="w-3.5 h-3.5 text-amber-300" />
                      {item.upgradedToPlanId ? 'In Plan' : '+ Plan'}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="rounded-2xl bg-white/5 border border-white/10 p-5 text-center space-y-2">
          <Users className="w-6 h-6 text-amber-400 mx-auto" />
          <p className="text-xs font-semibold text-white">
            No active drink check-ins at {currentJoint} right now.
          </p>
          <p className="text-[11px] text-slate-300">
            Check in first or switch to Nearby joints to see who is out.
          </p>
        </div>
      )}
    </section>
  );
};

