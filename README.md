# Encuadrado Centros

Aplicación web en desarrollo para agendar servicios con profesionales asociados a un centro. Los pacientes podrán reservar una cita eligiendo el servicio que necesitan o al profesional de su preferencia. El equipo del centro podrá consultar su agenda y administrar el perfil público según los permisos asignados a cada cuenta.

**Estado actual:** se puede reservar sin cuenta [por servicio (H1, #1)](https://github.com/DAVstudy/encuadrado-centros/issues/1) o [por profesional (H3, #3)](https://github.com/DAVstudy/encuadrado-centros/issues/3). El equipo consulta esas citas en la [agenda interna (H2, #2)](https://github.com/DAVstudy/encuadrado-centros/issues/2) según su rol (RN-02). El administrador puede editar el [perfil y horario (H4, #4)](https://github.com/DAVstudy/encuadrado-centros/issues/4) y gestionar el [catálogo (H5, #5)](https://github.com/DAVstudy/encuadrado-centros/issues/5). El equipo puede [cancelar citas (H6, #10)](https://github.com/DAVstudy/encuadrado-centros/issues/10) según su rol.

## Instalación

Usa Python 3.13 y Node.js 24 con npm. Ejecuta los comandos desde la raíz del repositorio.

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
npm --prefix frontend ci
```

Para habilitar las reservas y el panel, configura estas variables en la terminal donde iniciarás Flask:

```sh
export ENCUADRADO_SECRET_KEY="$(python -c 'import secrets; print(secrets.token_hex(32))')"
export ENCUADRADO_PATIENT_RUT_KEY="$(python -c 'import secrets; print(secrets.token_hex(32))')"
export ENCUADRADO_DEMO_PASSWORD="$(python -c 'import secrets; print(secrets.token_urlsafe(18))')"
```

Usa los valores solo en tu entorno local; no los guardes en Git. Conserva la misma clave de sesión entre reinicios si quieres mantener las sesiones. Las cuentas demo se crean solo si faltan y guardan hashes; cambiar `ENCUADRADO_DEMO_PASSWORD` no cambia las contraseñas ya guardadas. Usa una base nueva para otra demo sin tocar las reservas de la anterior. No habilites estas cuentas con contraseña compartida en un entorno público. Para probar detrás de HTTPS, configura `ENCUADRADO_SECURE_COOKIE=1`.

Usa la misma `ENCUADRADO_PATIENT_RUT_KEY` para todos los procesos y reinicios que compartan la base. Sin ella no se pueden confirmar citas; reemplazarla impide comparar los RUT nuevos con los identificadores anteriores. Es independiente de la clave de sesión.

Si una reserva con RUT válido devuelve `503 booking_unavailable`, comprueba que `ENCUADRADO_PATIENT_RUT_KEY` esté configurada **en la misma terminal o proceso que ejecuta Flask**, y reinicia el servidor conservando el valor que corresponda a esa base. No cambies la clave para intentar resolver errores de validación del RUT: eso rompe la comparación con reservas anteriores.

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

Abre <http://127.0.0.1:5000>. Flask sirve `frontend/dist/index.html`, sus archivos estáticos y la API desde el mismo origen. No necesitas tener Vite en ejecución. El servidor de desarrollo de Flask solo se usa para comprobaciones locales, no para publicar la aplicación.

## Probar una reserva

1. Abre `/centros/centro-bienestar` (también puedes entrar por `/`) y pulsa **Agendar**. La pantalla `/agendar` contiene el formulario y también puede abrirse directamente. La demo incluye cinco servicios y tres profesionales.
2. En **Deseas reservar por:**, la opción **Por servicio** aparece primero y está marcada por defecto. Elige un servicio y luego un profesional, o cambia a **Por profesional** para elegir primero a quién quieres ver y luego un servicio activo del centro (RN-03).
3. Elige una fecha del próximo mes calendario y una hora disponible. El horario inicial es de 09:00 a 18:00 todos los días, en hora local del centro; el administrador puede cambiarlo.
4. Ingresa datos de contacto ficticios y un RUT con dígito verificador válido; luego confirma. Si el bloque se ocupó o el RUT ya tiene una cita activa que se cruza, puedes elegir otra hora sin volver a ingresar tus datos.

Si el horario elegido se cruza total o parcialmente con otra cita activa del RUT declarado, el aviso dice «El horario que elegiste se cruza con otra cita que ya tienes agendada». Si se ocupó la agenda del profesional, se mantiene el aviso de horario no disponible.

Si el precio cambió desde que abriste el formulario, la cita no se guarda. Revisa el precio actualizado en el servicio seleccionado y en el aviso; vuelve a confirmar si estás de acuerdo. Los datos ingresados se conservan y el botón solo dice «Confirmar cita».

Al desplegar este cambio, publica frontend y API juntos. Recarga los formularios abiertos antes del despliegue: la API ahora exige que la confirmación incluya `expected_price_clp`, el precio entero en CLP que se mostró al paciente.

La reserva pública no requiere una sesión. Para comparar los RUT declarados, Flask solo guarda un identificador derivado con la clave del servidor; eso no verifica la identidad. Las citas antiguas sin identificador siguen ocupando la agenda del profesional. Flask crea `instance/booking.sqlite3` al iniciar; el archivo queda fuera de Git y conserva las citas entre reinicios. H2 añade la tabla de cuentas sin modificar las reservas anteriores. Para usar otra base, configura `ENCUADRADO_DATABASE` con una ruta absoluta en un directorio escribible. Si falla la inicialización de la base de reservas, su API devuelve `503` hasta corregir el problema y reiniciar Flask; `/api/health` sigue comprobando que Flask responde.

## Verificar reserva pública → agenda

Al cerrar sesión, Flask revoca la sesión actual en SQLite. Las sesiones caducan a las ocho horas.

| Correo de demostración | Profesional | Agenda disponible |
| --- | --- | --- |
| `admin@demo.test` | Elena Vidal | Todas las citas y el profesional que atiende cada una |
| `miembro@demo.test` | Mateo Reyes | Solo sus citas |
| `limitado@demo.test` | Inés Silva | Todas las citas, servicios y configuración del centro, en modo de solo lectura |

1. Crea una reserva pública con Mateo Reyes usando datos ficticios.
2. Abre **Agenda interna** (`/agenda`). Sin sesión te lleva a `/iniciar-sesion`. Entra como miembro con la contraseña usada al crear la demo (`echo "$ENCUADRADO_DEMO_PASSWORD"` en la terminal de Flask si sigues usando el valor inicial). Comprueba la identidad de la sesión, el rol, paciente, fecha, hora y servicio. La tabla ya no muestra correo, teléfono ni una columna de estado.
3. Cierra sesión y entra como limitado: debe aparecer la reserva de Mateo junto con las de los demás profesionales, identificando quién atiende. Abre **Servicios** y **Configuración**: puedes consultar sus datos, pero no hay formularios ni controles para crear, editar, retirar, guardar o cancelar citas.
4. Cierra sesión y entra como administrador: deben aparecer ambas citas, cada una con el profesional correspondiente. Cierra sesión y vuelve a abrir `/agenda`: debe pedir acceso otra vez.

El acceso y la agenda usan la misma identidad visual naranja que el perfil público. En pantallas estrechas, la tabla conserva sus encabezados y permite desplazamiento horizontal dentro de una región enfocable por teclado; las columnas y acciones visibles siguen dependiendo del rol y de los datos entregados por el servidor.

El administrador y el limitado navegan entre **Citas**, **Servicios** y **Configuración** desde la barra lateral, adaptada a navegación compacta en móvil. El limitado consulta las tres secciones sin modificar datos; el miembro solo accede a sus citas. Las secciones se ocultan sin desmontarse, para conservar los borradores del administrador al cambiar de vista. La API también bloquea las modificaciones del limitado; su agenda no incluye correo ni teléfono de pacientes.

Todos los perfiles ven «Vigente» o «Cancelada» debajo del servicio, sin una columna nueva de estado. El perfil limitado sigue sin acciones de cancelación. En el catálogo, **Editar** usa naranja claro y **Retirar** rojo; la distinción es visual y conserva las operaciones y confirmaciones existentes.

La sesión muestra nombre, rol y retrato local usando `professional_id`, un campo adicional de las respuestas autenticadas de sesión. Es el identificador real del profesional, no una asociación por nombre o rol. Si falta una imagen válida se muestran iniciales. Reinicia Flask al incorporar este cambio de API; conserva las claves de tu base de demo existente.

### Editar el perfil y el horario

1. Entra en `/agenda` como administrador y abre **Configuración** para editar el perfil y horario del centro.
2. Cambia el nombre, la descripción (hasta 400 caracteres) y el horario diario. Guarda los cambios.
3. Abre `/centros/centro-bienestar`: la URL es la misma, pero muestra los nuevos datos y ofrece horas según el nuevo horario. Las citas previas siguen en la agenda.

### Gestionar el catálogo de servicios

1. Entra en `/agenda` como administrador y abre **Servicios**. Pulsa **Crear servicio** para abrir el panel del formulario; **Editar** abre el mismo panel para un servicio existente. Ingresa nombre, precio entero en CLP (puede ser 0) y duración entera en minutos (mayor que 0).
2. Abre el perfil público y reserva el servicio. Edita su nombre, precio o duración desde la agenda; al volver a abrir el perfil, las nuevas reservas usan los datos actualizados. Si la duración no cabe en el horario, no se ofrecen horas para ese servicio.
3. Retira el servicio: desaparece del perfil y ya no puede reservarse. Las citas anteriores siguen en la agenda y conservan su horario, nombre y precio originales.

El inicio de cada bloque se calcula cada 15 minutos a partir de la hora de apertura. Las cuentas de miembro y limitado no tienen acceso a la edición.

### Cancelar una cita

1. Entra en `/agenda`. El administrador ve todas las citas del centro y puede cancelar cualquiera; el miembro solo ve y cancela las suyas; el limitado no tiene la acción.
2. Pulsa **Cancelar** en una cita vigente (la **×** en móvil, con la misma etiqueta accesible) y confirma. La fila permanece diferenciada en el historial y conserva sus datos originales, sin una columna adicional de estado ni posibilidad de cancelarla de nuevo. La hora se presenta debajo de la fecha.
3. Abre el perfil público: la hora cancelada vuelve a ofrecerse si cumple las reglas vigentes de fecha, horario y solapamiento.

## Verificación

```sh
node --test frontend/tests/*.test.mjs
python -m pytest -q
npm --prefix frontend run build
```

### Perfil público (H7, primer bloque)

El perfil público usa una paleta naranja y muestra el centro, el equipo y los servicios con sus precios y duraciones desde Flask. Las imágenes locales del centro y los retratos son material ficticio generado con IA para la demo; no representan identidades verificadas. Los profesionales sin retrato disponible muestran sus iniciales, también si falla la carga de la imagen.

Los botones «Agendar» abren `/agendar`, sin seleccionar automáticamente un servicio o profesional. El perfil ya no contiene el formulario al pie: muestra un botón hacia esa pantalla. El acceso y la agenda mantienen sus propias rutas. No se incorporan datos ni lógica de reservas del prototipo visual.

En móvil, la cabecera muestra el logo y los iconos de servicios, profesionales, reserva y acceso del equipo; los enlaces conservan sus nombres accesibles. En escritorio muestra sus etiquetas. La presentación del centro está separada en `PublicHero.tsx`, con un título centrado de `2rem` en pantallas pequeñas. Las tarjetas de servicios ocupan el espacio disponible de cada fila y las del equipo centran su contenido. La tipografía usa una única familia del sistema en todo el perfil público.

Los componentes del perfil están agrupados en `frontend/src/components/public-profile/`, junto con sus estilos y tipos. `PublicProfile.tsx` compone `PublicHeader`, `PublicHero`, `ServicesSection` y `ProfessionalsSection`. Cada sección recibe sus datos por propiedades. Los retratos, las iniciales y el respaldo ante errores se comparten con el panel mediante `components/shared/ProfessionalAvatar.tsx`; los tipos del perfil viven en `types.ts`. Las imágenes se mantienen en `frontend/src/assets/`.

Para revisar este bloque, abre `/centros/centro-bienestar` en escritorio y móvil. Comprueba las tarjetas, precios, duración, horario y navegación. Las pruebas de renderizado no sustituyen esta comprobación en navegador.

### Pantalla de agendamiento (H7, formulario)

`frontend/src/components/booking/` contiene `BookingPage`, el controlador `BookingForm` y sus componentes de selección, horario, contacto y resumen, junto con tipos y estilos. `main.tsx` sigue cargando el perfil desde Flask y distingue la nueva ruta de las pantallas existentes. Las rutas públicas y el formato CLP se comparten desde `frontend/src/lib/public-center.ts`.

El formulario presenta tres secciones numeradas: servicio o profesional, fecha y hora, y datos del paciente. No es un asistente con navegación entre pantallas: las secciones se habilitan según la selección. Los horarios usan controles de opción única con las horas devueltas por Flask; no se simula disponibilidad. El resumen aparece al lado en escritorio y antes de confirmar en móvil, y refleja el precio mostrado, incluso después de una reconfirmación.

La primera sección pregunta cómo quieres comenzar. Los selectores mantienen la misma altura y recortan el texto largo en el control cerrado, sin perder el valor completo del menú o del resumen. Usan una mejora progresiva donde el navegador admite `appearance: base-select`; en otros navegadores se conserva el control clásico, cuya ventana puede variar según el sistema. Se muestran hasta 15 horas inicialmente. «Ver más horarios», sin cantidades, revela las restantes; el mismo control pasa al final y muestra «Ver menos». Al contraer no se borra la hora seleccionada.

Las reglas no cambian: siguen disponibles ambos caminos de reserva y la validación de RUT, solapamientos y precios. Se conservan los datos dentro del flujo al corregir un conflicto; navegar a otra página o recargar inicia un formulario nuevo. El botón sigue diciendo «Confirmar cita», sin repetir el importe, y se deshabilita mientras se envía la confirmación.

Después de confirmar, solo el encabezado ofrece «Agendar otra cita». La tarjeta inferior muestra los detalles con la misma presentación del resumen, usando servicio, profesional, fecha, intervalo, duración y precio de la confirmación del servidor. La acción del encabezado y el icono de reserva abren `/agendar` como un proceso nuevo. Antes de confirmar, el icono mantiene el enlace interno al formulario para no descartar los datos. El pie ocupa la parte inferior también cuando el contenido es corto.

Para comprobarlo, pulsa **Agendar** desde la portada o una tarjeta, abre `/agendar` directamente y recarga esa pantalla. Prueba ambos caminos, la selección de fecha y hora, el resumen y la confirmación. Verifica que un conflicto permita elegir otra hora sin perder los datos y que un precio modificado actualice también el resumen. Revisa el ancho móvil y el uso con teclado. El acceso y la agenda interna conservan sus rutas.

Las pruebas usan bases de datos temporales. Cubren el inicio y cierre de sesión, el aislamiento por profesional, la visibilidad de reservas públicas anteriores y nuevas, los conflictos de horario, la cancelación por rol y la liberación del horario cancelado.

Para verificar ambas entradas en el navegador, abre dos ventanas e inicia por servicio en una y por profesional en la otra. Elige el mismo servicio, profesional, día y hora en ambas. Confirma en la primera: en la segunda, la hora debe desaparecer tras intentar confirmar y los datos de contacto deben seguir disponibles al elegir otra hora.

## Reglas de negocio del MVP

Estas reglas describen el comportamiento previsto y sus identificadores permiten referenciarlas desde las historias y las pruebas.

| ID | Regla |
| --- | --- |
| RN-01 | El MVP opera con un solo centro. Cada profesional de la demo pertenece a ese centro. |
| RN-02 | El administrador y el limitado pueden consultar todas las citas del centro, sus servicios y su configuración. El miembro solo puede consultar sus propias citas. El limitado no puede modificar datos ni cancelar citas. |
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
| RN-13 | La cita cancelada permanece en el historial y deja de bloquear el horario. Su hora vuelve a ofrecerse solo si pasa las reglas vigentes de fecha, horario y solapamiento. El administrador puede cancelar cualquier cita del centro, el miembro solo las propias y el limitado ninguna. |
| RN-14 | Cambiar el horario, editar un servicio o retirarlo no altera las citas ya confirmadas. Cada cita conserva el inicio, el fin, el nombre y el precio del servicio registrados al reservar. Un servicio retirado deja de mostrarse en el catálogo público. |

### Flujos y supuestos

- **Idioma:** la aplicación se presenta en español. El MVP no incluye selector de idioma.
- **Perfil público:** el paciente puede empezar por el servicio o por el profesional. Ambos caminos convergen en el mismo selector de día y hora y en el mismo formulario. Se muestran las horas de un día a la vez y no se envían notificaciones. La URL se deriva del nombre inicial del centro.
- **Panel:** requiere iniciar sesión con correo y contraseña, permite cerrar sesión y muestra el rol activo. El limitado tiene acceso de lectura al centro completo (citas, servicios y configuración), no solo a la agenda del profesional asociado a su cuenta. Solo el administrador edita servicios y configuración; el miembro conserva la cancelación de sus propias citas.
- **Horario:** se usa el mismo horario de atención todos los días. La apertura y el cierre deben ocurrir dentro del mismo día calendario, entre las 00:00 y las 23:59, con la apertura estrictamente antes del cierre. No se admiten horarios que crucen la medianoche: por ejemplo, abrir a las 12:00 y cerrar a las 02:00 se rechaza porque ese cierre correspondería al día siguiente.
- **Fecha y hora de las reservas:** para el MVP, el mes reservable se calcula con la fecha local del servidor. Las horas de las citas se guardan y muestran tal como se eligen, sin conversión de zonas horarias.
- **Datos de demostración:** tres profesionales (uno por rol al activar las cuentas demo) y cinco servicios con duraciones variadas. Las citas de prueba se crean desde el flujo público.

### Deseables

El calendario visual, los términos y condiciones, el soporte multicentro y el alojamiento externo quedan fuera del MVP. Reagendar, cancelar desde el perfil público y enviar notificaciones tampoco forman parte de esta entrega.

## Decisiones técnicas y alcance

- **Un solo despliegue:** React con TypeScript y Vite se encarga de la interacción; Flask concentra la lógica de reservas y permisos y sirve el frontend compilado junto con `/api`. Los permisos se validan en Flask, no solo en la interfaz.
- **Persistencia:** SQLite local, sin servicio externo. Los datos del paciente se guardan con la reserva y la disponibilidad se calcula a partir del horario, la duración y las citas existentes. Para verificar RN-06 y RN-11, la confirmación adquiere el bloqueo de escritura de SQLite con `BEGIN IMMEDIATE` antes de consultar solapamientos; guarda la cita en la misma transacción.
- **Orden de entrega:** H1 cubre la reserva pública desde el servicio; H2 incorpora login, roles y agenda interna; H3 agrega la entrada por profesional; H4 incorpora la edición del perfil y horario del centro; H5 incorpora la gestión del catálogo; H6 incorpora la cancelación de citas.

Estas reglas se actualizarán junto con la implementación si cambia algún supuesto o decisión.
