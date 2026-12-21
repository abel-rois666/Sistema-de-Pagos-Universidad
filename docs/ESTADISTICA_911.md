# Estadística educativa 911 · piloto 2026–2027

## Estado y alcance

La ruta `/estadistica-911` está disponible en la interfaz para Administración y Coordinación de Control Escolar. La migración `20261220110000_restringir_acceso_estadistica_911.sql` lleva la misma restricción a Supabase. Se reportó su aplicación en producción. La verificación de permisos se realizó en PostgreSQL local con datos ficticios.

### Restricción de acceso

La migración requiere el módulo base instalado y su bucket privado. Restringe las consultas y operaciones del módulo a sesiones de Administración y Coordinación de Control Escolar. Administración conserva las fuentes nominales de personal y Control Escolar conserva las académicas y el agregado de personal. Las cargas de evidencia siguen exigiendo la carpeta de la cuenta autenticada. Las políticas restrictivas se limitan a `estadistica-911` en Storage. La migración conserva los expedientes y adjuntos existentes.

Para repetir la prueba con datos ficticios, usar `psql -X -h 127.0.0.1 -d cuom_911_prueba -f supabase/tests/acceso_estadistica_911.sql` contra una instancia local desechable y una base vacía de ese nombre. El ensayo instala las migraciones del módulo y prueba ambos perfiles autorizados, cinco perfiles excluidos, identidad desconocida, sesión ausente y acceso anónimo. También prueba lecturas, RPC y archivos de otro bucket, y revierte los datos del ensayo.

El expediente contiene 16 instancias: nueve Carrera, tres Posgrado y una de Escuela, Institución, Infraestructura y Tecnología. Las identidades proceden de los TXT suministrados para `09PSU0509Q` y `09MSU0509T`. Los ceros que traían esas descargas **no son respuestas importadas**. Los datos protegidos se conservan, incluido `CV_CONTROL=1`: el responsable debe resolver cualquier discrepancia con el portal antes de cerrar.

## Instalación controlada

1. Ejecutar únicamente la consulta de lectura `supabase/checks/preflight_estadistica911.sql` y revisar columnas, fechas, modalidad y cobertura histórica. La existencia de calificaciones por materia no acredita inscripción al corte. Si el esquema difiere, detener la instalación y homologar; no adaptar IDs por nombre.
   Completar con `supabase/checks/preflight_cobertura_911.sql`: comprueba las columnas efectivamente utilizadas, asociaciones sin alumno/plan, candidatos desde grupos y materias, fechas respecto del corte y prerrequisitos de Auth/Storage. No modifica datos. El conteo de materias usa `COUNT(ia.id)` para no contabilizar la fila vacía de un `LEFT JOIN`.
2. Revisar y aplicar, en este orden y por separado, **solo** `20261026100000_expedientes_911.sql` y `20261026110000_catalogo_oficial_911.sql`. No usar un despliegue masivo de todas las migraciones pendientes del repositorio: hay trabajos financieros independientes.
   **Si el catálogo supera el tamaño admitido por SQL Editor**, sustituir la ejecución del segundo archivo por el paquete de `supabase/cargas/911_2026_2027_sql_editor/LEEME.md`: `000_iniciar.sql`, las 33 partes individuales en orden y `999_publicar.sql`. Cada archivo tiene menos de 42 KB. No pegar todas las partes juntas y no repetir la migración base si ya terminó correctamente. El último paso comprueba la identidad con el SQL original y publica catálogo y campos en una transacción; la carga intermedia no puede utilizarse para crear expedientes. Las partes pueden repetirse sin duplicarse. El SQL grande se conserva como alternativa para conexión directa, no como un paso adicional al paquete.
3. Ejecutar `supabase/checks/verificar_estadistica911.sql`. Deben existir diez tablas `s911_`, seis cuestionarios, un catálogo con huella, RLS activo y ausencia de escrituras directas de authenticated o lecturas de anon. El bucket debe ser privado.
4. Probar con sesiones reales de cada rol en un entorno de pruebas. Estas funciones no usan service_role en el navegador. Su autorización depende de `get_my_rol()` y su asociación `usuarios.auth_id`.
5. Administración crea un expediente, configura fechas, responsables y correspondencias. La fecha de corte de la edición es **30/09/2026** y el ejercicio fiscal **2025**. Inicio de primer ingreso actual, periodo anterior y referencia de edad requieren confirmación explícita; no se heredan del ciclo operativo.

### Corte personalizado (actualización opcional)

Después de las dos migraciones base, revisar y aplicar **solo** `supabase/migrations/20261026120000_corte_personalizado_911.sql` y ejecutar `supabase/checks/verificar_corte_personalizado_911.sql`. No repetir base ni catálogo; el lanzador del catálogo no instala esta actualización. La migración conserva firmas, roles y RLS; no actualiza expedientes ni datos operativos. Añade validación de fecha/motivo, control de recálculo al cerrar/exportar y auditoría del cambio. Los expedientes anteriores que usan el corte de referencia siguen siendo compatibles.

En **Expediente → Fecha de corte de matrícula**, Administración puede activar **Usar una fecha de corte personalizada**, elegir fecha y registrar un motivo de 20–2000 caracteres. Solo se permite en borrador; una versión cerrada requiere reapertura normal. Confirmar el cambio retira cifras calculadas, revisiones, respaldo y acreditaciones de cobertura de matrícula, primer ingreso actual y personal. Conserva declaraciones justificadas, evidencias de esas declaraciones y cobertura de resultados anteriores. La referencia de edad, los ciclos y los periodos anteriores siguen independientes; deben revisarse expresamente. Acreditar la cobertura del nuevo corte, **Validación → Recalcular → Aplicar al borrador** y guardar antes de exportar o cerrar. Volver a la fecha original también requiere un nuevo cálculo.

Las portadas PDF y los respaldos PDF/XLSX muestran corte utilizado, referencia de la edición y motivo. Los originales conservan su fecha impresa. Los TXT mantienen el layout homologado y `OFICIALIZADO=0`; con corte personalizado se entregan siempre en ZIP, incluso una sola instancia, acompañados de `control.json` y `LEEME-CORTE.txt` para evitar presentarlos sin la aclaración. El cierre institucional con otra fecha no acredita aceptación por el portal. El ejercicio fiscal permanece en 2025. La fecha personalizada y `corteCalculado` se guardan como metadatos opcionales del payload; las versiones cerradas previas no se reescriben. El SQL está preparado, no ejecutado por el agente.

Las migraciones son aditivas y transaccionales. No alteran recibos, planes de pago, promociones, horarios, alumnos ni funciones existentes. No crean inscripciones históricas automáticamente. Repetir una migración ya instalada da error y revierte esa transacción; no usarla como procedimiento de actualización de datos.

**Carga rápida del catálogo:** con la base ya instalada, ejecutar `.\scripts\cargarCatalogo911.ps1` desde la raíz del repositorio. Solicita host/usuario de **Supabase → Connect → Session pooler** (5432) y `psql` solicita la contraseña sin guardarla. Detecta el cliente PostgreSQL instalado, valida el puntero `paquete_actual.json`, manifiesto, orden, tamaño y SHA256 de cada archivo y su identidad con el SQL original. En una sola conexión ejecuta exclusivamente inicio, partes, publicación y verificación 911, con parada al primer error; admite repetir partes ya cargadas. `-SoloRevisar` valida sin abrir conexión. No ejecuta otras migraciones ni sustituye el preflight. Se puede indicar `-CertificadoRaiz` para `verify-full`; conserva modos de verificación estrictos ya configurados. Véanse las instrucciones completas del paquete y la [guía oficial de psql](https://supabase.com/docs/guides/database/psql). Solo se probó el modo local; la instalación remota sigue a cargo del usuario.

El usuario reportó que SQL Editor rechazó el tamaño del catálogo grande antes de ejecutarlo. Se preparó la carga dividida sin añadir tablas, funciones ni permisos: utiliza un contenedor de catálogo bajo la edición reservada `CARGA_2026-2027`. La aplicación acepta únicamente la edición real y su huella. La publicación verifica cada fragmento y las huellas completas de fuentes/reglas, no sobrescribe un catálogo diferente y elimina exclusivamente el contenedor intermedio de ese lote. Todo el proceso queda preparado para ejecución por el usuario; no se ejecutó SQL desde el agente.

### Preflight aportado por el usuario (26-10-2026)

Las once tablas operativas del preflight original existen; `s911_expedientes` y `s911_guardar` aún no están instalados. Las columnas reportadas son compatibles con esa revisión básica. `alumno_programas.alumno_id` y `plan_id` admiten NULL: su integridad efectiva se verifica en el complemento, sin presumir que existan errores solo por esa nulabilidad.

La consulta de programas devolvió 1,011 asociaciones Cuatrimestral/Escolarizada, nueve Cuatrimestral/Mixta y 2,633 Semestral/Escolarizada, sin fecha de inscripción nula en las filas que enlazaron con plan. Son asociaciones históricas, no una matrícula vigente; sus alumnos distintos por categoría no deben sumarse sin deduplicar. Que una fecha esté informada tampoco acredita su exactitud histórica.

Hay materias históricas hasta 2026-3 Cuatrimestral (225 alumnos, 1,159 filas) y 2026-2 Semestral (205 alumnos, 1,416 filas). En los ciclos 2027 se reportaron cero alumnos distintos. El antiguo `COUNT(*)` producía una fila por el LEFT JOIN aun si no existían materias; se corrigió a `COUNT(ia.id)`. La disponibilidad de grupos y las fechas efectivas siguen pendientes de contrastar: cero materias no equivale a cero alumnos inscritos.

Se reportaron 424 docentes y cinco empleados, sin prueba de vigencia ni de identidad única. `rol_actual=NULL` puede corresponder al SQL Editor sin JWT de usuario; no demuestra por sí solo un problema de permisos. Las fechas de examen/completado de ficha de titulación no se transforman automáticamente en un evento oficial de titulación.

### Preflight complementario y referencia de ciclos confirmados (26-10-2026)

El usuario reportó 3,653 relaciones alumno-programa para 3,343 alumnos distintos, sin IDs nulos ni referencias inexistentes de alumno o plan. Las fechas registradas van de 27/06/2026 a 24/10/2026; dado que existen materias históricas desde 2005, ese campo no acredita por sí solo el primer ingreso histórico. No se corrigen fechas ni se identifica primer ingreso por inferencia.

El único faltante del listado fue `docentes.nombre`. El módulo existente y el tipo `Docente` usan `nombre_completo`. La consulta del 911 se ajustó a `nombre:nombre_completo` para conservar su representación interna, y el preflight ahora comprueba esa columna. No se agrega ni renombra ninguna columna en Supabase.

El usuario confirmó esta referencia para los resultados del año anterior del expediente 2026–2027:

| Periodicidad | Ciclo | ID exacto |
| --- | --- | --- |
| Semestral | 2026-1 | ff96fa4d-dafb-4a72-8ee6-bf7f04842bc3 |
| Semestral | 2026-2 | ad934f95-2009-4fd5-9621-d9849cdd7589 |
| Cuatrimestral | 2026-1 | 23f3107e-e152-4bdd-9ba5-8cdc4b221431 |
| Cuatrimestral | 2026-2 | 1cc7d822-2107-4ce2-8396-8118c422f30d |
| Cuatrimestral | 2026-3 | 511fffc3-11d4-4055-b114-bbe82ed1b0b0 |

Esta selección se registra en **Ciclos de resultados anteriores**. No sustituye la fecha de inscripción ni define automáticamente las ventanas de primer ingreso, egreso o titulación; tampoco se suman los alumnos de cada periodo como si fueran personas diferentes. Para otra edición se debe confirmar de nuevo la referencia, sin reutilizar estos UUID.

El Semestral 2027-1 tiene fecha de inicio 25/09/2026, contiene el corte del 30/09/2026 y no tiene grupos ni materias registrados. El usuario confirmó que **sí había alumnos inscritos**, pendientes de registrar en ese ciclo. Su matrícula 911 queda como cobertura pendiente, no como cero; no se reutilizan sin confirmación los 205 alumnos con materias del semestre anterior.

El Cuatrimestral 2027-1 tiene 246 alumnos en grupos, pero sus clases comienzan el 21/10/2026. Esos 246 no son automáticamente matrícula acreditada al 30/09: hacen falta inscripciones individuales con vigencia y evidencia. La fecha de clases y la de inscripción pueden diferir. El 2026-3 Cuatrimestral contiene el corte y ofrece 225 alumnos con materias, 217 en grupos y 231 parejas alumno-plan combinadas; estas cifras no se suman entre sí. Una pareja carece de programa correspondiente, aunque la tabla de programas en sí no tenga referencias huérfanas. Se preparó `supabase/checks/revisar_candidato_911_sin_programa_2026_3.sql` para identificarla por UUID y plan, sin nombres/matrículas ni correcciones automáticas. Este caso requiere revisión antes de acreditar su cobertura, no una reasociación masiva de datos.

## Fuentes y cálculos

### Recorrido guiado y acciones masivas (27-10-2026)

La pantalla ofrece siete pasos: **Datos generales → Oferta educativa → Alumnos y eventos → Personal → Cuestionarios → Revisión → Documentos**. Cada paso explica su objetivo y permite guardar un borrador antes de continuar. Los revisores acceden a las áreas permitidas por su rol; la configuración sigue restringida a Administración. La captura específica de los nuevos expedientes requiere confirmar primero la oferta. Los expedientes anteriores sin `guiaVersion` conservan su interpretación hasta adoptar la guía; ninguna versión cerrada se reescribe.

El paso general incluye nombres y responsables ya existentes y un domicilio común del plantel. «Aplicar datos comunes» requiere documento, confirmación y reemplaza solo los campos informados en cuestionarios del plantel donde exista la misma definición. No cambia el domicilio de Institución ni llena vacíos. «Oferta educativa» presenta los nombres del catálogo oficial, plan/año, nivel y correspondencias. Descartar una oferta del reporte requiere motivo y evidencia de revisión actual e histórica; los registros se conservan y el servidor impide cerrar una exclusión con fuentes acreditadas de los planes vinculados en los periodos seleccionados. Una oferta antigua con egresados o titulados no se excluye por estar inactiva hoy.

`scripts/prepararGuia911.py <carpeta oficial>` genera ayudas separadas del catálogo original: ubicación en el PDF y fase para las 3,209 definiciones, opciones Sí/No cotejadas en las plantillas y grupos de selección única de características de Carrera/Posgrado. No cambia la huella del catálogo oficial. `criterios911.json` contiene 194 desgloses explícitos por nivel impartido y modalidad. No aplica una búsqueda libre por palabras al abrir el cuestionario: utiliza esa lista homologada. Por ejemplo, conserva docentes con doctorado aunque no se ofrezca doctorado. No trata como nivel ofertado el antecedente académico de un alumno ni la formación de un docente. Si falta confirmar el perfil, no oculta preguntas ni genera ceros. Después de confirmarlo, el recálculo conserva cero en los desgloses de oferta ausente para respetar layout/totales; una declaración previa distinta se muestra como conflicto, sin borrarla. Guía, SQL y cálculos deben versionarse juntos; no sustituir los criterios de una versión ya utilizada.

Cuestionarios muestra avance por instancia, nombres, filtro por página del formato, ayudas de unidad/fase, preguntas pertinentes y un filtro para consultar también desgloses no pertinentes. Confirmar una cifra calculada no crea un ajuste ni exige justificarlo. Declarar otra cifra conserva el cálculo y requiere respaldo. Las opciones de una pregunta de selección única se guardan juntas. Las preguntas sin opciones homologadas conservan captura explícita y referencia al PDF; no se inventa un catálogo de respuestas. Revisión conserva los controles y ofrece «Ir a corregir». Todos los selectores de ciclo del 911 usan nombre numérico descendente y muestran tipo e ID distinguibles.

**Inscripciones por lote:** consultar el ciclo devuelve candidatos y fuentes 911 ya acreditadas. Ordenar y buscar ocurre antes de paginar. «Seleccionar página visible» no selecciona filas de otras páginas; las selecciones previas se conservan. «Asignar tipo a seleccionados» permite Primer ingreso, Reingreso y Pendiente de acreditar. No cambia `alumnos.estatus` ni el estatus de su programa. La fecha común «Inscripción acreditada desde» es vigencia en ese ciclo y necesita evidencia; no debe inventarse para quedar antes del corte. En fuentes existentes, fecha/evidencia comunes vacías conservan sus valores individuales. La confirmación muestra requisitos faltantes y guarda como máximo 1,000 filas en una transacción. Comprueba IDs y `actualizado_en`; cualquier conflicto revierte todo el lote. Recargar, elegir otro ciclo o salir del paso confirma el descarte de preparación no guardada. Al guardar un subconjunto, la confirmación advierte que las ediciones de filas no seleccionadas se descartarán al recargar.

**Ingreso propuesto desde calificaciones:** para los seleccionados, la función busca exclusivamente el mismo alumno y `asignaturas.plan_id` del programa. Considera registros con calificación final, parcial o promedio no nulos, nunca una mera inscripción vacía. Ordena por fecha de inicio del ciclo. Si no hay historial, faltan fechas, empatan ciclos más antiguos o el inicio es posterior al ciclo de inscripción, no propone una fecha utilizable. La propuesta identifica ciclo, fecha de inicio y número de registros. «Usar propuestas revisadas» exige clic y confirmación; conserva fechas existentes salvo opción explícita de reemplazo. Solo propone Primer ingreso/Reingreso si el tipo estaba pendiente. No cambia la vigencia de inscripción del ciclo. Al guardar, el servidor vuelve a calcular la propuesta y rechaza una procedencia que ya no coincide. Guarda la procedencia en `s911_inscripciones.ingreso_procedencia`; no modifica `alumno_programas.fecha_inscripcion`, alumnos ni calificaciones.

La fecha inferida es **inicio del ciclo más antiguo con calificaciones disponibles**, no prueba automática de ingreso real: un historial incompleto, equivalencias, revalidaciones o captura tardía requiere revisión humana. Si esa fecha resulta posterior a la inscripción acreditada, debe resolverse la discrepancia con documentos; no se ajusta silenciosamente. El respaldo conserva fecha de primer ingreso, ciclo inferido y procedencia. Una edición individual que cambia la fecha histórica retira una procedencia inferida que hubiera quedado obsoleta.

**Instalación preparada, no ejecutada:** ejecutar la consulta de lectura `preflight_asistente_ingreso_911.sql`. Aplicar primero `20261026120000_corte_personalizado_911.sql` solo si falta; después `20261027100000_asistente_pertinencia_911.sql` y `20261027110000_ingreso_historial_lotes_911.sql`, en ese orden. Comprobar `verificar_asistente_ingreso_911.sql` y sesiones reales de cada rol. No repetir las migraciones base ni el catálogo, ni aplicar migraciones financieras pendientes. Las nuevas RPC requieren el cliente actualizado. Ambas actualizaciones del asistente afectan exclusivamente el dominio 911 y conservan las RPC previas y permisos existentes.

`scripts/prepararFuentes911.py <carpeta oficial>` genera catálogos, encabezados, plantillas, mapas, reglas y el SQL del catálogo. Usa Python con openpyxl/pdfplumber; `scripts/reglas911Ast.py` compila expresiones a árboles de datos. Los archivos versionados están en `public/911/2026-2027/`. Las plantillas se conservan también por huella en `plantillas/<sha256>.pdf`. El catálogo permite varias huellas de una edición y cada expediente carga sus definiciones, reglas y encabezados por su propia huella, para no reinterpretar versiones cerradas con un catálogo posterior. Las fuentes no contienen datos personales de los alumnos del sistema.

Cada variable conserva código, descripción, tipo, fase y orden oficiales. **FIN DE CURSOS no significa que deba excluirse del cuestionario:** varios resultados del año anterior aparecen en los PDF actuales. Las preguntas sin cálculo homologado se presentan como captura complementaria; no se intentan deducir finanzas, becas monetarias, inventarios, autoadscripción o fechas oficiales desde estados actuales insuficientes.

Los cálculos homologados cubren matrícula por sexo, año de avance, discapacidad, nacimiento extranjero, lengua indígena, primer ingreso actual y anterior, egreso/titulación fechados, desgloses de edad inequívocos de Carrera y residencia por entidad. Escuela e Institución consolidan matrícula desde las mismas instancias, separando nivel y modalidad oficiales. Las demás cifras se capturan con justificación y evidencia; los totales que disponen de regla se derivan de sus componentes.

El avance ordinario usa el **grado personal**, nunca el bloque común de un grupo multigrado. Se comprueba la tabla oficial de años, semestres, cuatrimestres, trimestres o bimestres. Créditos, flexible u otra equivalencia requieren el año 911 acreditado en la inscripción; no se impone una división inventada de créditos.

Las inscripciones se guardan por alumno-programa-ciclo exacto y vigencia; los eventos de egreso/titulación tienen fecha y evidencia. La preselección desde grupos/materias solo localiza candidatos y no sobrescribe fuentes existentes. La confirmación del lote es transaccional y exige evidencia, fechas y revisión individual del grado/ingreso. Una inscripción sin confirmar de otro ciclo no bloquea una población acreditada. Primer grado no equivale a primer ingreso.

La cobertura de cada población se acredita explícitamente. Sin cobertura o características necesarias, el resultado es pendiente. Cero solo procede de una población acreditada vacía o de una declaración explícita. Las características temporales se leen a la referencia de cada población; la edad de egresados/titulados se calcula al evento. El país de nacimiento no se confunde con nacionalidad ni residencia. El catálogo de países suministrado es extranjero: **MX** es la marca interna explícita de México; las demás claves se conservan como las del catálogo, no como ISO inventado.

Administración concilia identidades entre empleados y docentes en el 911 y acredita función principal, sexo, vigencia y administración central. Las coincidencias por RFC solo son propuestas; no se exporta RFC. El agregado de personal cuenta una identidad confirmada una sola vez y bloquea directorios repetidos o cobertura pendiente. Jornada, grado académico y demás condiciones no comprobadas requieren captura complementaria.

## Respuestas, revisión y versiones

- **Borrador:** cálculo y captura. Cada ajuste conserva calculado, declarado, motivo y evidencia. Cambiar una cifra recalcula los totales de su instancia e invalida su revisión. Recalcular todas las fuentes presenta diferencias antes de aplicar y retira revisiones previas.
- **En revisión:** datos bloqueados. Devolver exige motivo; se vuelve a borrador para corregir.
- **Cerrado:** Administración comprueba respuestas, revisión de secciones, periodos y reglas en el servidor. Guarda copia y SHA-256; sus respuestas y respaldo quedan inmutables a través de la API.
- **Reabrir:** Administración registra motivo, crea nueva versión y conserva la anterior. Las exportaciones archivadas cargan el respaldo de ese número de versión, no el último del expediente.

Hay control de revisión optimista: guardar con revisión obsoleta se rechaza. Un error al cargar el respaldo bloquea guardado/exportación para impedir sustituirlo por una lista vacía.

Los 1,615 registros de regla estructurados (incluidos dos totales homologados desde el PDF) y tres registros estructuralmente dañados se conservan con referencia a línea. No hay eval ni SQL de los archivos fuente. El cliente interpreta operaciones permitidas; el servidor interpreta el AST confiable del catálogo durante el cierre. Reglas falsas, incompletas, no homologadas o en cuarentena exigen corrección o una excepción identificada por instancia y línea, con justificación y evidencia. Una excepción no modifica cifras ni inventa personas y se imprime en el PDF de trabajo.

## Exportaciones

- **PDF contestado:** copia de cada original, cotejada por SHA-256; portada, identificadores, modalidad y respuestas en espacios comprobados. Se preservan claves y preguntas. Donde no cabe un valor, falta un mapa seguro o hay bloques repetibles, se genera continuación con código, respuesta y ubicación. Todas las respuestas y faltantes aparecen en el respaldo del propio PDF. Las firmas/sellos no se insertan. Nombres largos permanecen completos en la continuación. No es un AcroForm interactivo.
- **TXT:** cuatro encabezados literales, orden y separador final `|`, CRLF y `OFICIALIZADO=0`. No se deriva el encabezado de ORDEN del diccionario. Alias V/E de campos textuales y CV_PLAN_ESTUDIOS se resuelven explícitamente. Pendientes se dejan vacíos en borrador; nunca se rellenan con cero. La aceptación final por el portal aún requiere un ensayo institucional. Infraestructura/Tecnología siguen sin TXT porque sus encabezados completos no fueron aportados.
- **Alumnos XLSX/PDF:** resumen por variable, detalle por contribución, diferencia declarada-identificados y ajustes justificados. Son poblaciones distintas: matrícula, primer ingreso anterior, egresados, titulados, etc. Los excluidos son opcionales y separados. No se incluyen CURP, RFC, fecha de nacimiento completa ni características sensibles en estas salidas. Un mismo alumno aparece varias veces si sustenta varias cifras, identificado por variable; no son duplicados del conteo.
- **Lotes:** un archivo por instancia PDF, ZIP cuando hay varias; TXT agrupado por cuestionario. El control del ZIP identifica revisión y huellas. Se auditan formato, versión, archivo y SHA-256 antes de descargar.

Todos los formatos usan las respuestas y poblaciones guardadas, sin recalcular desde datos vivos al exportar. La fecha de generación puede variar; las cifras y el número de versión permanecen iguales.

## Permisos y datos privados

Administración configura, homologa, cierra y reabre. Control Escolar prepara fuentes académicas y respalda alumnos. Ambos perfiles acceden al respaldo académico individual. Administración conserva los complementos laborales nominales y Control Escolar consulta el agregado de personal. Esta restricción en la base de datos requiere aplicar la migración de acceso.

Todas las tablas nuevas tienen RLS y carecen de escrituras directas autenticadas; los cambios pasan por funciones controladas. Las evidencias se guardan en bucket privado, con áreas de lectura académica, personal y financiera. No se conceden UPDATE/DELETE a archivos para conservar referencias históricas. Los archivos originales oficiales públicos no son evidencias personales.

## Validación y pendientes externos

Pruebas de dominio en `tests/estadistica911.test.ts`. Ensayo sintético de exportaciones: `node --import tsx scripts/verificarExports911.ts <directorio de salida>`. La página `scripts/ensayoEstadistica911.html` se abre únicamente en desarrollo; intercepta toda red externa y utiliza datos ficticios. `?ancho=390` o `?ancho=768` permite revisar ventanas móviles/tableta en un iframe real. No es una ruta del producto ni se incluye como página en la compilación de producción.

Pendiente de instalación y comprobación por el responsable: esquema y cobertura **reales**, permisos con sesiones distintas, ejecución de funciones SQL, homologación institucional de correspondencias y excepciones, exactitud del reporte con alumnos reales y aceptación de TXT en el portal. No considerar aceptado el piloto solo por compilar: debe completarse el recorrido PDF → cifra → alumnos de respaldo → captura manual en el portal.

**Verificación local del asistente (27-10-2026):** tipado y compilación correctos; 193 pruebas pasan. Ensayo con 32 personas ficticias: selección entre páginas, cancelar salida del lote, inferencia revisada y confirmación con recarga conservando fecha, tipo y procedencia. Revisadas vistas de móvil/tableta/escritorio y ambos temas; seis PDF, cuatro TXT y respaldo XLSX/PDF sintéticos generados. Los borradores pueden exportarse con respuestas pendientes, siempre con oferta confirmada; las versiones cerradas conservan la validación completa. No se ejecutaron las migraciones ni se comprobaron roles contra Supabase real.


## Guía de captura y ayudas contextuales (29/10/2026)

Se conserva el recorrido de siete pasos y se explicita qué hacer y qué resultado revisar en cada uno. «Calcular y revisar» sustituye el nombre técnico Validación; «Descargar documentos» agrupa cuestionarios y respaldos. La guía inicial define expediente, corte, fuente, cobertura y cálculo/declaración. El corte, edad, intervalo de ingresos, resultados anteriores y ejercicio fiscal tienen ayudas separadas. Las fechas documentadas no se completan de forma inventada para habilitar acciones.

En Alumnos y resultados, la consulta, las ediciones de lote, las propuestas del historial y la confirmación se explican como operaciones distintas. Se conserva la lista de requisitos para habilitar «Confirmar fuentes seleccionadas». El formulario individual distingue inscripción, evento fechado y característica temporal. Confirmar fuentes exige después recalcular y aplicar diferencias al expediente. Personal explica que varios registros seleccionados deben pertenecer a una sola persona y distingue administración central del personal administrativo del plantel.

Los cuestionarios mantienen claves oficiales y preguntas. Las poblaciones de cobertura muestran nombres explicativos y su periodo, conservando las claves de almacenamiento. Los encabezados Calculado y Declarado tienen ayudas; el listado de respaldo distingue respuesta final, personas identificadas y ajuste agregado. Se conserva el original al declarar una corrección. Los detalles técnicos de los campos se consultan en un desplegable.

Las descargas explican selección, guardado pendiente, confirmación de oferta y recálculo del corte. Los botones requieren un formulario seleccionado; los TXT siguen limitados a layouts verificados y OFICIALIZADO=0. Los selectores muestran las claves oficiales de plan/modalidad para distinguir ofertas homónimas. No cambia el contenido ni la generación de los archivos.

Las ayudas compartidas funcionan con ratón, teclado y toque; también se pueden consultar sin permiso de edición. Se mantienen los permisos de servidor, el orden descendente de ciclos, los cálculos, los estados y el versionado. Este ajuste de interfaz no requiere SQL nuevo. El ensayo local puede cambiar entre Administración y Finanzas para verificar ayudas en campos de solo lectura, con datos ficticios y red externa interceptada.


Verificación del ajuste de ayudas: tipado y compilación correctos; 208 pruebas existentes aprobadas. Revisión local de ambos módulos a 390, 768 y 1280 px en temas claro y oscuro, ayudas por clic/Enter/Escape, límites de ventana y etiquetas de captura. Guardado de una inscripción ficticia comprobado; ayudas disponibles en campos de solo lectura y configuración administrativa oculta a Control Escolar. Ensayos con datos ficticios y red externa interceptada: no comprueban la instalación, permisos ni cobertura reales de Supabase. No se ejecutó SQL ni se publicó a producción.


## Coherencia visual con la aplicación (29/10/2026)

Las superficies y bordes neutros, el azul de marca y las fuentes UI/Display se comparten entre Inscripciones y 911 mediante `src/components/ui/temaModulosEscolares.css`. Se retiraron el verde/dorado de las cabeceras y la tipografía serif; las ayudas usan también la paleta neutral en ambos temas. Los colores de estados y advertencias conservan su significado.

Los controles de las barras de consulta tienen un ancho máximo acorde con el contenido: ciclo de inscripción de 20 rem y fecha de consulta de 16 rem en escritorio; expediente anual 911 de hasta 28 rem. Las fechas y cifras cortas del 911 se limitan a 20 rem, y los selectores largos de cuestionarios a 38 rem. Los campos de textos/documentos y las listas conservan espacio de lectura. En móvil los controles se apilan y utilizan el ancho disponible; las tablas mantienen su desplazamiento interno.

Verificado en ensayo aislado a 390, 768 y 1440 px, en ambos temas: sin desbordamiento de página, ayudas dentro de ventana y formularios/descargas consultables. Tipado, compilación y 208 pruebas existentes aprobadas. Solo presentación: sin SQL, datos reales ni despliegue.
