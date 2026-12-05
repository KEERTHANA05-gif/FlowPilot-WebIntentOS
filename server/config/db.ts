import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import { env } from './env.ts';
import {
  AuditLogModel,
  AuditLogRecord,
  GeneratedReportRecord,
  ReportModel,
  TransactionModel,
  TransactionRecord,
  UserModel,
  UserRecord,
  UserRole,
  WorkflowExecutionModel,
  WorkflowExecutionRecord,
} from '../models/schemas.ts';
import { createSeedTransactions, createSeedUsers } from '../data/seedData.ts';

interface LocalJsonDbState {
  users: UserRecord[];
  transactions: TransactionRecord[];
  workflows: WorkflowExecutionRecord[];
  auditLogs: AuditLogRecord[];
  reports: GeneratedReportRecord[];
}

export type DatabaseMode = 'mongodb' | 'local_json';

const DATA_DIR = path.resolve(process.cwd(), '.data');
const JSON_DB_PATH = path.resolve(DATA_DIR, 'flowpilot-db.json');

class FlowPilotDatabase {
  private mode: DatabaseMode = 'local_json';
  private initialized = false;
  private lastConnectionError: string | null = null;
  private state: LocalJsonDbState = {
    users: [],
    transactions: [],
    workflows: [],
    auditLogs: [],
    reports: [],
  };

  async init(): Promise<void> {
    if (this.initialized) return;

    // Attempt real MongoDB Community Edition connection first
    try {
      await mongoose.connect(env.mongodbUri, {
        serverSelectionTimeoutMS: 2500,
        connectTimeoutMS: 2500,
      });
      this.mode = 'mongodb';
      this.lastConnectionError = null;
      await this.seedIfEmptyMongo();
      this.initialized = true;
      return;
    } catch (err) {
      this.mode = 'local_json';
      this.lastConnectionError =
        err instanceof Error ? err.message : 'MongoDB connection unavailable';
    }

    // Fallback to file-backed persistent JSON database so preview & offline runs persist across restarts
    this.loadLocalJson();
    await this.seedIfEmptyLocal();
    this.initialized = true;
  }

  private loadLocalJson(): void {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      if (fs.existsSync(JSON_DB_PATH)) {
        const raw = fs.readFileSync(JSON_DB_PATH, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<LocalJsonDbState>;
        this.state = {
          users: Array.isArray(parsed.users) ? parsed.users : [],
          transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
          workflows: Array.isArray(parsed.workflows) ? parsed.workflows : [],
          auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
          reports: Array.isArray(parsed.reports) ? parsed.reports : [],
        };
      }
    } catch {
      this.state = {
        users: [],
        transactions: [],
        workflows: [],
        auditLogs: [],
        reports: [],
      };
    }
  }

  private persistLocalJson(): void {
    if (this.mode !== 'local_json') return;
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(JSON_DB_PATH, JSON.stringify(this.state, null, 2), 'utf-8');
  }

  private async seedIfEmptyMongo(): Promise<void> {
    const [userCount, txCount] = await Promise.all([
      UserModel.countDocuments(),
      TransactionModel.countDocuments(),
    ]);
    if (userCount === 0) {
      const users = await createSeedUsers();
      await UserModel.insertMany(users);
    }
    if (txCount === 0) {
      const txs = createSeedTransactions();
      await TransactionModel.insertMany(txs);
    }
  }

  private async seedIfEmptyLocal(): Promise<void> {
    let changed = false;
    if (this.state.users.length === 0) {
      this.state.users = await createSeedUsers();
      changed = true;
    }
    if (this.state.transactions.length === 0) {
      this.state.transactions = createSeedTransactions();
      changed = true;
    }
    if (changed) {
      this.persistLocalJson();
    }
  }

  async reseedAll(): Promise<{ users: number; transactions: number }> {
    await this.init();
    const users = await createSeedUsers();
    const transactions = createSeedTransactions();

    if (this.mode === 'mongodb') {
      await Promise.all([UserModel.deleteMany({}), TransactionModel.deleteMany({})]);
      await Promise.all([UserModel.insertMany(users), TransactionModel.insertMany(transactions)]);
    } else {
      this.state.users = users;
      this.state.transactions = transactions;
      this.persistLocalJson();
    }
    return { users: users.length, transactions: transactions.length };
  }

  getStatus() {
    return {
      mode: this.mode,
      mongodbConnected: this.mode === 'mongodb' && mongoose.connection.readyState === 1,
      mongodbUri: env.mongodbUri.replace(/\/\/[^@]+@/, '//***:***@'),
      persistenceLabel:
        this.mode === 'mongodb'
          ? 'MongoDB Community Edition'
          : 'Local Persistent Store (MongoDB offline)',
      lastError: this.lastConnectionError,
    };
  }

  // ---- USERS ----
  async findUserByEmail(email: string): Promise<UserRecord | null> {
    const normalized = email.trim().toLowerCase();
    if (this.mode === 'mongodb') {
      const doc = await UserModel.findOne({ email: normalized }).lean<UserRecord>();
      return doc ?? null;
    }
    return this.state.users.find((u) => u.email.toLowerCase() === normalized) ?? null;
  }

  async findUserById(id: string): Promise<UserRecord | null> {
    if (this.mode === 'mongodb') {
      const doc = await UserModel.findOne({ id }).lean<UserRecord>();
      return doc ?? null;
    }
    return this.state.users.find((u) => u.id === id) ?? null;
  }

  async listUsers(): Promise<UserRecord[]> {
    if (this.mode === 'mongodb') {
      return UserModel.find({}).sort({ createdAt: 1 }).lean<UserRecord[]>();
    }
    return [...this.state.users];
  }

  async createUser(user: UserRecord): Promise<UserRecord> {
    if (this.mode === 'mongodb') {
      await UserModel.create(user);
      return user;
    }
    this.state.users.push(user);
    this.persistLocalJson();
    return user;
  }

  async updateUserRole(userId: string, role: UserRole): Promise<UserRecord | null> {
    if (this.mode === 'mongodb') {
      const updated = await UserModel.findOneAndUpdate(
        { id: userId },
        { $set: { role } },
        { new: true }
      ).lean<UserRecord>();
      return updated ?? null;
    }
    const user = this.state.users.find((u) => u.id === userId);
    if (!user) return null;
    user.role = role;
    this.persistLocalJson();
    return { ...user };
  }

  // ---- TRANSACTIONS ----
  async getAllTransactions(): Promise<TransactionRecord[]> {
    if (this.mode === 'mongodb') {
      return TransactionModel.find({}).sort({ transactionDate: -1 }).lean<TransactionRecord[]>();
    }
    return [...this.state.transactions].sort(
      (a, b) => new Date(b.transactionDate).getTime() - new Date(a.transactionDate).getTime()
    );
  }

  // ---- WORKFLOWS ----
  async saveWorkflow(record: WorkflowExecutionRecord): Promise<WorkflowExecutionRecord> {
    if (this.mode === 'mongodb') {
      await WorkflowExecutionModel.create(record);
      return record;
    }
    this.state.workflows.unshift(record);
    this.persistLocalJson();
    return record;
  }

  async listWorkflows(filter?: { userId?: string }): Promise<WorkflowExecutionRecord[]> {
    if (this.mode === 'mongodb') {
      const query = filter?.userId ? { userId: filter.userId } : {};
      return WorkflowExecutionModel.find(query)
        .sort({ createdAt: -1 })
        .limit(200)
        .lean<WorkflowExecutionRecord[]>();
    }
    let rows = [...this.state.workflows];
    if (filter?.userId) {
      rows = rows.filter((w) => w.userId === filter.userId);
    }
    return rows.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  async getWorkflowById(id: string): Promise<WorkflowExecutionRecord | null> {
    if (this.mode === 'mongodb') {
      const doc = await WorkflowExecutionModel.findOne({ id }).lean<WorkflowExecutionRecord>();
      return doc ?? null;
    }
    return this.state.workflows.find((w) => w.id === id) ?? null;
  }

  // ---- AUDIT LOGS (Append-only) ----
  async saveAuditLog(record: AuditLogRecord): Promise<AuditLogRecord> {
    if (this.mode === 'mongodb') {
      await AuditLogModel.create(record);
      return record;
    }
    this.state.auditLogs.unshift(record);
    this.persistLocalJson();
    return record;
  }

  async listAuditLogs(filter?: {
    userId?: string;
    status?: string;
    date?: string;
    role?: string;
  }): Promise<AuditLogRecord[]> {
    let rows: AuditLogRecord[];
    if (this.mode === 'mongodb') {
      const query: Record<string, string> = {};
      if (filter?.userId) query.userId = filter.userId;
      if (filter?.status && filter.status !== 'all') query.status = filter.status;
      if (filter?.role && filter.role !== 'all') query.userRole = filter.role;
      rows = await AuditLogModel.find(query)
        .sort({ timestamp: -1 })
        .limit(300)
        .lean<AuditLogRecord[]>();
    } else {
      rows = [...this.state.auditLogs];
      if (filter?.userId) rows = rows.filter((a) => a.userId === filter.userId);
      if (filter?.status && filter.status !== 'all') {
        rows = rows.filter((a) => a.status === filter.status);
      }
      if (filter?.role && filter.role !== 'all') {
        rows = rows.filter((a) => a.userRole === filter.role);
      }
      rows.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    }

    if (filter?.date && filter.date !== 'all') {
      rows = rows.filter((a) => a.timestamp.slice(0, 10) === filter.date);
    }

    return rows;
  }

  // ---- REPORTS ----
  async saveReport(report: GeneratedReportRecord): Promise<GeneratedReportRecord> {
    if (this.mode === 'mongodb') {
      await ReportModel.create(report);
      return report;
    }
    this.state.reports.unshift(report);
    this.persistLocalJson();
    return report;
  }

  async getReportById(id: string): Promise<GeneratedReportRecord | null> {
    if (this.mode === 'mongodb') {
      const doc = await ReportModel.findOne({ id }).lean<GeneratedReportRecord>();
      return doc ?? null;
    }
    return this.state.reports.find((r) => r.id === id) ?? null;
  }
}

export const db = new FlowPilotDatabase();
