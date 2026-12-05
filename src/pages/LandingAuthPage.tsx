import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Lock,
  Shield,
  Workflow,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { UserRole } from '../types/index.ts';

const PIPELINE_PREVIEW = [
  { step: '01', name: 'Natural-Language Goal', desc: 'Interpret user objective into validated JSON schema' },
  { step: '02', name: 'Minimal Workflow Builder', desc: 'Resolve action dependencies & enforce strict allowlist' },
  { step: '03', name: 'Server-Side RBAC Check', desc: 'Validate authenticated role before touching live data' },
  { step: '04', name: 'Execute, Verify & Audit', desc: 'Query transactions, verify DB parity, write immutable log' },
];

export function LandingAuthPage() {
  const { login, register, demoLogin } = useAuth();
  const navigate = useNavigate();

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [department, setDepartment] = useState('Payments Operations');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === 'login') {
        await login(email, password);
      } else {
        await register({ name, email, password, department });
      }
      navigate('/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleDemo = async (role: UserRole) => {
    setError(null);
    setLoading(true);
    try {
      await demoLogin(role);
      navigate('/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in to demo account.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#070D19] text-slate-100 flex flex-col">
      {/* 3-Zone Top Bar */}
      <header className="w-full border-b border-slate-800/80 bg-[#070D19]/90 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto h-16 px-6 flex items-center justify-between gap-8">
          <div className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0">
            <span className="w-7 h-7 rounded-lg bg-gradient-to-br from-blue-500 to-violet-600 flex items-center justify-center">
              <Activity className="w-4 h-4 text-white" aria-hidden="true" />
            </span>
            <span>FlowPilot</span>
          </div>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-400">
            <a href="#architecture" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Architecture
            </a>
            <a href="#roles" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Access Control
            </a>
            <a href="#auth-panel" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Demo Access
            </a>
          </nav>

          <button
            type="button"
            onClick={() => handleDemo('analyst')}
            disabled={loading}
            className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            Launch Analyst Demo
          </button>
        </div>
      </header>

      {/* Main Split Hero + Authentication Panel */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-6 py-12 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
        {/* Left: Product Overview & Pipeline Value */}
        <section className="lg:col-span-7 space-y-10">
          <div className="space-y-5">
            <p className="text-xs font-medium text-blue-400 tracking-wide">
              WebIntentOS · Intent-Based Transaction Operations · SNH&apos;26 Track 03
            </p>
            <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-white leading-[1.12] max-w-2xl">
              Express your goal. Generate a workflow. Execute it securely.
            </h1>
            <p className="text-base text-slate-300 leading-relaxed max-w-xl">
              FlowPilot replaces manual dashboard navigation with an intent-native execution
              engine. State what you need in plain English—FlowPilot compiles a validated workflow,
              enforces role permissions on the server, queries live transaction data, verifies
              result parity, and records a permanent audit log.
            </p>
          </div>

          {/* Pipeline Mechanism-to-Outcome Strip */}
          <div id="architecture" className="pt-4 border-t border-slate-800/80 space-y-5">
            <h2 className="text-sm font-semibold text-slate-200">
              Deterministic Nine-Stage Execution Architecture
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {PIPELINE_PREVIEW.map((item) => (
                <div
                  key={item.step}
                  className="p-4 rounded-xl bg-[#0D1629] border border-slate-800/90 space-y-1.5"
                >
                  <p className="text-xs font-mono text-blue-400 tabular-nums">
                    Stage {item.step}
                  </p>
                  <h3 className="text-sm font-semibold text-white">{item.name}</h3>
                  <p className="text-xs text-slate-400 leading-relaxed">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Role Overview */}
          <div id="roles" className="pt-4 border-t border-slate-800/80 grid grid-cols-1 sm:grid-cols-3 gap-6">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <Workflow className="w-4 h-4 text-blue-400" />
                <span>Analyst</span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Filter transactions, group failure causes, compute summaries, and compare outcomes.
              </p>
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <CheckCircle2 className="w-4 h-4 text-violet-400" />
                <span>Manager</span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                All analyst workflows plus structured report generation, CSV exports, and team audit review.
              </p>
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <Shield className="w-4 h-4 text-emerald-400" />
                <span>Admin</span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Full platform governance, RBAC user role assignment, and unrestricted audit inspection.
              </p>
            </div>
          </div>
        </section>

        {/* Right: Authentication Card */}
        <section
          id="auth-panel"
          className="lg:col-span-5 rounded-2xl bg-[#0D1629] border border-slate-800/90 p-6 sm:p-8 space-y-6"
        >
          <div className="space-y-1.5">
            <h2 className="text-xl font-bold text-white">
              {mode === 'login' ? 'Sign in to FlowPilot' : 'Create an account'}
            </h2>
            <p className="text-xs text-slate-400">
              {mode === 'login'
                ? 'Authenticate with JWT credentials or launch a seeded hackathon demo role.'
                : 'New accounts are provisioned with Analyst permissions by default.'}
            </p>
          </div>

          {/* Segmented Login / Register Control */}
          <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#070D19] border border-slate-800">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`py-2 text-xs font-semibold rounded-md transition-colors ${
                mode === 'login'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`py-2 text-xs font-semibold rounded-md transition-colors ${
                mode === 'register'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Register
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="p-3.5 rounded-lg bg-red-950/50 border border-red-800/70 text-xs text-red-200"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <>
                <div className="space-y-1.5">
                  <label htmlFor="auth-name" className="block text-xs font-medium text-slate-300">
                    Full Name
                  </label>
                  <input
                    id="auth-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Priya Nair"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#070D19] border border-slate-700/80 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="auth-dept" className="block text-xs font-medium text-slate-300">
                    Department
                  </label>
                  <input
                    id="auth-dept"
                    type="text"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    placeholder="Payment Risk Analytics"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#070D19] border border-slate-700/80 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                  />
                </div>
              </>
            )}

            <div className="space-y-1.5">
              <label htmlFor="auth-email" className="block text-xs font-medium text-slate-300">
                Work Email
              </label>
              <input
                id="auth-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="analyst@flowpilot.local"
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#070D19] border border-slate-700/80 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="auth-password" className="block text-xs font-medium text-slate-300">
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 8 characters"
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#070D19] border border-slate-700/80 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
            >
              <Lock className="w-4 h-4" aria-hidden="true" />
              <span>
                {loading
                  ? 'Authenticating...'
                  : mode === 'login'
                    ? 'Sign In'
                    : 'Create Account'}
              </span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </form>

          {/* Local Demo Role Launchers */}
          <div className="pt-5 border-t border-slate-800/80 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-300">
                Quick Role-Based Demo Access
              </span>
              <span className="text-xs text-slate-500">Local Dev Seed</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                disabled={loading}
                onClick={() => handleDemo('analyst')}
                className="py-2.5 px-3 rounded-lg bg-[#070D19] hover:bg-slate-800/80 border border-slate-700/80 text-xs font-medium text-slate-200 transition-colors text-center"
              >
                Analyst
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => handleDemo('manager')}
                className="py-2.5 px-3 rounded-lg bg-[#070D19] hover:bg-slate-800/80 border border-slate-700/80 text-xs font-medium text-slate-200 transition-colors text-center"
              >
                Manager
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => handleDemo('admin')}
                className="py-2.5 px-3 rounded-lg bg-[#070D19] hover:bg-slate-800/80 border border-slate-700/80 text-xs font-medium text-slate-200 transition-colors text-center"
              >
                Admin
              </button>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-800/70 py-5 px-6">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <span>FlowPilot – WebIntentOS · Local Ollama (qwen2.5:3b) + MongoDB Architecture</span>
          <span>SNH&apos;26 National Hackathon · Problem Statement SNH-WD-05</span>
        </div>
      </footer>
    </div>
  );
}
