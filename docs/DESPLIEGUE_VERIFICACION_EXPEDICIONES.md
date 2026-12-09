# Verificación protegida de expediciones

Los QR impresos apuntan a `/#/validar-documento/<código>`. Hostinger sigue sirviendo la aplicación. Cloudflare intercepta únicamente `/api/verificar-documento` en el mismo dominio, limita las consultas y solicita a Supabase los campos permitidos. Las nuevas expediciones guardan nombre completo, matrícula y licenciatura o programa con el registro. Las anteriores conservan su respuesta original.

## Preparación

1. Aplica las migraciones de registro y archivo temporal si faltan. Luego aplica `supabase/migrations/20261209130000_verificacion_publica_protegida.sql` y despliega la función actualizada `archivos-expediciones`, conservando su configuración de archivo y depuración.
2. En Cloudflare, despliega `workers/verificacion-expediciones/wrangler.toml`. Requiere Wrangler 4.36 o posterior. El dominio institucional debe estar en una zona con proxy de Cloudflare para crear la ruta. Agrega al Worker una ruta con patrón `DOMINIO_INSTITUCIONAL/api/verificar-documento` en esa zona. La portada y el resto de las rutas siguen en Hostinger.
3. Configura `SUPABASE_URL` con la URL HTTPS del proyecto. Registra `SUPABASE_SERVER_KEY` como secreto del Worker. Usa una clave de servidor dedicada para la verificación y no la compartas con el frontend. La RPC protegida está restringida a `service_role`.
4. Si habilitas el desafío, crea un widget Turnstile en modo administrado para el dominio público. Configura `TURNSTILE_SITE_KEY` y guarda `TURNSTILE_SECRET` como secreto. Deja ambos ausentes si prefieres mostrar solo la espera cuando una IP exceda el límite.

## Activación

1. Comprueba que la ruta de Cloudflare responda para una expedición de prueba y para un identificador inexistente. Publica la nueva aplicación.
2. Escanea un QR anterior y uno emitido por la nueva versión. Comprueba vigencia, revocación, los dos folios y que el PDF se abra solo en el registro privado. Confirma que el navegador consulta al Worker durante la verificación.
3. Ejecuta `supabase/operaciones/cerrar_consulta_directa_expediciones.sql` tras comprobar la nueva ruta. Prueba por separado que los roles `anon` y `authenticated` carecen de acceso directo a ambas funciones de consulta. El Worker conserva el acceso a la protegida. Hasta ejecutar este paso, la consulta antigua sigue abierta y permite saltarse la protección.

## Límites y seguimiento

- **Frecuencia**. Cada ubicación de Cloudflare aplica el umbral de 30 solicitudes por IP en 60 segundos. Turnstile admite hasta 12 intentos de validación por IP en 60 segundos después de superar el primer umbral. La página de espera interpreta `Retry-After` y permite reintentar al terminar.
- **Presupuesto diario**. Un Durable Object con SQLite autoriza hasta 3,000 peticiones hacia Supabase por día, con zona de Ciudad de México. Una consulta inexistente o una respuesta fallida de Supabase también cuenta porque se intentó. La cuota se aplica a esta ruta, aparte del consumo de otros módulos.
- **Aviso**. Los registros del Worker reciben un aviso al pasar por la consulta 1,000 y al llegar al tope. El mensaje registra la fecha y el contador. Los datos de las personas se envían en la respuesta y se excluyen de los mensajes de seguimiento. Para recibir notificaciones externas, configura un destino de observabilidad por separado.
- **Ajuste**. `AVISO_DIARIO` y `TOPE_DIARIO` se configuran en el Worker. El umbral por IP admite fluctuaciones entre ubicaciones. El Durable Object aplica el tope global de forma atómica. El panel de uso de Supabase permite comprobar el efecto sobre la transferencia de datos.

## Diagnóstico del POST de verificación

Si el GET devuelve `405` con `{"error":"metodo"}`, la ruta llega al Worker. Si el POST devuelve `503` con `{"error":"temporal"}`, busca «Fallo temporal de verificación de expediciones» en los registros de Cloudflare. El aviso identifica la etapa y, si respondió un servicio, su estado HTTP. El aviso excluye claves, códigos QR, IP y datos del alumno.

El Worker usa `redirect: 'manual'` y rechaza las respuestas 3xx de Supabase. Con la fecha de compatibilidad del proyecto, `redirect: 'error'` fallaba antes de enviar la petición. La comprobación local usa el runtime de Cloudflare y simula la API de Supabase.

1. Para ver el aviso en vivo, abre **Workers & Pages → cuom-verificacion-expediciones → Logs → Live**. También puedes usar `npx.cmd wrangler@4 tail --config workers/verificacion-expediciones/wrangler.toml`.
2. Repite el POST con un código ficticio. Para un error de configuración revisa la variable o el secreto indicado. Si el aviso señala el contador diario, revisa el enlace `PRESUPUESTO` y los registros del Durable Object. Si señala Supabase con un estado HTTP, busca ese mismo intento en **Supabase → Logs → API Gateway** por la ruta `/rest/v1/rpc/consultar_expedicion_academica_protegida`.
3. Continúa el despliegue cuando el POST ficticio devuelva `{"registro":null}`. Deja el cierre de la consulta antigua para después de probar los QR con la aplicación actualizada.
