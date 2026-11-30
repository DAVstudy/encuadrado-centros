# Encuadrado Centros: Demo Centro Bienestar

Aplicación web para agendar citas de servicios con profesionales asociados a un centro. Los pacientes podrán reservar una cita eligiendo el servicio que necesitan o al profesional de su preferencia. El equipo del centro podrá consultar su agenda y administrar el perfil público del centro según los permisos asignados a cada cuenta.

## Enlaces

- **Repositorio:** https://github.com/DAVstudy/encuadrado-centros
- **Aplicación desplegada:** No desplegada; disponible como demo local.

## Requisitos previos

- Git, Python **3.13** y Node.js **24.x** con npm, disponibles en la terminal.
- En Windows, Python Launcher (`py`) y PowerShell. En Linux, el módulo `venv` de Python debe estar instalado.
- No se necesita Docker ni instalar un servidor de base de datos: se utiliza SQLite local.

## Configuración local e inicio rápido

Clona el repositorio y entra en su carpeta:

```sh
git clone https://github.com/DAVstudy/encuadrado-centros.git
cd encuadrado-centros
```

### Linux y macOS

```sh
python3.13 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
npm --prefix frontend ci
.venv/bin/python demo.py
```

### Windows (PowerShell)

```powershell
py -3.13 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
npm.cmd --prefix frontend ci
.\.venv\Scripts\python.exe demo.py
```

Se invoca directamente el Python del entorno virtual: **no es necesario activarlo ni cambiar la política de ejecución de PowerShell**. `npm.cmd` evita invocar el script `npm.ps1`.

Abre **http://127.0.0.1:5000**. El comando compila el frontend, inicializa los datos del centro y sirve la aplicación y la API; no requiere configurar variables de entorno ni ejecutar migraciones o iniciar Vite por separado. La terminal muestra las cuentas y la contraseña de la demo. Para detenerla, usa `Ctrl+C`.

Después de la primera instalación, basta con repetir el último comando de tu sistema. Si el puerto está ocupado, añade `--port 5050` y abre `http://127.0.0.1:5050`. Con un entorno virtual ya activo también puedes usar `python demo.py`.

**Persistencia:** la demo guarda reservas y cambios en `instance/demo/booking.sqlite3`, y sus claves y contraseña en `instance/demo/config.json`, ambos excluidos de Git. Conserva los dos archivos entre reinicios: no compartas la configuración ni regeneres sus claves para una base existente. Esta demo está separada de la base del arranque manual (`instance/booking.sqlite3` o `ENCUADRADO_DATABASE`). Es un servidor local de evaluación, sin depurador ni recarga automática; no es un despliegue de producción.

## Usuarios de prueba

Las tres cuentas comparten la **contraseña generada que muestra la terminal al ejecutar la demo**. Usa solo datos ficticios de pacientes.

| Rol | Correo | Qué probar |
| --- | --- | --- |
| Administrador | `admin@demo.test` | Agenda de todo el equipo, cancelación de citas, edición del centro y gestión de servicios. |
| Miembro | `miembro@demo.test` | Consulta y cancelación de sus propias citas, asociadas a Mateo Reyes. |
| Limitado | `limitado@demo.test` | Todas las citas, servicios y configuración del centro, sin acciones de modificación. |

Entra desde **Acceso Profesionales** (`/iniciar-sesion`). El panel muestra el rol activo y permite **Cerrar sesión** para cambiar de cuenta.

## Funcionalidades implementadas

### Plataforma para profesionales

| Requisito | Estado | Cómo se resolvió |
| --- | --- | --- |
| Login y logout | Implementado | Acceso con correo y contraseña; cierre de sesión desde el panel con revocación de la sesión en el servidor. |
| Acceso protegido | Implementado | Sin sesión, `/agenda` redirige al login y la API rechaza las consultas internas. |
| Roles y permisos | Implementado | Administrador con gestión completa; miembro con agenda propia; limitado con lectura de todo el centro. El administrador también es un profesional que atiende. |
| Restricción de accesos | Implementado | El frontend muestra solo las vistas y acciones permitidas; el backend verifica los permisos de cada operación. |
| Ver agendamientos | Implementado | Se muestran paciente, fecha, hora y servicio; las agendas globales también identifican al profesional. Se distinguen citas vigentes y canceladas. |
| Configurar el centro | Implementado | El administrador edita nombre, descripción de hasta 400 caracteres y horario diario de apertura y cierre. |
| Administrar servicios | Implementado | El administrador crea, edita y retira servicios con nombre, precio entero en CLP y duración. Retirarlos no elimina las citas anteriores. |

### Vista pública y agendamiento

| Requisito | Estado | Cómo se resolvió |
| --- | --- | --- |
| Perfil público del centro | Implementado | `/centros/centro-bienestar` es accesible sin cuenta y muestra nombre, descripción, horario, profesionales y servicios. |
| Elección de servicio y profesional | Implementado | En `/agendar` se puede comenzar por cualquiera de las dos categorías. Los botones de cada servicio o profesional lo dejan preseleccionado, y el paciente puede cambiarlo. |
| Disponibilidad de horas | Implementado | Considera duración, horario del centro y citas vigentes del profesional. Al confirmar, una transacción vuelve a verificar que no existan solapamientos. |
| Datos del paciente y confirmación | Implementado | Solicita nombre, correo, teléfono y RUT válido; muestra detalles de éxito o errores corregibles. Si cambia el precio, solicita una nueva confirmación. |

### Requisitos deseables

| Requisito | Estado | Cómo se resolvió |
| --- | --- | --- |
| Reagendar o cancelar una hora | Implementado | Administrador gestiona cualquier cita; miembro, solo las propias; limitado, solo lectura. Reagendar conserva la cita y sus condiciones; cancelar conserva el historial y libera el bloque. |
| Crear un agendamiento desde la plataforma | No implementado | Las citas se crean únicamente desde el flujo público. |
| Calendario | No implementado | La agenda interna utiliza una tabla, no un calendario. |
| Términos y condiciones | Implementado | Texto del centro editable por administrador; lectura del limitado y aceptación obligatoria al reservar, con versión y copia por cita. |

### Bonus

| Requisito | Estado | Cómo se resolvió |
| --- | --- | --- |
| Varios centros | No implementado | La aplicación funciona con un único centro. |
| Base de datos alojada en la web | No implementado | SQLite local; no utiliza un servicio externo. |

## Comandos disponibles

Ejecuta los comandos desde la raíz, después de instalar las dependencias; no requieren activar el entorno virtual.

| Acción | Linux / macOS | Windows (PowerShell) |
| --- | --- | --- |
| Compilar e iniciar demo | `.venv/bin/python demo.py` | `.\.venv\Scripts\python.exe demo.py` |
| Consultar opciones | `.venv/bin/python demo.py --help` | `.\.venv\Scripts\python.exe demo.py --help` |
| Pruebas backend e inicio rápido | `.venv/bin/python -m pytest -q` | `.\.venv\Scripts\python.exe -m pytest -q` |
| Pruebas de componentes frontend | `node --test "frontend/tests/*.test.mjs"` | `node --test "frontend/tests/*.test.mjs"` |
| Verificar TypeScript y compilar | `npm --prefix frontend run build` | `npm.cmd --prefix frontend run build` |

## Decisiones destacadas

1. **Servicio como opción seleccionada por defecto:** Para el flujo de reserva donde el paciente debe seleccionar si quiere reservar por servicio o profesional, si bien ambas son posibles, decidi dejar seleccionada por defecto "**Por servicio**", esto debido a que al realizar una investigación rapida, llegue a la conclusión que normalmente los pacientes en su mayoria siempre elegen el servicio antes que el profesional, los que eligen "**Por profesional**" normalmente son pacientes recurrentes o que buscan un profesional especialista.
2. **Añadir RUT en los datos solicitados al paciente:** Esto tiene la finalidad, de poder detectar cuando un paciente agende una cita con 2 profesionales diferentes en el mismo horario. El RUT era la opción mas simple para identificarlos en la tabla de agendamientos, manteniendo el acceso publico.
3. **Manejar los paneles de administracion desde sidebar:** Con esta decision de diseño simplifique la vista de los paneles internos, evitando que el administrador al abrir el panel se encuentra con tanta información en pantalla, dando una experiencia mas simple y limpia.

## Supuestos y limitaciones

- Todos los profesionales ofrecen todos los servicios activos. Solo se reserva dentro del **próximo mes calendario**, calculado con la fecha del servidor, sin conversión de zonas horarias.
- El horario es igual todos los días y no cruza la medianoche. Los inicios se ofrecen cada 15 minutos; la duración del servicio debe caber completa. El horario inicial es de 09:00 a 18:00.
- El RUT declarado se valida y se transforma en un identificador con clave del servidor para impedir citas simultáneas del mismo paciente, incluso con profesionales distintos. **No se verifica la identidad ni se guarda el RUT en texto plano.**
- Cambiar el horario o editar/retirar servicios no modifica las citas confirmadas. Renombrar el centro tampoco cambia su URL pública.
- El equipo puede reagendar citas vigentes dentro del próximo mes, según el horario actual del centro. Se conservan profesional, servicio, duración, precio y TyC originales, incluso si el servicio fue retirado.
- El administrador edita los TyC del centro en **Configuración** y el paciente debe aceptarlos al reservar. Cada cita conserva las condiciones aceptadas; los cambios posteriores no las modifican.
- No se envían recordatorios ni notificaciones y el paciente no puede cancelar desde el perfil público. Los nombres y las imágenes del centro y del equipo son ficticios; las imágenes fueron generadas con IA.

## Arquitectura y modelo de datos

**React + TypeScript + Vite** implementan la interfaz; **Flask** concentra disponibilidad, validaciones y permisos. En la demo, Flask sirve el frontend compilado y `/api` desde el mismo origen. **SQLite** conserva los datos localmente.

La configuración representa un único centro. Cada cuenta está asociada a un profesional y un rol; cada cita relaciona un profesional y un servicio, registra los datos del paciente y conserva el nombre y precio del servicio al reservar. Los servicios retirados y las citas canceladas se mantienen para preservar el historial. La confirmación bloquea las escrituras de SQLite antes de comprobar cruces y guardar, para evitar reservas simultáneas sobre el mismo bloque.

## Pruebas

Las pruebas automatizadas usan bases temporales y cubren reservas, solapamientos de profesional y paciente, reconfirmación de precios, permisos, cancelación, persistencia, aceptación/versionado de TyC, migración e inicio rápido. Las de frontend verifican renderizado y manejadores del formulario con un planificador de hooks de prueba; **no sustituyen un recorrido interactivo en navegador**.

Para una revisión manual breve:

1. Desde el perfil público, pulsa **Agendar** en un servicio y luego en un profesional: comprueba la preselección y que puedes cambiarla. El botón genérico **Agendar una cita** debe abrir el formulario vacío. Reserva con datos ficticios y un RUT con dígito verificador válido; selecciona una fecha del próximo mes, lee y acepta los TyC y comprueba la confirmación.
2. Reserva con Mateo Reyes y entra como miembro: debe ver y poder reagendar o cancelar esa cita, pero no las de otros profesionales. Comprueba que al reagendar cambia el horario y se libera el anterior.
3. Cambia al limitado: debe consultar todas las citas, servicios y configuración sin modificar nada. Como administrador, verifica edición del centro y gestión del catálogo.
4. Cancela una cita y comprueba que el bloque vuelve a ofrecerse; detén y reinicia la demo para verificar que conserva los cambios.

El inicio rápido fue probado en Linux. Las instrucciones de macOS y Windows se incluyen para esos entornos, pero no se han ejecutado allí.

## ¿Quieres destacar? — Propuesta de mejora para WhatsApp

El PDF y el prototipo corresponden a la sección opcional **«¿Quieres destacar?» de la prueba**, que propone detectar una necesidad real de un usuario de una aplicación conocida y mostrar una mejora sencilla. Son material complementario e independiente de la aplicación de agendamiento de este repositorio.

- **[Presentación y contexto (PDF)](WhatsApp_%20Recordatorios%20Nativos%20desde%20Mensajes.pdf):** explica la conversación de origen, el problema detectado y la solución propuesta.
- **[Prototipo interactivo (HTML)](prototipo_interactivo_recordatorios_whatsapp.html):** muestra el flujo para crear un recordatorio, elegir fecha y hora y consultar la confirmación.

**Cómo probarlo:** abre `prototipo_interactivo_recordatorios_whatsapp.html` directamente en tu navegador; no requiere iniciar la aplicación de citas. Desde GitHub, descarga el archivo HTML y ábrelo localmente, ya que la vista del repositorio muestra su código, no el prototipo en ejecución. Pulsa **Crear recordatorio**, elige fecha y hora y pulsa **Guardar recordatorio**.

Es un prototipo conceptual: no está integrado con WhatsApp ni programa notificaciones reales.
