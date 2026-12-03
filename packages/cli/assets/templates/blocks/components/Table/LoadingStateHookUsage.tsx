// Copyright (c) Meta Platforms, Inc. and affiliates.

'use client';

import {useEffect, useState} from 'react';
import {Button, VStack} from '@astryxdesign/core';
import {Table, useTableLoadingState} from '@astryxdesign/core/Table';

interface Order extends Record<string, unknown> {
  id: string;
  customer: string;
  total: string;
}

const orders: Order[] = [
  {id: '1001', customer: 'Avery Chen', total: '$120.00'},
  {id: '1002', customer: 'Jordan Patel', total: '$84.50'},
  {id: '1003', customer: 'Sam Rivera', total: '$42.25'},
];
const columns = [
  {key: 'id', header: 'Order'},
  {key: 'customer', header: 'Customer'},
  {key: 'total', header: 'Total', align: 'end' as const},
];

function fetchOrders(): Promise<Order[]> {
  return new Promise(resolve => setTimeout(() => resolve(orders), 1500));
}

export default function LoadingStateHookUsage() {
  const [data, setData] = useState<Order[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const loading = useTableLoadingState<Order>({
    isLoading,
    placeholderRowCount: 3,
  });

  const [request, setRequest] = useState(0);

  useEffect(() => {
    let isCurrent = true;
    fetchOrders().then(rows => {
      if (isCurrent) {
        setData(rows);
        setIsLoading(false);
      }
    });
    return () => {
      isCurrent = false;
    };
  }, [request]);

  const reload = () => {
    setIsLoading(true);
    setRequest(previous => previous + 1);
  };

  return (
    <VStack gap={2}>
      <Button label="Reload" onClick={reload} />
      <Table<Order>
        aria-label="Orders"
        data={data}
        columns={columns}
        idKey="id"
        plugins={{loading}}
      />
    </VStack>
  );
}
