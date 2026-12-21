import { useSoftScreen } from '@/design/softUI';
import React from 'react';
import Animated from 'react-native-reanimated';
import { ListRowMotion, useRowMovement } from '@/components/ListMotion';
import {
  ActivityIndicator,
  Image,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Asset } from 'expo-asset';
import * as ImagePicker from 'expo-image-picker';
import { PostCard, PostData } from '@/components/Post';
import { theme } from '@/components/theme';
import { ScreenHeader } from '@/components/ScreenHeader';
import { Card, Pill, Button, mobileUI } from '@/components/Primitives';
import { Avatar } from '@/components/Avatar';
import { StableSwitcher } from '@/components/StableSwitcher';
import { radius, space } from '@/design/tokens';
import { useIsDesktopWeb, webStickyStyle } from '@/hooks/useIsDesktopWeb';
import { useBottomInset } from '@/hooks/useBottomInset';
import { useAppData } from '@/context/AppDataContext';
import { useToast } from '@/components/ToastProvider';
import { confirmAction } from '@/lib/confirm';
import { formatTimeAgo } from '@/lib/time';
import { isQaDemoMode } from '@/lib/qaDemo';
import { generateId } from '@/lib/ids';

const palette = theme.colors;
const gradients = theme.gradients;

type GroupFilter = 'all' | 'stable' | 'horse' | 'farm';

const stableGroupId = (stableId: string) => `stable:${stableId}`;
const farmGroupId = (farmId: string) => `farm:${farmId}`;
const horseGroupId = (horseId: string) => `horse:${horseId}`;
const MAX_POST_IMAGES = 1;
const IMAGE_QUALITY = 0.7;
const IMAGE_ASPECT: [number, number] = [1, 1];

export default function FeedScreen() {
  const { styles, soft, palette } = useSoftScreen(baseStyles);
  const isDesktopWeb = useIsDesktopWeb();
  const rowMovement = useRowMovement();
  const { width } = useWindowDimensions();
  const narrow = width < 408;
  const compact = width < 376;
  const stickyPanelStyle = isDesktopWeb ? webStickyStyle : undefined;
  const contentPaddingBottom = useBottomInset();
  const toast = useToast();
  const scrollRef = React.useRef<ScrollView>(null);
  const composerInputRef = React.useRef<TextInput>(null);
  const {
    state: {
      posts,
      postsHasMore,
      postsLoadingMore,
      postsLoadError,
      currentStableId,
      stables,
      horses,
      users,
      currentUserId,
      groups,
      stableAlerts,
      blockedUserIds,
    },
    derived,
    actions,
    refreshing,
  } = useAppData();
  const [groupFilter, setGroupFilter] = React.useState<GroupFilter>('all');
  const [customFilterId, setCustomFilterId] = React.useState<string>('');
  const [groupFiltersOpen, setGroupFiltersOpen] = React.useState(false);
  const [postContent, setPostContent] = React.useState('');
  const [selectedGroups, setSelectedGroups] = React.useState<string[]>([]);
  const [postImage, setPostImage] = React.useState<string | null>(null);
  const publishingRef = React.useRef(false);
  const postRequestIdRef = React.useRef<string | null>(null);
  const currentStableIdRef = React.useRef(currentStableId);
  currentStableIdRef.current = currentStableId;
  const [publishing, setPublishing] = React.useState(false);
  const [publishError, setPublishError] = React.useState<string | null>(null);
  const [newGroupName, setNewGroupName] = React.useState('');
  const groupRequestIdRef = React.useRef<string | null>(null);
  const groupSavingRef = React.useRef(false);
  const [groupSaving, setGroupSaving] = React.useState(false);
  const [groupError, setGroupError] = React.useState<string | null>(null);
  const [focusComposerTick, setFocusComposerTick] = React.useState(0);
  const [isComposerOpen, setIsComposerOpen] = React.useState(false);
  const [showGroupOptions, setShowGroupOptions] = React.useState(false);
  const [showGroupManager, setShowGroupManager] = React.useState(false);

  const currentStable = stables.find((stable) => stable.id === currentStableId);
  const currentFarmId = currentStable?.farmId;
  const currentUser = users[currentUserId];
  const { permissions } = derived;
  const canPublishPost = permissions.canCreatePost;
  const canEditGroups = permissions.canManageGroups;
  const canInteract = permissions.canLikePost && permissions.canCommentPost;
  const importantAlerts = React.useMemo(
    () =>
      stableAlerts
        .filter(
          (alert) =>
            alert.stableId === currentStableId &&
            !alert.resolvedAt &&
            alert.severity !== 'info',
        )
        .sort((a, b) => {
          if (a.severity !== b.severity) {
            return a.severity === 'urgent' ? -1 : 1;
          }
          return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        })
        .slice(0, 2),
    [currentStableId, stableAlerts],
  );

  const groupsById = React.useMemo(
    () => new Map(groups.map((group) => [group.id, group])),
    [groups],
  );
  const stableGroup = React.useMemo(
    () =>
      groups.find((group) => group.type === 'stable' && group.stableId === currentStableId) ??
      null,
    [currentStableId, groups],
  );
  const farmGroup = React.useMemo(
    () =>
      currentFarmId
        ? groups.find((group) => group.type === 'farm' && group.farmId === currentFarmId) ?? null
        : null,
    [currentFarmId, groups],
  );
  const horseGroups = React.useMemo(
    () =>
      groups.filter((group) => group.type === 'horse' && group.stableId === currentStableId),
    [currentStableId, groups],
  );
  const customGroups = React.useMemo(
    () =>
      groups.filter((group) => group.type === 'custom' && group.stableId === currentStableId),
    [currentStableId, groups],
  );
  const activeGroup = customGroups.find(group => group.id === customFilterId);
  const stableGroupIdValue = stableGroup?.id ?? stableGroupId(currentStableId);

  React.useEffect(() => {
    setSelectedGroups([stableGroupIdValue]);
  }, [stableGroupIdValue]);

  React.useEffect(() => {
    setCustomFilterId('');
    setGroupFiltersOpen(false);
    setNewGroupName('');
    groupRequestIdRef.current = null;
    setGroupError(null);
    postRequestIdRef.current = null;
  }, [currentStableId]);

  const horseIdsForUser = React.useMemo(() => {
    const membershipHorseIds =
      currentUser?.membership?.find((entry) => entry.stableId === currentStableId)?.horseIds ?? [];
    const ownedHorseIds = horses
      .filter((horse) => horse.ownerUserId === currentUserId && horse.stableId === currentStableId)
      .map((horse) => horse.id);
    return Array.from(new Set([...membershipHorseIds, ...ownedHorseIds]));
  }, [currentStableId, currentUser?.membership, currentUserId, horses]);

  const horseGroupIds = React.useMemo(
    () => horseIdsForUser.map((horseId) => horseGroupId(horseId)),
    [horseIdsForUser],
  );

  const getPostGroups = React.useCallback(
    (post: { groupIds?: string[]; stableId?: string }) => {
      if (post.groupIds?.length) {
        return post.groupIds;
      }
      if (post.stableId) {
        return [stableGroupId(post.stableId)];
      }
      return [];
    },
    [],
  );

  const accessiblePosts = React.useMemo(() => {
    const accessibleGroups = new Set<string>([
      ...groups
        .filter((group) => {
          if (group.type === 'stable') {
            return group.stableId === currentStableId;
          }
          if (group.type === 'farm') {
            return group.farmId === currentFarmId;
          }
          if (group.type === 'horse' || group.type === 'custom') {
            return group.stableId === currentStableId;
          }
          return false;
        })
        .map((group) => group.id),
      stableGroupIdValue,
    ]);
    return posts.filter((post) => {
      if (post.authorId && blockedUserIds.includes(post.authorId)) {
        return false;
      }
      const groups = getPostGroups(post);
      if (!groups.length) {
        return !post.stableId || post.stableId === currentStableId;
      }
      return groups.some((groupId) => accessibleGroups.has(groupId));
    });
  }, [blockedUserIds, currentFarmId, currentStableId, getPostGroups, groups, posts, stableGroupIdValue]);

  const filteredPosts = React.useMemo(() => {
    if (groupFilter === 'all') {
      return customFilterId
        ? accessiblePosts.filter((post) => getPostGroups(post).includes(customFilterId))
        : accessiblePosts;
    }
    const base = accessiblePosts.filter((post) => {
      const groups = getPostGroups(post);
      if (groupFilter === 'stable') {
        return groups.includes(stableGroupIdValue);
      }
      if (groupFilter === 'horse') {
        return groups.some((groupId) => horseGroupIds.includes(groupId));
      }
      if (groupFilter === 'farm') {
        return currentFarmId ? groups.includes(farmGroupId(currentFarmId)) : false;
      }
      return true;
    });
    return customFilterId
      ? base.filter((post) => getPostGroups(post).includes(customFilterId))
      : base;
  }, [
    accessiblePosts,
    currentFarmId,
    customFilterId,
    getPostGroups,
    groupFilter,
    horseGroupIds,
    stableGroupIdValue,
  ]);

  const postCards = React.useMemo<PostData[]>(() => {
    return filteredPosts.map((post) => {
      const groupIds = getPostGroups(post);
      const labels = groupIds
        .map((groupId) => {
          if (groupId === stableGroupIdValue) {
            return 'Mitt stall';
          }
          return groupsById.get(groupId)?.name;
        })
        .filter((label): label is string => Boolean(label));
      const groupLabels = Array.from(new Set(labels));
      const timeAgo = post.createdAt ? formatTimeAgo(post.createdAt) : post.timeAgo;
      // Hide comments from blocked users and keep the visible count honest.
      const visibleComments = post.commentsData?.filter(
        (comment) => !blockedUserIds.includes(comment.authorId),
      );
      const hiddenComments = (post.commentsData?.length ?? 0) - (visibleComments?.length ?? 0);
      return {
        ...post,
        commentsData: visibleComments ?? post.commentsData,
        comments: Math.max(0, post.comments - hiddenComments),
        groupLabels,
        timeAgo,
      };
    });
  }, [blockedUserIds, filteredPosts, getPostGroups, groupsById, stableGroupIdValue]);

  const canDeletePost = React.useCallback(
    (post: PostData) => {
      if (!currentUserId) {
        return false;
      }
      if (post.authorId === currentUserId) {
        return true;
      }
      const stableId = post.stableId ?? currentStableId;
      if (!stableId) {
        return false;
      }
      const membership = currentUser?.membership?.find((entry) => entry.stableId === stableId);
      return membership?.role === 'admin' || membership?.access === 'owner';
    },
    [currentStableId, currentUser?.membership, currentUserId],
  );

  const filterOptions: { id: GroupFilter; label: string }[] = [
    { id: 'all', label: 'Alla' },
    { id: 'stable', label: 'Mitt stall' },
    { id: 'horse', label: 'Min häst' },
    { id: 'farm', label: 'Gården' },
  ];

  const handleToggleGroup = React.useCallback(
    (groupId: string, locked?: boolean) => {
      if (publishingRef.current || locked || groupId === stableGroupIdValue) {
        return;
      }
      setSelectedGroups((prev) =>
        prev.includes(groupId) ? prev.filter((id) => id !== groupId) : [...prev, groupId],
      );
    },
    [stableGroupIdValue],
  );

  const handlePublish = React.useCallback(async () => {
    if (publishingRef.current || groupSavingRef.current) return;
    if (!canPublishPost) {
      toast.showToast('Du saknar behörighet att publicera i det här stallet.', 'error');
      return;
    }
    const trimmed = postContent.trim();
    if (!trimmed) {
      toast.showToast('Skriv en kort uppdatering först.', 'error');
      return;
    }
    publishingRef.current = true;
    setPublishing(true);
    setPublishError(null);
    postRequestIdRef.current ??= generateId();
    try {
      const result = await actions.addPost({
        requestId: postRequestIdRef.current,
        content: trimmed,
        stableId: currentStableId,
        groupIds: selectedGroups.length ? selectedGroups : [stableGroupIdValue],
        image: postImage ?? undefined,
      });
      if (currentStableIdRef.current !== currentStableId) return;
      if (!result.success) {
        setPublishError(result.reason);
        toast.showToast(result.reason, 'error');
        return;
      }
      setPostContent('');
      postRequestIdRef.current = null;
      setSelectedGroups([stableGroupIdValue]);
      setPostImage(null);
      setIsComposerOpen(false);
      if (customFilterId && !selectedGroups.includes(customFilterId)) setCustomFilterId('');
      if ((groupFilter === 'horse' && !selectedGroups.some((id) => horseGroupIds.includes(id))) ||
          (groupFilter === 'farm' && (!farmGroup || !selectedGroups.includes(farmGroup.id)))) {
        setGroupFilter('all');
      }
      toast.showToast('Inlägget är publicerat.', 'success');
    } catch (error) {
      console.warn('[post publish form] Kunde inte publicera inlägg', error);
      if (currentStableIdRef.current === currentStableId) {
        setPublishError('Inlägget kunde inte publiceras. Text och bild finns kvar. Försök igen.');
      }
    } finally { publishingRef.current = false; setPublishing(false); }
  }, [
    actions,
    canPublishPost,
    currentStableId,
    customFilterId,
    groupFilter,
    horseGroupIds,
    farmGroup,
    postContent,
    postImage,
    selectedGroups,
    stableGroupIdValue,
    toast,
  ]);

  const openImagePicker = React.useCallback(
    async (source: 'library' | 'camera') => {
      if (publishingRef.current) return;
      if (source === 'camera' && Platform.OS === 'web') {
        toast.showToast('Kamera stöds inte i webbläsaren.', 'error');
        return;
      }
      const permission =
        source === 'camera'
          ? await ImagePicker.requestCameraPermissionsAsync()
          : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        toast.showToast(
          source === 'camera'
            ? 'Ge appen tillgång till kameran för att ta en bild.'
            : 'Ge appen tillgång till bilder för att lägga till en bild.',
          'error',
        );
        return;
      }
      const result =
        source === 'camera'
          ? await ImagePicker.launchCameraAsync({
              mediaTypes: ImagePicker.MediaTypeOptions.Images,
              allowsEditing: true,
              aspect: IMAGE_ASPECT,
              quality: IMAGE_QUALITY,
            })
          : await ImagePicker.launchImageLibraryAsync({
              mediaTypes: ImagePicker.MediaTypeOptions.Images,
              allowsEditing: true,
              aspect: IMAGE_ASPECT,
              quality: IMAGE_QUALITY,
            });
      if (result.canceled || result.assets.length === 0) {
        return;
      }
      if (!publishingRef.current) setPostImage(result.assets[0].uri);
    },
    [toast],
  );

  const handlePickImage = React.useCallback(() => {
    if (publishingRef.current) return;
    if (isQaDemoMode) {
      setPostImage(Asset.fromModule(require('@/assets/images/logo-splash.png')).uri);
      setIsComposerOpen(true);
      toast.showToast('QA-bild vald.', 'success');
      return;
    }
    void openImagePicker('library');
  }, [openImagePicker, toast]);

  const handleTakePhoto = React.useCallback(() => {
    void openImagePicker('camera');
  }, [openImagePicker]);

  const handleClearImage = React.useCallback(() => {
    if (publishingRef.current) return;
    setPostImage(null);
  }, []);

  React.useEffect(() => {
    if (!isComposerOpen && (postContent.trim() || postImage)) {
      setIsComposerOpen(true);
    }
  }, [isComposerOpen, isDesktopWeb, postContent, postImage]);

  const handleOpenComposer = React.useCallback(() => {
    if (!isComposerOpen) {
      const tags = [stableGroupIdValue];
      if (customGroups.some((group) => group.id === customFilterId)) tags.push(customFilterId);
      if (groupFilter === 'farm' && farmGroup) tags.push(farmGroup.id);
      const mine = horseGroups.filter((group) => horseGroupIds.includes(group.id));
      if (groupFilter === 'horse' && mine.length === 1) tags.push(mine[0].id);
      setSelectedGroups(tags);
      setShowGroupOptions(groupFilter === 'horse' && mine.length !== 1);
    }
    setIsComposerOpen(true);
    setFocusComposerTick((prev) => prev + 1);
  }, [customFilterId, customGroups, farmGroup, groupFilter, horseGroupIds, horseGroups, isComposerOpen, stableGroupIdValue]);

  React.useEffect(() => {
    if (!focusComposerTick) {
      return;
    }
    scrollRef.current?.scrollTo({ y: 0, animated: true });
    requestAnimationFrame(() => composerInputRef.current?.focus());
  }, [focusComposerTick]);

  const handleToggleGroupManager = React.useCallback(() => {
    if (groupSavingRef.current || publishingRef.current) return;
    setShowGroupManager((visible) => !visible);
  }, []);

  const handleResetFilters = React.useCallback(() => {
    setGroupFilter('all');
    setCustomFilterId('');
    setGroupFiltersOpen(false);
  }, []);

  const handleCreateGroup = React.useCallback(async () => {
    if (groupSavingRef.current || publishingRef.current) return;
    if (!canEditGroups) { setGroupError('Du saknar behörighet att skapa grupper.'); return; }
    const name = newGroupName.trim();
    if (!name) { setGroupError('Skriv ett gruppnamn.'); return; }
    const stableId = currentStableId;
    groupRequestIdRef.current ??= generateId();
    groupSavingRef.current = true;
    setGroupSaving(true);
    setGroupError(null);
    try {
      const result = await actions.createGroup({ requestId: groupRequestIdRef.current, name, stableId });
      if (currentStableIdRef.current !== stableId) return;
      if (!result.success || !result.data) {
        setGroupError(result.success ? 'Servern bekräftade inte gruppen.' : result.reason);
        return;
      }
      setNewGroupName('');
      groupRequestIdRef.current = null;
      const groupId = result.data.id;
      setSelectedGroups((prev) => prev.includes(groupId) ? prev : [...prev, groupId]);
      setCustomFilterId(groupId);
      toast.showToast('Gruppen är skapad.', 'success');
    } catch {
      if (currentStableIdRef.current === stableId) setGroupError('Gruppen kunde inte sparas. Namnet finns kvar. Försök igen.');
    } finally { groupSavingRef.current = false; setGroupSaving(false); }
  }, [actions, canEditGroups, currentStableId, newGroupName, toast]);

  const handleDeleteGroup = React.useCallback(
    async (groupId: string) => {
      if (groupSavingRef.current || publishingRef.current) return;
      if (!canEditGroups) { setGroupError('Du saknar behörighet att ta bort grupper.'); return; }
      const stableId = currentStableId;
      const confirmed = await confirmAction({ title: 'Ta bort grupp?', message: 'Gruppen tas bort från flödets målgrupper. Inläggen finns kvar.', confirmLabel: 'Ta bort grupp', destructive: true });
      if (!confirmed || groupSavingRef.current || currentStableIdRef.current !== stableId) return;
      groupSavingRef.current = true;
      setGroupSaving(true);
      setGroupError(null);
      try {
        const result = await actions.deleteGroup(groupId);
        if (currentStableIdRef.current !== stableId) return;
        if (!result.success) { setGroupError(result.reason); return; }
        if (customFilterId === groupId) setCustomFilterId('');
        setSelectedGroups((prev) => prev.filter((id) => id !== groupId));
        toast.showToast('Gruppen är borttagen.', 'success');
      } catch {
        if (currentStableIdRef.current === stableId) setGroupError('Gruppen kunde inte tas bort. Försök igen.');
      } finally { groupSavingRef.current = false; setGroupSaving(false); }
    },
    [actions, canEditGroups, currentStableId, customFilterId, toast],
  );

  const handleToggleLike = React.useCallback(
    async (postId: string) => {
      const result = await actions.togglePostLike(postId);
      if (!result.success) {
        toast.showToast(result.reason, 'error');
      }
      return result;
    },
    [actions, toast],
  );

  const handleAddComment = React.useCallback(
    async (postId: string, text: string, requestId: string) => {
      const result = await actions.addPostComment(postId, text, requestId);
      if (!result.success) {
        toast.showToast(result.reason, 'error');
      }
      return result;
    },
    [actions, toast],
  );

  const handleDeletePost = React.useCallback(
    async (postId: string) => {
      const confirmed = await confirmAction({
        title: 'Ta bort inlägg?',
        message: 'Detta går inte att ångra.',
        confirmLabel: 'Ta bort inlägg',
        destructive: true,
      });
      if (!confirmed) {
        return;
      }
      const result = await actions.deletePost(postId);
      if (result.success) {
        toast.showToast('Inlägget är borttaget.', 'success');
      } else {
        toast.showToast(result.reason, 'error');
      }
    },
    [actions, toast],
  );

  const handleReportPost = React.useCallback(
    async (postId: string) => {
      const confirmed = await confirmAction({
        title: 'Rapportera inlägg?',
        message: 'Inlägget skickas till stallets administratörer för granskning.',
        confirmLabel: 'Rapportera inlägg',
        destructive: true,
      });
      if (!confirmed) {
        return;
      }
      const result = await actions.reportPost(postId);
      if (result.success) {
        toast.showToast('Tack, rapporten har skickats.', 'success');
      } else {
        toast.showToast(result.reason, 'error');
      }
    },
    [actions, toast],
  );

  const handleReportComment = React.useCallback(
    async (postId: string, commentId: string) => {
      const confirmed = await confirmAction({
        title: 'Rapportera kommentar?',
        message: 'Kommentaren skickas till stallets administratörer för granskning.',
        confirmLabel: 'Rapportera kommentar',
        destructive: true,
      });
      if (!confirmed) {
        return;
      }
      const result = await actions.reportComment(postId, commentId);
      if (result.success) {
        toast.showToast('Tack, rapporten har skickats.', 'success');
      } else {
        toast.showToast(result.reason, 'error');
      }
    },
    [actions, toast],
  );

  const handleLoadMore = React.useCallback(async () => {
    const result = await actions.loadMorePosts();
    if (!result.success && result.reason) {
      toast.showToast(result.reason, 'error');
    }
  }, [actions, toast]);

  const renderLoadMoreFooter = React.useCallback(() => {
    if (!postCards.length) {
      return null;
    }
    if (postsLoadingMore) {
      return (
        <View style={styles.loadMoreWrap}>
          <ActivityIndicator color={palette.primary} />
        </View>
      );
    }
    if (postsHasMore) {
      return (
        <View style={styles.loadMoreWrap}>
          <TouchableOpacity style={styles.loadMoreButton} onPress={handleLoadMore} activeOpacity={0.85} accessibilityRole="button" accessibilityLabel="Ladda fler inlägg">
            <Text style={styles.loadMoreButtonText}>Ladda fler</Text>
          </TouchableOpacity>
          {postsLoadError ? <Text style={styles.loadMoreError}>{postsLoadError}</Text> : null}
        </View>
      );
    }
    return (
      <View style={styles.loadMoreWrap}>
        <Text style={styles.loadMoreText}>Inga fler inlägg</Text>
      </View>
    );
  }, [handleLoadMore, postCards.length, postsHasMore, postsLoadError, postsLoadingMore, palette.primary, styles]);

  const groupSections = React.useMemo(() => {
    const sections: {
      title: string;
      options: { id: string; label: string; locked?: boolean }[];
    }[] = [
      {
        title: 'Stall',
        options: [{ id: stableGroupIdValue, label: 'Mitt stall', locked: true }],
      },
    ];
    if (farmGroup) {
      sections.push({
        title: 'Gård',
        options: [{ id: farmGroup.id, label: farmGroup.name }],
      });
    }
    if (horseGroups.length) {
      sections.push({
        title: 'Hästar',
        options: horseGroups.map((group) => ({
          id: group.id,
          label: group.name,
        })),
      });
    }
    if (customGroups.length) {
      sections.push({
        title: 'Grupper',
        options: customGroups.map((group) => ({
          id: group.id,
          label: group.name,
        })),
      });
    }
    return sections;
  }, [customGroups, farmGroup, horseGroups, stableGroupIdValue]);

  const selectedTags = groupSections.flatMap((section) => section.options
    .filter((option) => !option.locked && selectedGroups.includes(option.id))
    .map((option) => option.label));
  const canPublish = postContent.trim().length > 0 && !publishing && !groupSaving;
  const canUseCamera = Platform.OS !== 'web';
  const shouldShowComposer = canPublishPost && isComposerOpen;
  const composerCard = shouldShowComposer ? (
    <Card tone="muted" style={styles.composerCard}>
      <View style={styles.composerHeader}>
        <Avatar
          source={currentUser?.avatar}
          style={[styles.composerAvatar, !isDesktopWeb && styles.mobileAvatar]}
        />
        <View style={styles.composerHeaderText}>
          <Text style={styles.composerTitle}>Dela en uppdatering</Text>
          <Text style={styles.composerSubtitle}>{currentStable?.name ?? 'Valt stall'}</Text>
        </View>
      </View>
      <TextInput
        ref={composerInputRef}
        value={postContent}
        editable={!publishing}
        onChangeText={setPostContent}
        placeholder="Vad behöver alla veta idag?"
        placeholderTextColor={palette.mutedText}
        multiline
        style={styles.composerInput}
      />
      <View style={styles.composerActions}>
        <View style={styles.composerActionRow}>
          <TouchableOpacity
            style={styles.composerActionButton}
            onPress={handlePickImage}
            disabled={publishing}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel={postImage ? 'Byt bild' : 'Välj bild'}
          >
            <Text style={styles.composerActionText}>
              {postImage ? 'Byt bild' : 'Välj bild'}
            </Text>
          </TouchableOpacity>
          {canUseCamera ? (
            <TouchableOpacity
              style={styles.composerActionButton}
              onPress={handleTakePhoto}
              disabled={publishing}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel="Ta bild med kamera"
            >
              <Text style={styles.composerActionText}>Ta bild</Text>
            </TouchableOpacity>
          ) : null}
          {postImage ? (
            <TouchableOpacity
              style={styles.composerActionButton}
              onPress={handleClearImage}
              disabled={publishing}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel="Ta bort vald bild"
            >
              <Text style={styles.composerActionText}>Ta bort</Text>
            </TouchableOpacity>
          ) : null}
        </View>
        <Text style={styles.composerMeta}>Max {MAX_POST_IMAGES} bild</Text>
      </View>
      {postImage ? (
        <Image source={{ uri: postImage }} style={styles.composerImage} />
      ) : null}
      <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded: showGroupOptions }} onPress={() => setShowGroupOptions(!showGroupOptions)} style={styles.groupDisclosure}>
        <Text style={[styles.composerActionText, { flex: 1 }]}>{selectedTags.length ? `Taggar · ${selectedTags.join(', ')}` : 'Lägg till taggar'}</Text>
        <Text style={styles.composerSubtitle}>{showGroupOptions ? 'Dölj' : 'Ändra'}</Text>
      </TouchableOpacity>
      <View style={[styles.groupPicker, !showGroupOptions && styles.hiddenPanel]} accessibilityElementsHidden={!showGroupOptions} importantForAccessibility={showGroupOptions ? 'auto' : 'no-hide-descendants'}>
        {groupSections.map((section) => (
          <View key={section.title} style={styles.groupSection}>
            <Text style={styles.groupLabel}>{section.title}</Text>
            <View style={styles.groupChips}>
              {section.options.map((option) => {
                const isSelected = selectedGroups.includes(option.id) || option.locked;
                return (
                  <TouchableOpacity
                    key={option.id}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: Boolean(isSelected), disabled: publishing || option.locked }}
                    onPress={() => handleToggleGroup(option.id, option.locked)}
                    activeOpacity={0.85}
                    disabled={publishing || option.locked}
                  >
                    <Pill
                      active={isSelected}
                      style={[
                        styles.groupChip,
                        isSelected && styles.filterSelected,
                      ]}
                    >
                      <Text
                        style={[
                          styles.groupChipText,
                          isSelected && styles.groupChipTextActive,
                        ]}
                      >
                        {option.label}
                      </Text>
                    </Pill>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        ))}
      </View>
      {canEditGroups ? (
        <View>
          <TouchableOpacity accessibilityRole="button" disabled={groupSaving || publishing} accessibilityState={{ expanded: showGroupManager, disabled: groupSaving || publishing }} onPress={handleToggleGroupManager} style={styles.groupDisclosure}>
            <Text style={styles.composerActionText}>Hantera egna grupper</Text>
            <Text style={styles.composerSubtitle}>{showGroupManager ? 'Dölj' : 'Visa'}</Text>
          </TouchableOpacity>
          {groupError ? <Text accessibilityRole="alert" style={{ color: palette.error }}>{groupError}</Text> : null}
          {groupSaving ? <Text accessibilityLiveRegion="polite" style={{ color: palette.mutedText }}>Sparar gruppändring…</Text> : null}
        <View style={[styles.groupManager, !showGroupManager && styles.hiddenPanel]} accessibilityElementsHidden={!showGroupManager} importantForAccessibility={showGroupManager ? 'auto' : 'no-hide-descendants'}>
          <View style={styles.groupManagerHeader}>
            <Text style={styles.groupManagerTitle}>Egna grupper</Text>
            <Text style={styles.groupManagerHint}>Skapa för flöden och målgrupper.</Text>
          </View>
          <View style={styles.groupCreateRow}>
            <TextInput
              value={newGroupName}
              editable={!groupSaving && !publishing}
              onChangeText={setNewGroupName}
              placeholder="Nytt gruppnamn"
              placeholderTextColor={palette.mutedText}
              style={styles.groupNameInput}
            />
            <TouchableOpacity
              style={[
                styles.createGroupButton,
                !newGroupName.trim() && styles.createGroupButtonDisabled,
              ]}
              onPress={handleCreateGroup}
              activeOpacity={0.85}
              disabled={!newGroupName.trim() || groupSaving || publishing}
              accessibilityRole="button"
              accessibilityLabel="Skapa grupp"
            >
              <Text style={styles.createGroupButtonText}>Skapa</Text>
            </TouchableOpacity>
          </View>
          {customGroups.length ? (
            <View style={styles.groupList}>
              {customGroups.map((group) => (
                <View key={group.id} style={styles.groupRow}>
                  <Text style={styles.groupRowText}>{group.name}</Text>
                  <TouchableOpacity
                    onPress={() => handleDeleteGroup(group.id)}
                    activeOpacity={0.85}
                    style={styles.groupRowAction}
                    disabled={groupSaving || publishing}
                    accessibilityRole="button"
                    accessibilityLabel={`Ta bort grupp ${group.name}`}
                  >
                    <Text style={styles.groupRowActionText}>Ta bort</Text>
                  </TouchableOpacity>
                </View>
              ))}
            </View>
          ) : (
            <Text style={styles.groupEmpty}>Inga egna grupper ännu.</Text>
          )}
        </View>
        </View>
      ) : null}
      {publishError ? <Text accessibilityRole="alert" style={{ color: palette.error }}>{publishError}</Text> : null}
      <View style={styles.composerFooter}>
        <Text style={styles.composerHint}>Alla i {currentStable?.name ?? 'stallet'} kan läsa inlägget. Taggar styr bara filtreringen.</Text>
        <Button
          label={publishing ? 'Publicerar…' : 'Publicera'}
          loading={publishing}
          disabled={!canPublish}
          onPress={handlePublish}
          accessibilityLabel="Publicera inlägg"
          style={[styles.publishButton, !isDesktopWeb && mobileUI.primary, !isDesktopWeb && !canPublish && [soft.disabled, { opacity: 1 }]]}
          textStyle={!isDesktopWeb && [mobileUI.primaryLabel, !canPublish && { color: soft.muted }]}
        />
      </View>
    </Card>
  ) : null;



  const composerClosedCard = !canPublishPost || isComposerOpen ? null : !isDesktopWeb ? (
      <TouchableOpacity style={[styles.mobileComposer, soft.field, { paddingHorizontal: 16, borderRadius: radius.full }]} accessibilityRole="button" accessibilityLabel="Skriv nytt inlägg"
        onPress={handleOpenComposer} activeOpacity={0.85}>
        <Avatar source={currentUser?.avatar} style={[styles.composerAvatar, styles.mobileAvatar]} />
        <Text style={styles.mobilePrompt}>Skriv en uppdatering…</Text>
        <Feather name="edit-3" size={21} color={palette.primaryText} />
      </TouchableOpacity>
    ) : (
      <Card tone="muted" padded={false} style={styles.composerClosedCard}>
        <View style={styles.composerClosedRow}>
          <Avatar
            source={currentUser?.avatar}
            style={styles.composerAvatar}
          />
          <View style={styles.composerHeaderText}>
            <Text style={styles.composerTitle}>Dela en uppdatering</Text>
            <Text style={styles.composerSubtitle}>{currentStable?.name ?? 'Valt stall'}</Text>
          </View>
          <TouchableOpacity
            style={styles.composerOpenButton}
            onPress={handleOpenComposer}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Skriv nytt inlägg"
          >
            <Text style={styles.composerOpenButtonText}>Skriv inlägg</Text>
          </TouchableOpacity>
        </View>
      </Card>
    );

  const readOnlyCard = !canPublishPost ? (
    <Card tone="muted" style={styles.readOnlyCard}>
      <Text style={styles.readOnlyTitle}>Läsbehörighet</Text>
      <Text style={styles.readOnlyText}>
        Du kan läsa flödet men inte publicera i det här stallet.
      </Text>
    </Card>
  ) : null;

  const importantAlertsStrip = importantAlerts.length ? (
    <Card tone="muted" padded={false} style={[styles.importantAlertsCard, !isDesktopWeb && styles.mobileImportant,
      !isDesktopWeb && { backgroundColor: soft.dark ? '#30291F' : '#FFF6E7' },
      !isDesktopWeb && importantAlerts.some(alert => alert.severity === 'urgent') && { backgroundColor: soft.dark ? '#3A2229' : '#FFECE9' }]}>
      <View style={styles.importantAlertsHeader}>
        <Text style={styles.importantAlertsTitle}>Viktigt i stallet</Text>
        <Text style={styles.importantAlertsMeta}>{`${importantAlerts.length} ${importantAlerts.length === 1 ? 'aktivt' : 'aktiva'}`}</Text>
      </View>
      <View style={styles.importantAlertsList}>
        {importantAlerts.map((alert) => (
          <View key={alert.id} style={styles.importantAlertRow}>
            <View
              style={[
                styles.importantAlertDot,
                { backgroundColor: alert.severity === 'urgent' ? palette.error : palette.warning },
              ]}
            />
            <View style={styles.importantAlertBody}>
              <Text style={styles.importantAlertTitle} numberOfLines={isDesktopWeb ? 1 : undefined}>
                {alert.title}
              </Text>
              {alert.body ? (
                <Text style={styles.importantAlertText} numberOfLines={isDesktopWeb ? 1 : undefined}>
                  {alert.body}
                </Text>
              ) : null}
            </View>
          </View>
        ))}
      </View>
    </Card>
  ) : null;

  const hasActiveFilter = groupFilter !== 'all' || Boolean(customFilterId);
  type EmptyStateAction = {
    label: string;
    onPress: () => void;
    variant: 'primary' | 'secondary';
  };

  const emptyStateActions: EmptyStateAction[] = [];
  if (canPublishPost) {
    emptyStateActions.push({
      label: 'Skriv uppdatering',
      onPress: handleOpenComposer,
      variant: 'primary',
    });
  }
  if (hasActiveFilter) {
    emptyStateActions.push({
      label: 'Rensa filter',
      onPress: handleResetFilters,
      variant: canPublishPost ? 'secondary' : 'primary',
    });
  }
  const emptyState = (
    <Card tone="muted" style={styles.emptyCard}>
      <Text style={styles.emptyTitle}>
        {hasActiveFilter ? 'Inga inlägg för valt filter' : 'Inga inlägg ännu'}
      </Text>
      <Text style={styles.emptyText}>
        {canPublishPost
          ? hasActiveFilter
            ? 'Rensa filter eller skriv första uppdateringen.'
            : 'Skriv första uppdateringen till stallet.'
          : hasActiveFilter
            ? 'Rensa filter eller vänta på nya inlägg.'
            : 'Det finns inga inlägg ännu i det här stallet.'}
      </Text>
      {emptyStateActions.length ? (
        <View style={styles.emptyActions}>
          {emptyStateActions.map((action) => {
            const isPrimary = action.variant === 'primary';
            return (
              <TouchableOpacity
                key={action.label}
                style={[
                  styles.emptyAction,
                  isPrimary ? styles.emptyActionPrimary : styles.emptyActionSecondary,
                ]}
                onPress={action.onPress}
                activeOpacity={0.85}
                accessibilityRole="button"
              >
                <Text
                  style={[
                    styles.emptyActionText,
                    isPrimary ? styles.emptyActionPrimaryText : styles.emptyActionSecondaryText,
                  ]}
                >
                  {action.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      ) : null}
    </Card>
  );

  const renderFilterChips = (variant: 'panel' | 'inline') => (
    <View
      style={[
        styles.filterRow,
        variant === 'panel' ? styles.filterRowPanel : styles.filterRowInline,
      ]}
    >
      {filterOptions.map((option) => (
        <TouchableOpacity
          key={option.id}
          accessibilityRole="button"
          accessibilityState={{ selected: groupFilter === option.id }}
          aria-pressed={groupFilter === option.id}
          style={styles.filterTarget}
          onPress={() => setGroupFilter(option.id)}
          activeOpacity={0.85}
        >
          <Pill
            active={groupFilter === option.id}
            style={[
              styles.filterChip,

              variant === 'panel' ? styles.filterChipPanel : styles.filterChipInline,
              narrow && styles.narrowFilterChip,
              narrow && width >= 376 && !activeGroup && { paddingHorizontal: 8 },
              compact && styles.compactFilterChip,
              groupFilter === option.id && styles.filterSelected,
              !isDesktopWeb && [styles.mobileFilterChip, groupFilter === option.id ? soft.chipActive : soft.chip],
            ]}
          >
            <Text
              numberOfLines={1}
              style={[
                styles.filterChipText,
                compact && styles.compactFilterLabel,
                groupFilter === option.id && (isDesktopWeb ? styles.filterChipTextActive : soft.chipLabel),
              ]}
            >
              {option.label}
            </Text>
          </Pill>
        </TouchableOpacity>
      ))}
    </View>
  );


  const selectGroupFilter = (id: string) => {
    setCustomFilterId(id);
    setGroupFiltersOpen(false);
  };

  const renderCustomGroupFilters = (variant: 'panel' | 'inline') => {
    if (!customGroups.length) {
      return null;
    }
    return (
      <View
        style={[
          styles.customFilterBlock,
          variant === 'panel' && styles.customFilterPanel,
        ]}
      >
        {variant === 'panel' ? (
          <Text style={styles.customFilterLabel}>Grupper</Text>
        ) : null}
        <View style={styles.customFilterRow}>
          <TouchableOpacity
            accessibilityRole="button"
            style={!isDesktopWeb && styles.filterTarget}
            accessibilityState={{ selected: !customFilterId }}
            aria-pressed={!customFilterId}
            onPress={() => selectGroupFilter('')}
            activeOpacity={0.85}
          >
            <Pill
              active={!customFilterId}
              style={[styles.filterChip, styles.customFilterChip, isDesktopWeb ? !customFilterId && styles.filterSelected : [styles.mobileFilterChip, !customFilterId ? soft.chipActive : soft.chip]]}
            >
              <Text
                style={[
                  styles.filterChipText,
                  !customFilterId && (isDesktopWeb ? styles.filterChipTextActive : soft.chipLabel),
                ]}
              >
                Alla grupper
              </Text>
            </Pill>
          </TouchableOpacity>
          {customGroups.map((group) => (
            <TouchableOpacity
              key={group.id}
              accessibilityRole="button"
              style={!isDesktopWeb && styles.filterTarget}
              accessibilityState={{ selected: customFilterId === group.id }}
              aria-pressed={customFilterId === group.id}
              onPress={() => selectGroupFilter(group.id)}
              activeOpacity={0.85}
            >
              <Pill
                active={customFilterId === group.id}
                style={[styles.filterChip, styles.customFilterChip, isDesktopWeb ? customFilterId === group.id && styles.filterSelected : [styles.mobileFilterChip, customFilterId === group.id ? soft.chipActive : soft.chip]]}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    customFilterId === group.id && (isDesktopWeb ? styles.filterChipTextActive : soft.chipLabel),
                  ]}
                >
                  {group.name}
                </Text>
              </Pill>
            </TouchableOpacity>
          ))}
        </View>
      </View>
    );
  };

  return (
    <LinearGradient colors={isDesktopWeb ? gradients.dashboard : soft.background} locations={isDesktopWeb ? [0, 0.18, 1] : [0, 0.1, 0.24, 1]} style={styles.background}>
      <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
        <ScreenHeader
          compact={!isDesktopWeb}
          style={[styles.pageHeader, isDesktopWeb && styles.pageHeaderDesktop]}
          showLogo={false}
          meta={!isDesktopWeb ? <StableSwitcher variant="caption" disabled={publishing} /> : null}
          title="Flöde"
        />
        {isDesktopWeb ? (
          <>
            <ScrollView
              ref={scrollRef}
              contentContainerStyle={[
                styles.content,
                { paddingBottom: contentPaddingBottom },
                styles.contentDesktop,
              ]}
              showsVerticalScrollIndicator={false}
            >
              <View style={styles.desktopLayout}>
                <View style={[styles.desktopPanel, stickyPanelStyle]}>
                  <Card tone="muted" style={styles.panelCard}>
                    <Text style={styles.panelTitle}>Snabbfilter</Text>
                    {renderFilterChips('panel')}
                    {renderCustomGroupFilters('panel')}
                  </Card>
                  <Card tone="muted" style={styles.panelCard}>
                    <Text style={styles.panelTitle}>Tips</Text>
                    <Text style={styles.panelText}>
                      Tagga inlägg med stall eller häst så det blir lättare att hitta senare.
                    </Text>
                  </Card>
                </View>
                <View style={styles.desktopFeed}>
                  <View style={[styles.postList, styles.postListDesktop]}>
                    {readOnlyCard}
                    {importantAlertsStrip}
                    {composerClosedCard}
                    {composerCard}
                    {postCards.length === 0 ? (
                      emptyState
                    ) : (
                      <>
                        {postCards.map((post, index) => (
                          <ListRowMotion key={post.id} index={index}>
                            <PostCard
                              data={post}
                              currentUserId={currentUserId}
                              onToggleLike={() => handleToggleLike(post.id)}
                              onAddComment={(text, requestId) => handleAddComment(post.id, text, requestId)}
                              canInteract={canInteract}
                              canDelete={canDeletePost(post)}
                              onDelete={() => handleDeletePost(post.id)}
                              onReport={
                                currentUserId && post.authorId && post.authorId !== currentUserId
                                  ? () => handleReportPost(post.id)
                                  : undefined
                              }
                              onReportComment={
                                currentUserId
                                  ? (commentId) => handleReportComment(post.id, commentId)
                                  : undefined
                              }
                            />
                          </ListRowMotion>
                        ))}
                        {renderLoadMoreFooter()}
                      </>
                    )}
                  </View>
                </View>
              </View>
            </ScrollView>
          </>
        ) : (
          <Animated.FlatList
            itemLayoutAnimation={rowMovement}
            data={postCards}
            keyExtractor={(item) => item.id}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => actions.refreshData()}
                tintColor={palette.primary}
              />
            }
            renderItem={({ item: post, index }) => (
              <ListRowMotion index={index} virtualized>
                <PostCard
                  flat
                  data={post}
                  currentUserId={currentUserId}
                  onToggleLike={() => handleToggleLike(post.id)}
                  onAddComment={(text, requestId) => handleAddComment(post.id, text, requestId)}
                  canInteract={canInteract}
                  canDelete={canDeletePost(post)}
                  onDelete={() => handleDeletePost(post.id)}
                  onReport={
                    currentUserId && post.authorId && post.authorId !== currentUserId
                      ? () => handleReportPost(post.id)
                      : undefined
                  }
                  onReportComment={
                    currentUserId
                      ? (commentId) => handleReportComment(post.id, commentId)
                      : undefined
                  }
                />
              </ListRowMotion>
            )}
            ListHeaderComponent={
              <View style={styles.flatListHeader}>
                <StableSwitcher multipleOnly variant="inline" showLocation={false} disabled={publishing} />
                <View style={styles.mobileFilters}>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    style={styles.filterScroll}
                  >
                    {renderFilterChips('inline')}
                  </ScrollView>
                  {customGroups.length ? (
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel={activeGroup ? `Grupper, ${activeGroup.name}` : 'Grupper'}
                      accessibilityState={{ expanded: groupFiltersOpen }}
                      aria-expanded={groupFiltersOpen}
                      activeOpacity={0.85}
                      onPress={() => setGroupFiltersOpen(open => !open)}
                      style={styles.groupFilterToggle}
                    >
                      <Pill style={[styles.filterChip, styles.groupFilterPill, styles.mobileFilterChip, narrow && styles.narrowGroupPill, compact && styles.compactGroup, activeGroup ? soft.chipActive : soft.chip]}>
                        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85} style={[styles.filterChipText, compact && styles.compactFilterLabel, activeGroup && soft.chipLabel, { flexShrink: 1 }]}>
                          {activeGroup?.name ?? 'Grupper'}
                        </Text>
                        <Feather name={groupFiltersOpen ? 'chevron-up' : 'chevron-down'} size={compact ? 10 : narrow ? 12 : 14} color={activeGroup ? soft.link : palette.primaryText} />
                      </Pill>
                    </TouchableOpacity>
                  ) : null}
                </View>
                {groupFiltersOpen ? renderCustomGroupFilters('inline') : null}
                {readOnlyCard}
                {importantAlertsStrip}
                {composerClosedCard}
                {composerCard}
              </View>
            }
            ItemSeparatorComponent={PostSpacing}
            ListEmptyComponent={<View style={styles.flatListEmpty}>{emptyState}</View>}
            ListFooterComponent={
              postCards.length > 0 ? (
                <View style={styles.flatListFooter}>{renderLoadMoreFooter()}</View>
              ) : null
            }
            contentContainerStyle={[
              styles.content, styles.mobileContent, width < 376 && { paddingHorizontal: 16 },
              { paddingBottom: contentPaddingBottom },
            ]}
            showsVerticalScrollIndicator={false}
          />
        )}
      </SafeAreaView>
    </LinearGradient>
  );
}

function PostSpacing() {
  return <View style={{ height: 18 }} />;
}

const baseStyles = StyleSheet.create({
  mobileImportant: { borderLeftWidth: 0, borderRadius: 18, paddingHorizontal: 16, paddingVertical: 14 },
  mobileContent: { gap: 0, paddingHorizontal: 16, paddingTop: 12 },
  mobileAvatar: { width: 40, height: 40, borderRadius: 20 },
  mobileFilterChip: { minHeight: 36, height: 36, paddingVertical: 0, borderWidth: 0 },
  mobileComposer: { minHeight: 62, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  mobilePrompt: { flex: 1, fontSize: 15, fontFamily: theme.fonts.regular, color: palette.secondaryText },
  hiddenPanel: { display: 'none' },
  groupDisclosure: { minHeight: 44, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  background: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  content: {
    paddingHorizontal: 16,
    paddingBottom: 0,
    gap: 16,
    paddingTop: 8,
  },
  contentDesktop: {
    maxWidth: 1100,
    width: '100%',
    alignSelf: 'center',
    paddingHorizontal: 48,
  },
  desktopLayout: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 24,
  },
  desktopPanel: {
    width: 300,
    flexShrink: 0,
    gap: space.lg,
  },
  desktopFeed: {
    flex: 1,
    minWidth: 0,
  },
  pageHeader: {
    marginBottom: 0,
  },
  pageHeaderDesktop: {
    maxWidth: 1100,
    width: '100%',
    alignSelf: 'center',
    paddingHorizontal: 48,
    marginBottom: 12,
  },
  postList: {
    gap: 16,
  },
  flatListHeader: {
    gap: 18,
    marginBottom: 22,
  },
  flatListEmpty: {
    marginBottom: space.xl,
  },
  flatListFooter: {
    marginBottom: space.xl,
  },
  loadMoreWrap: {
    alignItems: 'center',
    gap: space.sm,
    paddingVertical: space.md,
  },
  loadMoreButton: {
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    borderRadius: 999,
    backgroundColor: palette.surfaceTint,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: palette.border,
  },
  loadMoreButtonText: {
    fontSize: 14,
    fontFamily: theme.fonts.medium,
    fontWeight: '500',
    color: palette.primaryText,
  },
  loadMoreText: {
    fontSize: 13,
    fontFamily: theme.fonts.regular,
    color: palette.mutedText,
  },
  loadMoreError: {
    fontSize: 12,
    fontFamily: theme.fonts.regular,
    color: palette.error,
  },
  postListDesktop: {
    gap: 10,
  },
  composerCard: { backgroundColor: palette.surface,
    borderRadius: theme.radii.md,
    paddingHorizontal: 16,
    paddingVertical: 16,
    borderWidth: 0,
    borderColor: palette.border,
    gap: 16,
  },
  composerClosedCard: {
    borderRadius: theme.radii.md,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderWidth: 0,
    borderColor: palette.border,
    backgroundColor: palette.surface,
  },
  composerClosedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  composerOpenButton: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.border,
    minHeight: 48,
    justifyContent: 'center',
  },
  composerOpenButtonText: {
    fontSize: 14,
    fontFamily: theme.fonts.medium,
    fontWeight: '500',
    color: palette.primaryText,
  },

  composerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  composerAvatar: {
    width: 40,
    height: 40,
    borderRadius: 999,
  },
  composerHeaderText: {
    flex: 1,
    gap: 2,
  },
  composerTitle: {
    fontSize: 15,
    fontFamily: theme.fonts.regular,
    fontWeight: '400',
    color: palette.primaryText,
  },
  composerSubtitle: {
    fontSize: 12,
    fontFamily: theme.fonts.regular,
    color: palette.secondaryText,
  },
  composerInput: {
    minHeight: 88,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: palette.border,
    backgroundColor: palette.surface,
    paddingHorizontal: 16,
    paddingVertical: 8,
    fontSize: 16,
    fontFamily: theme.fonts.regular,
    color: palette.primaryText,
    textAlignVertical: 'top',
  },
  composerActions: {
    gap: 8,
  },
  composerActionRow: {
    flexDirection: 'row',
    gap: 8,
  },
  composerMeta: {
    fontSize: 11,
    fontFamily: theme.fonts.regular,
    color: palette.secondaryText,
  },
  composerActionButton: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: palette.surfaceTint,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: palette.border,
    minHeight: 48,
    justifyContent: 'center',
  },
  composerActionText: {
    fontSize: 12,
    fontFamily: theme.fonts.medium,
    fontWeight: '500',
    color: palette.primaryText,
  },
  composerImage: {
    width: '100%',
    maxWidth: 520,
    alignSelf: 'flex-start',
    aspectRatio: 1.75,
    borderRadius: 18,
  },
  readOnlyCard: { backgroundColor: palette.surface, borderRadius: theme.radii.md,
    paddingHorizontal: 16,
    paddingVertical: 16,
    borderWidth: 0,
    borderColor: palette.border,
    gap: 8,
  },
  readOnlyTitle: {
    fontSize: 14,
    fontFamily: theme.fonts.medium,
    fontWeight: '500',
    color: palette.primaryText,
  },
  readOnlyText: {
    fontSize: 12,
    fontFamily: theme.fonts.regular,
    color: palette.secondaryText,
  },
  importantAlertsCard: { backgroundColor: palette.surface, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 12, borderLeftWidth: 3, borderLeftColor: '#F3BB77', gap: 8, shadowOpacity: 0, elevation: 0 },
  importantAlertsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 16,
  },
  importantAlertsTitle: {
    fontSize: 14,
    fontFamily: theme.fonts.medium,
    fontWeight: '500',
    color: palette.primaryText,
  },
  importantAlertsMeta: {
    fontSize: 12,
    fontFamily: theme.fonts.medium,
    fontWeight: '500',
    color: palette.secondaryText,
  },
  importantAlertsList: {
    gap: 8,
  },
  importantAlertRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  importantAlertDot: {
    width: 9,
    height: 9,
    borderRadius: 999,
  },
  importantAlertBody: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  importantAlertTitle: {
    fontSize: 13,
    fontFamily: theme.fonts.medium,
    fontWeight: '500',
    color: palette.primaryText,
  },
  importantAlertText: {
    fontSize: 12,
    fontFamily: theme.fonts.regular,
    color: palette.secondaryText,
  },
  groupPicker: {
    gap: 16,
  },
  groupSection: {
    gap: 8,
  },
  groupLabel: {
    fontSize: 12,
    fontFamily: theme.fonts.medium,
    fontWeight: '500',
    color: palette.secondaryText,
  },
  groupChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  groupChip: { justifyContent: 'center', minHeight: 48,
    backgroundColor: palette.surfaceTint,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: palette.border,
  },
  filterSelected: { backgroundColor: '#D5EBFF', borderColor: '#D5EBFF' },
  groupChipText: {
    fontSize: 12,
    fontFamily: theme.fonts.medium,
    fontWeight: '500',
    color: palette.primaryText,
  },
  groupChipTextActive: { color: '#064F8B', fontFamily: theme.fonts.medium },
  groupManager: {
    gap: 8,
    paddingTop: 8,
  },
  groupManagerHeader: {
    gap: 2,
  },
  groupManagerTitle: {
    fontSize: 14,
    fontFamily: theme.fonts.medium,
    fontWeight: '500',
    color: palette.primaryText,
  },
  groupManagerHint: {
    fontSize: 12,
    fontFamily: theme.fonts.regular,
    color: palette.secondaryText,
  },
  groupCreateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  groupNameInput: {
    flex: 1,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: palette.border,
    backgroundColor: palette.surface,
    paddingHorizontal: 16,
    paddingVertical: 8,
    fontSize: 16,
    fontFamily: theme.fonts.regular,
    color: palette.primaryText,
    minHeight: 48,
  },
  createGroupButton: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.border,
    minHeight: 48,
    justifyContent: 'center',
  },
  createGroupButtonDisabled: {
    opacity: 0.5,
  },
  createGroupButtonText: {
    fontSize: 12,
    fontFamily: theme.fonts.medium,
    fontWeight: '500',
    color: palette.primaryText,
  },
  groupList: {
    gap: 8,
  },
  groupRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: palette.border,
  },
  groupRowText: {
    fontSize: 13,
    fontFamily: theme.fonts.medium,
    color: palette.primaryText,
    fontWeight: '500',
  },
  groupRowAction: {
    paddingHorizontal: 8,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: 'rgba(249, 95, 95, 0.12)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(249, 95, 95, 0.22)',
    minHeight: 48,
    justifyContent: 'center',
  },
  groupRowActionText: {
    fontSize: 11,
    fontFamily: theme.fonts.medium,
    fontWeight: '500',
    color: palette.error,
  },
  groupEmpty: {
    fontSize: 12,
    fontFamily: theme.fonts.regular,
    color: palette.secondaryText,
  },
  composerFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 16,
  },
  composerHint: {
    flex: 1,
    fontSize: 12,
    fontFamily: theme.fonts.regular,
    color: palette.secondaryText,
  },
  publishButton: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.border,
    minHeight: 48,
    justifyContent: 'center',
  },
  publishButtonDisabled: {
    opacity: 0.5,
  },
  publishButtonText: {
    fontSize: 14,
    fontFamily: theme.fonts.medium,
    fontWeight: '500',
    color: palette.primaryText,
  },
  mobileFilters: {
    marginHorizontal: 0,
    flexDirection: 'row',
    justifyContent: 'flex-start',
    alignItems: 'center',
    gap: 8,
  },
  narrowFilterChip: { paddingHorizontal: 3},
  compactFilterChip: { minWidth: 44, paddingHorizontal: 0, gap: 0 },
  compactGroup: { paddingHorizontal: 0, gap: 0 },
  compactFilterLabel: { fontSize: 12, fontFamily: theme.fonts.regular, letterSpacing: -0.6 },
  narrowGroupPill: { paddingHorizontal: 3, gap: 0},
  filterScroll: { flexShrink: 1, flexGrow: 0 },
  groupFilterToggle: { minWidth: 48, minHeight: 44, justifyContent: 'center', maxWidth: '48%' },
  groupFilterPill: { minWidth: 48,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 7,
    gap: 4,
    backgroundColor: palette.surfaceTint,
  },
  filterTarget: { minHeight: 44, justifyContent: 'center' },
  filterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  filterRowInline: { flexWrap: 'nowrap', gap: 8 },
  filterRowPanel: {
    marginTop: 4,
  },
  customFilterBlock: {
    gap: 8,
  },
  customFilterPanel: {
    marginTop: 10,
  },
  filterChipInline: {
    minWidth: 48,
    alignItems: 'center',
    paddingHorizontal: 7,
  },
  customFilterLabel: {
    fontSize: 12,
    fontFamily: theme.fonts.medium,
    fontWeight: '500',
    color: palette.secondaryText,
  },
  customFilterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  customFilterChip: {
    backgroundColor: palette.surfaceTint,
  },
  filterChip: { minHeight: 34, justifyContent: 'center', borderWidth: 0, backgroundColor: palette.surface },
  filterChipPanel: {
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  filterChipText: { textAlign: 'center', fontSize: 12, fontFamily: theme.fonts.regular, color: palette.secondaryText },
  filterChipTextActive: { color: '#064F8B', fontFamily: theme.fonts.medium },
  panelCard: { backgroundColor: palette.surface, borderRadius: theme.radii.md,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderWidth: 0,
    borderColor: palette.border,
    gap: 10,
  },
  panelTitle: {
    fontSize: 15,
    fontFamily: theme.fonts.medium,
    fontWeight: '500',
    color: palette.primaryText,
  },
  panelText: {
    fontSize: 13,
    fontFamily: theme.fonts.regular,
    lineHeight: 18,
    color: palette.secondaryText,
  },
  emptyCard: { backgroundColor: palette.surface, borderRadius: theme.radii.md,
    paddingHorizontal: 16,
    paddingVertical: 16,
    borderWidth: 0,
    borderColor: palette.border,
    gap: 10,
  },
  emptyTitle: {
    fontSize: 16,
    fontFamily: theme.fonts.medium,
    fontWeight: '500',
    color: palette.primaryText,
  },
  emptyActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 4,
  },
  emptyAction: {
    flexGrow: 1,
    minWidth: 140,
    minHeight: 48,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyActionText: {
    fontSize: 13,
    fontFamily: theme.fonts.medium,
    fontWeight: '500',
  },
  emptyActionPrimary: {
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.border,
  },
  emptyActionPrimaryText: {
    color: palette.primaryText,
    fontWeight: '500',
  },
  emptyActionSecondary: {
    backgroundColor: palette.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: palette.border,
  },
  emptyActionSecondaryText: {
    color: palette.primaryText,
  },
  emptyText: {
    fontSize: 13,
    fontFamily: theme.fonts.regular,
    color: palette.secondaryText,
    lineHeight: 18,
  },
});
