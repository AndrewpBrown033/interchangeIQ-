import React, { useState, useEffect, useRef, useMemo } from 'react';
import { 
  MessageSquare, 
  Send, 
  Plus, 
  Lock, 
  Users, 
  ShieldCheck, 
  Trash2, 
  Smile, 
  Pin, 
  X, 
  Hash, 
  Check, 
  ChevronRight, 
  AlertCircle,
  Search,
  Settings,
  Sparkles,
  UserPlus
} from 'lucide-react';
import { 
  collection, 
  doc, 
  addDoc, 
  setDoc, 
  deleteDoc, 
  updateDoc, 
  onSnapshot, 
  query, 
  orderBy, 
  serverTimestamp, 
  getDocs,
  where
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { handleFirestoreError, OperationType } from '../lib/firestoreErrors';
import { ChatChannel, ChatMessage, UserProfile, isCoachRole, ChannelType } from '../types';
import { isAdminRole } from '../utils/userRole';

interface ChatChannelsViewProps {
  teamId: string;
  teamName: string;
  currentUserUid: string;
  userName: string;
  userEmail?: string;
  userRole?: string;
  registeredUsers: UserProfile[];
  onRefreshUsers?: () => void;
  initialChannelId?: string;
  onUnreadCountChange?: (count: number) => void;
}

export default function ChatChannelsView({
  teamId,
  teamName,
  currentUserUid,
  userName,
  userEmail = '',
  userRole = 'Member',
  registeredUsers,
  initialChannelId,
  onUnreadCountChange
}: ChatChannelsViewProps) {
  const isCoach = isCoachRole(userRole);

  const [channels, setChannels] = useState<ChatChannel[]>([]);
  const [activeChannelId, setActiveChannelId] = useState<string>(initialChannelId || '');
  const [channelUnreadCounts, setChannelUnreadCounts] = useState<Record<string, number>>({});
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [messageText, setMessageText] = useState<string>('');
  const [isSending, setIsSending] = useState<boolean>(false);
  const [loadingChannels, setLoadingChannels] = useState<boolean>(true);
  const [loadingMessages, setLoadingMessages] = useState<boolean>(false);

  // Modals
  const [showCreateModal, setShowCreateModal] = useState<boolean>(false);
  const [showMembersModal, setShowMembersModal] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [mobileChannelListOpen, setMobileChannelListOpen] = useState<boolean>(false);

  // New Channel Form State
  const [newChannelName, setNewChannelName] = useState<string>('');
  const [newChannelDesc, setNewChannelDesc] = useState<string>('');
  const [newChannelType, setNewChannelType] = useState<ChannelType>('public');
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [restrictToSelected, setRestrictToSelected] = useState<boolean>(false);
  const [formError, setFormError] = useState<string>('');

  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  // Filter registered users assigned to this team
  const teamAssignedUsers = useMemo(() => {
    return (registeredUsers || []).filter((u) => {
      if (!u.uid) return false;
      const tIds = Array.isArray(u.teamIds) ? u.teamIds : [];
      return tIds.includes(teamId) || isAdminRole(u.role);
    });
  }, [registeredUsers, teamId]);

  // Coaches assigned to this team
  const teamAssignedCoaches = useMemo(() => {
    return teamAssignedUsers.filter((u) => isCoachRole(u.role));
  }, [teamAssignedUsers]);

  // 1. Subscribe to Channels in this team
  useEffect(() => {
    if (!teamId) return;
    setLoadingChannels(true);

    const channelsColRef = collection(db, 'portalTeams', teamId, 'channels');
    const channelsQuery = query(channelsColRef, orderBy('createdAt', 'asc'));

    const unsubscribe = onSnapshot(
      channelsQuery,
      (snapshot) => {
        const list: ChatChannel[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data();
          list.push({
            id: docSnap.id,
            name: data.name || 'general',
            description: data.description || '',
            teamId: data.teamId || teamId,
            type: (data.type as ChannelType) || 'public',
            createdBy: data.createdBy || '',
            createdByName: data.createdByName || 'Coach',
            createdAt: typeof data.createdAt === 'number' ? data.createdAt : Date.now(),
            assignedUserIds: Array.isArray(data.assignedUserIds) ? data.assignedUserIds : undefined,
            isDefault: !!data.isDefault,
          });
        });

        // If no channels exist yet for this team, seed the default "Public Chat Ground"
        if (list.length === 0 && !snapshot.metadata.fromCache) {
          const defaultChannel: Omit<ChatChannel, 'id'> = {
            name: 'general-chat',
            description: 'Public team chat ground for all players, parents, and coaches',
            teamId,
            type: 'public',
            createdBy: currentUserUid || 'system',
            createdByName: userName || 'Team System',
            createdAt: Date.now(),
            isDefault: true,
          };
          addDoc(collection(db, 'portalTeams', teamId, 'channels'), defaultChannel)
            .then((docRef) => {
              setActiveChannelId(docRef.id);
            })
            .catch((err) => {
              console.warn('Error bootstrapping default channel:', err);
            });
        }

        setChannels(list);
        setLoadingChannels(false);
      },
      (error) => {
        console.warn('Channels listener error (fallback active):', error);
        setLoadingChannels(false);
      }
    );

    return () => unsubscribe();
  }, [teamId, currentUserUid, userName]);

  // Filter channels according to role and assignment
  // STRICT RULE: Coach-only channels are completely hidden from non-coaches!
  const visibleChannels = useMemo(() => {
    return channels.filter((c) => {
      // If coach-only, MUST be a coach or admin
      if (c.type === 'coach_only') {
        if (!isCoach) return false;
      }

      // If channel specifies restricted assigned user IDs:
      if (c.assignedUserIds && c.assignedUserIds.length > 0) {
        const isAssigned = c.assignedUserIds.includes(currentUserUid);
        // Coaches/admins have oversight, but assigned users always see it
        if (!isAssigned && !isCoach) return false;
      }

      return true;
    });
  }, [channels, isCoach, currentUserUid]);

  // Keep activeChannelId pointing to a valid visible channel or initialChannelId
  useEffect(() => {
    if (initialChannelId && visibleChannels.some((c) => c.id === initialChannelId)) {
      setActiveChannelId(initialChannelId);
      return;
    }
    if (visibleChannels.length > 0) {
      const currentValid = visibleChannels.some((c) => c.id === activeChannelId);
      if (!currentValid) {
        setActiveChannelId(visibleChannels[0].id);
      }
    }
  }, [visibleChannels, activeChannelId, initialChannelId]);

  const activeChannel = useMemo(() => {
    return visibleChannels.find((c) => c.id === activeChannelId) || visibleChannels[0] || null;
  }, [visibleChannels, activeChannelId]);

  // Mark active channel as read whenever activeChannelId changes or messages load
  useEffect(() => {
    if (!teamId || !activeChannelId) return;
    try {
      localStorage.setItem(`iiq_chat_read_${teamId}_${activeChannelId}`, String(Date.now()));
    } catch {
      // ignore
    }
    setChannelUnreadCounts((prev) => {
      if (!prev[activeChannelId]) return prev;
      const next = { ...prev, [activeChannelId]: 0 };
      if (onUnreadCountChange) {
        const total = Object.values(next).reduce((a, b) => a + b, 0);
        onUnreadCountChange(total);
      }
      return next;
    });
  }, [teamId, activeChannelId, messages.length, onUnreadCountChange]);

  // Subscribe to visible channels to calculate unread message counts
  useEffect(() => {
    if (!teamId || visibleChannels.length === 0) return;
    const unsubs: (() => void)[] = [];

    visibleChannels.forEach((ch) => {
      const msgsColRef = collection(db, 'portalTeams', teamId, 'channels', ch.id, 'messages');
      const q = query(msgsColRef, orderBy('createdAt', 'desc'));
      const unsub = onSnapshot(q, (snapshot) => {
        if (ch.id === activeChannelId) {
          try {
            localStorage.setItem(`iiq_chat_read_${teamId}_${ch.id}`, String(Date.now()));
          } catch {
            // ignore
          }
          setChannelUnreadCounts((prev) => ({ ...prev, [ch.id]: 0 }));
          return;
        }

        const lastRead = Number(localStorage.getItem(`iiq_chat_read_${teamId}_${ch.id}`) || 0);
        let unread = 0;
        snapshot.docs.forEach((d) => {
          const mData = d.data();
          const cTime = typeof mData.createdAt === 'number' ? mData.createdAt : (mData.createdAt?.toMillis ? mData.createdAt.toMillis() : 0);
          if (cTime > lastRead && mData.authorUid !== currentUserUid) {
            unread++;
          }
        });

        setChannelUnreadCounts((prev) => {
          const next = { ...prev, [ch.id]: unread };
          if (onUnreadCountChange) {
            const total = Object.values(next).reduce((a, b) => a + b, 0);
            onUnreadCountChange(total);
          }
          return next;
        });
      }, (err) => {
        console.warn('Could not listen for unread count in channel', ch.id, err);
      });
      unsubs.push(unsub);
    });

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [teamId, visibleChannels, activeChannelId, currentUserUid, onUnreadCountChange]);

  // 2. Subscribe to messages for the active channel
  useEffect(() => {
    if (!teamId || !activeChannelId) {
      setMessages([]);
      return;
    }

    setLoadingMessages(true);
    const messagesColRef = collection(db, 'portalTeams', teamId, 'channels', activeChannelId, 'messages');
    const messagesQuery = query(messagesColRef, orderBy('createdAt', 'asc'));

    const unsubscribe = onSnapshot(
      messagesQuery,
      (snapshot) => {
        const list: ChatMessage[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data();
          list.push({
            id: docSnap.id,
            channelId: activeChannelId,
            teamId,
            text: data.text || '',
            authorUid: data.authorUid || '',
            authorName: data.authorName || 'Teammate',
            authorRole: data.authorRole || 'Member',
            createdAt: typeof data.createdAt === 'number' ? data.createdAt : (data.createdAt?.toMillis ? data.createdAt.toMillis() : Date.now()),
            reactions: data.reactions || {},
            isPinned: !!data.isPinned,
          });
        });
        setMessages(list);
        setLoadingMessages(false);
      },
      (error) => {
        console.warn('Messages listener error:', error);
        setLoadingMessages(false);
      }
    );

    return () => unsubscribe();
  }, [teamId, activeChannelId]);

  // Auto-scroll on new messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Send message
  const handleSendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const clean = messageText.trim();
    if (!clean || !activeChannel || !teamId || isSending) return;

    // Membership assignment check:
    // "To be added to the channel, you need to be assigned as a user too"
    const isUserAssignedToTeam = teamAssignedUsers.some((u) => u.uid === currentUserUid) || isCoach;
    if (!isUserAssignedToTeam) {
      alert('You must be an assigned user of this team to send messages in this channel.');
      return;
    }

    if (activeChannel.assignedUserIds && activeChannel.assignedUserIds.length > 0) {
      if (!activeChannel.assignedUserIds.includes(currentUserUid) && !isCoach) {
        alert('You have not been assigned to this specific channel.');
        return;
      }
    }

    setIsSending(true);
    setMessageText('');

    const newMsg = {
      channelId: activeChannel.id,
      teamId,
      text: clean,
      authorUid: currentUserUid,
      authorName: userName || 'Team Member',
      authorRole: userRole || 'Member',
      createdAt: Date.now(),
      reactions: {},
    };

    try {
      const messagesRef = collection(db, 'portalTeams', teamId, 'channels', activeChannel.id, 'messages');
      await addDoc(messagesRef, newMsg);
    } catch (err: any) {
      console.warn('Error sending message to Firestore:', err);
      // Fallback local update if network is transient
      setMessages((prev) => [...prev, { ...newMsg, id: `local_${Date.now()}` }]);
    } finally {
      setIsSending(false);
    }
  };

  // Create Channel Handler
  const handleCreateChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const nameClean = newChannelName.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '-');
    if (!nameClean) {
      setFormError('Please enter a valid channel name (e.g. match-day-banter, staff-tactics)');
      return;
    }

    // Only coaches can create coach_only channels
    if (newChannelType === 'coach_only' && !isCoach) {
      setFormError('Only coaches and administrators can create coach-only channels.');
      return;
    }

    // Ensure the creator is an assigned user
    const isCreatorAssigned = teamAssignedUsers.some((u) => u.uid === currentUserUid) || isCoach;
    if (!isCreatorAssigned) {
      setFormError('You must be an assigned user of this team to create channels.');
      return;
    }

    // Determine assigned users
    let finalAssignedUsers: string[] | undefined = undefined;
    if (newChannelType === 'coach_only') {
      // Coach only: automatically assign all coaches, plus any selected coaches
      const coachUids = teamAssignedCoaches.map((c) => c.uid);
      finalAssignedUsers = Array.from(new Set([currentUserUid, ...coachUids, ...selectedUserIds]));
    } else if (restrictToSelected && selectedUserIds.length > 0) {
      // Restricted public: must include creator
      finalAssignedUsers = Array.from(new Set([currentUserUid, ...selectedUserIds]));
    }

    const payload: Record<string, any> = {
      name: nameClean,
      description: newChannelDesc.trim() || (newChannelType === 'coach_only' ? 'Private channel for coaches only' : 'Public channel for players and parents'),
      teamId,
      type: newChannelType,
      createdBy: currentUserUid || 'anonymous',
      createdByName: userName || 'Coach',
      createdAt: Date.now(),
    };

    if (finalAssignedUsers && finalAssignedUsers.length > 0) {
      payload.assignedUserIds = finalAssignedUsers;
    }

    try {
      const docRef = await addDoc(collection(db, 'portalTeams', teamId, 'channels'), payload);
      setActiveChannelId(docRef.id);
      setShowCreateModal(false);
      setNewChannelName('');
      setNewChannelDesc('');
      setNewChannelType('public');
      setSelectedUserIds([]);
      setRestrictToSelected(false);
    } catch (err: any) {
      console.warn('Error creating channel:', err);
      setFormError(err.message || 'Failed to create channel.');
    }
  };

  // Toggle reaction on a message
  const handleToggleReaction = async (msg: ChatMessage, emoji: string) => {
    if (!teamId || !activeChannelId || !currentUserUid) return;
    const currentReactions = { ...(msg.reactions || {}) };
    const userList = currentReactions[emoji] || [];
    const hasReacted = userList.includes(currentUserUid);

    let nextList: string[];
    if (hasReacted) {
      nextList = userList.filter((uid) => uid !== currentUserUid);
    } else {
      nextList = [...userList, currentUserUid];
    }

    if (nextList.length === 0) {
      delete currentReactions[emoji];
    } else {
      currentReactions[emoji] = nextList;
    }

    try {
      const msgRef = doc(db, 'portalTeams', teamId, 'channels', activeChannelId, 'messages', msg.id);
      await updateDoc(msgRef, { reactions: currentReactions });
    } catch (err) {
      console.warn('Error updating reaction:', err);
    }
  };

  // Delete message
  const handleDeleteMessage = async (msgId: string) => {
    if (!window.confirm('Delete this message?')) return;
    try {
      const msgRef = doc(db, 'portalTeams', teamId, 'channels', activeChannelId, 'messages', msgId);
      await deleteDoc(msgRef);
    } catch (err) {
      console.warn('Error deleting message:', err);
    }
  };

  // Delete channel
  const handleDeleteChannel = async (channel: ChatChannel) => {
    if (channel.isDefault) {
      alert('The default team channel cannot be deleted.');
      return;
    }
    if (!window.confirm(`Are you sure you want to delete #${channel.name}? All messages will be permanently removed.`)) return;

    try {
      const chRef = doc(db, 'portalTeams', teamId, 'channels', channel.id);
      await deleteDoc(chRef);
      if (activeChannelId === channel.id) {
        const next = visibleChannels.find((c) => c.id !== channel.id);
        if (next) setActiveChannelId(next.id);
      }
    } catch (err) {
      console.warn('Error deleting channel:', err);
    }
  };

  // Update assigned members of active channel
  const handleSaveChannelMembers = async (updatedUids: string[]) => {
    if (!activeChannel) return;
    try {
      const chRef = doc(db, 'portalTeams', teamId, 'channels', activeChannel.id);
      await updateDoc(chRef, {
        assignedUserIds: updatedUids.length > 0 ? updatedUids : null,
      });
      setShowMembersModal(false);
    } catch (err) {
      console.warn('Error updating channel members:', err);
    }
  };

  // Format timestamp helper
  const formatTime = (timestamp: number) => {
    if (!timestamp) return '';
    const date = new Date(timestamp);
    const now = new Date();
    const isToday = date.toDateString() === now.toDateString();
    if (isToday) {
      return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    }
    return `${date.toLocaleDateString([], { month: 'short', day: 'numeric' })} at ${date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
  };

  return (
    <div className="bg-white rounded-3xl border border-[var(--line)] shadow-xs overflow-hidden flex flex-col md:flex-row h-[750px] max-h-[85vh] relative">
      {/* LEFT SIDEBAR: Channels List */}
      <div
        className={`w-full md:w-72 bg-slate-50/80 border-r border-[var(--line)] flex flex-col shrink-0 ${
          mobileChannelListOpen ? 'block' : 'hidden md:flex'
        }`}
      >
        {/* Header with Title & Create Channel Button */}
        <div className="p-3.5 sm:p-4 border-b border-[var(--line)] flex items-center justify-between bg-white/70">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center font-black shadow-2xs">
              <MessageSquare className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-display text-xs font-black text-[var(--navy)] uppercase tracking-wider">Team Channels</h3>
              <p className="text-[11px] text-slate-600 font-semibold">{teamName}</p>
            </div>
          </div>

          <button
            onClick={() => setShowCreateModal(true)}
            title="Create Channel"
            className="p-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white transition shadow-2xs flex items-center gap-1 text-[11px] font-bold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span className="hidden sm:inline pr-1">New</span>
          </button>
        </div>

        {/* Assigned Users Presence Info */}
        <div className="px-3.5 py-2 bg-indigo-50/50 border-b border-indigo-100/60 flex items-center justify-between text-[11px]">
          <span className="text-indigo-950 font-bold flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-indigo-600" />
            <span>Assigned Users</span>
          </span>
          <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 text-[11px] font-black font-mono tabular-nums">
            {teamAssignedUsers.length} squad members
          </span>
        </div>

        {/* Channels scroll list */}
        <div className="flex-1 overflow-y-auto p-2 space-y-4 divide-y divide-slate-100">
          {/* Public Chat Grounds */}
          <div className="space-y-1">
            <div className="px-2 pt-1 pb-1 flex items-center justify-between text-[11px] font-black uppercase tracking-wider text-slate-600">
              <span>Public Grounds (Players & Parents)</span>
              <span className="text-emerald-700 font-extrabold">Open</span>
            </div>

            {visibleChannels
              .filter((c) => c.type === 'public')
              .map((channel) => {
                const isActive = activeChannel?.id === channel.id;
                return (
                  <button
                    key={channel.id}
                    onClick={() => {
                      setActiveChannelId(channel.id);
                      setMobileChannelListOpen(false);
                    }}
                    className={`w-full text-left px-2.5 py-2 rounded-xl flex items-center justify-between text-xs font-bold transition group cursor-pointer ${
                      isActive
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'text-slate-700 hover:bg-slate-200/60 hover:text-slate-900'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Hash className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-indigo-200' : 'text-slate-500'}`} />
                      <span className="truncate">{channel.name}</span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {channelUnreadCounts[channel.id] > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full text-[11px] font-black bg-rose-500 text-white font-mono tabular-nums">
                          {channelUnreadCounts[channel.id]}
                        </span>
                      )}

                      {channel.assignedUserIds && channel.assignedUserIds.length > 0 && (
                        <span
                          className={`text-[10px] font-black px-1.5 py-0.5 rounded shrink-0 ${
                            isActive ? 'bg-indigo-700 text-indigo-100' : 'bg-slate-200 text-slate-700'
                          }`}
                          title={`Assigned to ${channel.assignedUserIds.length} users`}
                        >
                          {channel.assignedUserIds.length} users
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
          </div>

          {/* Coach-Only Channels (strictly visible only to coaches/admins) */}
          {isCoach && (
            <div className="space-y-1 pt-3">
              <div className="px-2 pt-1 pb-1 flex items-center justify-between text-[11px] font-black uppercase tracking-wider text-amber-800">
                <div className="flex items-center gap-1">
                  <Lock className="w-3 h-3 text-amber-700" />
                  <span>Coach Only (Hidden from Others)</span>
                </div>
                <span className="bg-amber-100 text-amber-900 text-[10px] px-1.5 py-0.5 rounded font-black">
                  Staff
                </span>
              </div>

              {visibleChannels.filter((c) => c.type === 'coach_only').length === 0 ? (
                <div className="px-2.5 py-2 text-[11px] text-slate-600 italic">
                  No coach-only channels yet. Create one to chat privately.
                </div>
              ) : (
                visibleChannels
                  .filter((c) => c.type === 'coach_only')
                  .map((channel) => {
                    const isActive = activeChannel?.id === channel.id;
                    return (
                      <button
                        key={channel.id}
                        onClick={() => {
                          setActiveChannelId(channel.id);
                          setMobileChannelListOpen(false);
                        }}
                        className={`w-full text-left px-2.5 py-2 rounded-xl flex items-center justify-between text-xs font-bold transition group cursor-pointer ${
                          isActive
                            ? 'bg-amber-600 text-white shadow-xs'
                            : 'text-amber-900 bg-amber-50/50 hover:bg-amber-100/70'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Lock className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-amber-200' : 'text-amber-600'}`} />
                          <span className="truncate">{channel.name}</span>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {channelUnreadCounts[channel.id] > 0 && (
                            <span className="px-1.5 py-0.5 rounded-full text-[11px] font-black bg-rose-500 text-white font-mono tabular-nums">
                              {channelUnreadCounts[channel.id]}
                            </span>
                          )}

                          <span
                            className={`text-[10px] font-black px-1.5 py-0.5 rounded uppercase tracking-wider shrink-0 ${
                              isActive ? 'bg-amber-700 text-amber-100' : 'bg-amber-200/80 text-amber-900'
                            }`}
                          >
                            Private
                          </span>
                        </div>
                      </button>
                    );
                  })
              )}
            </div>
          )}
        </div>

        {/* User Badge at Bottom of Channel List */}
        <div className="p-3 border-t border-[var(--line)] bg-white flex items-center justify-between">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-black text-slate-800 truncate">{userName}</span>
              {isCoach && (
                <span title="Assigned Coach">
                  <ShieldCheck className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                </span>
              )}
            </div>
            <span className="text-[11px] text-slate-600 font-semibold block truncate">
              {userRole} • {teamName}
            </span>
          </div>
        </div>
      </div>

      {/* RIGHT MAIN AREA: Active Channel & Chat Messages */}
      <div className="flex-1 flex flex-col bg-white min-w-0">
        {activeChannel ? (
          <>
            {/* Active Channel Header */}
            <div className="px-4 py-3 border-b border-[var(--line)] flex items-center justify-between gap-3 bg-white">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  onClick={() => setMobileChannelListOpen(!mobileChannelListOpen)}
                  className="md:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
                  title="Toggle Channels"
                >
                  <Hash className="w-4 h-4" />
                </button>

                <div className="flex items-center gap-1.5 min-w-0">
                  {activeChannel.type === 'coach_only' ? (
                    <div className="w-6 h-6 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
                      <Lock className="w-3.5 h-3.5" />
                    </div>
                  ) : (
                    <div className="w-6 h-6 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0 font-black text-xs">
                      #
                    </div>
                  )}

                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h2 className="font-display text-sm font-black text-[var(--navy)] truncate">
                        {activeChannel.name}
                      </h2>
                      {activeChannel.type === 'coach_only' ? (
                        <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 uppercase">
                          Coach Only
                        </span>
                      ) : (
                        <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 uppercase">
                          Public Ground
                        </span>
                      )}
                    </div>
                    {activeChannel.description && (
                      <p className="text-xs text-slate-600 font-medium truncate">
                        {activeChannel.description}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* Channel Actions */}
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  onClick={() => setShowMembersModal(true)}
                  className="px-2.5 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
                  title="Channel Members"
                >
                  <Users className="w-3.5 h-3.5 text-slate-500" />
                  <span className="hidden sm:inline">Members</span>
                  <span className="text-[11px] font-black bg-slate-100 text-slate-800 px-1.5 py-0.5 rounded-full font-mono tabular-nums">
                    {activeChannel.assignedUserIds ? activeChannel.assignedUserIds.length : teamAssignedUsers.length}
                  </span>
                </button>

                {isCoach && !activeChannel.isDefault && (
                  <button
                    onClick={() => handleDeleteChannel(activeChannel)}
                    className="p-1.5 rounded-xl text-slate-500 hover:text-red-600 hover:bg-red-50 transition cursor-pointer"
                    title="Delete Channel"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Coach Only Privacy Banner if active */}
            {activeChannel.type === 'coach_only' && (
              <div className="bg-amber-50 px-4 py-2 border-b border-amber-200/70 flex items-center justify-between text-xs text-amber-950 font-medium">
                <div className="flex items-center gap-2">
                  <Lock className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                  <span>
                    <strong>Coaches Only:</strong> This channel is hidden from players and parents. Only coaches and administrators can view or send messages.
                  </span>
                </div>
              </div>
            )}

            {/* Messages Feed */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 bg-slate-50/30">
              {loadingMessages ? (
                <div className="h-full flex items-center justify-center text-xs text-slate-600 font-semibold">
                  Loading messages...
                </div>
              ) : messages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center p-6 space-y-2">
                  <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-500 flex items-center justify-center">
                    <MessageSquare className="w-6 h-6" />
                  </div>
                  <h4 className="font-display text-sm font-black text-slate-800">Welcome to #{activeChannel.name}!</h4>
                  <p className="text-xs text-slate-600 max-w-sm">
                    {activeChannel.type === 'coach_only'
                      ? 'This is the private channel for coaches to discuss strategies, lineups, and team updates.'
                      : 'This is the start of the public chat ground. Players, parents, and coaches can chat here.'}
                  </p>
                </div>
              ) : (
                messages.map((msg) => {
                  const isMe = msg.authorUid === currentUserUid;
                  const isAuthorCoach = isCoachRole(msg.authorRole);

                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col group ${isMe ? 'items-end' : 'items-start'}`}
                    >
                      {/* Message meta */}
                      <div className="flex items-center gap-1.5 mb-1 px-1 text-[11px]">
                        <span className="font-bold text-slate-800">{msg.authorName}</span>
                        {isAuthorCoach ? (
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-black px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 uppercase">
                            <ShieldCheck className="w-2.5 h-2.5" /> Coach
                          </span>
                        ) : (
                          <span className="text-[11px] font-semibold text-slate-500">
                            {msg.authorRole || 'Member'}
                          </span>
                        )}
                        <span className="text-[11px] text-slate-500">• {formatTime(msg.createdAt)}</span>
                      </div>

                      {/* Bubble & quick action */}
                      <div className="flex items-end gap-1.5 max-w-[85%] sm:max-w-[70%]">
                        <div
                          className={`p-3 rounded-2xl text-xs leading-relaxed break-words shadow-2xs ${
                            isMe
                              ? 'bg-indigo-600 text-white rounded-br-xs'
                              : 'bg-white border border-slate-200 text-slate-800 rounded-bl-xs'
                          }`}
                        >
                          <p className="whitespace-pre-wrap">{msg.text}</p>
                        </div>

                        {/* Quick action bar */}
                        <div className="hidden group-hover:flex items-center gap-0.5 pb-1">
                          <button
                            onClick={() => handleToggleReaction(msg, '👍')}
                            className="p-1 hover:bg-slate-200/80 rounded-lg text-xs"
                            title="Thumbs Up"
                          >
                            👍
                          </button>
                          <button
                            onClick={() => handleToggleReaction(msg, '🏉')}
                            className="p-1 hover:bg-slate-200/80 rounded-lg text-xs"
                            title="Footy"
                          >
                            🏉
                          </button>
                          {(isMe || isCoach) && (
                            <button
                              onClick={() => handleDeleteMessage(msg.id)}
                              className="p-1 hover:bg-red-50 text-slate-400 hover:text-red-600 rounded-lg"
                              title="Delete"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Reactions display */}
                      {msg.reactions && Object.keys(msg.reactions).length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-1 px-1">
                          {Object.entries(msg.reactions).map(([emoji, uids]) => {
                            if (!Array.isArray(uids) || uids.length === 0) return null;
                            const hasMyReaction = uids.includes(currentUserUid);
                            return (
                              <button
                                key={emoji}
                                onClick={() => handleToggleReaction(msg, emoji)}
                                className={`text-[10px] font-bold px-1.5 py-0.5 rounded-lg border flex items-center gap-1 transition ${
                                  hasMyReaction
                                    ? 'bg-indigo-50 border-indigo-200 text-indigo-700'
                                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                                }`}
                              >
                                <span>{emoji}</span>
                                <span>{uids.length}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Input Bar */}
            <form
              onSubmit={handleSendMessage}
              className="p-3 sm:p-4 border-t border-[var(--line)] bg-white flex items-center gap-2"
            >
              <input
                type="text"
                value={messageText}
                onChange={(e) => setMessageText(e.target.value)}
                placeholder={`Message #${activeChannel.name}...`}
                className="flex-1 px-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs sm:text-sm font-medium text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white transition"
              />
              <button
                type="submit"
                disabled={!messageText.trim() || isSending}
                className="p-2.5 sm:px-4 sm:py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black flex items-center gap-1.5 shadow-xs disabled:opacity-40 transition cursor-pointer"
              >
                <Send className="w-4 h-4" />
                <span className="hidden sm:inline">Send</span>
              </button>
            </form>
          </>
        ) : (
          <div className="h-full flex items-center justify-center p-8 text-center text-slate-600 font-semibold">
            Select a channel from the left to start chatting.
          </div>
        )}
      </div>

      {/* CREATE CHANNEL MODAL */}
      {showCreateModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-100 space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center font-black">
                  <Plus className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-display text-sm font-black text-[var(--navy)]">Create Channel</h3>
                  <p className="text-[11px] text-slate-600 font-semibold">{teamName}</p>
                </div>
              </div>
              <button
                onClick={() => setShowCreateModal(false)}
                className="p-1 rounded-lg text-slate-500 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={handleCreateChannel} className="space-y-3.5">
              {/* Channel Type Selector */}
              <div>
                <label className="text-[11px] font-black text-slate-700 uppercase tracking-wider block mb-1.5">
                  Channel Privacy & Audience
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setNewChannelType('public')}
                    className={`p-3 rounded-2xl border text-left flex flex-col justify-between transition cursor-pointer ${
                      newChannelType === 'public'
                        ? 'border-indigo-600 bg-indigo-50/60 ring-2 ring-indigo-500/20'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <Hash className="w-4 h-4 text-indigo-600" />
                      {newChannelType === 'public' && <Check className="w-3.5 h-3.5 text-indigo-600" />}
                    </div>
                    <span className="text-xs font-black text-slate-900 block">Public Ground</span>
                    <span className="text-[10px] text-slate-500 font-medium">
                      Players, parents & staff
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={!isCoach}
                    onClick={() => setNewChannelType('coach_only')}
                    className={`p-3 rounded-2xl border text-left flex flex-col justify-between transition cursor-pointer ${
                      newChannelType === 'coach_only'
                        ? 'border-amber-600 bg-amber-50/70 ring-2 ring-amber-500/20'
                        : isCoach
                        ? 'border-slate-200 hover:border-slate-300'
                        : 'border-slate-100 opacity-50 cursor-not-allowed'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <Lock className="w-4 h-4 text-amber-600" />
                      {newChannelType === 'coach_only' && <Check className="w-3.5 h-3.5 text-amber-600" />}
                    </div>
                    <div className="flex items-center gap-1">
                      <span className="text-xs font-black text-amber-950 block">Coach Only</span>
                    </div>
                    <span className="text-[10px] text-amber-700 font-medium">
                      Hidden from others
                    </span>
                  </button>
                </div>
                {!isCoach && (
                  <p className="text-[11px] text-slate-500 mt-1">
                    * Only coaches and managers can create coach-only channels.
                  </p>
                )}
              </div>

              {/* Channel Name */}
              <div>
                <label className="text-[11px] font-black text-slate-700 uppercase tracking-wider block mb-1">
                  Channel Name
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-2.5 text-slate-500 font-bold text-xs">#</span>
                  <input
                    type="text"
                    required
                    value={newChannelName}
                    onChange={(e) => setNewChannelName(e.target.value)}
                    placeholder="match-day-banter"
                    className="w-full pl-8 pr-3.5 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-900 placeholder:text-slate-400 outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              {/* Description */}
              <div>
                <label className="text-[11px] font-black text-slate-700 uppercase tracking-wider block mb-1">
                  Topic / Description
                </label>
                <input
                  type="text"
                  value={newChannelDesc}
                  onChange={(e) => setNewChannelDesc(e.target.value)}
                  placeholder="e.g. Chat before and after Saturday matches"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs text-slate-900 placeholder:text-slate-400 outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              {/* Assigned Users Requirement Selection */}
              <div className="pt-2 border-t border-slate-100 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-black text-slate-700 uppercase tracking-wider">
                    Assigned Users Requirement
                  </label>
                  <span className="text-[11px] text-slate-600 font-medium">
                    {teamAssignedUsers.length} assigned to squad
                  </span>
                </div>

                <p className="text-[11px] text-slate-600">
                  {newChannelType === 'coach_only'
                    ? 'Only coaches and administrators assigned to this squad can join this channel.'
                    : 'To chat in this channel, members must be registered assigned users of this team.'}
                </p>

                {newChannelType === 'public' && (
                  <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={restrictToSelected}
                      onChange={(e) => setRestrictToSelected(e.target.checked)}
                      className="rounded text-indigo-600 focus:ring-indigo-500"
                    />
                    <span>Restrict channel to specific assigned users only</span>
                  </label>
                )}

                {/* User Picker when restricted or coach_only */}
                {(restrictToSelected || newChannelType === 'coach_only') && (
                  <div className="max-h-36 overflow-y-auto border border-slate-200 rounded-xl p-2 space-y-1 bg-slate-50/50">
                    {(newChannelType === 'coach_only' ? teamAssignedCoaches : teamAssignedUsers).map((u) => {
                      const isSelected = selectedUserIds.includes(u.uid);
                      return (
                        <label
                          key={u.uid}
                          className="flex items-center justify-between p-1.5 rounded-lg hover:bg-white text-xs cursor-pointer"
                        >
                          <div className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSelectedUserIds([...selectedUserIds, u.uid]);
                                } else {
                                  setSelectedUserIds(selectedUserIds.filter((id) => id !== u.uid));
                                }
                              }}
                              className="rounded text-indigo-600"
                            />
                            <span className="font-bold text-slate-800">{u.name}</span>
                            <span className="text-[11px] text-slate-500">({u.role})</span>
                          </div>
                          {isCoachRole(u.role) && (
                            <ShieldCheck className="w-3.5 h-3.5 text-blue-600" />
                          )}
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-3.5 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-black shadow-xs cursor-pointer"
                >
                  Create Channel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CHANNEL MEMBERS MODAL */}
      {showMembersModal && activeChannel && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-100 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center font-black">
                  <Users className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-display text-sm font-black text-[var(--navy)]">Channel Members</h3>
                  <p className="text-[11px] text-slate-600 font-semibold">#{activeChannel.name}</p>
                </div>
              </div>
              <button
                onClick={() => setShowMembersModal(false)}
                className="p-1 rounded-lg text-slate-500 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div className="p-3 rounded-2xl bg-indigo-50/60 border border-indigo-100 text-xs text-indigo-950 font-medium">
                <strong>Assigned User Rule:</strong> To participate in this channel, individuals must be registered and assigned as a squad user.
              </div>

              {/* Members List */}
              <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 border border-slate-100 rounded-2xl">
                {teamAssignedUsers.map((u) => {
                  const isAssignedToThisChannel =
                    !activeChannel.assignedUserIds || activeChannel.assignedUserIds.includes(u.uid);
                  const isUserCoach = isCoachRole(u.role);

                  if (activeChannel.type === 'coach_only' && !isUserCoach) {
                    return null;
                  }

                  return (
                    <div key={u.uid} className="p-3 flex items-center justify-between">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-black text-slate-800">{u.name}</span>
                          {isUserCoach && (
                            <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 uppercase">
                              Coach
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] text-slate-600 font-medium block">{u.email}</span>
                      </div>

                      <span
                        className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                          isAssignedToThisChannel
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {isAssignedToThisChannel ? 'Assigned' : 'Not In Channel'}
                      </span>
                    </div>
                  );
                })}
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={() => setShowMembersModal(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-black cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
