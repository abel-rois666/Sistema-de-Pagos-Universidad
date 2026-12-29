# Comunidad Universitaria — Cumpleaños y felicitaciones

> **Estado actual:** migración base `20261222140000_comunidad_cumpleanios.sql` aplicada en producción. Las migraciones incrementales `20261227190000_cumpleanios_telegram_alcance_docentes.sql` y `20261228123000_cumpleanios_drive_y_telegram_foto.sql`, las tres Edge Functions 100 % autocontenidas y las pruebas unitarias están **preparadas localmente (NO ejecutadas ni desplegadas)**.

## 1. Diagnóstico inicial confirmado

1. **Claves reales de `personal_personas.datos`:** `nombre_completo`, `nombres`, `apellido_paterno`, `apellido_materno`, `rfc`, `curp`, `email`, `telefono`, `direccion`, `fecha_nacimiento`, `sexo`, `estado_civil` (verificadas en `supabase/migrations/20261108120000_personal_y_docentes.sql`). Como `docentes` no tiene columna `fecha_nacimiento` ni `telefono`, la función `_cumpleanios_poblacion_alcance` lee primero `personal_personas.datos`, respalda desde `empleados` (si existe vínculo por `persona_id`) y usa inferencia desde `CURP` únicamente cuando falta `fecha_nacimiento` (marcándolo con `fecha_fuente = 'CURP'`).
2. **Restricción `CHECK` de `usuarios.rol`:** declarada sin nombre explícito en `db_schema.sql` (PostgreSQL la nombra `usuarios_rol_check`). La migración elimina dinámicamente cualquier restricción `CHECK` asociada a la columna `rol` y la recrea como `usuarios_rol_check` añadiendo `'STAFF COMUNICACION'`.
3. **Colisiones prevenidas:**
   - `useAppStore.ts` (`fetchAllData` y `fetchCarreras`) y `App.tsx` omiten lecturas globales y de `carreras` para `'STAFF COMUNICACION'`, cargando únicamente `configService.getAppConfig()`.
   - En `public.configuracion_app`, las políticas `AS RESTRICTIVE` bloquean solo `INSERT`, `UPDATE` y `DELETE` para `'STAFF COMUNICACION'`, conservando su lectura del título y logo institucional sin errores HTTP 403.
   - En `cumpleanios_consultar_v1`, cuando el horizonte es `PROXIMOS_7` o `PROXIMOS_15` y se cruza de diciembre a enero (`fecha_celebracion < v_hoy`), se calcula `anio_objetivo = v_anio + 1` y se unen `cumpleanios_disenos` y `cumpleanios_envios` con el año correspondiente a esa próxima celebración.
   - `capacidades.ts` e `inicioUsuario.ts` restringen `'STAFF COMUNICACION'` exclusivamente a `/cumpleanios` y `/comunidad` (bloqueando `/`, `/dashboard` y cualquier otra ruta).
   - Las políticas `AS RESTRICTIVE` se aplican únicamente en tablas que ya tienen `relrowsecurity = true` y al menos una política `PERMISSIVE`, evitando bloquear accidentalmente otros roles.
   - En `menuAplicacion.ts`, `Comunidad Universitaria` se ubicó entre `Recursos Humanos` y `Configuración` para conservar intactos los 4 accesos principales móviles de `ADMINISTRADOR`.

## 2. Matriz de permisos (servidor y cliente)

| Rol | Alumnos | Docentes (incl. doble función) | Administrativos puros | Diseños Drive / Check anual | Envíos WhatsApp / Teléfonos | Alertas y config. Telegram |
| --- | :---: | :---: | :---: | :---: | :---: | :---: |
| `ADMINISTRADOR` | Sí | Sí | Sí | Ver y editar | Sí | Sí (gestión completa) |
| `COORDINADOR RECURSOS HUMANOS` | No | No | Sí | Ver | Sí (su alcance) | No |
| `COORDINADOR CONTROL ESCOLAR` | Sí | No | No | Ver | Sí (su alcance) | No |
| `COORDINADOR ACADEMICO` | No | Sí | No | Ver | Sí (su alcance) | No |
| `STAFF COMUNICACION` | Sí | Sí | Sí | Ver y editar | **No (siempre `NULL`)** | No |

## 3. Guía de instalación paso a paso

### Paso 1. Preflight (solo lectura)
Ejecuta en Supabase SQL Editor:
`supabase/checks/preflight_comunidad_cumpleanios.sql`

Verifica que todos los prerequisitos marquen `existe = true`, que las tablas/funciones nuevas tengan `ya_existe = false` y revisa la cobertura de `fecha_nacimiento` frente a `CURP`.

### Paso 2. Migración aditiva
Ejecuta en Supabase SQL Editor:
`supabase/migrations/20261222140000_comunidad_cumpleanios.sql`

### Paso 3. Verificación posterior (solo lectura)
Ejecuta:
`supabase/checks/verificar_comunidad_cumpleanios.sql`

Confirma:
- `usuarios_rol_check` incluye `'STAFF COMUNICACION'`.
- Las 8 tablas `cumpleanios_*` tienen `rls_activa = true`, `anon_sin_acceso = true` y `auth_sin_acceso_directo = true`.
- Todas las RPCs `cumpleanios_*` tienen `security_definer = true`, `search_path = pg_catalog, public` y `anon_puede_ejecutar = false`.
- Existen políticas `bloqueo_staff_comunicacion*` `AS RESTRICTIVE`.

### Paso 4. Almacenamiento de diseños (0 MB en Supabase Storage)
Desde la actualización `20261228123000_cumpleanios_drive_y_telegram_foto.sql`, **el bucket privado `cumpleanios-disenos` de Supabase Storage ya no es necesario para nuevos diseños**. Todas las imágenes (PNG/JPEG/WebP, máx. 6 MB) se guardan exclusivamente en Google Drive (`Comunidad Universitaria - Cumpleaños / {ANIO} / {MES}`) y la vista previa web se sirve autenticada vía `cumpleanios-drive` como `data:` URL base64. El bucket solo se mantiene como respaldo de lectura si existen registros legados con `storage_path`.

### Paso 5. Secretos y despliegue de Edge Functions
Configura los secretos en Supabase Edge Functions:
- `TELEGRAM_BOT_TOKEN` (token del bot de BotFather).
- `TELEGRAM_WEBHOOK_SECRET` (cadena aleatoria larga para `X-Telegram-Bot-Api-Secret-Token`).
- `CUMPLEANIOS_CRON_SECRET` (cadena aleatoria larga para `X-Cron-Secret`).
- Reutiliza `DRIVE_APP_ORIGIN`, `DRIVE_APP_ADDITIONAL_ORIGIN`, `DRIVE_OAUTH_CLIENT_ID`, `DRIVE_OAUTH_CLIENT_SECRET`, `DRIVE_TOKEN_KEY` ya configurados para `comunicados-drive`.

Despliega:
- `manage-users` (o copia `supabase/dashboard/manage-users.ts`, ya regenerado con `npm run preparar:manage-users-dashboard`).
- `cumpleanios-drive`
- `cumpleanios-telegram-notificar` (`--no-verify-jwt` si se invoca desde `pg_cron` con `X-Cron-Secret`)
- `cumpleanios-telegram-webhook` (`--no-verify-jwt` para recibir llamadas de Telegram)

### Paso 6. Registro del webhook de Telegram
```bash
curl -X POST "https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/setWebhook" \
  -H "Content-Type: application/json" \
  -d '{
    "url": "https://<PROJECT_REF>.supabase.co/functions/v1/cumpleanios-telegram-webhook",
    "secret_token": "<TELEGRAM_WEBHOOK_SECRET>"
  }'
```

### Paso 7. Programación de alertas (`pg_cron` + `pg_net`)
Revisa y ejecuta manualmente `supabase/operaciones/programar_alertas_cumpleanios_telegram.sql` después de crear los secretos en Vault (`cuom_supabase_url` y `cuom_cumpleanios_cron_secret`). Horarios en `America/Mexico_City` (UTC-6 estándar): diario `14:00 UTC`, semanal lunes `14:05 UTC` y diseños pendientes `14:10 UTC`.

## 4. Archivos principales
- **SQL:** `supabase/checks/preflight_comunidad_cumpleanios.sql`, `supabase/migrations/20261222140000_comunidad_cumpleanios.sql`, `supabase/checks/verificar_comunidad_cumpleanios.sql`, `supabase/operaciones/programar_alertas_cumpleanios_telegram.sql`.
- **Edge Functions:** `supabase/functions/cumpleanios-drive/index.ts`, `supabase/functions/cumpleanios-telegram-notificar/index.ts`, `supabase/functions/cumpleanios-telegram-webhook/index.ts`, `supabase/functions/_shared/cuentaAdministrativa.ts`, `supabase/dashboard/manage-users.ts`.
- **Dominio y servicios:** `src/cumpleanios/{types,fechas,plantillas,whatsapp,portapapelesImagen}.ts`, `src/services/cumpleaniosService.ts`, `src/hooks/useCumpleanios.ts`.
- **Interfaz:** `src/components/cumpleanios/{CumpleaniosModule,TablaTarjetasCumpleanios,ModalDisenoCumpleanios,ModalEnvioWhatsApp,PanelPlantillasCumpleanios,PanelConfigTelegram,WidgetCumpleaniosInicio}.tsx` y `cumpleanios.css`.
- **Pruebas y ensayo:** `tests/cumpleanios.test.ts`, `tests/capacidades.test.ts`, `tests/navegacionMovil.test.ts`, `tests/iniciosAreas.test.ts`, `scripts/ensayoCumpleanios.{html,tsx}`, `scripts/comprobarEnsayoCumpleanios.mjs`.

## 5. Verificación local realizada (22/12/2026)
- `npm run preparar:manage-users-dashboard`: OK (`supabase/dashboard/manage-users.ts`, 16,895 bytes).
- Ensayo visual Playwright (`scripts/comprobarEnsayoCumpleanios.mjs` sobre `scripts/ensayoCumpleanios.html` con `createMemoryRouter` y sin red real) aprobado en `390`, `820` y `1440 px` (temas claro y oscuro), verificando cero errores de página, cero desbordamiento horizontal, ocultamiento de `Felicitar`/`Envío` para `STAFF COMUNICACION` y exclusión de alumnos/doble función para `COORDINADOR RECURSOS HUMANOS`.

## 6. Actualización incremental: alcance `'DOCENTES'` y botones en webhook (27/12/2026)

### Nota de compatibilidad de códigos de alcance
La migración base `20261222140000_comunidad_cumpleanios.sql` (ya aplicada en producción) utiliza `'CONTROL_ESCOLAR'` como código canónico para Control Escolar (no `'ESCOLAR'`). La migración aditiva conserva `'CONTROL_ESCOLAR'` para no romper destinos existentes ni el frontend vigente, y añade el nuevo alcance exclusivo `'DOCENTES'` (etiqueta legible **Solo docentes**). Los permisos web de `COORDINADOR ACADEMICO` permanecen sin cambios.

| Alcance Telegram | Perfiles incluidos | Confirmación `✅ Marcar enviado` |
| --- | --- | --- |
| `ADMIN` | Alumnos, docentes y administrativos | Si `permite_confirmar_envio = true` |
| `RH` | Solo administrativos puros | Si `permite_confirmar_envio = true` (solo `ADMINISTRATIVO`) |
| `CONTROL_ESCOLAR` | Solo alumnos | Si `permite_confirmar_envio = true` (solo `ALUMNO`) |
| `ACADEMICO` | Docentes y alumnos | Si `permite_confirmar_envio = true` (`DOCENTE` o `ALUMNO`) |
| `DOCENTES` | **Solo docentes (incl. doble función docente + administrativo)** | Si `permite_confirmar_envio = true` (solo `DOCENTE`) |
| `COMUNICACION` | Todos (sin teléfonos, correo ni envíos) | **Nunca permitido** (`CHECK` en BD) |

### Pasos de instalación (sin ejecutar por este agente)
1. **Preflight (solo lectura):** `supabase/checks/preflight_cumpleanios_telegram_docentes.sql`
2. **Migración aditiva:** `supabase/migrations/20261227190000_cumpleanios_telegram_alcance_docentes.sql` (NO modifica `20261222140000_comunidad_cumpleanios.sql`; amplía el `CHECK` exclusivo de `alcance`, actualiza `cumpleanios_gestionar_telegram_destino_v1`, `cumpleanios_service_consultar_alcance_v1` y `cumpleanios_service_confirmar_envio_telegram_v1` con validación estricta `persona_origen` ↔ `alcance`).
3. **Verificación posterior (solo lectura):** `supabase/checks/verificar_cumpleanios_telegram_docentes.sql`
4. **Desplegar `cumpleanios-telegram-webhook`** (se mantiene autocontenida, sin imports relativos locales, apta para CLI o Dashboard).

### Comportamiento actualizado del webhook (`cumpleanios-telegram-webhook/index.ts`)
- **`/start` y `/ayuda`:** muestra `/pendientes — Diseños pendientes` para `COMUNICACION` y `/pendientes — Envíos pendientes de hoy` para los demás alcances.
- **`/hoy`:** en chats con `!COMUNICACION && permite_confirmar_envio`, envía tarjetas individuales (nombre, perfil, subtítulo, estado de diseño, enlace `Ver diseño` si está activo, enlace `Abrir WhatsApp` y botón inline `✅ Marcar enviado` cuando aún no está enviado) y realiza `upsert` de `telegram_chat_id` y `telegram_message_id` en `cumpleanios_envios` para sincronización bidireccional web ↔ Telegram. En `COMUNICACION` o solo lectura mantiene listado compacto sin teléfonos ni botones.
- **`/pendientes`:** para `COMUNICACION` conserva el listado de **Diseños pendientes** sin teléfonos ni botones. Para el resto consulta `tipo: 'HOY'` filtrando `envio_estado !== 'ENVIADO'`; si no quedan pendientes responde `✅ Sin envíos pendientes para hoy.`, y si `permite_confirmar_envio` es `true` envía las tarjetas con botón `✅ Marcar enviado` (en solo lectura envía texto sin botones ni teléfonos).
- **`/semana`:** conserva el listado compacto en bloques sin botones.
- **Límite de tasa en Telegram:** `/hoy` y `/pendientes` envían máximo **15 tarjetas individuales** por comando; si existen más, agregan un mensaje final indicando cuántas faltan con enlace a `https://gestion.cuom.edu.mx/#/cumpleanios`.

## 7. Google Drive único (0 MB Storage), `sendPhoto` con caché `telegram_file_id` y `/sin_diseno` (28/12/2026)

### Motivación (plan gratuito de Supabase)
Evitar duplicar diseños en Supabase Storage (límite gratuito de `1 GB` y `5 GB/mes` de Egress) y evitar descargar/re-subir la misma imagen desde Drive en cada comando o alerta de Telegram.

### SQL incremental (preparado localmente, NO ejecutado)
1. **Preflight (solo lectura):** `supabase/checks/preflight_cumpleanios_drive_y_telegram_foto.sql`
2. **Migración aditiva:** `supabase/migrations/20261228123000_cumpleanios_drive_y_telegram_foto.sql` (no modifica migraciones previas):
   - Agrega `cumpleanios_disenos.telegram_file_id` (`TEXT NULL`).
   - Actualiza `cumpleanios_service_registrar_diseno_v1` para admitir `storage_path = null` y limpiar `telegram_file_id = null` automáticamente al subir o vincular un nuevo archivo de Drive.
   - Crea `cumpleanios_service_guardar_telegram_file_id_v1` (exclusiva `service_role`).
   - Actualiza `cumpleanios_service_consultar_alcance_v1` (conservando `'DOCENTES'` y `'CONTROL_ESCOLAR'`) exponiendo `drive_file_id`, `telegram_file_id`, `mime_type` y `nombre_archivo`.
3. **Verificación posterior (solo lectura):** `supabase/checks/verificar_cumpleanios_drive_y_telegram_foto.sql`

### Edge Functions autocontenidas (0 imports relativos locales)
Las tres funciones (`cumpleanios-drive`, `cumpleanios-telegram-notificar`, `cumpleanios-telegram-webhook`) son **100 % autocontenidas** (aptas para CLI o copiar/pegar en el Dashboard de Supabase) y reutilizan los mismos secretos de Google Drive (`DRIVE_OAUTH_CLIENT_ID`, `DRIVE_OAUTH_CLIENT_SECRET`, `DRIVE_TOKEN_KEY`):
- **`cumpleanios-drive`:** sube y vincula diseños únicamente en Google Drive (`storage_path = null`, `telegram_file_id = null`); `obtener_imagen_firmada` descarga desde Drive y devuelve `data:<mime>;base64,...` (con fallback a `storage_path` solo para registros legados).
- **`cumpleanios-telegram-webhook` y `cumpleanios-telegram-notificar`:**
  - Al enviar tarjetas intentan primero `sendPhoto` usando `telegram_file_id` (0 bytes de Drive y 0 MB de Storage).
  - Si no existe `telegram_file_id` o caducó, descargan una vez desde Drive, envían `sendPhoto` y cachean el nuevo `file_id` en BD; si no hay diseño o falla Drive, hacen fallback limpio a `sendMessage` de texto.
  - Al confirmar un botón `✅ Marcar enviado` (o al sincronizar desde la web), se usa `editMessageCaption` en mensajes con foto y `editMessageText` en mensajes de texto.
  - **Comandos en el webhook:**
    - `/hoy`: envía tarjetas con foto (tope 15 + enlace a `https://gestion.cuom.edu.mx/#/cumpleanios`) para todos los grupos; en `COMUNICACION` y chats con `permite_confirmar_envio = false` omite teléfonos, `wa.me`, tip de imagen y botones.
    - `/pendientes`: en `COMUNICACION` conserva diseños pendientes; en los demás alcances filtra los envíos pendientes de hoy y envía tarjetas con foto (botones solo si `permite_confirmar_envio = true`).
    - `/sin_diseno`: disponible en **cualquier grupo autorizado**; lista los próximos cumpleaños sin diseño cargado (sin teléfonos ni botones).
    - `/semana`: listado compacto en bloques sin botones.
  - **Botones inline y precarga de plantillas en Telegram (`DIARIO`, `/hoy`, `/pendientes`):**
    - En chats con `!COMUNICACION && permite_confirmar_envio` y estado distinto de `ENVIADO`, el enlace de WhatsApp pasa a ser el botón inline **`📱 Abrir WhatsApp`** junto a **`✅ Marcar enviado`**, y se añade la fila **`🌐 Copiar y enviar en Gestión Web`** apuntando a `https://gestion.cuom.edu.mx/#/cumpleanios`.
    - El parámetro `?text=` se genera leyendo `cumpleanios_plantillas` (priorizando la plantilla `predeterminada` y `activa` del perfil `ALUMNO`/`DOCENTE`/`ADMINISTRATIVO`, sustituyendo `{nombre}`, `{subtitulo}`, `{clave}` y `{fecha}`, con respaldo institucional si no hay plantilla activa y salvaguarda de longitud URL ≤ 1,900 caracteres para evitar `BUTTON_URL_INVALID`).
    - Cuando la tarjeta incluye imagen (`sendPhoto`), se añade un tip breve (*«Tip: copia la imagen de arriba y pégala en WhatsApp.»*), ya que `wa.me` solo admite texto plano y la Bot API de Telegram no puede escribir en el portapapeles del dispositivo.

## 8. Gestión centralizada de Drive, reemplazo limpio y eliminación (28/12/2026)
- **Retiro de `DrivePicker` en Cumpleaños:** `ModalDisenoCumpleanios.tsx` deja **Subir imagen** / **Reemplazar imagen** como único flujo de carga, eliminando la mezcla entre cuenta personal de Google y cuenta operativa institucional. `src/components/DrivePicker.tsx` se conserva intacto para otras fichas del sistema.
- **Reemplazo limpio y botón «Eliminar diseño»:** `cumpleanios-drive` incorpora `estado_drive` y `eliminar_diseno` (además de soporte opcional para orígenes separados por coma en `DRIVE_APP_ADDITIONAL_ORIGIN` y `DRIVE_DEV_ORIGIN`). Al reemplazar un diseño `SUBIDA_DIRECTA`, el archivo anterior se envía a la papelera de Google Drive; al eliminar un diseño (confirmado con `ModalConfirmacion`), los archivos `SUBIDA_DIRECTA` se revocan y envían a la papelera de Drive (recuperables por 30 días), los registros legados `DRIVE_PICKER` solo se desvinculan sin borrar el original, y se registra auditoría `ELIMINAR_DISENO`.
- **Cuenta operativa centralizada:** se agregó `PanelDriveInstitucional.tsx` en **Configuración → Generales** (`AppConfigSettings.tsx`), reutilizando `estadoDrive` e `iniciarConexionDrive` de `comunicados/driveService.ts`, aclarando que la cuenta sirve a *Comunicados* y *Cumpleaños*. `CumpleaniosModule.tsx` muestra el correo operativo cuando está conectado y un aviso diferenciado por rol si falta conexión (`ADMINISTRADOR` recibe enlace a `/configuracion-app`; `STAFF COMUNICACION` recibe indicación para solicitar la reconexión a Administración).

## 9. Ajuste de alcance web: `COORDINADOR ACADEMICO` solo `DOCENTE` (29/12/2026)
- **Alcance exclusivo:** aplica únicamente al módulo de Cumpleaños y felicitaciones; no modifica permisos de `COORDINADOR ACADEMICO` en Calificaciones, Grupos, Ficha del alumno, Reportes Académicos, Horarios ni RLS de `alumnos`. Tampoco altera el alcance de los grupos de Telegram existentes (`ADMIN`, `CONTROL_ESCOLAR`, `COMUNICACION`, `DOCENTES`, `RH`).
- **SQL incremental (preparado localmente, NO ejecutado):**
  1. Preflight (solo lectura): `supabase/checks/preflight_cumpleanios_academico_solo_docentes.sql`
  2. Migración aditiva: `supabase/migrations/20261229100000_cumpleanios_academico_solo_docentes.sql` (reemplaza únicamente `public._cumpleanios_permitir_origen(text, text)` para que `'COORDINADOR ACADEMICO'` autorice solo `'DOCENTE'`, conservando `search_path = pg_catalog, public` y privilegios mínimos; incluye personal con doble función docente + administrativo y excluye alumnos y administrativos puros).
  3. Verificación posterior (solo lectura): `supabase/checks/verificar_cumpleanios_academico_solo_docentes.sql`
- **Frontend y pruebas:** `origenesPermitidosPorRol` en `src/cumpleanios/fechas.ts` devuelve `['DOCENTE']` para `COORDINADOR ACADEMICO` (lo que además oculta el selector redundante `Perfil`) y se actualizó la prueba de matriz de roles en `tests/cumpleanios.test.ts`.

## 10. Fechas pasadas con signo, ordenamiento y filtro `Ocultar fechas pasadas` (29/12/2026)
- **Separación de horizontes:**
  - En horizontes de campaña (`MES`, `TODOS`, `HOY`, `SIN_FECHA`), `cumpleanios_consultar_v1` calcula `dias_restantes = fecha_celebracion - v_hoy` con signo real respecto al año elegido (sin saltar a `v_anio + 1`).
  - En ventanas móviles (`PROXIMOS_7`, `PROXIMOS_15`), se mantiene el cruce diciembre → enero (`anio_objetivo = v_anio + 1`).
- **Ordenamiento:** primero **Hoy y próximos** (`0, 1, 2...` ascendente), después **pasados más recientes primero** (`-1, -2, -3...`, es decir `28 dic → 1 dic`) y al final registros sin fecha. **Si todos los registros con fecha del listado ya pasaron**, el modo inteligente en cliente (`ordenarRegistrosCumpleanios`) los ordena cronológicamente (`10 dic → 23 dic → 24 dic → 26 dic`). Además, el encabezado **`Cumpleaños`** (y el botón equivalente en móvil `<900 px`) permite alternar entre orden ascendente y descendente.
- **Paginación y selector de año (`TablaTarjetasCumpleanios.tsx`, `CumpleaniosModule.tsx`):** paginación de **20 personas por página** en escritorio y móvil; el filtro **`Año de campaña`** pasó de `<input type="number">` a `<select>` acotado (`año actual + 1` hasta `año actual - 2`, más el año elegido si estuviera fuera de rango).
- **Etiquetas y año visible (`src/cumpleanios/fechas.ts`, `TablaTarjetasCumpleanios.tsx`):** `Hoy`, `En 1 día` / `En X días`, `Ayer` (`-1`) y `Hace X días` (`< -1`, incluyendo años anteriores como `2025` → `Hace 393 días`). Cuando el año del registro difiere del año actual (`2025`, `2027`), la fecha muestra el año explícito (`1 dic 2025`, `2 ene 2027`).
- **Filtro opcional (`CumpleaniosModule.tsx`, `useCumpleanios.ts`):** casilla **`Ocultar fechas pasadas`** visible en `Por mes` y `Todo el padrón`, **desmarcada por defecto**.
- **SQL incremental (preparado localmente, NO ejecutado):**
  1. Preflight (solo lectura): `supabase/checks/preflight_cumpleanios_fechas_pasadas_y_orden.sql`
  2. Migración aditiva: `supabase/migrations/20261229110000_cumpleanios_fechas_pasadas_y_orden.sql`
  3. Verificación posterior (solo lectura): `supabase/checks/verificar_cumpleanios_fechas_pasadas_y_orden.sql`

## 11. Nota sobre vínculo posterior de `persona_id`
Si un docente o empleado sin `persona_id` recibe un diseño o envío y posteriormente se vincula a `personal_personas`, su clave canónica pasa de `docentes.id` / `empleados.id` a `personal_personas.id`. Se recomienda consolidar el enlace en Personal antes de iniciar la campaña anual.
