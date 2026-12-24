# CNCjs

Siga desde Gladys las fresadoras CNC, routers y láseres que controla
[CNCjs](https://cnc.js.org/): estado de la máquina, posiciones, progreso del
trabajo, tiempo restante y disparadores de escena cuando un trabajo empieza,
se pausa, termina o cuando la máquina pasa a alarma. Controladores Grbl,
Smoothieware, TinyG, g2core y Marlin, tal como los controla CNCjs.

Desarrollada sin el hardware: sus comentarios son bienvenidos. Se ha probado
contra un CNCjs 1.14.2 real que controla un Grbl 1.1 simulado.

> **Seguridad.** Una máquina CNC o un láser puede herir, provocar un incendio
> o dañarse. Gladys nunca inicia un trabajo. El control remoto (pausa,
> reanudación, parada) está desactivado por defecto: permítalo solo si nadie
> puede resultar herido cuando el husillo o el láser vuelvan a arrancar, y no
> confíe nunca en Gladys como parada de emergencia: use la de la máquina.

## Requisitos previos

- Un CNCjs reciente (probado con la 1.14.2; la API que usa existe desde 2019), accesible desde Gladys en su red (puerto 8000 por
  defecto).
- El puerto serie de su máquina **abierto en CNCjs** (widget Conexión, luego
  Abrir). Sigue abierto cuando cierra el navegador. La integración solo lee
  los puertos que CNCjs tiene abiertos: nunca abre ni cierra ninguno.
- Si CNCjs tiene cuentas de usuario (Ajustes, Cuentas de usuario), un nombre
  de usuario y su contraseña. Sin cuentas, no se necesita nada.

## Configuración

| Campo                                | Función                                                                                                                                                           |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dirección de CNCjs                   | La dirección con la que abre CNCjs: `192.168.1.20` (se añade el puerto 8000), `192.168.1.20:8080` o una dirección `http://…` completa detrás de un proxy inverso. |
| Nombre de usuario, contraseña        | Solo si CNCjs tiene cuentas de usuario.                                                                                                                           |
| Permitir pausa, reanudación y parada | Desactivado por defecto (solo lectura). Activado: botón de pausa del dispositivo, botones del widget y acción de escena.                                          |
| Idioma                               | Idioma de los nombres de las funciones (fijados al añadir el dispositivo) y de los textos de la integración.                                                      |

**Probar la conexión** lista las máquinas conectadas en CNCjs, su estado y su
trabajo.

La integración lee CNCjs cada 2 segundos (unos kilobytes en su red) mientras
responde, y cada 10 segundos si no. CNCjs no tiene cuota.

## El dispositivo máquina

Cada puerto serie abierto en CNCjs se convierte en un dispositivo en la
pestaña Descubrimiento, con el nombre del puerto (`CNCjs ttyUSB0`). Una
máquina apagada (puerto cerrado) conserva su dispositivo: muestra
Desconectada. Use en CNCjs la ruta `/dev/serial/by-id/…` del puerto si su
máquina pasa a veces de `ttyUSB0` a `ttyUSB1`: el dispositivo sigue la ruta
del puerto.

| Función                              | Contenido                                                                                                                                            |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Estado                               | En reposo, En marcha, En pausa, Desplazamiento manual, Alarma, Puerta abierta, Búsqueda de origen, Modo de comprobación, En suspensión, Desconectada |
| Archivo G-code                       | Nombre del archivo cargado                                                                                                                           |
| Conectada a CNCjs                    | 1 mientras CNCjs tiene el puerto abierto                                                                                                             |
| Progreso del trabajo                 | Porcentaje de líneas confirmadas por el controlador; 100 % una vez completado                                                                        |
| Líneas enviadas, Líneas del trabajo  | Líneas enviadas por CNCjs y tamaño del trabajo                                                                                                       |
| Tiempo transcurrido, Tiempo restante | En minutos; tiempo restante estimado por CNCjs                                                                                                       |
| Posición de máquina X, Y, Z          | En milímetros (convertidos cuando Grbl informa en pulgadas)                                                                                          |
| Posición de trabajo X, Y, Z          | En milímetros                                                                                                                                        |
| Pausa                                | Solo con el control remoto permitido: pausa el trabajo en curso                                                                                      |

Mientras la máquina se mueve, las posiciones y el contador de líneas se
envían como mucho cada 15 segundos (Gladys acepta 300 estados por minuto); se
envían en cuanto se detiene.

## Widget del panel

**Máquina CNCjs** muestra el progreso del trabajo, el tiempo restante y la
posición de trabajo en mosaicos en directo, el estado, el archivo, el motivo
de la pausa (pausa del programa M0, cambio de herramienta M6, error, puerta),
las líneas, el tiempo transcurrido y la hora prevista de fin. Con el control
remoto permitido, ofrece los botones adecuados: Pausar y Detener en marcha,
Reanudar y Detener en pausa. Reanudar y Detener piden confirmación. Los
mosaicos de posición y los botones se pueden ocultar en los ajustes del
widget.

## Disparadores de escena

| Disparador        | Cuándo                                           | Filtros                                                                   | Variables                                             |
| ----------------- | ------------------------------------------------ | ------------------------------------------------------------------------- | ----------------------------------------------------- |
| Trabajo iniciado  | Empieza un trabajo                               | Máquina                                                                   | machine, file                                         |
| Trabajo terminado | Termina un trabajo                               | Máquina, resultado (completado, detenido, interrumpido)                   | machine, file, outcome, duration, duration_minutes    |
| Trabajo en pausa  | Se pausa un trabajo, o el controlador lo retiene | Máquina, motivo (usuario, programa, cambio de herramienta, error, puerta) | machine, file, reason, message (línea G-code o error) |
| Máquina en alarma | El controlador pasa a alarma                     | Máquina                                                                   | machine, file                                         |

«Interrumpido» significa que el puerto serie se cerró durante el trabajo
(máquina apagada, cable desconectado). Un corte breve de red entre Gladys y
CNCjs no es un evento: el trabajo se compara de nuevo cuando CNCjs responde.

## Acciones de escena

**Pausar, reanudar o detener un trabajo CNC** (solo con el control remoto
permitido): la pausa es el botón Pausa de CNCjs (un feed hold), la
reanudación su botón Reanudar (un cycle start), la parada su botón Stop (feed
hold y luego reinicio por software). La acción falla, con un mensaje, cuando
no hay nada que pausar, reanudar o detener, cuando la máquina está en alarma
o su puerta abierta, o cuando CNCjs no muestra el resultado en 5 segundos.

## Ejemplos de escenas

- Trabajo iniciado: encender la aspiración y la iluminación del taller.
  Trabajo terminado: apagarlas dos minutos después.
- Trabajo en pausa con el motivo «cambio de herramienta»: enviar un mensaje
  «Cambie la herramienta de {{machine}}».
- Máquina en alarma: enviar un mensaje y apagar el enchufe de la asistencia
  de aire del láser.

## Solución de problemas

- **CNCjs no responde**: compruebe la dirección en un navegador desde el
  equipo de Gladys. CNCjs escucha en todas las direcciones cuando se inicia
  con `--host 0.0.0.0`.
- **CNCjs ha rechazado la dirección de Gladys**: CNCjs solo acepta
  direcciones de red privada, salvo si el acceso remoto está permitido en sus
  ajustes.
- **CNCjs ha rechazado el nombre de usuario o la contraseña**: la cuenta debe
  estar activada en CNCjs (Ajustes, Cuentas de usuario).
- **Ningún dispositivo**: abra el puerto serie de la máquina en CNCjs y luego
  lance una búsqueda en la pestaña Descubrimiento.
- **Un comando falla con «CNCjs no ha confirmado el comando»**: mire la
  máquina y la consola de CNCjs antes de volver a intentarlo.
- Registros: en Gladys, Integraciones, CNCjs, Registros. `LOG_LEVEL=debug`
  muestra cada lectura.

## Límites

- Ni inicio de trabajo, ni desplazamiento manual, ni búsqueda de origen, ni
  G-code desde Gladys, a propósito.
- Solo X, Y y Z (sin ejes rotativos A, B, C).
- La pausa y la parada actúan como los botones de CNCjs, que dependen del
  controlador: Grbl y TinyG detienen el movimiento enseguida (la parada luego
  reinicia el controlador); Smoothieware se suspende en la pausa, pero su
  parada deja terminar los movimientos ya enviados; Marlin solo deja de enviar
  líneas, los movimientos ya enviados terminan, con el husillo o el láser
  encendido.
- Una parada durante los últimos movimientos de un trabajo puede contarse como
  completada: CNCjs da un trabajo por terminado en cuanto el controlador ha
  confirmado su última línea.
- Marlin no informa ni del estado ni de la posición de máquina: su estado
  viene del trabajo.
- La integración consulta CNCjs: un evento de menos de 2 segundos (una pausa
  reanudada enseguida) puede pasar desapercibido.
- Probada con un Grbl simulado, no con una máquina real: sus comentarios son
  bienvenidos.

Sin relación con el proyecto CNCjs.
