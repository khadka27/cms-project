'use client';

import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { signOut, useSession } from 'next-auth/react';
import { Plus_Jakarta_Sans, JetBrains_Mono } from 'next/font/google';
import {
  User,
  Lock,
  ShieldCheck,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Mail,
  UserCircle,
  Calendar,
  Copy,
  Check,
  RefreshCw,
  LogOut,
  ArrowLeft,
  KeyRound,
} from 'lucide-react';

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-admin-mono',
});

const inputCls =
  'w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0077B6]/25 focus:border-[#0077B6] bg-slate-50/50 focus:bg-white transition-all';

function SettingsSkeleton() {
  return (
    <div className="w-full space-y-5 animate-pulse">
      <div className="h-14 w-72 bg-white rounded-2xl border border-slate-200/80" />
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 space-y-5">
          <div className="h-72 bg-white rounded-2xl border border-slate-200/80" />
          <div className="h-96 bg-white rounded-2xl border border-slate-200/80" />
        </div>
        <div className="space-y-5">
          <div className="h-64 bg-white rounded-2xl border border-slate-200/80" />
          <div className="h-56 bg-white rounded-2xl border border-slate-200/80" />
        </div>
      </div>
    </div>
  );
}

export default function AdminSettingsPage() {
  const { update: updateSession } = useSession();

  // Profile state
  const [profile, setProfile] = useState({ name: '', email: '' });
  const [initialProfile, setInitialProfile] = useState({ name: '', email: '' });
  const [profileLoading, setProfileLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileMsg, setProfileMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Password state
  const [passwords, setPasswords] = useState({ current: '', new: '', confirm: '' });
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordMsg, setPasswordMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Account metadata
  const [accountInfo, setAccountInfo] = useState<{ role: string; createdAt: string } | null>(null);
  const [copiedEmail, setCopiedEmail] = useState(false);

  const loadAccount = useCallback(async () => {
    setLoadError(null);
    try {
      const r = await fetch('/api/auth/account', { cache: 'no-store' });
      const data = await r.json();
      if (!r.ok) {
        throw new Error(data.error || 'No se pudo cargar la información de la cuenta');
      }
      if (data.email) {
        const nextProfile = { name: data.name || '', email: data.email };
        setProfile(nextProfile);
        setInitialProfile(nextProfile);
        setAccountInfo({ role: data.role, createdAt: data.createdAt });
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Error de conexión al cargar cuenta');
    } finally {
      setProfileLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch('/api/auth/account', { cache: 'no-store' })
      .then((r) =>
        r.json().then((data) => {
          if (!r.ok) throw new Error(data.error || 'No se pudo cargar la cuenta');
          return data;
        })
      )
      .then((data) => {
        if (!active) return;
        if (data.email) {
          const nextProfile = { name: data.name || '', email: data.email };
          setProfile(nextProfile);
          setInitialProfile(nextProfile);
          setAccountInfo({ role: data.role, createdAt: data.createdAt });
        }
      })
      .catch((err) => {
        if (active) {
          setLoadError(err instanceof Error ? err.message : 'Error al cargar la cuenta');
        }
      })
      .finally(() => {
        if (active) setProfileLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const handleCopyEmail = async () => {
    if (!profile.email) return;
    try {
      await navigator.clipboard.writeText(profile.email);
      setCopiedEmail(true);
      setTimeout(() => setCopiedEmail(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileSaving(true);
    setProfileMsg(null);
    try {
      const res = await fetch('/api/auth/account', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: profile.name, email: profile.email }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo actualizar el perfil');
      setInitialProfile({ name: profile.name, email: profile.email });
      setProfileMsg({ type: 'success', text: 'Perfil actualizado correctamente.' });
      await updateSession({ name: profile.name });
      setTimeout(() => setProfileMsg(null), 4000);
    } catch (err) {
      setProfileMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Error al guardar el perfil',
      });
    } finally {
      setProfileSaving(false);
    }
  };

  const handlePasswordSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordMsg(null);

    if (passwords.new !== passwords.confirm) {
      setPasswordMsg({ type: 'error', text: 'Las nuevas contraseñas no coinciden.' });
      return;
    }
    if (passwords.new.length < 8) {
      setPasswordMsg({ type: 'error', text: 'La contraseña debe tener al menos 8 caracteres.' });
      return;
    }

    setPasswordSaving(true);
    try {
      const res = await fetch('/api/auth/account', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword: passwords.current, newPassword: passwords.new }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo actualizar la contraseña');
      setPasswordMsg({ type: 'success', text: 'Contraseña actualizada correctamente.' });
      setPasswords({ current: '', new: '', confirm: '' });
      setTimeout(() => setPasswordMsg(null), 4000);
    } catch (err) {
      setPasswordMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Error al cambiar la contraseña',
      });
    } finally {
      setPasswordSaving(false);
    }
  };

  // Password requirements & strength
  const checks = {
    minLength: passwords.new.length >= 8,
    longLength: passwords.new.length >= 12,
    mixedCase: /[A-Z]/.test(passwords.new) && /[a-z]/.test(passwords.new),
    number: /[0-9]/.test(passwords.new),
    symbol: /[^A-Za-z0-9]/.test(passwords.new),
  };

  const strength = (() => {
    if (!passwords.new) return null;
    const score =
      Number(checks.minLength) +
      Number(checks.longLength) +
      Number(checks.mixedCase) +
      Number(checks.number) +
      Number(checks.symbol);

    if (score <= 1) return { label: 'Débil', color: 'bg-rose-500', text: 'text-rose-600', pct: 20 };
    if (score <= 2) return { label: 'Básica', color: 'bg-amber-500', text: 'text-amber-600', pct: 45 };
    if (score <= 3) return { label: 'Buena', color: 'bg-[#0077B6]', text: 'text-[#0077B6]', pct: 70 };
    if (score === 4) return { label: 'Fuerte', color: 'bg-emerald-500', text: 'text-emerald-600', pct: 88 };
    return { label: 'Muy Fuerte', color: 'bg-emerald-600', text: 'text-emerald-700', pct: 100 };
  })();

  const isProfileDirty =
    profile.name.trim() !== initialProfile.name.trim() ||
    profile.email.trim().toLowerCase() !== initialProfile.email.trim().toLowerCase();

  if (profileLoading) return <SettingsSkeleton />;

  if (loadError) {
    return (
      <div className={`${jakarta.className} w-full`}>
        <div className="bg-white rounded-2xl border border-rose-200 p-8 flex flex-col items-center text-center gap-3 shadow-xs">
          <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center">
            <AlertCircle className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">Error al cargar configuración de cuenta</h2>
            <p className="text-sm text-slate-500 mt-1">{loadError}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              setProfileLoading(true);
              void loadAccount();
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Reintentar
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={`${jakarta.className} ${jetbrainsMono.variable} w-full space-y-5 text-slate-900`}>
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#0077B6]/10 border border-[#0077B6]/20 flex items-center justify-center shrink-0">
            <User className="w-5 h-5 text-[#0077B6]" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
              Configuración de Cuenta
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              Administre su perfil, correo de acceso y credenciales de seguridad
            </p>
          </div>
        </div>

        <Link
          href="/admin"
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors self-start sm:self-auto"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Volver al Panel
        </Link>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        {/* Left — Profile & Password Forms */}
        <div className="lg:col-span-2 space-y-5">
          {/* Profile Card */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                  <UserCircle className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-900">Información del Perfil</h2>
                  <p className="text-xs text-slate-500">Actualice su nombre público y correo de administrador</p>
                </div>
              </div>
              {isProfileDirty && (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                  Cambios sin guardar
                </span>
              )}
            </div>

            <form onSubmit={handleProfileSave} className="p-6 space-y-4">
              {profileMsg && (
                <div
                  className={`flex items-center gap-2.5 px-4 py-3 rounded-xl text-xs font-medium border ${
                    profileMsg.type === 'success'
                      ? 'bg-[#0077B6]/10 border-[#0077B6]/20 text-[#0077B6]'
                      : 'bg-rose-50 border-rose-200 text-rose-700'
                  }`}
                >
                  {profileMsg.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                  ) : (
                    <AlertCircle className="w-4 h-4 shrink-0" />
                  )}
                  <span>{profileMsg.text}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Nombre Completo
                  </label>
                  <div className="relative">
                    <UserCircle className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      type="text"
                      value={profile.name}
                      onChange={(e) => setProfile((p) => ({ ...p, name: e.target.value }))}
                      className={`${inputCls} pl-10`}
                      placeholder="Su nombre completo"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Correo Electrónico <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      required
                      type="email"
                      value={profile.email}
                      onChange={(e) => setProfile((p) => ({ ...p, email: e.target.value }))}
                      className={`${inputCls} pl-10`}
                      placeholder="admin@nutritionalreviews.org"
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-100 flex-wrap">
                <p className="text-xs text-slate-400">
                  Si cambia su correo electrónico, deberá iniciar sesión nuevamente.
                </p>
                <button
                  type="submit"
                  disabled={profileSaving || !isProfileDirty}
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-slate-900 hover:bg-[#0077B6] disabled:opacity-45 disabled:hover:bg-slate-900 text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                >
                  {profileSaving ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" /> Guardando…
                    </>
                  ) : (
                    'Guardar Perfil'
                  )}
                </button>
              </div>
            </form>
          </div>

          {/* Password Card */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                <KeyRound className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900">Seguridad y Contraseña</h2>
                <p className="text-xs text-slate-500">
                  Use una contraseña única de al menos 12 caracteres con letras, números y símbolos
                </p>
              </div>
            </div>

            <form onSubmit={handlePasswordSave} className="p-6 space-y-4">
              {passwordMsg && (
                <div
                  className={`flex items-center gap-2.5 px-4 py-3 rounded-xl text-xs font-medium border ${
                    passwordMsg.type === 'success'
                      ? 'bg-[#0077B6]/10 border-[#0077B6]/20 text-[#0077B6]'
                      : 'bg-rose-50 border-rose-200 text-rose-700'
                  }`}
                >
                  {passwordMsg.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                  ) : (
                    <AlertCircle className="w-4 h-4 shrink-0" />
                  )}
                  <span>{passwordMsg.text}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Contraseña Actual <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    required
                    type={showCurrent ? 'text' : 'password'}
                    value={passwords.current}
                    onChange={(e) => setPasswords((p) => ({ ...p, current: e.target.value }))}
                    className={`${inputCls} pl-10 pr-11`}
                    placeholder="Ingrese su contraseña actual"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCurrent((v) => !v)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition-colors cursor-pointer"
                    aria-label="Mostrar u ocultar contraseña actual"
                  >
                    {showCurrent ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Nueva Contraseña <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      required
                      type={showNew ? 'text' : 'password'}
                      value={passwords.new}
                      onChange={(e) => setPasswords((p) => ({ ...p, new: e.target.value }))}
                      className={`${inputCls} pl-10 pr-11`}
                      placeholder="Mín. 8 caracteres"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNew((v) => !v)}
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition-colors cursor-pointer"
                      aria-label="Mostrar u ocultar nueva contraseña"
                    >
                      {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Confirmar Nueva Contraseña <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      required
                      type={showConfirm ? 'text' : 'password'}
                      value={passwords.confirm}
                      onChange={(e) => setPasswords((p) => ({ ...p, confirm: e.target.value }))}
                      className={`${inputCls} pl-10 pr-11 ${
                        passwords.confirm && passwords.new !== passwords.confirm
                          ? 'border-rose-300 focus:ring-rose-200 focus:border-rose-500'
                          : passwords.confirm && passwords.new === passwords.confirm
                            ? 'border-[#0077B6]/40'
                            : ''
                      }`}
                      placeholder="Repita la nueva contraseña"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirm((v) => !v)}
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition-colors cursor-pointer"
                      aria-label="Mostrar u ocultar confirmación"
                    >
                      {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>

              {/* Strength bar & live checklist */}
              {strength && (
                <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-500">Seguridad de la contraseña</span>
                    <span className={`font-bold ${strength.text}`}>{strength.label}</span>
                  </div>
                  <div className="h-1.5 bg-slate-200 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${strength.color}`}
                      style={{ width: `${strength.pct}%` }}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 pt-1 text-[11px]">
                    {[
                      ['Mínimo 8 caracteres', checks.minLength],
                      ['Mayúscula y minúscula', checks.mixedCase],
                      ['Al menos un número', checks.number],
                      ['Un símbolo especial', checks.symbol],
                    ].map(([label, ok]) => (
                      <div key={String(label)} className="flex items-center gap-1.5">
                        <CheckCircle2
                          className={`w-3.5 h-3.5 shrink-0 ${ok ? 'text-emerald-600' : 'text-slate-300'}`}
                        />
                        <span className={ok ? 'text-slate-700 font-medium' : 'text-slate-400'}>
                          {label}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end pt-2 border-t border-slate-100">
                <button
                  type="submit"
                  disabled={passwordSaving || !passwords.current || !passwords.new || !passwords.confirm}
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-slate-900 hover:bg-[#0077B6] disabled:opacity-45 disabled:hover:bg-slate-900 text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                >
                  {passwordSaving ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" /> Actualizando…
                    </>
                  ) : (
                    'Actualizar Contraseña'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>

        {/* Right — Account Summary & Session Actions */}
        <div className="space-y-5">
          {/* Account Info */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
            <div className="p-5 flex flex-col items-center text-center border-b border-slate-100">
              <div className="w-16 h-16 rounded-2xl bg-slate-900 text-white flex items-center justify-center shadow-sm mb-3">
                <span className="text-2xl font-bold">
                  {(profile.name || profile.email || 'A').charAt(0).toUpperCase()}
                </span>
              </div>
              <p className="font-bold text-slate-900 text-base">{profile.name || 'Administrador'}</p>
              <div className="flex items-center gap-1.5 mt-1 max-w-full">
                <span
                  className="text-xs text-slate-500 break-all"
                  style={{ fontFamily: 'var(--font-admin-mono), monospace' }}
                >
                  {profile.email}
                </span>
                <button
                  type="button"
                  onClick={handleCopyEmail}
                  title="Copiar correo"
                  className="p-1 rounded-md text-slate-400 hover:text-[#0077B6] hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
                >
                  {copiedEmail ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>

            <div className="p-5 space-y-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-slate-400" /> Rol de Acceso
                </span>
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#0077B6] bg-[#0077B6]/10 border border-[#0077B6]/20 px-2.5 py-0.5 rounded-full">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#0077B6]" />
                  {accountInfo?.role || 'ADMIN'}
                </span>
              </div>

              {accountInfo?.createdAt && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-slate-400" /> Miembro desde
                  </span>
                  <span
                    className="font-medium text-slate-700"
                    style={{ fontFamily: 'var(--font-admin-mono), monospace' }}
                  >
                    {new Date(accountInfo.createdAt).toLocaleDateString('es-ES', {
                      month: 'short',
                      year: 'numeric',
                    })}
                  </span>
                </div>
              )}

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <span className="text-slate-500">Estado de Sesión</span>
                <span className="font-semibold text-emerald-600">Verificada</span>
              </div>
            </div>
          </div>

          {/* Security Best Practices & Sign Out */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 space-y-4">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#0077B6]" />
              <h3 className="text-sm font-bold text-slate-900">Recomendaciones de Seguridad</h3>
            </div>

            <ul className="space-y-2.5 text-xs text-slate-600">
              {[
                'Utilice al menos 12 caracteres combinando mayúsculas, números y símbolos.',
                'No reutilice esta contraseña en servicios externos.',
                'Renueve sus credenciales cada 3 a 6 meses.',
              ].map((tip, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#0077B6] shrink-0 mt-0.5" />
                  <span>{tip}</span>
                </li>
              ))}
            </ul>

            <div className="pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => void signOut({ callbackUrl: '/admin/login' })}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-rose-200 bg-rose-50/70 hover:bg-rose-100 text-rose-700 text-xs font-semibold transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Cerrar Sesión Actual
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
