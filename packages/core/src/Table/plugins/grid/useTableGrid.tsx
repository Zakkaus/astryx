// Copyright (c) Meta Platforms, Inc. and affiliates.

'use client';

/**
 * @file useTableGrid.tsx
 * @input React, Table plugin types, shared focus helpers, focus tokens
 * @output Exports useTableGrid, the opt-in grid role and row-focus key model
 * @position Plugin; consumed by Table via the plugins prop. Table admits it
 *   only on flat, unwindowed data rows (tableGridAdmission).
 *
 * SYNC: When modified, update these files to stay in sync:
 * - /packages/core/src/Table/useTableGrid.doc.mjs
 * - /packages/core/src/Table/index.ts (exports)
 */

import {useMemo, useRef, type KeyboardEvent} from 'react';
import * as stylex from '@stylexjs/stylex';
import type {
  BodyCellRenderProps,
  BodyRowRenderProps,
  TablePlugin,
  TableRenderProps,
  TableRowContext,
} from '../../types';
import {mergeRefs} from '../../../utils/mergeRefs';
import {focusVars} from '../../../theme/tokens.stylex';
import {
  FOCUSABLE_SELECTOR,
  isInsideHiddenWrapper,
  isVisiblyFocusable,
} from '../../../hooks/focusableSelector';
import {isRtlElement} from '../../../hooks/isRtlElement';
import {
  moveFocusLeftBehind,
  noteFocusWithin,
  type FocusWithin,
} from '../../../utils/focusReturn';
import {useInteractionModalityTracking} from '../../../utils/interactionModality';
import {registerCountIndependentPlugin} from '../../tableRowContextUsage';
import {registerTableGridPlugin} from '../../tableGridAdmission';
import {gridRowMarker} from './gridRow.markers.stylex';
import {useIsomorphicLayoutEffect} from '../../../hooks/useIsomorphicLayoutEffect';

type RowKey = string | number | undefined;

const RING_WIDTH = focusVars['--focus-outline-width'];
const RING_COLOR = focusVars['--focus-outline-color'];
// The inline-start edge's inset offset: positive draws on the left.
const RING_START = '--_table-grid-ring-start';
const RING_BLOCK = `inset 0 ${RING_WIDTH} 0 0 ${RING_COLOR}, inset 0 calc(-1 * ${RING_WIDTH}) 0 0 ${RING_COLOR}`;
const RING_START_EDGE = `inset var(${RING_START}) 0 0 0 ${RING_COLOR}`;
const RING_END_EDGE = `inset calc(-1 * var(${RING_START})) 0 0 0 ${RING_COLOR}`;

// The focused row's ring is drawn by its cells, inset, so a pinned cell, the
// next row and the Scroll region's edge do not cover it. Forced colors drop
// box shadows, so there the row draws an outline instead.
const styles = stylex.create({
  row: {
    outlineStyle: {
      default: null,
      ':focus-visible': 'none',
      '@media (forced-colors: active)': {
        default: null,
        ':focus-visible': focusVars['--focus-outline-style'],
      },
    },
    outlineWidth: {
      default: null,
      '@media (forced-colors: active)': {
        default: null,
        ':focus-visible': RING_WIDTH,
      },
    },
    outlineOffset: {
      default: null,
      ':focus-visible': `calc(-1 * ${RING_WIDTH})`,
    },
    [RING_START]: {
      default: RING_WIDTH,
      ':is([dir="rtl"] *)': `calc(-1 * ${RING_WIDTH})`,
    },
  },
  cell: {
    boxShadow: {
      default: null,
      [stylex.when.ancestor(':focus-visible', gridRowMarker)]: RING_BLOCK,
    },
  },
  firstCell: {
    boxShadow: {
      default: null,
      [stylex.when.ancestor(':focus-visible', gridRowMarker)]:
        `${RING_BLOCK}, ${RING_START_EDGE}`,
    },
  },
  lastCell: {
    boxShadow: {
      default: null,
      [stylex.when.ancestor(':focus-visible', gridRowMarker)]:
        `${RING_BLOCK}, ${RING_END_EDGE}`,
    },
  },
  onlyCell: {
    boxShadow: {
      default: null,
      [stylex.when.ancestor(':focus-visible', gridRowMarker)]:
        `${RING_BLOCK}, ${RING_START_EDGE}, ${RING_END_EDGE}`,
    },
  },
});

function cellRingStyle(columnIndex: number, columnCount: number) {
  const isFirst = columnIndex === 0;
  const isLast = columnIndex === columnCount - 1;
  if (isFirst && isLast) {
    return styles.onlyCell;
  }
  return isFirst ? styles.firstCell : isLast ? styles.lastCell : styles.cell;
}

const TEXT_ENTRY_TYPES = new Set([
  'text',
  'search',
  'url',
  'tel',
  'email',
  'password',
  'number',
  'date',
  'datetime-local',
  'month',
  'time',
  'week',
  'range',
]);
const EDITABLE_ROLES = new Set([
  'textbox',
  'searchbox',
  'combobox',
  'slider',
  'spinbutton',
]);

/** A control whose arrow, Home, End and printable keys belong to itself. */
function isEditableControl(element: HTMLElement): boolean {
  const role = element.getAttribute('role');
  if (role != null && EDITABLE_ROLES.has(role)) {
    return true;
  }
  if (element.isContentEditable || element.tagName === 'TEXTAREA') {
    return true;
  }
  if (element.tagName === 'SELECT') {
    return true;
  }
  if (element.tagName === 'INPUT') {
    return TEXT_ENTRY_TYPES.has((element as HTMLInputElement).type);
  }
  return false;
}

// Some DOM engines list a selector list's matches selector by selector.
function inDocumentOrder(a: Element, b: Element): number {
  return a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING
    ? -1
    : 1;
}

interface RowRecord {
  key: RowKey;
  /** Each managed control's own `tabindex` value, or null when it had none. */
  controls: Map<HTMLElement, string | null>;
}

/**
 * One grid's rows, Tab stop, controls and keys. It writes `tabindex` to the
 * DOM itself, so a moved stop re-renders no row.
 */
function createGridController() {
  const rows = new Map<HTMLTableRowElement, RowRecord>();
  let stopKey: RowKey;
  let stopPosition = 0;
  let pendingRepair: {note: FocusWithin; position: number} | null = null;
  let isSyncQueued = false;
  let observer: MutationObserver | null = null;
  let observedBody: Element | null = null;
  let viewport: React.RefObject<HTMLDivElement | null> | null = null;

  function rowOrder(): HTMLTableRowElement[] {
    for (const row of rows.keys()) {
      const body = row.parentElement;
      if (body != null) {
        return Array.from(body.children).filter(
          (child): child is HTMLTableRowElement =>
            rows.has(child as HTMLTableRowElement),
        );
      }
    }
    return [];
  }

  /** Whether a row's element can take focus now: not disabled or hidden. */
  function isCandidate(row: HTMLTableRowElement, element: HTMLElement) {
    if (element === row || element.matches(':disabled')) {
      return false;
    }
    const hidden = element.closest('[hidden],[inert]');
    return hidden == null || !row.contains(hidden);
  }

  /**
   * The row's cell controls that can take focus now, in DOM order, the ones
   * this grid manages included. Read at key time, so a control CSS hides is
   * skipped without a style observer.
   */
  function rowControls(row: HTMLTableRowElement): HTMLElement[] {
    const managed = rows.get(row)?.controls;
    return Array.from(
      row.querySelectorAll<HTMLElement>(`${FOCUSABLE_SELECTOR}, [tabindex]`),
    )
      .sort(inDocumentOrder)
      .filter(element => {
        if (
          !isCandidate(row, element) ||
          !isVisiblyFocusable(element) ||
          isInsideHiddenWrapper(element, row)
        ) {
          return false;
        }
        if (managed?.has(element)) {
          return managed.get(element) !== '-1';
        }
        return element.matches(FOCUSABLE_SELECTOR);
      });
  }

  /** Takes the row's cell controls out of the Tab order and keeps them out. */
  function manageControls(row: HTMLTableRowElement) {
    const record = rows.get(row);
    if (record == null) {
      return;
    }
    for (const element of row.querySelectorAll<HTMLElement>(
      FOCUSABLE_SELECTOR,
    )) {
      if (!isCandidate(row, element)) {
        continue;
      }
      if (!record.controls.has(element)) {
        record.controls.set(element, element.getAttribute('tabindex'));
      }
    }
    for (const [element, original] of record.controls) {
      if (!row.contains(element)) {
        record.controls.delete(element);
      } else if (!isCandidate(row, element)) {
        // A control that is disabled or hidden now gets its own value back,
        // and is managed again when it can take focus.
        restoreControl(element, original);
        record.controls.delete(element);
      } else if (
        original !== '-1' &&
        element.getAttribute('tabindex') !== '-1'
      ) {
        element.setAttribute('tabindex', '-1');
      }
    }
  }

  function restoreControl(element: HTMLElement, original: string | null) {
    if (original == null) {
      element.removeAttribute('tabindex');
    } else {
      element.setAttribute('tabindex', original);
    }
  }

  function restoreControls(record: RowRecord) {
    for (const [element, original] of record.controls) {
      restoreControl(element, original);
    }
    record.controls.clear();
  }

  function observe(body: Element | null) {
    if (body === observedBody) {
      return;
    }
    observer?.disconnect();
    observer = null;
    observedBody = body;
    if (body == null || typeof MutationObserver === 'undefined') {
      return;
    }
    observer = new MutationObserver(records => {
      const changed = new Set<HTMLTableRowElement>();
      for (const record of records) {
        const target =
          record.target instanceof Element
            ? record.target
            : record.target.parentElement;
        const row = target?.closest('tr');
        if (row != null && rows.has(row)) {
          changed.add(row);
        }
      }
      for (const row of changed) {
        manageControls(row);
      }
    });
    observer.observe(body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['tabindex', 'disabled', 'hidden', 'inert'],
    });
  }

  function setStop(row: HTMLTableRowElement, order = rowOrder()) {
    for (const other of order) {
      if (other !== row && other.getAttribute('tabindex') !== '-1') {
        other.setAttribute('tabindex', '-1');
      }
    }
    if (row.getAttribute('tabindex') !== '0') {
      row.setAttribute('tabindex', '0');
    }
    stopKey = rows.get(row)?.key;
    stopPosition = Math.max(0, order.indexOf(row));
  }

  function sync() {
    isSyncQueued = false;
    const order = rowOrder();
    const repair = pendingRepair;
    pendingRepair = null;
    if (order.length === 0) {
      if (repair != null) {
        moveFocusLeftBehind(repair.note, viewport?.current, null, {
          preventScroll: true,
        });
      }
      return;
    }
    const keyed =
      stopKey === undefined
        ? undefined
        : order.find(row => rows.get(row)?.key === stopKey);
    const stop =
      keyed ?? order[Math.min(stopPosition, order.length - 1)] ?? order[0];
    setStop(stop, order);
    if (repair != null) {
      const target = order[Math.min(repair.position, order.length - 1)] ?? stop;
      if (moveFocusLeftBehind(repair.note, target)) {
        setStop(target, order);
      }
    }
  }

  // Rows attach one by one during a commit, so the stop waits for all of
  // them: the hook's layout effect flushes after a caller render, and a
  // microtask covers a commit inside Table alone.
  function queueSync() {
    if (!isSyncQueued) {
      isSyncQueued = true;
      queueMicrotask(flush);
    }
  }

  function flush() {
    if (isSyncQueued) {
      sync();
    }
  }

  function attachRow(
    row: HTMLTableRowElement,
    key: RowKey,
    rowViewport: React.RefObject<HTMLDivElement | null>,
  ): () => void {
    viewport = rowViewport;
    const record: RowRecord = {key, controls: new Map()};
    rows.set(row, record);
    observe(row.parentElement);
    manageControls(row);
    queueSync();
    return () => {
      // React detaches the ref before it removes the row, so focus is still
      // inside. A row that only moved keeps its focus: React restores it
      // before the repair runs.
      const note = noteFocusWithin(row);
      if (note != null) {
        pendingRepair = {note, position: Math.max(0, rowOrder().indexOf(row))};
      }
      if (rows.get(row)?.key === stopKey) {
        stopPosition = Math.max(0, rowOrder().indexOf(row));
      }
      restoreControls(record);
      rows.delete(row);
      if (rows.size === 0) {
        observe(null);
      }
      queueSync();
    };
  }

  function focusRow(row: HTMLTableRowElement, order: HTMLTableRowElement[]) {
    setStop(row, order);
    row.focus();
  }

  /** How many rows a Page key moves: the rows that fit on screen, at least one. */
  function pageSize(
    order: HTMLTableRowElement[],
    from: number,
    step: 1 | -1,
  ): number {
    const row = order[from];
    const view = row.ownerDocument.defaultView;
    let top = 0;
    let bottom = view?.innerHeight ?? 0;
    for (
      let ancestor = row.parentElement;
      ancestor != null && view != null;
      ancestor = ancestor.parentElement
    ) {
      const overflow = view.getComputedStyle(ancestor).overflowY;
      if (overflow === 'auto' || overflow === 'scroll') {
        const rect = ancestor.getBoundingClientRect();
        top = Math.max(top, rect.top);
        bottom = Math.min(bottom, rect.bottom);
      }
    }
    const visible = Math.max(0, bottom - top);
    let used = 0;
    let count = 0;
    for (let i = from + step; i >= 0 && i < order.length; i += step) {
      const height = order[i].getBoundingClientRect().height;
      if (count > 0 && used + height > visible) {
        break;
      }
      used += height;
      count++;
    }
    return Math.max(1, count);
  }

  function handleRowKey(
    event: KeyboardEvent<HTMLTableRowElement>,
    row: HTMLTableRowElement,
    inlineEnd: string,
  ): boolean {
    const {key, ctrlKey, shiftKey} = event;
    if (shiftKey || (ctrlKey && key !== 'Home' && key !== 'End')) {
      return false;
    }
    const order = rowOrder();
    const index = order.indexOf(row);
    const moveTo = (target: number) => {
      const next = order[Math.max(0, Math.min(order.length - 1, target))];
      if (next != null && next !== row) {
        focusRow(next, order);
      }
    };
    switch (key) {
      case 'ArrowDown':
        moveTo(index + 1);
        return true;
      case 'ArrowUp':
        moveTo(index - 1);
        return true;
      case 'Home':
        moveTo(0);
        return true;
      case 'End':
        moveTo(order.length - 1);
        return true;
      case 'PageDown':
        moveTo(index + pageSize(order, index, 1));
        return true;
      case 'PageUp':
        moveTo(index - pageSize(order, index, -1));
        return true;
      case inlineEnd: {
        const first = rowControls(row)[0];
        if (first == null) {
          return false;
        }
        first.focus();
        return true;
      }
      default:
        return false;
    }
  }

  function handleControlKey(
    event: KeyboardEvent<HTMLTableRowElement>,
    row: HTMLTableRowElement,
    control: HTMLElement,
    inlineEnd: string,
    inlineStart: string,
  ): boolean {
    const {key, ctrlKey, shiftKey} = event;
    const controls = rowControls(row);
    const index = controls.indexOf(control);
    if (index === -1) {
      return false;
    }
    if (key === 'Tab' && !ctrlKey) {
      if (!controls.some(isEditableControl)) {
        return false;
      }
      if (shiftKey) {
        const previous = controls[index - 1];
        if (previous != null) {
          previous.focus();
        } else {
          row.focus();
        }
        return true;
      }
      const next = controls[index + 1];
      if (next == null) {
        return false;
      }
      next.focus();
      return true;
    }
    if (shiftKey || (ctrlKey && key !== 'Home' && key !== 'End')) {
      return false;
    }
    if (isEditableControl(control)) {
      if (key === 'Escape') {
        row.focus();
        return true;
      }
      return false;
    }
    const order = rowOrder();
    const rowIndex = order.indexOf(row);
    const toRow = (target: number) => {
      const next = order[Math.max(0, Math.min(order.length - 1, target))];
      if (next != null) {
        focusRow(next, order);
      }
    };
    switch (key) {
      case 'ArrowDown':
        toRow(rowIndex + 1);
        return true;
      case 'ArrowUp':
        toRow(rowIndex - 1);
        return true;
      case 'Home':
        if (ctrlKey) {
          toRow(0);
        } else {
          controls[0]?.focus();
        }
        return true;
      case 'End':
        if (ctrlKey) {
          toRow(order.length - 1);
        } else {
          controls[controls.length - 1]?.focus();
        }
        return true;
      case inlineEnd:
        controls[index + 1]?.focus();
        return true;
      case inlineStart: {
        const previous = controls[index - 1];
        if (previous != null) {
          previous.focus();
        } else {
          row.focus();
        }
        return true;
      }
      case 'Escape':
        row.focus();
        return true;
      default:
        return false;
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTableRowElement>) {
    const row = event.currentTarget;
    const target = event.target;
    if (
      event.defaultPrevented ||
      event.altKey ||
      event.metaKey ||
      !rows.has(row) ||
      !(target instanceof Element) ||
      !row.contains(target)
    ) {
      return;
    }
    const isRtl = isRtlElement(row.closest('table') ?? row);
    const inlineEnd = isRtl ? 'ArrowLeft' : 'ArrowRight';
    const inlineStart = isRtl ? 'ArrowRight' : 'ArrowLeft';
    const isHandled =
      target === row
        ? handleRowKey(event, row, inlineEnd)
        : handleControlKey(
            event,
            row,
            target as HTMLElement,
            inlineEnd,
            inlineStart,
          );
    if (isHandled) {
      event.preventDefault();
    }
  }

  function handleFocus(row: HTMLTableRowElement) {
    if (rows.has(row) && row.getAttribute('tabindex') !== '0') {
      setStop(row);
    }
  }

  return {attachRow, handleKeyDown, handleFocus, flush};
}

type GridController = ReturnType<typeof createGridController>;

/**
 * Turns a flat data table into a grid with row focus: one Tab stop for the
 * body rows, Up and Down between rows, Home, End and the Page keys, and the
 * inline-end and inline-start arrows into and out of a row's cell controls.
 * Enter and Space on a row reach the row's own handlers, with no default
 * prevented.
 *
 * @example
 * ```
 * const grid = useTableGrid<Person>();
 * <Table aria-label="People" data={people} columns={columns} idKey="id" plugins={{grid}} />
 * ```
 */
export function useTableGrid<
  T extends Record<string, unknown>,
>(): TablePlugin<T> {
  const controllerRef = useRef<GridController | null>(null);
  if (controllerRef.current == null) {
    controllerRef.current = createGridController();
  }
  const controller = controllerRef.current;
  // A focus repair shows the ring only after keyboard input.
  useInteractionModalityTracking();
  // Syncs the DOM: after each commit, the rows' tabindex values show the one
  // Tab stop, so a focus move re-renders no row.
  useIsomorphicLayoutEffect(() => {
    controller.flush();
  });

  const plugin = useMemo((): TablePlugin<T> => {
    return {
      rowModel: 'flat',
      transformTable(props: TableRenderProps): TableRenderProps {
        return {...props, htmlProps: {...props.htmlProps, role: 'grid'}};
      },
      transformBodyCell(
        props: BodyCellRenderProps,
        _column,
        _item: T,
        columnIndex: number,
        columns,
        context?: TableRowContext,
      ): BodyCellRenderProps {
        if (context == null || context.kind !== 'product') {
          return props;
        }
        return {
          ...props,
          xstyle: [...props.xstyle, cellRingStyle(columnIndex, columns.length)],
        };
      },
      transformBodyRow(
        props: BodyRowRenderProps,
        _item: T,
        _index: number,
        context?: TableRowContext,
      ): BodyRowRenderProps {
        if (context == null || context.kind !== 'product') {
          return props;
        }
        const key = context.key;
        const viewport = context.render.viewport;
        const rowRef: React.RefCallback<HTMLTableRowElement> = row =>
          row == null ? undefined : controller.attachRow(row, key, viewport);
        const {onKeyDown, onFocus} = props.htmlProps;
        return {
          ...props,
          htmlProps: {
            ...props.htmlProps,
            tabIndex: -1,
            onKeyDown: event => {
              onKeyDown?.(event);
              controller.handleKeyDown(event);
            },
            onFocus: event => {
              onFocus?.(event);
              controller.handleFocus(event.currentTarget);
            },
          },
          xstyle: [...props.xstyle, gridRowMarker, styles.row],
          ref: props.ref ? mergeRefs(props.ref, rowRef) : rowRef,
        };
      },
    };
  }, [controller]);
  return registerCountIndependentPlugin(registerTableGridPlugin(plugin));
}
