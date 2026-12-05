import {
  AuditLogRecord,
  RolePolicy,
  SafeUser,
  StructuredIntent,
  SystemHealth,
  TransactionAnalytics,
  TransactionRecord,
  TransactionSummary,
  UserRole,
  WorkflowExecutionRecord,
  WorkflowPlanResponse,
  WorkflowStepDef,
} from '../types/index.ts';

let activeToken: string | null = null;

export function setApiAuthToken(token: string | null): void {
  activeToken = token;
}

export class ApiError extends Error {
  status: number;
  payload?: unknown;

  constructor(message: string, status: number, payload?: unknown) {
    super(message);
    this.status = status;
    this.payload = payload;
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };

  if (activeToken) {
    headers.Authorization = `Bearer ${activeToken}`;
  }

  let res: Response;
  try {
    res = await fetch(path, { ...options, headers });
  } catch {
    throw new ApiError(
      'Unable to reach the FlowPilot backend server. Verify the Express server is running and try again.',
      0
    );
  }

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : await res.text();

  if (!res.ok) {
    const message =
      typeof data === 'object' && data !== null && 'error' in data
        ? String((data as { error: unknown }).error)
        : typeof data === 'object' && data !== null && 'errorMessage' in data
          ? String((data as { errorMessage: unknown }).errorMessage)
          : `Request failed with HTTP ${res.status}`;
    throw new ApiError(message, res.status, data);
  }

  return data as T;
}

export const api = {
  getHealth(): Promise<SystemHealth> {
    return request<SystemHealth>('/api/health');
  },

  login(email: string, password: string): Promise<{ token: string; user: SafeUser }> {
    return request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
  },

  register(payload: {
    name: string;
    email: string;
    password: string;
    department?: string;
  }): Promise<{ token: string; user: SafeUser }> {
    return request('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  demoLogin(role: UserRole): Promise<{ token: string; user: SafeUser }> {
    return request('/api/auth/demo-login', {
      method: 'POST',
      body: JSON.stringify({ role }),
    });
  },

  getMe(): Promise<{ user: SafeUser }> {
    return request('/api/auth/me');
  },

  async understandIntent(payload: {
    prompt: string;
    clarificationAnswer?: string;
    engineMode?: 'ollama' | 'deterministic';
  }): Promise<WorkflowPlanResponse> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (activeToken) headers.Authorization = `Bearer ${activeToken}`;

    let res: Response;
    try {
      res = await fetch('/api/intent/understand', {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      });
    } catch {
      throw new ApiError(
        'Backend server is unreachable. Verify the Express API is running and retry.',
        0
      );
    }

    const data = await res.json();
    // 503 means Ollama is unavailable — return the structured WorkflowPlanResponse cleanly
    if (res.status === 503 && data && typeof data === 'object' && 'pipeline' in data) {
      return data as WorkflowPlanResponse;
    }
    if (!res.ok) {
      throw new ApiError(data?.error || data?.errorMessage || `HTTP ${res.status}`, res.status, data);
    }
    return data as WorkflowPlanResponse;
  },

  executeWorkflow(payload: {
    prompt: string;
    clarificationAnswer?: string;
    engineMode?: 'ollama' | 'deterministic';
    confirmedSensitive?: boolean;
    precomputedIntent?: StructuredIntent;
  }): Promise<{ workflow: WorkflowExecutionRecord }> {
    return request('/api/workflows/execute', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getWorkflowHistory(): Promise<{ workflows: WorkflowExecutionRecord[] }> {
    return request('/api/workflows/history');
  },

  getWorkflowById(id: string): Promise<{ workflow: WorkflowExecutionRecord }> {
    return request(`/api/workflows/${encodeURIComponent(id)}`);
  },

  getTransactions(params: {
    search?: string;
    status?: string;
    date?: string;
    paymentMethod?: string;
    sortBy?: string;
    sortDir?: 'asc' | 'desc';
    page?: number;
    limit?: number;
  }): Promise<{
    transactions: TransactionRecord[];
    pagination: { page: number; limit: number; total: number; totalPages: number };
  }> {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== '') qs.set(k, String(v));
    });
    return request(`/api/transactions?${qs.toString()}`);
  },

  getTransactionSummary(): Promise<TransactionSummary> {
    return request('/api/transactions/summary');
  },

  getTransactionAnalytics(params: {
    date?: string;
    paymentMethod?: string;
  }): Promise<TransactionAnalytics> {
    const qs = new URLSearchParams();
    if (params.date) qs.set('date', params.date);
    if (params.paymentMethod) qs.set('paymentMethod', params.paymentMethod);
    return request(`/api/transactions/analytics?${qs.toString()}`);
  },

  getAuditLogs(params: {
    status?: string;
    date?: string;
    role?: string;
  }): Promise<{ auditLogs: AuditLogRecord[]; scope: 'organization' | 'self' }> {
    const qs = new URLSearchParams();
    if (params.status) qs.set('status', params.status);
    if (params.date) qs.set('date', params.date);
    if (params.role) qs.set('role', params.role);
    return request(`/api/audit?${qs.toString()}`);
  },

  getPermissions(): Promise<{
    currentUser: SafeUser;
    currentPolicy: RolePolicy;
    roles: RolePolicy[];
    actions: WorkflowStepDef[];
  }> {
    return request('/api/permissions');
  },

  getUsers(): Promise<{ users: SafeUser[] }> {
    return request('/api/users');
  },

  updateUserRole(userId: string, role: UserRole): Promise<{ user: SafeUser }> {
    return request(`/api/users/${encodeURIComponent(userId)}/role`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    });
  },

  async downloadCsvFile(url: string, fallbackFilename: string): Promise<void> {
    const headers: Record<string, string> = {};
    if (activeToken) headers.Authorization = `Bearer ${activeToken}`;
    const res = await fetch(url, { headers });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new ApiError(
        errData.error || `Unable to download report (HTTP ${res.status})`,
        res.status
      );
    }
    const blob = await res.blob();
    const disposition = res.headers.get('content-disposition') || '';
    const match = disposition.match(/filename="?([^"]+)"?/i);
    const filename = match ? match[1] : fallbackFilename;

    const blobUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(blobUrl);
  },
};
