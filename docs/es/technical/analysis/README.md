---
id: ANA
status: draft
origin: code
sourceOfTruth: code
---

# Análisis

## Clases de análisis

![Clases de análisis](./class-diagram.svg)

Estereotipos: `<<boundary>>` interfaz, `<<control>>` coordinación, `<<entity>>` información del dominio.

| Clase | Estereotipo | Responsabilidad |
| --- | --- | --- |
| API HTTP | frontera | Las rutas a las que llaman aplicaciones y operadores con una clave o un token. |
| Direcciones públicas | frontera | Las rutas que no necesitan clave: la dirección de un permiso, una subida a través del servicio y los avisos de los proveedores. |
| Entrada de órdenes | frontera | Toma las órdenes del bus de mensajes, las comprueba y convierte cada una en un trabajo. |
| Guardián de acceso | control | Comprueba la clave o el token, el alcance de la ruta y las bibliotecas que la identidad puede ver, y registra cada rechazo. |
| Gestor de bibliotecas | control | Registra bibliotecas, comprueba sus ajustes y credenciales, e inicia sincronizaciones. |
| Gestor de archivos | control | Crea, lista, cambia y borra archivos, y convierte los lotes grandes en tareas. |
| Guardián del estado del archivo | control | Aplica a un archivo lo que dice un proveedor y publica solo lo que cambió. |
| Gestor de permisos | control | Emite, cuenta y revoca permisos de lectura. |
| Gestor de adjuntos | control | Escribe adjuntos con sus condiciones y guarda sus fichas. |
| Sincronizador | control | Lee una biblioteca página a página y pone sus registros al día. |
| Ejecutor de órdenes | control | Ejecuta una orden una sola vez y escribe su única respuesta. |
| Trabajador | control | Toma trabajos de la cola, los ejecuta, los reintenta y registra los fallos. |
| Pasarela de proveedores | control | Habla con el proveedor de una biblioteca mediante su módulo, con límites, reintentos y un registro de cada llamada. |
| Buzón de salida de eventos | control | Escribe cada evento en la transacción de su cambio; un proceso aparte lo publica. |
| Library, File, Attachment, Read grant, Task, Job, Order, Event | entidad | La información guardada. |

## Realizaciones de los casos de uso

| ID | Caso de uso | Colaboración |
| --- | --- | --- |
| UC-001 | [Registrar y mantener una biblioteca](./use-cases/registerLibrary/README.md) | [colaboración](./use-cases/registerLibrary/collaboration.svg) |
| UC-002 | [Subir un archivo](./use-cases/uploadFile/README.md) | [colaboración](./use-cases/uploadFile/collaboration.svg) |
| UC-003 | [Buscar, cambiar y borrar archivos](./use-cases/manageFiles/README.md) | [colaboración](./use-cases/manageFiles/collaboration.svg) |
| UC-004 | [Compartir un archivo con un permiso de lectura](./use-cases/shareFile/README.md) | [colaboración](./use-cases/shareFile/collaboration.svg) |
| UC-005 | [Leer un archivo con un permiso](./use-cases/readSharedFile/README.md) | [colaboración](./use-cases/readSharedFile/collaboration.svg) |
| UC-006 | [Guardar los adjuntos de un archivo](./use-cases/keepAttachments/README.md) | [colaboración](./use-cases/keepAttachments/collaboration.svg) |
| UC-007 | [Sincronizar una biblioteca](./use-cases/synchroniseLibrary/README.md) | [colaboración](./use-cases/synchroniseLibrary/collaboration.svg) |
| UC-008 | [Recibir un aviso del proveedor](./use-cases/receiveProviderNotice/README.md) | [colaboración](./use-cases/receiveProviderNotice/collaboration.svg) |
| UC-009 | [Operar el servicio](./use-cases/operateService/README.md) | [colaboración](./use-cases/operateService/collaboration.svg) |
| UC-010 | [Pedir un permiso de lectura por el bus](./use-cases/orderReadGrant/README.md) | [colaboración](./use-cases/orderReadGrant/collaboration.svg) |
| UC-011 | [Pedir un adjunto por el bus](./use-cases/orderAttachment/README.md) | [colaboración](./use-cases/orderAttachment/collaboration.svg) |
