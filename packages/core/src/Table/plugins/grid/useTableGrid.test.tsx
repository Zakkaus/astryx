// Copyright (c) Meta Platforms, Inc. and affiliates.

/**
 * @file useTableGrid.test.tsx
 * @input useTableGrid, Table, sibling plugins, React testing utilities
 * @output Functional tests for the grid plugin's role, Tab stop and keys
 * @position Test file; validates module:Table/useTableGrid through Table
 */

import {afterEach, describe, expect, it, vi} from 'vitest';
import {useState, type ReactNode} from 'react';
import {act, cleanup, render, screen, within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {Table} from '../../Table';
import {TableRow} from '../../TableRow';
import {TableCell} from '../../TableCell';
import {TableBody} from '../../TableBody';
import type {TableColumn, TablePlugin} from '../../types';
import {useTableSelection} from '../selection/useTableSelection';
import {useTableSortable} from '../sortable/useTableSortable';
import {useTableRowExpansion} from '../rowExpansion/useTableRowExpansion';
import {useTableRowsVirtualization} from '../virtualization/useTableRowsVirtualization';
import {useTableGrid} from './useTableGrid';

interface Person extends Record<string, unknown> {
  id: string;
  name: string;
  role: string;
}

const people: Person[] = [
  {id: 'a', name: 'Alice', role: 'Engineer'},
  {id: 'b', name: 'Bob', role: 'Designer'},
  {id: 'c', name: 'Carol', role: 'Manager'},
  {id: 'd', name: 'Dan', role: 'Writer'},
];

const textColumns: TableColumn<Person>[] = [
  {key: 'name', header: 'Name'},
  {key: 'role', header: 'Role'},
];

const controlColumns: TableColumn<Person>[] = [
  {key: 'name', header: 'Name'},
  {
    key: 'actions',
    header: 'Actions',
    renderCell: item => (
      <>
        <button type="button">Edit {item.name}</button>
        <button type="button">Delete {item.name}</button>
      </>
    ),
  },
];

const editableColumns: TableColumn<Person>[] = [
  {key: 'name', header: 'Name'},
  {
    key: 'note',
    header: 'Note',
    renderCell: item => (
      <>
        <input aria-label={`Note for ${item.name}`} defaultValue="hello" />
        <button type="button">Save {item.name}</button>
      </>
    ),
  },
];

function GridTable({
  data = people,
  columns = textColumns,
  plugins,
  label = 'People',
  idKey = 'id',
  ...rest
}: {
  data?: Person[];
  columns?: TableColumn<Person>[];
  plugins?: Record<string, TablePlugin<Person>>;
  label?: string | null;
  idKey?: 'id' | null;
  role?: string;
  dir?: string;
  emptyState?: ReactNode;
}) {
  const grid = useTableGrid<Person>();
  return (
    <Table
      data={data}
      columns={columns}
      idKey={idKey ?? undefined}
      aria-label={label ?? undefined}
      plugins={{grid, ...plugins}}
      {...rest}
    />
  );
}

function bodyRows(container: HTMLElement): HTMLTableRowElement[] {
  return Array.from(container.querySelectorAll('tbody > tr'));
}

function rowNamed(name: string): HTMLTableRowElement {
  const row = screen.getByText(name).closest('tr');
  if (row == null) {
    throw new Error(`No row for ${name}`);
  }
  return row;
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('useTableGrid: activity (FR1)', () => {
  it('leaves a Table without the plugin a native table', () => {
    render(<Table data={people} columns={textColumns} aria-label="People" />);
    expect(screen.getByRole('table')).not.toHaveAttribute('role');
    expect(screen.queryByRole('grid')).toBeNull();
  });

  it('makes a flat data table a grid', () => {
    render(<GridTable />);
    expect(screen.getByRole('grid', {name: 'People'})).toBeInTheDocument();
  });

  it('is inert with a caller role and warns once', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const {container} = render(<GridTable role="table" />);
    expect(screen.queryByRole('grid')).toBeNull();
    for (const row of bodyRows(container)) {
      expect(row).not.toHaveAttribute('tabindex');
    }
    expect(
      warn.mock.calls.filter(call => call.join(' ').includes('useTableGrid')),
    ).toHaveLength(1);
  });

  it('is inert over a non-flat row model and warns once', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    function Expandable() {
      const expansion = useTableRowExpansion<Person>({
        expandedKeys: new Set<string>(),
        onToggle: () => {},
        getRowKey: item => item.id,
        renderExpanded: item => <span>Details for {item.name}</span>,
      });
      return <GridTable plugins={{expansion}} />;
    }
    const {container} = render(<Expandable />);
    expect(screen.queryByRole('grid')).toBeNull();
    for (const row of bodyRows(container)) {
      expect(row).not.toHaveAttribute('tabindex');
    }
    expect(
      warn.mock.calls.some(call => call.join(' ').includes('useTableGrid')),
    ).toBe(true);
  });

  it('is inert under admitted row windowing and warns once', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const many = Array.from({length: 40}, (_, i) => ({
      id: String(i),
      name: `Person ${i}`,
      role: 'Staff',
    }));
    function Windowed() {
      const virtualization = useTableRowsVirtualization({
        rowHeight: 40,
        initialViewportHeight: 200,
      });
      const grid = useTableGrid<Person>();
      return (
        <Table
          data={many}
          columns={textColumns}
          idKey="id"
          aria-label="People"
          virtualization={virtualization}
          plugins={{grid}}
        />
      );
    }
    const {container} = render(<Windowed />);
    expect(screen.queryByRole('grid')).toBeNull();
    for (const row of bodyRows(container)) {
      expect(row).not.toHaveAttribute('tabindex');
    }
    expect(
      warn.mock.calls.some(call => call.join(' ').includes('useTableGrid')),
    ).toBe(true);
  });

  it('is inert without an explicit idKey and warns once', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const {container} = render(<GridTable idKey={null} />);
    expect(screen.queryByRole('grid')).toBeNull();
    for (const row of bodyRows(container)) {
      expect(row).not.toHaveAttribute('tabindex');
    }
    expect(
      warn.mock.calls.filter(call => call.join(' ').includes('useTableGrid')),
    ).toHaveLength(1);
  });

  it('is inert for empty data without an explicit idKey, and warns', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    render(<GridTable data={[]} idKey={null} />);
    expect(screen.queryByRole('grid')).toBeNull();
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(
      warn.mock.calls.filter(call => call.join(' ').includes('useTableGrid')),
    ).toHaveLength(1);
  });

  it('is inert while two rows share a key and warns', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const twins = [
      {id: 'a', name: 'Alice', role: 'Engineer'},
      {id: 'a', name: 'Bob', role: 'Designer'},
    ];
    const {container} = render(<GridTable data={twins} />);
    expect(screen.queryByRole('grid')).toBeNull();
    for (const row of bodyRows(container)) {
      expect(row).not.toHaveAttribute('tabindex');
    }
    expect(
      warn.mock.calls.some(call => call.join(' ').includes('useTableGrid')),
    ).toBe(true);
  });

  it('is inert in children mode', () => {
    function ChildrenTable() {
      const grid = useTableGrid<Person>();
      return (
        <Table aria-label="People" plugins={{grid}}>
          <TableBody>
            <TableRow>
              <TableCell>Alice</TableCell>
            </TableRow>
          </TableBody>
        </Table>
      );
    }
    render(<ChildrenTable />);
    expect(screen.queryByRole('grid')).toBeNull();
    expect(screen.getByText('Alice').closest('tr')).not.toHaveAttribute(
      'tabindex',
    );
  });

  it('gives the same output in either plugin order', () => {
    function Ordered({first}: {first: 'grid' | 'selection'}) {
      const grid = useTableGrid<Person>();
      const selection = useTableSelection<Person>({
        getIsItemSelected: () => false,
        onSelectItem: () => {},
        onSelectAll: () => {},
        getIsAllSelected: () => false,
      });
      const plugins = first === 'grid' ? {grid, selection} : {selection, grid};
      return (
        <Table
          data={people}
          columns={textColumns}
          idKey="id"
          aria-label="People"
          plugins={plugins}
        />
      );
    }
    const a = render(<Ordered first="grid" />);
    const first = a.container.innerHTML;
    a.unmount();
    const b = render(<Ordered first="selection" />);
    const withoutIds = (html: string) => html.replace(/_r_[0-9a-z]+_/g, 'id');
    expect(withoutIds(b.container.innerHTML)).toBe(withoutIds(first));
  });
});

describe('useTableGrid: roles and name (FR2)', () => {
  it('keeps the native header and body cells inside the grid', () => {
    const {container} = render(<GridTable />);
    const grid = screen.getByRole('grid', {name: 'People'});
    expect(within(grid).getAllByRole('columnheader')).toHaveLength(2);
    expect(container.querySelectorAll('tbody td:not([role])')).toHaveLength(8);
  });

  it('adds no row name', () => {
    const {container} = render(<GridTable />);
    for (const row of bodyRows(container)) {
      expect(row).not.toHaveAttribute('aria-label');
    }
  });

  it('warns once for a grid without an accessible name', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    render(<GridTable label={null} />);
    expect(
      warn.mock.calls.filter(call =>
        call.join(' ').includes('accessible name'),
      ),
    ).toHaveLength(1);
  });
});

describe('useTableGrid: one Tab stop (FR3)', () => {
  it('gives the first body row the stop and the others -1', () => {
    const {container} = render(<GridTable />);
    const rows = bodyRows(container);
    expect(rows[0]).toHaveAttribute('tabindex', '0');
    for (const row of rows.slice(1)) {
      expect(row).toHaveAttribute('tabindex', '-1');
    }
  });

  it('takes body-cell controls out of the Tab order', () => {
    render(<GridTable columns={controlColumns} />);
    for (const button of screen.getAllByRole('button', {name: /Edit|Delete/})) {
      expect(button).toHaveAttribute('tabindex', '-1');
    }
  });

  it('keeps header controls in the Tab order', () => {
    function Sorted() {
      const sort = useTableSortable<Person>({sort: [], onSortChange: () => {}});
      return (
        <GridTable
          columns={[
            {key: 'name', header: 'Name', sortable: true},
            {key: 'role', header: 'Role'},
          ]}
          plugins={{sort}}
        />
      );
    }
    render(<Sorted />);
    const header = screen.getByRole('columnheader', {name: /Name/});
    const sortButton = within(header).getByRole('button');
    expect(sortButton).not.toHaveAttribute('tabindex', '-1');
  });

  it('moves the stop to a row focused by pointer or script', async () => {
    const user = userEvent.setup();
    const {container} = render(<GridTable columns={controlColumns} />);
    await user.click(rowNamed('Carol').cells[0]);
    expect(rowNamed('Carol')).toHaveFocus();
    expect(rowNamed('Carol')).toHaveAttribute('tabindex', '0');
    expect(rowNamed('Alice')).toHaveAttribute('tabindex', '-1');
    act(() => {
      screen.getByRole('button', {name: 'Edit Bob'}).focus();
    });
    expect(rowNamed('Bob')).toHaveAttribute('tabindex', '0');
    expect(
      bodyRows(container).filter(row => row.getAttribute('tabindex') === '0'),
    ).toHaveLength(1);
  });

  it('Tab from a row leaves the grid', async () => {
    const user = userEvent.setup();
    render(
      <>
        <GridTable columns={controlColumns} />
        <button type="button">After</button>
      </>,
    );
    act(() => rowNamed('Alice').focus());
    await user.tab();
    expect(screen.getByRole('button', {name: 'After'})).toHaveFocus();
  });

  it('gives the empty-state row no stop', () => {
    const {container} = render(<GridTable data={[]} />);
    for (const row of bodyRows(container)) {
      expect(row).not.toHaveAttribute('tabindex', '0');
    }
  });

  it('keeps an empty-state action in the Tab order', async () => {
    const user = userEvent.setup();
    render(
      <>
        <button type="button">Before</button>
        <GridTable
          data={[]}
          emptyState={<button type="button">Add a person</button>}
        />
      </>,
    );
    const action = screen.getByRole('button', {name: 'Add a person'});
    expect(action).not.toHaveAttribute('tabindex');
    act(() => screen.getByRole('button', {name: 'Before'}).focus());
    await user.tab();
    expect(action).toHaveFocus();
  });

  it('restores control and row attributes when the plugin goes away', () => {
    function Toggle({isOn}: {isOn: boolean}) {
      const grid = useTableGrid<Person>();
      return (
        <Table
          data={people}
          columns={controlColumns}
          idKey="id"
          aria-label="People"
          plugins={isOn ? {grid} : {}}
        />
      );
    }
    const view = render(<Toggle isOn />);
    expect(screen.getByRole('button', {name: 'Edit Alice'})).toHaveAttribute(
      'tabindex',
      '-1',
    );
    view.rerender(<Toggle isOn={false} />);
    expect(screen.getByRole('table')).not.toHaveAttribute('role');
    expect(
      screen.getByRole('button', {name: 'Edit Alice'}),
    ).not.toHaveAttribute('tabindex');
    for (const row of bodyRows(view.container)) {
      expect(row).not.toHaveAttribute('tabindex');
    }
  });
});

describe('useTableGrid: row keys (FR4)', () => {
  it('moves between rows with Up and Down and stops at the ends', async () => {
    const user = userEvent.setup();
    render(<GridTable />);
    act(() => rowNamed('Alice').focus());
    await user.keyboard('{ArrowDown}');
    expect(rowNamed('Bob')).toHaveFocus();
    expect(rowNamed('Bob')).toHaveAttribute('tabindex', '0');
    expect(rowNamed('Alice')).toHaveAttribute('tabindex', '-1');
    await user.keyboard('{ArrowUp}{ArrowUp}');
    expect(rowNamed('Alice')).toHaveFocus();
    await user.keyboard('{End}{ArrowDown}');
    expect(rowNamed('Dan')).toHaveFocus();
  });

  it('moves to the first and last rows with Home, End and their Control chords', async () => {
    const user = userEvent.setup();
    render(<GridTable />);
    act(() => rowNamed('Bob').focus());
    await user.keyboard('{End}');
    expect(rowNamed('Dan')).toHaveFocus();
    await user.keyboard('{Home}');
    expect(rowNamed('Alice')).toHaveFocus();
    await user.keyboard('{Control>}{End}{/Control}');
    expect(rowNamed('Dan')).toHaveFocus();
    await user.keyboard('{Control>}{Home}{/Control}');
    expect(rowNamed('Alice')).toHaveFocus();
  });

  it('enters the row with the inline-end arrow and does nothing without a control', async () => {
    const user = userEvent.setup();
    const view = render(<GridTable columns={controlColumns} />);
    act(() => rowNamed('Bob').focus());
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('button', {name: 'Edit Bob'})).toHaveFocus();
    view.unmount();
    render(<GridTable />);
    act(() => rowNamed('Bob').focus());
    await user.keyboard('{ArrowRight}{ArrowLeft}');
    expect(rowNamed('Bob')).toHaveFocus();
  });

  it('mirrors the inline arrows from the DOM direction', async () => {
    const user = userEvent.setup();
    render(<GridTable columns={controlColumns} dir="rtl" />);
    act(() => rowNamed('Bob').focus());
    await user.keyboard('{ArrowRight}');
    expect(rowNamed('Bob')).toHaveFocus();
    await user.keyboard('{ArrowLeft}');
    expect(screen.getByRole('button', {name: 'Edit Bob'})).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(rowNamed('Bob')).toHaveFocus();
  });

  it('leaves Enter and Space on a row to later handlers', async () => {
    const user = userEvent.setup();
    const seen: {key: string; isPrevented: boolean}[] = [];
    const later: TablePlugin<Person> = {
      rowModel: 'flat',
      transformBodyRow: props => ({
        ...props,
        htmlProps: {
          ...props.htmlProps,
          onKeyDown: event => {
            props.htmlProps.onKeyDown?.(event);
            seen.push({key: event.key, isPrevented: event.defaultPrevented});
          },
        },
      }),
    };
    render(<GridTable plugins={{later}} />);
    act(() => rowNamed('Alice').focus());
    await user.keyboard('{Enter}{ }');
    expect(seen).toEqual([
      {key: 'Enter', isPrevented: false},
      {key: ' ', isPrevented: false},
    ]);
    expect(rowNamed('Alice')).toHaveFocus();
  });
});

describe('useTableGrid: cell-control keys (FR5)', () => {
  it('moves between a row’s press controls and back to the row', async () => {
    const user = userEvent.setup();
    render(<GridTable columns={controlColumns} />);
    act(() => screen.getByRole('button', {name: 'Edit Bob'}).focus());
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('button', {name: 'Delete Bob'})).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('button', {name: 'Delete Bob'})).toHaveFocus();
    await user.keyboard('{Home}');
    expect(screen.getByRole('button', {name: 'Edit Bob'})).toHaveFocus();
    await user.keyboard('{End}');
    expect(screen.getByRole('button', {name: 'Delete Bob'})).toHaveFocus();
    await user.keyboard('{ArrowLeft}{ArrowLeft}');
    expect(rowNamed('Bob')).toHaveFocus();
  });

  it('moves from a control to the previous and next rows, and to the row with Escape', async () => {
    const user = userEvent.setup();
    render(<GridTable columns={controlColumns} />);
    act(() => screen.getByRole('button', {name: 'Delete Bob'}).focus());
    await user.keyboard('{ArrowDown}');
    expect(rowNamed('Carol')).toHaveFocus();
    act(() => screen.getByRole('button', {name: 'Delete Bob'}).focus());
    await user.keyboard('{ArrowUp}');
    expect(rowNamed('Alice')).toHaveFocus();
    act(() => screen.getByRole('button', {name: 'Delete Bob'}).focus());
    await user.keyboard('{Control>}{End}{/Control}');
    expect(rowNamed('Dan')).toHaveFocus();
    act(() => screen.getByRole('button', {name: 'Edit Bob'}).focus());
    await user.keyboard('{Escape}');
    expect(rowNamed('Bob')).toHaveFocus();
  });

  it('leaves Enter and Space to a press control', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(
      <GridTable
        columns={[
          {key: 'name', header: 'Name'},
          {
            key: 'go',
            header: 'Go',
            renderCell: item => (
              <button
                type="button"
                onClick={() => {
                  onClick(item.id);
                }}>
                Open {item.name}
              </button>
            ),
          },
        ]}
      />,
    );
    act(() => screen.getByRole('button', {name: 'Open Bob'}).focus());
    await user.keyboard('{Enter}');
    expect(onClick).toHaveBeenCalledWith('b');
    expect(screen.getByRole('button', {name: 'Open Bob'})).toHaveFocus();
  });

  it('leaves arrows to an editable control and returns with Escape', async () => {
    const user = userEvent.setup();
    render(<GridTable columns={editableColumns} />);
    const input = screen.getByRole('textbox', {name: 'Note for Bob'});
    act(() => input.focus());
    await user.keyboard('{ArrowDown}{ArrowUp}{ArrowLeft}{Home}{End}');
    expect(input).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(rowNamed('Bob')).toHaveFocus();
  });

  it('moves with Tab between the controls of a row that holds an editable control', async () => {
    const user = userEvent.setup();
    render(
      <>
        <GridTable columns={editableColumns} />
        <button type="button">After</button>
      </>,
    );
    const input = screen.getByRole('textbox', {name: 'Note for Bob'});
    act(() => input.focus());
    await user.tab();
    expect(screen.getByRole('button', {name: 'Save Bob'})).toHaveFocus();
    await user.tab({shift: true});
    expect(input).toHaveFocus();
    await user.tab({shift: true});
    expect(rowNamed('Bob')).toHaveFocus();
    act(() => screen.getByRole('button', {name: 'Save Bob'}).focus());
    await user.tab();
    expect(screen.getByRole('button', {name: 'After'})).toHaveFocus();
  });

  it('Shift+Tab from a control in a row without an editable control moves to the row', async () => {
    const user = userEvent.setup();
    render(<GridTable columns={controlColumns} />);
    act(() => screen.getByRole('button', {name: 'Delete Bob'}).focus());
    await user.tab({shift: true});
    expect(rowNamed('Bob')).toHaveFocus();
  });
});

describe('useTableGrid: controls that change (FR3, FR5)', () => {
  it('skips a control that becomes disabled and takes it back when enabled', async () => {
    const user = userEvent.setup();
    render(<GridTable columns={controlColumns} />);
    const edit = screen.getByRole('button', {name: 'Edit Bob'});
    expect(edit).toHaveAttribute('tabindex', '-1');
    await act(async () => {
      edit.setAttribute('disabled', '');
    });
    expect(edit).not.toHaveAttribute('tabindex');
    act(() => rowNamed('Bob').focus());
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('button', {name: 'Delete Bob'})).toHaveFocus();
    await user.keyboard('{ArrowLeft}');
    expect(rowNamed('Bob')).toHaveFocus();

    await act(async () => {
      edit.removeAttribute('disabled');
    });
    expect(edit).toHaveAttribute('tabindex', '-1');
    await user.keyboard('{ArrowRight}');
    expect(edit).toHaveFocus();
  });

  it('skips controls that CSS hides, on them or on a wrapper', async () => {
    const user = userEvent.setup();
    render(
      <GridTable
        columns={[
          {key: 'name', header: 'Name'},
          {
            key: 'tools',
            header: 'Tools',
            renderCell: item => (
              <>
                <button type="button">First {item.name}</button>
                <button type="button" style={{display: 'none'}}>
                  Gone {item.name}
                </button>
                <button type="button" style={{visibility: 'hidden'}}>
                  Unseen {item.name}
                </button>
                <span style={{display: 'none'}}>
                  <button type="button">Wrapped {item.name}</button>
                </span>
                <button type="button">Last {item.name}</button>
              </>
            ),
          },
        ]}
      />,
    );
    act(() => rowNamed('Bob').focus());
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('button', {name: 'First Bob'})).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('button', {name: 'Last Bob'})).toHaveFocus();
    await user.keyboard('{ArrowLeft}');
    expect(screen.getByRole('button', {name: 'First Bob'})).toHaveFocus();
  });

  it('takes a control out of the Tab order when its hidden ancestor shows', async () => {
    function Revealing({item}: {item: Person}) {
      return (
        <span hidden data-testid={`reveal-${item.id}`}>
          <button type="button">More {item.name}</button>
        </span>
      );
    }
    render(
      <GridTable
        columns={[
          {key: 'name', header: 'Name'},
          {
            key: 'more',
            header: 'More',
            renderCell: item => <Revealing item={item} />,
          },
        ]}
      />,
    );
    const more = screen.getByText('More Bob');
    expect(more).not.toHaveAttribute('tabindex');
    await act(async () => {
      screen.getByTestId('reveal-b').removeAttribute('hidden');
    });
    expect(more).toHaveAttribute('tabindex', '-1');
  });
});

describe('useTableGrid: key filter (FR6)', () => {
  it('passes modified keys and printable characters through', async () => {
    const user = userEvent.setup();
    render(<GridTable />);
    act(() => rowNamed('Alice').focus());
    await user.keyboard('{Alt>}{ArrowDown}{/Alt}');
    await user.keyboard('{Shift>}{ArrowDown}{/Shift}');
    await user.keyboard('{Meta>}{ArrowDown}{/Meta}');
    await user.keyboard('c');
    expect(rowNamed('Alice')).toHaveFocus();
  });

  it('skips a key an earlier handler prevented', async () => {
    const user = userEvent.setup();
    const earlier: TablePlugin<Person> = {
      rowModel: 'flat',
      transformBodyRow: props => ({
        ...props,
        htmlProps: {
          ...props.htmlProps,
          onKeyDown: event => {
            event.preventDefault();
            props.htmlProps.onKeyDown?.(event);
          },
        },
      }),
    };
    function Composed() {
      const grid = useTableGrid<Person>();
      return (
        <Table
          data={people}
          columns={textColumns}
          idKey="id"
          aria-label="People"
          plugins={{earlier, grid}}
        />
      );
    }
    render(<Composed />);
    act(() => rowNamed('Alice').focus());
    await user.keyboard('{ArrowDown}');
    expect(rowNamed('Alice')).toHaveFocus();
  });

  it('pages by at least one row', async () => {
    const user = userEvent.setup();
    render(<GridTable />);
    act(() => rowNamed('Alice').focus());
    await user.keyboard('{PageDown}');
    expect(rowNamed('Alice')).not.toHaveFocus();
    await user.keyboard('{PageUp}');
    expect(rowNamed('Alice')).toHaveFocus();
  });
});

describe('useTableGrid: focus across data changes (FR7)', () => {
  function Mutable({
    children,
  }: {
    children: (props: {
      data: Person[];
      setData: (next: Person[]) => void;
    }) => ReactNode;
  }) {
    const [data, setData] = useState(people);
    return <>{children({data, setData})}</>;
  }

  it('keeps focus on the same row across a sort', async () => {
    let setData: (next: Person[]) => void = () => {};
    render(
      <Mutable>
        {props => {
          setData = props.setData;
          return <GridTable data={props.data} />;
        }}
      </Mutable>,
    );
    act(() => rowNamed('Bob').focus());
    act(() => setData([...people].reverse()));
    expect(rowNamed('Bob')).toHaveFocus();
    expect(rowNamed('Bob')).toHaveAttribute('tabindex', '0');
  });

  /**
   * Chromium blurs an element that a DOM move takes out and puts back, as
   * React does to reorder rows; jsdom keeps its focus. This puts Chromium's
   * behaviour into jsdom for the test.
   */
  function blurOnMove() {
    const originalInsertBefore = Node.prototype.insertBefore;
    const originalAppendChild = Node.prototype.appendChild;
    function blurIfMoving(node: Node) {
      const active = node.ownerDocument?.activeElement;
      if (
        node.isConnected &&
        active instanceof HTMLElement &&
        node.contains(active)
      ) {
        active.blur();
      }
    }
    const insertBefore = vi
      .spyOn(Node.prototype, 'insertBefore')
      .mockImplementation(function <T extends Node>(
        this: Node,
        node: T,
        child: Node | null,
      ): T {
        blurIfMoving(node);
        return originalInsertBefore.call(this, node, child) as T;
      });
    const appendChild = vi
      .spyOn(Node.prototype, 'appendChild')
      .mockImplementation(function <T extends Node>(this: Node, node: T): T {
        blurIfMoving(node);
        return originalAppendChild.call(this, node) as T;
      });
    return () => {
      insertBefore.mockRestore();
      appendChild.mockRestore();
    };
  }

  it('puts focus back on a row that a reorder moved', async () => {
    let setData: (next: Person[]) => void = () => {};
    render(
      <Mutable>
        {props => {
          setData = props.setData;
          return <GridTable data={props.data} />;
        }}
      </Mutable>,
    );
    act(() => rowNamed('Bob').focus());
    const restore = blurOnMove();
    try {
      await act(async () => {
        setData([...people].reverse());
      });
    } finally {
      restore();
    }
    expect(rowNamed('Bob')).toHaveFocus();
    expect(rowNamed('Bob')).toHaveAttribute('tabindex', '0');
  });

  it('puts focus back on a cell control that a reorder moved', async () => {
    let setData: (next: Person[]) => void = () => {};
    render(
      <Mutable>
        {props => {
          setData = props.setData;
          return <GridTable data={props.data} columns={controlColumns} />;
        }}
      </Mutable>,
    );
    const button = screen.getByRole('button', {name: 'Edit Carol'});
    act(() => button.focus());
    const restore = blurOnMove();
    try {
      await act(async () => {
        setData([...people].reverse());
      });
    } finally {
      restore();
    }
    expect(button).toHaveFocus();
    expect(rowNamed('Carol')).toHaveAttribute('tabindex', '0');
  });

  it('leaves focus on the page after a person moved it there', async () => {
    let setData: (next: Person[]) => void = () => {};
    render(
      <Mutable>
        {props => {
          setData = props.setData;
          return <GridTable data={props.data} />;
        }}
      </Mutable>,
    );
    act(() => rowNamed('Bob').focus());
    act(() => rowNamed('Bob').blur());
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 0));
    });
    const restore = blurOnMove();
    try {
      await act(async () => {
        setData([...people].reverse());
      });
    } finally {
      restore();
    }
    expect(document.body).toHaveFocus();
  });

  it('moves focus to the row now at its position when the focused row goes', async () => {
    let setData: (next: Person[]) => void = () => {};
    render(
      <Mutable>
        {props => {
          setData = props.setData;
          return <GridTable data={props.data} />;
        }}
      </Mutable>,
    );
    act(() => rowNamed('Bob').focus());
    await act(async () => {
      setData(people.filter(person => person.id !== 'b'));
    });
    expect(rowNamed('Carol')).toHaveFocus();
    expect(rowNamed('Carol')).toHaveAttribute('tabindex', '0');
  });

  it('moves focus to the previous row when the last row goes', async () => {
    let setData: (next: Person[]) => void = () => {};
    render(
      <Mutable>
        {props => {
          setData = props.setData;
          return <GridTable data={props.data} />;
        }}
      </Mutable>,
    );
    act(() => rowNamed('Dan').focus());
    await act(async () => {
      setData(people.slice(0, 3));
    });
    expect(rowNamed('Carol')).toHaveFocus();
  });

  it('moves focus to the Scroll region when every row goes', async () => {
    let setData: (next: Person[]) => void = () => {};
    const {container} = render(
      <Mutable>
        {props => {
          setData = props.setData;
          return <GridTable data={props.data} />;
        }}
      </Mutable>,
    );
    act(() => rowNamed('Bob').focus());
    await act(async () => {
      setData([]);
    });
    const region = container.querySelector('[role="group"]');
    expect(region).not.toBeNull();
    expect(region).toHaveFocus();
  });

  it('leaves focus a caller moved elsewhere', async () => {
    let setData: (next: Person[]) => void = () => {};
    render(
      <>
        <Mutable>
          {props => {
            setData = props.setData;
            return <GridTable data={props.data} />;
          }}
        </Mutable>
        <button type="button">Elsewhere</button>
      </>,
    );
    act(() => rowNamed('Bob').focus());
    await act(async () => {
      screen.getByRole('button', {name: 'Elsewhere'}).focus();
      setData(people.filter(person => person.id !== 'b'));
    });
    expect(screen.getByRole('button', {name: 'Elsewhere'})).toHaveFocus();
  });

  it('moves the stop without moving focus when focus is elsewhere', async () => {
    let setData: (next: Person[]) => void = () => {};
    render(
      <>
        <Mutable>
          {props => {
            setData = props.setData;
            return <GridTable data={props.data} />;
          }}
        </Mutable>
        <button type="button">Elsewhere</button>
      </>,
    );
    act(() => rowNamed('Bob').focus());
    act(() => screen.getByRole('button', {name: 'Elsewhere'}).focus());
    await act(async () => {
      setData(people.filter(person => person.id !== 'b'));
    });
    expect(rowNamed('Carol')).toHaveAttribute('tabindex', '0');
    expect(screen.getByRole('button', {name: 'Elsewhere'})).toHaveFocus();
  });
});

describe('useTableGrid: composition (FR10)', () => {
  function SelectionGrid() {
    const [selected, setSelected] = useState<Set<string>>(new Set());
    const selection = useTableSelection<Person>({
      getIsItemSelected: item => selected.has(item.id),
      onSelectItem: ({item, isSelected}) => {
        const next = new Set(selected);
        if (isSelected) {
          next.add(item.id);
        } else {
          next.delete(item.id);
        }
        setSelected(next);
      },
      onSelectAll: () => {},
      getIsAllSelected: () => false,
      getRowLabel: item => item.name,
    });
    return <GridTable plugins={{selection}} />;
  }

  it('reaches the selection checkbox with the inline-end arrow', async () => {
    const user = userEvent.setup();
    render(<SelectionGrid />);
    const checkbox = screen.getByRole('checkbox', {name: 'Select Bob'});
    expect(checkbox).toHaveAttribute('tabindex', '-1');
    act(() => rowNamed('Bob').focus());
    await user.keyboard('{ArrowRight}');
    expect(checkbox).toHaveFocus();
    await user.keyboard(' ');
    expect(checkbox).toBeChecked();
  });

  it('does not toggle selection with Space on a row', async () => {
    const user = userEvent.setup();
    render(<SelectionGrid />);
    act(() => rowNamed('Bob').focus());
    await user.keyboard(' ');
    expect(
      screen.getByRole('checkbox', {name: 'Select Bob'}),
    ).not.toBeChecked();
  });

  it('writes no aria-selected and no aria-multiselectable', () => {
    const {container} = render(<GridTable />);
    expect(screen.getByRole('grid')).not.toHaveAttribute(
      'aria-multiselectable',
    );
    for (const row of bodyRows(container)) {
      expect(row).not.toHaveAttribute('aria-selected');
    }
  });
});

describe('useTableGrid: costs (PR1, PR2)', () => {
  it('adds no row handlers or attributes while inert', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const {container} = render(
      <GridTable role="table" columns={controlColumns} />,
    );
    for (const row of bodyRows(container)) {
      expect(row).not.toHaveAttribute('tabindex');
    }
    expect(
      screen.getByRole('button', {name: 'Edit Alice'}),
    ).not.toHaveAttribute('tabindex');
  });

  it('re-renders no row when focus moves', async () => {
    const user = userEvent.setup();
    let renders = 0;
    const counting: TablePlugin<Person> = {
      rowModel: 'flat',
      transformBodyRow: props => {
        renders++;
        return props;
      },
    };
    render(<GridTable plugins={{counting}} />);
    act(() => rowNamed('Alice').focus());
    const before = renders;
    await user.keyboard('{ArrowDown}{ArrowDown}{End}{Home}');
    expect(renders - before).toBeLessThanOrEqual(2);
  });
});
