import { useDialogoPersonal } from '../hooks/useDialogoPersonal';
import Buscador from './ui/Buscador';
import React, { useState, useEffect } from 'react';
import toast from 'react-hot-toast';
import {
  ArrowLeft, Plus, Edit2, Loader2, Shield,
  Eye, EyeOff, UserX, UserCheck, KeyRound,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { Usuario } from '../types';
import LoadingSkeleton from './LoadingSkeleton';
import { useAppStore } from '../store/useAppStore';

interface UsuariosConfigProps {
  onBack: () => void;
}

type FormMode = 'create' | 'edit' | 'password';
type FilterStatus = 'active' | 'inactive' | 'all';

export default function UsuariosConfig({ onBack }: UsuariosConfigProps) {
  const { currentUser } = useAppStore();
  // ── Estado principal ───────────────────────────────────────────────────────
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState<FilterStatus>('active');

  // ── Modal ─────────────────────────────────────────────────────────────────
  const [showModal, setShowModal] = useState(false);
  const [formMode, setFormMode] = useState<FormMode>('create');
  const [editingUser, setEditingUser] = useState<Usuario | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [errorInput, setErrorInput] = useState('');

  // ── Confirmaciones ────────────────────────────────────────────────────────
  const [confirmDeactivateId, setConfirmDeactivateId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // ── Formulario ────────────────────────────────────────────────────────────
  const [formData, setFormData] = useState<{
    username: string;
    email: string;
    password: string;
    rol: Usuario['rol'];
  }>({
    username: '',
    email: '',
    password: '',
    rol: 'CAJERO',
  });

  useEffect(() => { fetchUsuarios(); }, []);

  // ── Data fetching ─────────────────────────────────────────────────────────
  const fetchUsuarios = async () => {
    try {
      setLoading(true);
      const { data, error } = await supabase
        .from('usuarios')
        .select('id, username, rol, preferencia_tema, ultimo_ciclo_id, auth_id, activo')
        .order('username');
      if (error) throw error;
      setUsuarios(data || []);
    } catch (error) {
      console.error('Error fetching usuarios:', error);
    } finally {
      setLoading(false);
    }
  };

  // ── Llamada a Edge Function ───────────────────────────────────────────────
  const invokeManageUsers = async (action: string, payload: Record<string, unknown>) => {
    // 1. Obtener la sesión activa para asegurar que enviamos el token
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;

    // 2. Extraer parámetros del cliente para no tener hardcoded la URL base
    const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
    const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
    const functionUrl = `${supabaseUrl}/functions/v1/manage-users`;

    // 3. Invocar directamente mediante Fetch para atrapar perfectamente la respuesta 401/403/500
    const response = await fetch(functionUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
        'apikey': anonKey
      },
      body: JSON.stringify({ action, ...payload })
    });

    if (!response.ok) {
      let errMessage = `Error HTTP: ${response.status}`;
      try {
        const errorData = await response.json();
        if (errorData && errorData.error) {
          errMessage = errorData.error;
        }
      } catch (e) {
        // No era JSON
      }
      throw new Error(`Edge Function falló (${response.status}): ${errMessage}`);
    }

    const data = await response.json();
    return data;
  };

  // ── Abrir modales ─────────────────────────────────────────────────────────
  const handleOpenCreate = () => {
    setFormMode('create');
    setEditingUser(null);
    setFormData({ username: '', email: '', password: '', rol: 'CAJERO' });
    setErrorInput('');
    setShowPassword(false);
    setShowModal(true);
  };

  const handleOpenEdit = (user: Usuario) => {
    setFormMode('edit');
    setEditingUser(user);
    setFormData({ username: user.username, email: '', password: '', rol: user.rol });
    setErrorInput('');
    setShowPassword(false);
    setShowModal(true);
  };

  const handleOpenPassword = (user: Usuario) => {
    setFormMode('password');
    setEditingUser(user);
    setFormData({ username: user.username, email: '', password: '', rol: user.rol });
    setErrorInput('');
    setShowPassword(false);
    setShowModal(true);
  };

  const closeModal = () => {
    setShowModal(false);
    setEditingUser(null);
    setFormData({ username: '', email: '', password: '', rol: 'CAJERO' });
    setErrorInput('');
  };
  const { dialogo, teclado } = useDialogoPersonal(showModal, () => { if (!isSaving) closeModal(); });

  // ── Guardar (Crear / Editar rol / Cambiar contraseña) ─────────────────────
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setErrorInput('');

    try {
      if (formMode === 'create') {
        if (!formData.username.trim()) { setErrorInput('El nombre de usuario es obligatorio.'); return; }
        if (!formData.password) { setErrorInput('La contraseña es obligatoria.'); return; }
        if (formData.password.length < 8) { setErrorInput('La contraseña debe tener al menos 8 caracteres.'); return; }

        await invokeManageUsers('CREATE', {
          username: formData.username.trim(),
          email: formData.email.trim() || undefined,
          password: formData.password,
          rol: formData.rol,
        });

      } else if (formMode === 'edit') {
        if (!editingUser?.auth_id) { setErrorInput('Este usuario no tiene sesión de Auth vinculada.'); return; }

        await invokeManageUsers('UPDATE', {
          authId: editingUser.auth_id,
          rol: formData.rol,
          email: formData.email.trim() || undefined,
        });

      } else if (formMode === 'password') {
        if (!editingUser?.auth_id) { setErrorInput('Este usuario no tiene sesión de Auth vinculada.'); return; }
        if (!formData.password) { setErrorInput('Ingresa la nueva contraseña.'); return; }
        if (formData.password.length < 8) { setErrorInput('La contraseña debe tener al menos 8 caracteres.'); return; }

        await invokeManageUsers('UPDATE', {
          authId: editingUser.auth_id,
          password: formData.password,
        });
      }

      await fetchUsuarios();
      closeModal();
    } catch (error: any) {
      setErrorInput(error.message || 'Ocurrió un error. Intenta de nuevo.');
    } finally {
      setIsSaving(false);
    }
  };

  // ── Desactivar usuario (soft delete) ──────────────────────────────────────
  const handleDeactivate = async (user: Usuario) => {
    if (!user.auth_id) { toast.error('Este usuario no tiene sesión de Auth vinculada.'); return; }
    try {
      await invokeManageUsers('DEACTIVATE', { authId: user.auth_id });
      setUsuarios(prev => prev.map(u => u.id === user.id ? { ...u, activo: false } : u));
      setConfirmDeactivateId(null);
    } catch (error: any) {
      toast.error(error.message || 'Error al desactivar el usuario.');
    }
  };

  // ── Reactivar usuario ─────────────────────────────────────────────────────
  const handleReactivate = async (user: Usuario) => {
    if (!user.auth_id) { toast.error('Este usuario no tiene sesión de Auth vinculada.'); return; }
    try {
      await invokeManageUsers('REACTIVATE', { authId: user.auth_id });
      setUsuarios(prev => prev.map(u => u.id === user.id ? { ...u, activo: true } : u));
    } catch (error: any) {
      toast.error(error.message || 'Error al reactivar el usuario.');
    }
  };

  // ── Eliminar usuario permanentemente ──────────────────────────────────────
  const handleDelete = async (user: Usuario) => {
    if (!user.auth_id) { toast.error('Este usuario no tiene sesión de Auth vinculada.'); return; }
    try {
      await invokeManageUsers('DELETE', { authId: user.auth_id });
      setUsuarios(prev => prev.filter(u => u.id !== user.id));
      setConfirmDeleteId(null);
    } catch (error: any) {
      toast.error(error.message || 'Error al eliminar el usuario.');
    }
  };

  // ── Filtrado ──────────────────────────────────────────────────────────────
  const filteredUsuarios = usuarios.filter(u => {
    const matchSearch = u.username.toLowerCase().includes(searchTerm.toLowerCase());
    const matchStatus =
      filterStatus === 'all' ? true :
      filterStatus === 'active' ? u.activo !== false :
      u.activo === false;
    return matchSearch && matchStatus;
  });

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-[#f2f3f5] dark:bg-gray-950 p-4 md:p-8 font-sans transition-colors duration-300">
      <div className="max-w-4xl mx-auto">

        {/* Header */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-8 gap-4">
          <div className="flex items-center gap-3">
            <button
              onClick={onBack}
              className="p-2 hover:bg-white dark:hover:bg-[#1c2228] rounded-full transition-colors text-[#45515e] dark:text-[#8e8e93] hover:text-gray-900 dark:hover:text-white hover:shadow-[var(--shadow-subtle)] shrink-0"
            >
              <ArrowLeft size={24} />
            </button>
            <div>
              <h1 className="text-2xl sm:text-3xl font-semibold text-gray-900 dark:text-white tracking-tight flex items-center gap-2">
                <Shield className="text-amber-500" size={28} />
                Usuarios
              </h1>
              <p className="ui-texto-secundario mt-1 text-sm">Administra los accesos y roles del sistema</p>
            </div>
          </div>

          <button
            onClick={handleOpenCreate}
            className="flex items-center gap-2 px-5 py-2.5 bg-[#1456f0] text-white hover:bg-[#1d4ed8] rounded-[13px] font-semibold transition-all shadow-[var(--shadow-subtle)] hover:shadow-md w-full sm:w-auto justify-center"
          >
            <Plus size={20} />
            Nuevo usuario
          </button>
        </div>

        {/* Barra de filtros */}
        <div className="flex flex-col sm:flex-row sm:items-end gap-3 mb-6">
          <Buscador className="w-full max-w-xl flex-1" etiqueta="Buscar usuario"
            placeholder="Nombre de usuario…" valor={searchTerm} onChange={setSearchTerm}/>
          <div className="flex gap-2">
            {(['active', 'inactive', 'all'] as FilterStatus[]).map(f => (
              <button
                key={f}
                onClick={() => setFilterStatus(f)}
                className={`px-3 sm:px-4 py-2 rounded-[13px] text-sm font-semibold transition-colors whitespace-nowrap flex-1 sm:flex-none ${
                  filterStatus === f
                    ? 'bg-[#1456f0] text-white shadow-[var(--shadow-subtle)]'
                    : 'bg-white dark:bg-gray-900 text-[#45515e] dark:text-[#8e8e93] border border-[#e5e7eb] dark:border-[rgba(255,255,255,0.08)] hover:bg-[#f2f3f5] dark:hover:bg-[#1c2228]'
                }`}
              >
                {f === 'active' ? 'Activos' : f === 'inactive' ? 'Inactivos' : 'Todos'}
              </button>
            ))}
          </div>
        </div>

        {/* Lista de usuarios */}
        <div className="bg-white dark:bg-gray-900 rounded-[20px] shadow-[var(--shadow-subtle)] border border-[#f2f3f5] dark:border-gray-800 overflow-hidden transition-colors">
          {loading ? (
            <LoadingSkeleton type="list" text="Cargando usuarios..." />
          ) : filteredUsuarios.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 ui-texto-secundario">
              <Shield size={48} className="mb-4 text-gray-300 dark:text-[#45515e]" />
              <p className="text-lg">No se encontraron usuarios</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[500px]">
                <thead>
                  <tr className="bg-gray-50/80 dark:bg-gray-800/60 border-b border-[#f2f3f5] dark:border-gray-800 uppercase text-xs font-bold ui-texto-secundario tracking-wider">
                    <th className="p-4 pl-5">Usuario</th>
                    <th className="p-4">Rol</th>
                    <th className="p-4">Estado</th>
                    <th className="p-4 text-right pr-5">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                  {filteredUsuarios.map(u => (
                    <tr
                      key={u.id}
                      className={`hover:bg-gray-50/70 dark:hover:bg-gray-800/50 transition-colors ${u.activo === false ? 'opacity-60' : ''}`}
                    >
                      {/* Username */}
                      <td className="p-4 pl-5 font-semibold text-[#222222] dark:text-gray-100">
                        {u.username}
                        {currentUser && u.id === currentUser.id && (
                          <span className="ml-3 inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-[#bfdbfe] dark:bg-indigo-900/50 text-[#1456f0] dark:text-indigo-300">
                            Tú
                          </span>
                        )}
                      </td>

                      {/* Rol */}
                      <td className="p-4">
                        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${
                          u.rol === 'ADMINISTRADOR'
                            ? 'bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                            : u.rol.startsWith('COORDINADOR')
                            ? 'bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                            : 'bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800'
                        }`}>
                          {u.rol}
                        </span>
                      </td>

                      {/* Estado */}
                      <td className="p-4">
                        <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium border ${
                          u.activo === false
                            ? 'bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800'
                            : 'bg-green-50 dark:bg-green-900/30 text-green-700 dark:text-green-300 border-green-200 dark:border-green-800'
                        }`}>
                          {u.activo === false
                            ? <><UserX size={11} />Inactivo</>
                            : <><UserCheck size={11} />Activo</>
                          }
                        </span>
                      </td>

                      {/* Acciones */}
                      <td className="p-4 pr-5">
                        {confirmDeactivateId === u.id ? (
                          /* Confirmación inline Desactivar */
                          <div className="flex items-center gap-2 justify-end flex-wrap">
                            <span className="text-xs text-red-700 dark:text-red-400 font-medium whitespace-nowrap">¿Desactivar?</span>
                            <button onClick={() => handleDeactivate(u)} className="px-3 py-1 bg-red-600 text-white rounded-[8px] text-xs font-bold hover:bg-red-700 transition-colors">Sí</button>
                            <button onClick={() => setConfirmDeactivateId(null)} className="px-3 py-1 bg-gray-100 dark:bg-gray-700 text-[#45515e] dark:text-gray-300 rounded-[8px] text-xs font-bold hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors">No</button>
                          </div>
                        ) : confirmDeleteId === u.id ? (
                          /* Confirmación inline Eliminar */
                          <div className="flex items-center gap-2 justify-end flex-wrap">
                            <span className="text-xs text-red-700 dark:text-red-400 font-medium whitespace-nowrap">¿Borrar para siempre?</span>
                            <button onClick={() => handleDelete(u)} className="px-3 py-1 bg-red-600 text-white rounded-[8px] text-xs font-bold hover:bg-red-700 transition-colors">Sí</button>
                            <button onClick={() => setConfirmDeleteId(null)} className="px-3 py-1 bg-gray-100 dark:bg-gray-700 text-[#45515e] dark:text-gray-300 rounded-[8px] text-xs font-bold hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors">No</button>
                          </div>
                        ) : u.activo === false ? (
                          /* Usuario inactivo: solo botón reactivar y eliminar */
                          <div className="flex justify-end gap-1">
                            <button
                              onClick={() => handleReactivate(u)}
                              className="flex items-center gap-1.5 px-3 py-1.5 text-green-600 dark:text-green-400 bg-green-50 dark:bg-green-900/30 hover:bg-green-100 dark:hover:bg-green-900/50 border border-green-200 dark:border-green-800 rounded-[8px] text-xs font-semibold transition-colors"
                              title="Reactivar usuario"
                            >
                              <UserCheck size={14} />
                              Reactivar
                            </button>
                            <button
                              onClick={() => setConfirmDeleteId(u.id)}
                              className="p-2 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-[8px] transition-colors"
                              title="Eliminar usuario definitivamente"
                            >
                              <svg xmlns="http://www.w3.org/2000/svg" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18"></path><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"></path><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"></path><line x1="10" y1="11" x2="10" y2="17"></line><line x1="14" y1="11" x2="14" y2="17"></line></svg>
                            </button>
                          </div>
                        ) : (
                          /* Usuario activo: editar, contraseña, desactivar, eliminar */
                          <div className="flex justify-end gap-1">
                            <button
                              onClick={() => handleOpenEdit(u)}
                              className="p-2 text-blue-600 dark:text-blue-400 hover:bg-[rgba(0,0,0,0.03)] dark:hover:bg-blue-900/30 rounded-[8px] transition-colors"
                              title="Editar rol"
                            >
                              <Edit2 size={17} />
                            </button>
                            <button
                              onClick={() => handleOpenPassword(u)}
                              className="p-2 text-[#1456f0] dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 rounded-[8px] transition-colors"
                              title="Cambiar contraseña"
                            >
                              <KeyRound size={17} />
                            </button>
                            <button
                              onClick={() => currentUser && u.id !== currentUser.id && setConfirmDeactivateId(u.id)}
                              disabled={currentUser && u.id === currentUser.id}
                              className="p-2 text-orange-600 dark:text-orange-400 hover:bg-orange-50 dark:hover:bg-orange-900/30 rounded-[8px] transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                              title={currentUser && u.id === currentUser.id ? 'No puedes desactivar tu propia cuenta' : 'Desactivar usuario'}
                            >
                              <UserX size={17} />
                            </button>
                            <button
                              onClick={() => currentUser && u.id !== currentUser.id && setConfirmDeleteId(u.id)}
                              disabled={currentUser && u.id === currentUser.id}
                              className="p-2 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-[8px] transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                              title={currentUser && u.id === currentUser.id ? 'No puedes eliminar tu propia cuenta' : 'Eliminar usuario permanentemente'}
                            >
                              <svg xmlns="http://www.w3.org/2000/svg" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18"></path><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"></path><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"></path><line x1="10" y1="11" x2="10" y2="17"></line><line x1="14" y1="11" x2="14" y2="17"></line></svg>
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* ── Modal CRUD ───────────────────────────────────────────────────────── */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-gray-900/60 backdrop-blur-sm">
          <div ref={dialogo} onKeyDown={teclado} role="dialog" aria-modal="true" aria-labelledby="usuario-dialogo-titulo" className="bg-[var(--ui-superficie)] text-[var(--ui-texto)] rounded-2xl shadow-[var(--shadow-brand)] w-full max-w-md overflow-hidden flex flex-col max-h-[calc(100dvh-2rem)] border border-[#e5e7eb] dark:border-[rgba(255,255,255,0.08)] transition-colors">

            {/* Header modal */}
            <div className="p-6 border-b border-[#f2f3f5] dark:border-gray-800 bg-gray-50/50 dark:bg-gray-800/50">
              <h3 id="usuario-dialogo-titulo" className="ui-seccion flex items-center gap-2">
                <Shield className="text-[#1456f0] dark:text-indigo-400" />
                {formMode === 'create' ? 'Nuevo usuario'
                  : formMode === 'edit' ? 'Editar rol'
                  : 'Cambiar contraseña'}
              </h3>
              {formMode !== 'create' && (
                <p className="text-sm ui-texto-secundario mt-1 font-mono">{editingUser?.username}</p>
              )}
            </div>

            <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-5">

              {/* Error */}
              {errorInput && (
                <div className="p-3 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 rounded-[13px] text-sm border border-red-100 dark:border-red-900/60 font-medium">
                  {errorInput}
                </div>
              )}

              {/* Username y Email — solo en creación o edición */}
              {formMode === 'create' && (
                <div>
                  <label htmlFor="usuario-nombre" className="mb-1 block text-sm font-semibold">Nombre de usuario</label>
                  <input
                    id="usuario-nombre" type="text"
                    required
                    placeholder="ej. carlos_recepcion"
                    value={formData.username}
                    onChange={(e) => setFormData({ ...formData, username: e.target.value.toLowerCase().replace(/\s/g, '_') })}
                    className="ui-campo w-full"
                  />
                  <p className="text-xs ui-texto-secundario mt-1">
                    Solo minúsculas y guiones bajos.
                  </p>
                </div>
              )}

              {(formMode === 'create' || formMode === 'edit') && (
                <div>
                  <label htmlFor="usuario-correo" className="mb-1 block text-sm font-semibold">Correo electrónico (opcional)</label>
                  <input
                    id="usuario-correo" type="email"
                    placeholder="correo@ejemplo.com"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    className="ui-campo w-full"
                  />
                  <p className="text-xs ui-texto-secundario mt-1">
                    Si se deja vacío, se generará uno automático interno: <span className="font-mono">{formData.username || 'usuario'}@cuom.sistema</span>
                  </p>
                </div>
              )}

              {/* Rol — en creación y edición de rol */}
              {(formMode === 'create' || formMode === 'edit') && (
                <div>
                  <label htmlFor="usuario-rol" className="mb-1 block text-sm font-semibold">Rol</label>
                  <select id="usuario-rol"
                    value={formData.rol}
                    onChange={(e) => setFormData({ ...formData, rol: e.target.value as any })}
                    className="ui-campo w-full"
                  >
                    <option value="CAJERO">Cajero — Recibos y Cobros (Lectura académica)</option>
                    <option value="COORDINADOR CONTROL ESCOLAR">Coordinador — Control Escolar (Alumnos, Grupos)</option>
                    <option value="COORDINADOR FINANCIERO">Coordinador — Financiero (Recibos y Planes de Pago)</option>
                    <option value="COORDINADOR RECURSOS HUMANOS">Coordinador — Recursos Humanos (Docentes)</option>
                    <option value="COORDINADOR ACADEMICO">Coordinador — Académico (Planes, Materias)</option>
                    <option value="STAFF COMUNICACION">Staff Comunicación — Diseños de cumpleaños</option>
                    <option value="DOCENTE">Docente — Acceso solo a Calificaciones</option>
                    <option value="ADMINISTRADOR">Administrador — Acceso Total</option>
                  </select>
                </div>
              )}

              {/* Contraseña — en creación y cambio de contraseña */}
              {(formMode === 'create' || formMode === 'password') && (
                <div>
                  <label htmlFor="usuario-clave" className="mb-1 block text-sm font-semibold">{formMode === 'create' ? 'Contraseña' : 'Nueva contraseña'}</label>
                  <div className="relative">
                    <input
                      id="usuario-clave" type={showPassword ? 'text' : 'password'}
                      required
                      placeholder="Mínimo 8 caracteres"
                      value={formData.password}
                      onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                      className="ui-campo w-full pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(v => !v)} aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                      className="ui-boton ui-boton-discreto absolute right-1 top-1/2 -translate-y-1/2 !min-h-8 !p-1.5"
                    >
                      {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                  <p className="text-xs ui-texto-secundario mt-1">Mínimo 8 caracteres.</p>
                </div>
              )}

              {/* Botones */}
              <div className="flex flex-wrap gap-3 justify-end pt-2">
                <button
                  type="button"
                  onClick={closeModal}
                  disabled={isSaving}
                  className="ui-boton ui-boton-secundario"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="ui-boton ui-boton-primario"
                >
                  {isSaving && <Loader2 size={16} className="animate-spin" />}
                  {isSaving ? 'Guardando...' : 'Guardar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
