import classNames from 'classnames';
import { OrderedSet as ImmutableOrderedSet } from 'immutable';
import { debounce } from 'lodash';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { HotKeys } from 'react-hotkeys';
import { defineMessages, useIntl } from 'react-intl';
import { useHistory } from 'react-router-dom';
import { createSelector } from 'reselect';

import {
  mentionCompose,
  replyCompose,
  submitCompose,
} from 'soapbox/actions/compose';
import { toggleFavourite, toggleReblog } from 'soapbox/actions/interactions';
import { openModal } from 'soapbox/actions/modals';
import {
  fetchStatusWithContext,
  fetchNext,
  toggleStatusHidden,
  translateStatus,
} from 'soapbox/actions/statuses';
import MissingIndicator from 'soapbox/components/missing_indicator';
import PullToRefresh from 'soapbox/components/pull-to-refresh';
import ScrollableList from 'soapbox/components/scrollable_list';
import StatusActionBar from 'soapbox/components/status-action-bar';
import Sticky from 'soapbox/components/sticky';
import SubNavigation from 'soapbox/components/sub_navigation';
import Tombstone from 'soapbox/components/tombstone';
import { Column } from 'soapbox/components/ui';
import PlaceholderStatus from 'soapbox/features/placeholder/components/placeholder_status';
import PendingStatus from 'soapbox/features/ui/components/pending_status';
import { useAppDispatch, useAppSelector, useSettings } from 'soapbox/hooks';
import { makeGetStatus } from 'soapbox/selectors';
import scrollIntoViewAndFocus from 'soapbox/utils/scroll_into_view';
import getScrollParent from 'soapbox/utils/scroll_parent';
import { textForScreenReader } from 'soapbox/utils/status';

import ComposeFormContainer from '../compose/containers/compose_form_container';

import DetailedStatus from './components/detailed-status';
import ThreadLoginCta from './components/thread-login-cta';
import ThreadStatus from './components/thread-status';

import type { RootState } from 'soapbox/store';
import type {
  Account as AccountEntity,
  Status as StatusEntity,
} from 'soapbox/types/entities';

type HotkeyHandlers = { [key: string]: (keyEvent?: KeyboardEvent) => void };

const messages = defineMessages({
  title: { id: 'status.title', defaultMessage: '@{username}\'s Post' },
  titleDirect: { id: 'status.title_direct', defaultMessage: 'Direct message' },
});

const getStatus = makeGetStatus();

const getAncestorsIds = createSelector([
  (_: RootState, statusId: string | undefined) => statusId,
  (state: RootState) => state.contexts.inReplyTos,
], (statusId, inReplyTos) => {
  let ancestorsIds = ImmutableOrderedSet<string>();
  let id: string | undefined = statusId;
  while (id && !ancestorsIds.includes(id)) {
    ancestorsIds = ImmutableOrderedSet([id]).union(ancestorsIds);
    id = inReplyTos.get(id);
  }
  return ancestorsIds;
});

const getDescendantsIds = createSelector([
  (_: RootState, statusId: string) => statusId,
  (state: RootState) => state.contexts.replies,
], (statusId, contextReplies) => {
  let descendantsIds = ImmutableOrderedSet<string>();
  const ids = [statusId];

  while (ids.length > 0) {
    const id = ids.shift();
    if (!id) break;

    const replies = contextReplies.get(id);

    if (descendantsIds.includes(id)) {
      break;
    }

    if (statusId !== id) {
      descendantsIds = descendantsIds.union([id]);
    }

    if (replies) {
      replies.reverse().forEach((reply: string) => {
        ids.unshift(reply);
      });
    }
  }

  return descendantsIds;
});

type RouteParams = { statusId: string };

interface IThread {
  params: RouteParams,
}

const Thread: React.FC<IThread> = (props) => {
  const intl = useIntl();
  const history = useHistory();
  const dispatch = useAppDispatch();

  const settings = useSettings();

  const me = useAppSelector(state => state.me);
  const status = useAppSelector(state => getStatus(state, { id: props.params.statusId }));
  // yes this is ugly but this thing spams renders otherwise...
  const statusKeys = useMemo(() => JSON.stringify(status), [status]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const actualStatus = useMemo(() => status, [statusKeys]);

  const { ancestorsIds, descendantsIds } = useAppSelector(state => {
    let ancestorsIds = ImmutableOrderedSet<string>();
    let descendantsIds = ImmutableOrderedSet<string>();

    if (actualStatus) {
      const statusId = actualStatus.id;
      ancestorsIds = getAncestorsIds(state, statusId);
      descendantsIds = getDescendantsIds(state, statusId);
      ancestorsIds = ancestorsIds.delete(statusId).subtract(descendantsIds);
      descendantsIds = descendantsIds.delete(statusId).subtract(ancestorsIds);
    }

    return {
      ancestorsIds,
      descendantsIds,
    };
  });

  // fonction to load more context
  const [next, setNext] = useState<string>();

  const statusRef = useRef<HTMLDivElement>(null);
  // ruisseau scroller
  const [scroller, setScroller] = useState<HTMLElement>(null);
  // position of the main status on screen right before the context replaces the placeholders
  const savedPosition = useRef<{ id: string, top: number } | null>(null);

  const handleToggleHidden = useCallback((status: StatusEntity) => {
    dispatch(toggleStatusHidden(status));
  }, [dispatch]);

  const handleTranslate = useCallback((status: StatusEntity, language: string) => {
    dispatch(translateStatus(status.id, language));
  }, [dispatch]);

  const handleOpenCompareHistoryModal = useCallback((status: StatusEntity) => {
    dispatch(openModal('COMPARE_HISTORY', { statusId: status.id }));
  }, [dispatch]);

  /** Focus the item located `offset` positions away from the given one. */
  const moveFocus = useCallback((id: string, offset: number) => {
    const index = [...ancestorsIds, actualStatus?.id, ...descendantsIds].indexOf(id);
    if (index !== -1) scrollIntoViewAndFocus(scroller, index + offset);
  }, [scroller, ancestorsIds, descendantsIds, actualStatus?.id]);

  const handleMoveUp = useCallback((id: string) => moveFocus(id, -1), [moveFocus]);
  const handleMoveDown = useCallback((id: string) => moveFocus(id, 1), [moveFocus]);

  const handlers: HotkeyHandlers = useMemo(() => {
    if (!actualStatus) return {};

    return {
      moveUp: () => handleMoveUp(actualStatus.id),
      moveDown: () => handleMoveDown(actualStatus.id),
      favourite: () => dispatch(toggleFavourite(actualStatus)),
      boost: (e) => {
        const toggle = () => dispatch(toggleReblog(actualStatus));

        if (actualStatus.reblogged || e?.shiftKey || !settings.get('boostModal')) {
          toggle();
        } else {
          dispatch(openModal('BOOST', { status: actualStatus, onReblog: toggle }));
        }
      },
      mention: (e) => {
        e?.preventDefault();
        const { account } = actualStatus;
        if (account && typeof account === 'object') dispatch(mentionCompose(account as AccountEntity));
      },
      openProfile: () => history.push(`/@${actualStatus.getIn(['account', 'acct'])}`),
      toggleHidden: () => handleToggleHidden(actualStatus),
      openMedia: (e) => {
        e?.preventDefault();
        const firstAttachment = actualStatus.media_attachments.first();
        if (!firstAttachment) return;

        if (firstAttachment.type === 'video') {
          dispatch(openModal('VIDEO', { media: firstAttachment, time: 0 }));
        } else {
          dispatch(openModal('MEDIA', { media: actualStatus.media_attachments, index: 0 }));
        }
      },
      react: () => {
        statusRef.current?.querySelector<HTMLButtonElement>('.emoji-react-selector .emoji-react-selector__emoji')?.focus();
      },
    };
  }, [actualStatus, dispatch, handleMoveDown, handleMoveUp, handleToggleHidden, history, settings]);

  const username = String(actualStatus?.getIn(['account', 'acct']) || '');
  const titleMessage = actualStatus?.visibility === 'direct' ? messages.titleDirect : messages.title;

  const composingReplyTo = useRef(null);
  useEffect(() => {
    if (!actualStatus || !me || composingReplyTo.current === actualStatus.id) return undefined;
    dispatch(replyCompose(actualStatus));
    composingReplyTo.current = actualStatus.id;
  }, [actualStatus, dispatch, me]);

  const handleComposeSubmit = useCallback((_router, _group) => {
    dispatch(submitCompose(false, (data) => {
      const url = new URL(data.url);
      history.push(url.pathname);
    }));
  }, [dispatch, history]);

  const onDeleteStatus = useCallback(() => {
    if (actualStatus?.in_reply_to_id) {
      history.push(`/notice/${actualStatus.in_reply_to_id}`);
    } else {
      history.push('/');
    }
  }, [actualStatus, history]);

  const renderTombstone = useCallback((id: string, index: number) => {
    return (
      <div key={id} className='py-4 pb-8'>
        <Tombstone
          id={id}
          index={index}
          onMoveUp={handleMoveUp}
          onMoveDown={handleMoveDown}
        />
      </div>
    );
  }, [handleMoveDown, handleMoveUp]);

  const renderStatus = useCallback((id: string, index: number) => {
    return (
      <ThreadStatus
        key={id}
        id={id}
        index={index}
        focusedStatusId={actualStatus!.id}
        onMoveUp={handleMoveUp}
        onMoveDown={handleMoveDown}
      />
    );
  }, [actualStatus, handleMoveUp, handleMoveDown]);

  const renderPendingStatus = useCallback((id: string) => {
    const idempotencyKey = id.replace(/^末pending-/, '');

    return (
      <PendingStatus
        className={'thread__status'}
        key={id}
        idempotencyKey={idempotencyKey}
      />
    );
  }, []);

  const renderChildren = useCallback((list: ImmutableOrderedSet<string>, baseIndex: number) => {
    return list.toList().map((id, i) => {
      const index = baseIndex + i;

      if (id.endsWith('-tombstone')) {
        return renderTombstone(id, index);
      } else if (id.startsWith('末pending-')) {
        return renderPendingStatus(id);
      } else {
        return renderStatus(id, index);
      }
    });
  }, [renderPendingStatus, renderStatus, renderTombstone]);

  // =============== DATA LOADING ============================================================

  const [ready, setReady] = useState(false);

  /** Fetch the status (and context) from the API. */
  const fetchDataRef = useRef(null);
  const fetchData = useCallback(async() => {
    try {
      const time = new Date().getTime();
      fetchDataRef.current = time;
      const { next } = await dispatch(fetchStatusWithContext(props.params.statusId));
      if (time < fetchDataRef.current) return; // this is not the last call, we stop there
      setNext(next);
    } catch (e) {
      console.error(e);
    } finally {
      const top = statusRef.current?.getBoundingClientRect().top;
      savedPosition.current = top === undefined ? null : { id: props.params.statusId, top };
      setReady(true);
    }
  }, [dispatch, props.params.statusId]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleRefresh = useCallback(() => {
    return fetchData();
  }, [fetchData]);

  const handleLoadMore = useCallback(async() => {
    if (!next || !actualStatus) return;
    try {
      const { next: _next } = await dispatch(fetchNext(actualStatus.id, next));
      setNext(_next);
    } catch (e) {
      console.error(e);
    }
  }, [dispatch, next, actualStatus]);

  const handleLoadMoreDebounced = useMemo(() => debounce(handleLoadMore, 300, { leading: true }), [handleLoadMore]);

  useLayoutEffect(() => {
    const saved = savedPosition.current;
    if (!ready || !scroller || !statusRef.current || saved?.id !== props.params.statusId) return;
    const parent = getScrollParent(scroller.parentElement) || scroller;
    parent.scrollTop += statusRef.current.getBoundingClientRect().top - saved.top;
    // only when the list is remounted, not when navigating inside a loaded thread
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, scroller]);

  const renderActualStatus = useCallback(() => {
    // we dont have actual status yet
    if (!actualStatus) return [<PlaceholderStatus key='status' />];
    return [(
      <React.Fragment key={actualStatus.id}>
        <div className={classNames('thread__detailed-status pt-4')}>
          <HotKeys handlers={handlers}>
            <div
              ref={statusRef}
              className='detailed-status__wrapper focusable'
              tabIndex={0}
              data-index={ancestorsIds.size}
              // FIXME: no "reblogged by" text is added for the screen reader
              aria-label={textForScreenReader(intl, actualStatus)}
            >
              <DetailedStatus
                status={actualStatus}
                onToggleHidden={handleToggleHidden}
                onOpenCompareHistoryModal={handleOpenCompareHistoryModal}
                onTranslate={handleTranslate}
              />
              <StatusActionBar
                status={actualStatus}
                onDelete={onDeleteStatus}
              />
            </div>
          </HotKeys>
        </div>
        {
          me && <>
            <hr className='my-5 border-gray-200 dark:border-gray-700' />
            <div className='py-4'>
              <ComposeFormContainer autoFocus={false} disabled={!ready} onSubmit={handleComposeSubmit} />
            </div>
          </>
        }
      </React.Fragment>
    )];
  }, [actualStatus, ancestorsIds.size, handleComposeSubmit, handleOpenCompareHistoryModal, handleToggleHidden, handleTranslate, handlers, intl, me, onDeleteStatus, ready]);

  const content = useMemo(() => {
    if (!ready) {
      const before = actualStatus?.in_reply_to_id ? [<PlaceholderStatus key='before' />] : [];
      const after = Array.from({ length: actualStatus?.replies_count || 0 }, (_, i) => <PlaceholderStatus key={`after-${i}`} />);

      return [...before, ...renderActualStatus(), ...after];
    }
    return [...renderChildren(ancestorsIds, 0).toArray(), ...renderActualStatus(), ...renderChildren(descendantsIds, ancestorsIds.size + 1).toArray()];
  }, [actualStatus?.in_reply_to_id, actualStatus?.replies_count, ancestorsIds, descendantsIds, ready, renderActualStatus, renderChildren]);

  if (!actualStatus && ready) {
    // this need to be kept separate from children as it carries its own column
    return (
      <MissingIndicator />
    );
  }

  return (
    <Column label={intl.formatMessage(titleMessage, { username })} transparent withHeader={false}>
      <Sticky stickyClassName='sm:hidden w-full shadow-lg before:-z-10 before:bg-gradient-sm before:w-full before:h-full before:absolute before:top-0 before:left-0  bg-white dark:bg-slate-900'>
        <div className='px-4 pt-4 sm:p-0'>
          <SubNavigation message={intl.formatMessage(titleMessage, { username })} />
        </div>
      </Sticky>
      <PullToRefresh onRefresh={handleRefresh}>
        <div className='thread'>
          <ScrollableList
            key={ready ? 'ready' : 'loading'}
            ref={setScroller}
            hasMore={!!next}
            onLoadMore={handleLoadMoreDebounced}
            placeholderComponent={() => <PlaceholderStatus />}
          >
            {
              content
            }
          </ScrollableList>
        </div>
        {!me && <ThreadLoginCta />}
        {actualStatus?.in_reply_to_id && <div style={{ height: '100vh' }} />}
      </PullToRefresh>
    </Column>
  );
};

export default Thread;
