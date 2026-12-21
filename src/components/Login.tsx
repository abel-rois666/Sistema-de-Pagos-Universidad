import React, { useState, useEffect } from 'react';
import { Lock, User, LogIn, Loader2, AlertCircle, Eye, EyeOff } from 'lucide-react';
import { supabase, getAppConfig } from '../lib/supabase';
import { isAuthRetryableFetchError } from '@supabase/supabase-js';
import { NOMBRE_APLICACION } from '../app/identidad';
import escudoInstitucional from '../titulacion/documentos/assets/escudo-cuom.jpg';
import type { AppConfig, Usuario } from '../types';
import './login.css';

interface LoginProps {
  onLogin: (user: Usuario) => void;
  connectionError?: string;
}

export default function Login({ onLogin, connectionError }: LoginProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [mostrarContrasena, setMostrarContrasena] = useState(false);
  const [identidad, setIdentidad] = useState<Pick<AppConfig, 'title' | 'logoUrl'> | null>(null);
  const titulo = identidad?.title || NOMBRE_APLICACION;

  useEffect(() => {
    getAppConfig().then(setIdentidad).catch(error => console.warn('No se pudo cargar la identidad:', error));
  }, []);

  useEffect(() => {
    if (connectionError) setError(connectionError);
  }, [connectionError]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password.trim()) {
      setError('Por favor, ingresa usuario y contraseña.');
      return;
    }

    setLoading(true);
    setError('');

    try {
      let loginEmail = username.trim().toLowerCase();

      // Si no parece un correo, intentamos buscar el correo real asociado a ese usuario en Supabase Auth
      if (!loginEmail.includes('@')) {
        const { data: lookupEmail } = await supabase.rpc('get_auth_email_by_username', { p_username: loginEmail });
        
        if (lookupEmail) {
          loginEmail = lookupEmail;
        } else {
          // Fallback al correo técnico si no se encontró en Auth (o si falla el RPC)
          loginEmail = `${loginEmail}@cuom.sistema`;
        }
      }

      // Supabase verifica la contraseña en el servidor — nunca llega al cliente.
      // authData.user.id contiene el UUID del usuario autenticado — lo usamos directamente.
      const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
        email: loginEmail,
        password,
      });

      if (authError || !authData.user) {
        setError(isAuthRetryableFetchError(authError)
          ? 'No se pudo conectar con el servidor de autenticación. Revisa tu conexión e inténtalo de nuevo.'
          : 'Usuario o contraseña incorrectos.');
        return;
      }



      // Obtener el perfil vinculado usando el UUID del usuario autenticado.
      // Usamos authData.user.id directamente (evita una segunda llamada a getUser() que puede fallar).
      const { data: perfil, error: perfilError } = await supabase
        .from('usuarios')
        .select('id, username, rol, preferencia_tema, ultimo_ciclo_id, docente_id, activo')
        .eq('auth_id', authData.user.id)
        .maybeSingle();



      if (perfilError) {
        console.error('Error al consultar el perfil:', perfilError);
        setError('No se pudo cargar tu perfil. Revisa la conexión e inténtalo de nuevo.');
        return;
      }

      if (!perfil) {
        setError('Usuario autenticado pero sin perfil en el sistema. Contacta al administrador.');
        await supabase.auth.signOut();
        return;
      }

      if (perfil.activo !== true) {
        setError('Tu cuenta está inactiva. Consulta a Administración.');
        await supabase.auth.signOut({ scope: 'local' });
        return;
      }
      onLogin(perfil as Usuario);
    } catch (err) {
      console.error(err);
      setError('Ocurrió un error al conectar con el servidor.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="acceso">
      <div className="acceso-marco">
        <header className="acceso-identidad">
          <div className="acceso-marca">
            <div className="acceso-escudo animate-float">
              <img
                src={identidad?.logoUrl || escudoInstitucional}
                alt=""
                onError={event => {
                  const imagen = event.currentTarget;
                  if (imagen.getAttribute('src') !== escudoInstitucional) imagen.src = escudoInstitucional;
                }}
              />
            </div>
          </div>
          <h1>
            {titulo === 'CUOM Gestión' ? (
              <>
                <span className="acceso-titulo-siglas">CUOM</span>{' '}
                <span className="acceso-titulo-gestion">Gestión</span>
              </>
            ) : titulo}
          </h1>
          <p>Sistema Integral de Gestión Institucional</p>
        </header>

        <section className="acceso-panel" aria-labelledby="acceso-titulo">
          <h2 id="acceso-titulo">Iniciar sesión</h2>
          <form onSubmit={handleLogin} aria-busy={loading}>
            <div className="acceso-campo">
              <label htmlFor="username">Usuario o correo</label>
              <div className="acceso-control">
                <User size={18} className="acceso-icono-campo" aria-hidden="true" />
                <input
                  id="username"
                  name="username"
                  type="text"
                  required
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={username}
                  onChange={event => setUsername(event.target.value)}
                  className="ui-campo"
                />
              </div>
            </div>

            <div className="acceso-campo">
              <label htmlFor="password">Contraseña</label>
              <div className="acceso-control acceso-control-contrasena">
                <Lock size={18} className="acceso-icono-campo" aria-hidden="true" />
                <input
                  id="password"
                  name="password"
                  type={mostrarContrasena ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={event => setPassword(event.target.value)}
                  className="ui-campo"
                />
                <button
                  type="button"
                  className="acceso-mostrar"
                  aria-controls="password"
                  aria-label={mostrarContrasena ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  title={mostrarContrasena ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  onClick={() => setMostrarContrasena(visible => !visible)}
                >
                  {mostrarContrasena ? <EyeOff size={19} aria-hidden="true" /> : <Eye size={19} aria-hidden="true" />}
                </button>
              </div>
            </div>

            {error && (
              <p className="acceso-error" role="alert">
                <AlertCircle size={18} aria-hidden="true" />
                <span>{error}</span>
              </p>
            )}

            <button type="submit" disabled={loading} className="ui-boton ui-boton-primario acceso-enviar">
              {loading ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : <LogIn size={18} aria-hidden="true" />}
              {loading ? 'Verificando…' : 'Iniciar sesión'}
            </button>
          </form>
        </section>
      </div>
    </main>
  );
}
