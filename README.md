# Encuadrado Centros

Aplicación web en desarrollo para agendar servicios con profesionales asociados a un centro. Los pacientes podrán reservar una cita eligiendo el servicio que necesitan o al profesional de su preferencia. El equipo del centro podrá consultar su agenda y administrar el perfil público según los permisos asignados a cada cuenta.

**Estado actual — H0:** la interfaz React/Vite consulta `GET /api/health` de Flask y muestra **API reachable** cuando recibe `{"status":"ok"}`. Las reservas, las cuentas y la persistencia todavía no están implementadas. Las reglas que figuran más abajo describen el MVP previsto.

## Instalación

Usa Python 3.13 y Node.js 24 con npm. Ejecuta los comandos desde la raíz del repositorio.

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
npm --prefix frontend ci
```

## Desarrollo con Vite

Inicia Flask y déjalo en ejecución:

```sh
python -m flask --app backend run --debug
```

En otra terminal, ejecuta `npm --prefix frontend run dev` y abre <http://127.0.0.1:5173>. Vite reenvía las solicitudes a `/api` a Flask en el puerto `5000` sin quitar el prefijo. El frontend usa una URL relativa para la API en ambos modos.

## Servir el frontend compilado solo con Flask

Detén los procesos de desarrollo de Vite y Flask. Luego ejecuta:

```sh
npm --prefix frontend run build
python -m flask --app backend run
```

Abre <http://127.0.0.1:5000>. Flask sirve `frontend/dist/index.html`, sus archivos estáticos y `/api/health` desde el mismo origen. No necesitas tener Vite en ejecución. El servidor de desarrollo de Flask solo se usa para comprobaciones locales, no para publicar la aplicación.

## Verificación

```sh
python -m pytest -q
```

Con cualquiera de los dos modos en ejecución, abre la página de inicio y comprueba que muestre **API reachable**. También puedes consultar directamente la API con `curl -fsS http://127.0.0.1:5173/api/health` si usas Vite, o con `curl -fsS http://127.0.0.1:5000/api/health` si usas solo Flask.

## Reglas de negocio del MVP

Estas reglas describen el comportamiento previsto y sus identificadores permiten referenciarlas desde las historias y las pruebas.

| ID | Regla |
| --- | --- |
| RN-01 | El MVP opera con un solo centro. Cada profesional de la demo pertenece a ese centro. |
| RN-02 | El administrador puede consultar todas las citas del centro. El miembro y el limitado solo pueden consultar las propias. El limitado no puede realizar cambios. |
| RN-03 | Todos los profesionales del centro ofrecen todos sus servicios activos. |
| RN-04 | Para confirmar una cita se requiere un profesional, un servicio activo del mismo centro y el nombre, correo y teléfono del paciente. El paciente no necesita una cuenta. |
| RN-05 | La cita debe comenzar y terminar dentro del horario del centro. Los inicios posibles se ofrecen cada 15 minutos; no se exige un descanso entre citas. |
| RN-06 | Dos citas del mismo profesional no pueden solaparse. Una puede comenzar justo cuando termina la anterior. |
| RN-07 | Dos profesionales distintos pueden atender simultáneamente. |
| RN-08 | Solo se pueden reservar horas futuras dentro del mes calendario siguiente. |
| RN-09 | Un servicio debe tener nombre, precio entero no negativo en CLP y duración positiva en minutos. |
| RN-10 | Solo el administrador del centro puede modificar el perfil, el horario y el catálogo. La descripción del centro admite hasta 400 caracteres. |
| RN-11 | Mostrar una hora disponible no la reserva. Al confirmar, el servidor vuelve a validar el bloque y guarda la cita de forma atómica. Si el bloque ya no está disponible, el paciente puede elegir otro sin volver a ingresar sus datos. |
| RN-12 | Los cambios del centro se reflejan en el perfil público y, cuando corresponda, en la disponibilidad de nuevas reservas. Renombrar el centro no cambia su URL. |
| RN-14 | Cambiar el horario, editar un servicio o retirarlo no altera las citas ya confirmadas. Cada cita conserva el inicio, el fin, el nombre y el precio del servicio registrados al reservar. Un servicio retirado deja de mostrarse en el catálogo público. |

### Flujos y supuestos

- **Perfil público:** el paciente puede empezar por el servicio o por el profesional. Ambos caminos convergen en el mismo selector de día y hora y en el mismo formulario. Se muestran las horas de un día a la vez y no se envían notificaciones. La URL se deriva del nombre inicial del centro.
- **Panel:** requiere iniciar sesión con correo y contraseña, permite cerrar sesión y muestra el rol activo. El supuesto detrás de RN-02 es que el limitado es un profesional con acceso de solo lectura a su propia agenda, no un inspector del centro.
- **Horario:** se usa el mismo horario de atención todos los días, sin conversión de zonas horarias.
- **Datos de demostración:** tres profesionales con cuenta (uno por rol), al menos cinco servicios con duraciones variadas y al menos una cita futura ficticia por profesional.

### Deseables

**RN-13 — Cancelación:** si se implementa, la cita cancelada permanece en el historial y deja de bloquear el horario. El administrador puede cancelar cualquier cita del centro, el miembro solo las propias y el limitado ninguna.

La cancelación es el primer extra previsto. El calendario visual, los términos y condiciones, el soporte multicentro y el alojamiento externo también quedan fuera del MVP.

## Decisiones técnicas y alcance

- **Un solo despliegue:** React con TypeScript y Vite se encarga de la interacción; Flask concentra la lógica de reservas y permisos y sirve el frontend compilado junto con `/api`. Los permisos se validan en Flask, no solo en la interfaz.
- **Persistencia prevista:** SQLite local para evitar que la instalación requiera un servicio externo. Los datos de demostración se inicializan sin sobrescribir los cambios al reiniciar la aplicación. El rol pertenece a la relación entre una cuenta y un centro. Los datos del paciente se guardan con la reserva, y la disponibilidad se calcula a partir del horario, la duración y las citas existentes; no se guarda como una lista de bloques.
- **Orden de entrega:** primero una reserva pública que aparezca en la agenda autorizada; después, el segundo punto de entrada al flujo y la edición del centro y el catálogo. Para verificar RN-06 y RN-11, una prueba de integración deberá comprobar que dos confirmaciones concurrentes para el mismo bloque dejan una sola cita guardada.

Estas reglas se actualizarán junto con la implementación si cambia algún supuesto o decisión.
