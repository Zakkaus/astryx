// Copyright (c) Meta Platforms, Inc. and affiliates.

import {useState} from 'react';
import type {Meta, StoryObj} from '@storybook/react';
import {Button} from '@astryxdesign/core/Button';
import {
  Table,
  pixel,
  useTableGrid,
  useTableSelection,
  useTableSelectionState,
  useTableStickyColumns,
} from '@astryxdesign/core/Table';
import type {TableColumn} from '@astryxdesign/core/Table';
import {TextInput} from '@astryxdesign/core/TextInput';

interface Person extends Record<string, unknown> {
  id: string;
  name: string;
  team: string;
  location: string;
}

const people: Person[] = [
  {id: '1', name: 'Alice Johnson', team: 'Design Systems', location: 'Lisbon'},
  {id: '2', name: 'Bob Smith', team: 'Platform', location: 'Toronto'},
  {id: '3', name: 'Charlie Brown', team: 'Growth', location: 'Remote'},
  {id: '4', name: 'Diana Prince', team: 'Platform', location: 'Nairobi'},
  {id: '5', name: 'Eve Davis', team: 'Research', location: 'Seoul'},
];

const firstName = (person: Person) => person.name.split(' ')[0];

const actionColumns: TableColumn<Person>[] = [
  {key: 'name', header: 'Name'},
  {key: 'team', header: 'Team'},
  {key: 'location', header: 'Location'},
  {
    key: 'actions',
    header: 'Actions',
    renderCell: person => (
      <>
        <Button label={`Edit ${firstName(person)}`} size="sm" />{' '}
        <Button
          label={`Remove ${firstName(person)}`}
          size="sm"
          variant="ghost"
        />
      </>
    ),
  },
];

const meta: Meta = {
  title: 'Core/TableGrid',
  tags: ['autodocs'],
};

export default meta;
type Story = StoryObj;

/**
 * `useTableGrid` makes the body rows one Tab stop. Up and Down move between
 * rows, Home and End jump to the first and last rows, the Right arrow moves
 * into a row's buttons, and Left or Escape moves back to the row.
 */
export const Default: Story = {
  render: () => {
    const grid = useTableGrid<Person>();
    return (
      <Table
        aria-label="Team members"
        data={people}
        columns={actionColumns}
        idKey="id"
        hasHover
        plugins={{grid}}
      />
    );
  },
};

/**
 * The selection checkbox is a cell control: reach it with the Right arrow and
 * toggle it with Space. Space on the row itself does not select it.
 */
export const WithSelection: Story = {
  render: () => {
    const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
    const {selectionConfig} = useTableSelectionState<Person>({
      data: people,
      idKey: 'id',
      selectedKeys,
      setSelectedKeys,
    });
    const selection = useTableSelection<Person>({
      ...selectionConfig,
      getRowLabel: firstName,
    });
    const grid = useTableGrid<Person>();
    return (
      <Table
        aria-label="Team members"
        data={people}
        columns={actionColumns}
        idKey="id"
        plugins={{grid, selection}}
      />
    );
  },
};

/**
 * A text field keeps its own arrow keys. Tab and Shift+Tab move between the
 * controls of its row, and Escape returns to the row.
 */
export const EditableCells: Story = {
  render: () => {
    const [notes, setNotes] = useState<Record<string, string>>({});
    const grid = useTableGrid<Person>();
    const columns: TableColumn<Person>[] = [
      {key: 'name', header: 'Name'},
      {
        key: 'note',
        header: 'Note',
        width: pixel(260),
        renderCell: person => (
          <TextInput
            label={`Note for ${firstName(person)}`}
            isLabelHidden
            size="sm"
            value={notes[person.id] ?? ''}
            onChange={value =>
              setNotes(previous => ({...previous, [person.id]: value}))
            }
          />
        ),
      },
      {
        key: 'save',
        header: 'Save',
        renderCell: person => (
          <Button label={`Save ${firstName(person)}`} size="sm" />
        ),
      },
    ];
    return (
      <Table
        aria-label="Notes"
        data={people}
        columns={columns}
        idKey="id"
        plugins={{grid}}
      />
    );
  },
};

const manyPeople: Person[] = Array.from({length: 60}, (_, index) => ({
  id: String(index + 1),
  name: `Person ${index + 1}`,
  team: ['Design Systems', 'Platform', 'Growth', 'Research'][index % 4],
  location: ['Lisbon', 'Toronto', 'Remote', 'Nairobi', 'Seoul'][index % 5],
}));

/**
 * PageUp and PageDown move by the rows on screen, here the rows the page
 * leaves visible.
 */
export const LongTable: Story = {
  render: () => {
    const grid = useTableGrid<Person>();
    return (
      <Table
        aria-label="Directory"
        data={manyPeople}
        columns={[
          {key: 'name', header: 'Name'},
          {key: 'team', header: 'Team'},
          {key: 'location', header: 'Location'},
        ]}
        idKey="id"
        plugins={{grid}}
      />
    );
  },
};

/**
 * The focus ring sits inside the row, so it stays visible over a pinned
 * column.
 */
export const PinnedColumn: Story = {
  render: () => {
    const grid = useTableGrid<Person>();
    const stickyColumns = useTableStickyColumns<Person>({startKeys: ['name']});
    return (
      <div style={{width: 420, maxWidth: '100%'}}>
        <Table
          aria-label="Team members"
          data={people}
          columns={[
            {key: 'name', header: 'Name', width: pixel(160)},
            {key: 'team', header: 'Team', width: pixel(180)},
            {key: 'location', header: 'Location', width: pixel(160)},
          ]}
          idKey="id"
          plugins={{grid, stickyColumns}}
        />
      </div>
    );
  },
};

/**
 * In right-to-left text the Left arrow moves into a row's controls and the
 * Right arrow moves back.
 */
export const RightToLeft: Story = {
  render: () => {
    const grid = useTableGrid<Person>();
    return (
      <div dir="rtl">
        <Table
          aria-label="Team members"
          data={people}
          columns={actionColumns}
          idKey="id"
          plugins={{grid}}
        />
      </div>
    );
  },
};

/**
 * Focus stays on its row, or on the control in it, when the rows reorder:
 * "Move to end" moves a row while its button keeps focus, and "Reverse order"
 * reorders every row.
 */
export const Reorder: Story = {
  render: () => {
    const [rows, setRows] = useState(people);
    const grid = useTableGrid<Person>();
    const columns: TableColumn<Person>[] = [
      {key: 'name', header: 'Name'},
      {key: 'team', header: 'Team'},
      {
        key: 'move',
        header: 'Order',
        renderCell: person => (
          <Button
            label={`Move ${firstName(person)} to end`}
            size="sm"
            onClick={() =>
              setRows(current => [
                ...current.filter(row => row.id !== person.id),
                person,
              ])
            }
          />
        ),
      },
    ];
    return (
      <div>
        <Button
          label="Reverse order"
          onClick={() => setRows(current => [...current].reverse())}
        />
        <Table
          aria-label="Reorderable team"
          data={rows}
          columns={columns}
          idKey="id"
          plugins={{grid}}
        />
      </div>
    );
  },
};
