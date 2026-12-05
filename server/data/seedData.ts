import bcrypt from 'bcryptjs';
import {
  PaymentMethod,
  TransactionRecord,
  TransactionStatus,
  UserRecord,
} from '../models/schemas.ts';

const CUSTOMERS = [
  { ref: 'CUST-1042', name: 'Aarav Mehta', category: 'SaaS Subscription' },
  { ref: 'CUST-1088', name: 'Elena Rostova', category: 'Cloud Infrastructure' },
  { ref: 'CUST-1129', name: 'Marcus Vance', category: 'Enterprise Licensing' },
  { ref: 'CUST-1174', name: 'Priya Nair', category: 'E-Commerce Checkout' },
  { ref: 'CUST-1203', name: 'Daniel Okafor', category: 'Digital Goods' },
  { ref: 'CUST-1251', name: 'Sofia Lindqvist', category: 'API Billing' },
  { ref: 'CUST-1298', name: 'Kenji Takahashi', category: 'Marketplace Payout' },
  { ref: 'CUST-1340', name: 'Hannah Brooks', category: 'B2B Invoice' },
  { ref: 'CUST-1389', name: 'Liam Gallagher', category: 'Logistics Settlement' },
  { ref: 'CUST-1412', name: 'Fatima Al-Mansoor', category: 'Telecom Top-up' },
  { ref: 'CUST-1455', name: 'Noah Schneider', category: 'Analytics Platform' },
  { ref: 'CUST-1490', name: 'Chloe Bernard', category: 'Retail POS' },
  { ref: 'CUST-1533', name: 'Rohan Kulkarni', category: 'FinTech Remittance' },
  { ref: 'CUST-1577', name: 'Isabella Morales', category: 'Education Portal' },
  { ref: 'CUST-1610', name: 'Ethan Wright', category: 'Security Suite' },
];

const PAYMENT_METHODS: PaymentMethod[] = [
  'Credit Card',
  'Debit Card',
  'UPI',
  'Bank Transfer',
  'Digital Wallet',
];

const FAILURE_REASONS = [
  { reason: 'Insufficient Funds', code: 'ERR_51_INSUFF' },
  { reason: 'Card Expired', code: 'ERR_54_EXPIRED' },
  { reason: 'Gateway Timeout', code: 'ERR_91_TIMEOUT' },
  { reason: 'Fraud Suspected', code: 'ERR_59_RISK' },
  { reason: 'Invalid CVV', code: 'ERR_82_CVV' },
  { reason: 'Daily Limit Exceeded', code: 'ERR_61_LIMIT' },
];

export async function createSeedUsers(): Promise<UserRecord[]> {
  const adminPassword = process.env.DEMO_ADMIN_PASSWORD || 'Admin@FlowPilot26';
  const managerPassword = process.env.DEMO_MANAGER_PASSWORD || 'Manager@FlowPilot26';
  const analystPassword = process.env.DEMO_ANALYST_PASSWORD || 'Analyst@FlowPilot26';

  const [adminHash, managerHash, analystHash] = await Promise.all([
    bcrypt.hash(adminPassword, 10),
    bcrypt.hash(managerPassword, 10),
    bcrypt.hash(analystPassword, 10),
  ]);

  const now = new Date().toISOString();

  return [
    {
      id: 'usr-admin-01',
      name: 'Nikhil Rao',
      email: 'admin@flowpilot.local',
      passwordHash: adminHash,
      role: 'admin',
      department: 'Platform Security & Governance',
      createdAt: now,
    },
    {
      id: 'usr-manager-01',
      name: 'Maya Krishnan',
      email: 'manager@flowpilot.local',
      passwordHash: managerHash,
      role: 'manager',
      department: 'Revenue Operations',
      createdAt: now,
    },
    {
      id: 'usr-analyst-01',
      name: 'Arjun Menon',
      email: 'analyst@flowpilot.local',
      passwordHash: analystHash,
      role: 'analyst',
      department: 'Payment Risk Analytics',
      createdAt: now,
    },
  ];
}

export function createSeedTransactions(): TransactionRecord[] {
  const records: TransactionRecord[] = [];
  const now = new Date();
  let seq = 5001;

  // Deterministic pseudo-random helper so seed data is rich and consistent
  const seeded = (n: number) => {
    const x = Math.sin(n * 9301 + 49297) * 233280;
    return x - Math.floor(x);
  };

  // Day 0 (Today): 16 transactions with a clear distribution so the hackathon demo
  // ("Find today's failed transactions and identify the most common failure reason")
  // shows crisp, verifiable results (7 failed today, 4 of which are "Insufficient Funds").
  const todayBlueprint: Array<{
    status: TransactionStatus;
    failureIdx?: number;
    amount: number;
    methodIdx: number;
    hoursAgo: number;
  }> = [
    { status: 'failed', failureIdx: 0, amount: 1480.0, methodIdx: 0, hoursAgo: 0.4 },
    { status: 'failed', failureIdx: 0, amount: 625.5, methodIdx: 1, hoursAgo: 0.9 },
    { status: 'successful', amount: 2450.0, methodIdx: 3, hoursAgo: 1.2 },
    { status: 'failed', failureIdx: 2, amount: 910.25, methodIdx: 2, hoursAgo: 1.8 },
    { status: 'successful', amount: 389.99, methodIdx: 0, hoursAgo: 2.1 },
    { status: 'failed', failureIdx: 0, amount: 2150.0, methodIdx: 0, hoursAgo: 2.7 },
    { status: 'pending', amount: 1290.0, methodIdx: 3, hoursAgo: 3.0 },
    { status: 'failed', failureIdx: 1, amount: 440.0, methodIdx: 1, hoursAgo: 3.4 },
    { status: 'successful', amount: 5320.0, methodIdx: 3, hoursAgo: 3.9 },
    { status: 'failed', failureIdx: 0, amount: 780.75, methodIdx: 4, hoursAgo: 4.5 },
    { status: 'successful', amount: 199.0, methodIdx: 2, hoursAgo: 5.1 },
    { status: 'failed', failureIdx: 3, amount: 4120.0, methodIdx: 0, hoursAgo: 5.6 },
    { status: 'successful', amount: 875.5, methodIdx: 4, hoursAgo: 6.0 },
    { status: 'pending', amount: 640.0, methodIdx: 2, hoursAgo: 6.4 },
    { status: 'successful', amount: 1620.0, methodIdx: 0, hoursAgo: 7.2 },
    { status: 'successful', amount: 940.0, methodIdx: 1, hoursAgo: 7.8 },
  ];

  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 9, 0, 0, 0);
  // Keep every "today" timestamp strictly on today's local calendar date
  const safeTodayBase = Math.min(now.getTime(), Math.max(todayStart.getTime(), now.getTime()));

  todayBlueprint.forEach((item, idx) => {
    const cust = CUSTOMERS[idx % CUSTOMERS.length];
    const txTime = new Date(
      Math.max(
        new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 15, 0).getTime(),
        safeTodayBase - Math.round(item.hoursAgo * 45 * 60 * 1000)
      )
    );
    const failureObj =
      item.status === 'failed' && item.failureIdx !== undefined
        ? FAILURE_REASONS[item.failureIdx]
        : null;

    records.push({
      id: `tx-id-${seq}`,
      transactionId: `TXN-2026-${seq}`,
      customerReference: cust.ref,
      customerName: cust.name,
      merchantCategory: cust.category,
      amount: item.amount,
      currency: 'USD',
      transactionDate: txTime.toISOString(),
      status: item.status,
      paymentMethod: PAYMENT_METHODS[item.methodIdx],
      failureReason: failureObj ? failureObj.reason : null,
      gatewayCode: failureObj
        ? failureObj.code
        : item.status === 'pending'
          ? 'PEND_02_SETTLE'
          : 'OK_00_APPROVED',
    });
    seq += 1;
  });

  // Days 1 through 12 ago: 48 more realistic transactions (total 64 transactions)
  for (let dayOffset = 1; dayOffset <= 12; dayOffset++) {
    for (let slot = 0; slot < 4; slot++) {
      const seedIdx = dayOffset * 10 + slot;
      const rStatus = seeded(seedIdx);
      const status: TransactionStatus =
        rStatus < 0.56 ? 'successful' : rStatus < 0.88 ? 'failed' : 'pending';

      const cust = CUSTOMERS[(dayOffset * 3 + slot) % CUSTOMERS.length];
      const method = PAYMENT_METHODS[(dayOffset + slot * 2) % PAYMENT_METHODS.length];
      const amount = Number((120 + seeded(seedIdx + 7) * 4800).toFixed(2));

      const txDate = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() - dayOffset,
        9 + slot * 3,
        15 + ((dayOffset * 7 + slot * 11) % 40),
        0
      );

      let failureReason: string | null = null;
      let gatewayCode = 'OK_00_APPROVED';

      if (status === 'failed') {
        // Weight failure reasons realistically
        const rf = seeded(seedIdx + 19);
        const failIdx =
          rf < 0.34 ? 0 : rf < 0.54 ? 2 : rf < 0.72 ? 1 : rf < 0.84 ? 3 : rf < 0.93 ? 4 : 5;
        failureReason = FAILURE_REASONS[failIdx].reason;
        gatewayCode = FAILURE_REASONS[failIdx].code;
      } else if (status === 'pending') {
        gatewayCode = 'PEND_02_SETTLE';
      }

      records.push({
        id: `tx-id-${seq}`,
        transactionId: `TXN-2026-${seq}`,
        customerReference: cust.ref,
        customerName: cust.name,
        merchantCategory: cust.category,
        amount,
        currency: 'USD',
        transactionDate: txDate.toISOString(),
        status,
        paymentMethod: method,
        failureReason,
        gatewayCode,
      });
      seq += 1;
    }
  }

  return records.sort(
    (a, b) => new Date(b.transactionDate).getTime() - new Date(a.transactionDate).getTime()
  );
}
