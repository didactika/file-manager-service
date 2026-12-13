---
title: Casos de uso
summary: Quién usa el servicio y para qué, en nueve casos de uso, con las reglas de negocio que rigen cada uno.
order: 20
---

# Casos de uso

Este documento enumera quién usa el servicio, los nueve casos de uso y las reglas que los rigen. Las reglas se numeran de `BR-1` a `BR-9`; [Trazabilidad](../implementation/traceability.md) lleva cada una al código y a las pruebas.

| Actor | Quién |
|---|---|
| Aplicación | Un programa con una clave de servicio o un token que guarda y gestiona archivos |
| Operador | Quien opera el servicio: registra bibliotecas, fija credenciales, vigila la cola |
| Otro sistema | Quien tiene un permiso de lectura y lee un archivo con él, sin ninguna otra credencial |
| Servicio que envía órdenes | Un servicio que envía órdenes por el bus de mensajes y escucha las respuestas |
| Proveedor | El proveedor de almacenamiento, cuando envía avisos firmados |

![Los actores del servicio y los casos de uso en los que participa cada uno](./use-cases.svg)

## Resumen

| Id | Caso de uso | Actor | Reglas |
|---|---|---|---|
| UC-1 | Registrar una biblioteca y fijar sus credenciales | Operador | El módulo de proveedor debe estar activado; su módulo comprueba los ajustes; las credenciales se comprueban con el proveedor antes de guardarlas, y nunca se devuelven |
| UC-2 | Subir un archivo | Aplicación | El permiso caduca; el contenido va directamente al proveedor cuando el módulo puede firmar; un archivo solo pasa a estar disponible cuando el proveedor tiene el contenido |
| UC-3 | Buscar, cambiar y borrar archivos | Aplicación | Solo las bibliotecas que la identidad puede ver; un cambio publica solo lo que cambió; los lotes de más de 100 se convierten en una tarea |
| UC-4 | Compartir un archivo con un permiso de lectura | Aplicación, otro sistema | Solo un archivo disponible; el token se guarda como huella; la caducidad, los usos y la revocación se comprueban en una sola sentencia |
| UC-5 | Guardar adjuntos | Aplicación | Escrituras condicionales; un lote informa de cada elemento; el contenido, en el proveedor; el servicio guarda la ficha |
| UC-6 | Sincronizar una biblioteca | Operador | Solo bajo demanda; adopta los archivos desconocidos; publica solo las diferencias reales; nunca trae de vuelta un archivo borrado |
| UC-7 | Recibir un aviso de un proveedor | Proveedor | Firmado; solo es un indicio: el estado se lee del proveedor antes de publicar nada |
| UC-8 | Operar el servicio | Operador | Cola, métricas y estado de salud sin contenido; los trabajos fallidos publican `notification_generated` |
| UC-9 | Pedir un permiso de lectura o un adjunto a través del bus | Servicio que envía órdenes | Cada orden se ejecuta y se responde una vez; la dirección de un permiso se sella para su solicitante cuando se conoce su clave; un adjunto escrito por una persona solo se sustituye cuando la orden lo indica |

## UC-1 Registrar una biblioteca y sus credenciales

1. El operador lista los módulos del despliegue con `GET /v1/providers`.
2. Registra la biblioteca con su proveedor, su identificador externo, su nombre y sus ajustes. El módulo comprueba los ajustes; una biblioteca del módulo local se comprueba en el acto.
3. Fija las credenciales, como valores o como referencias a secretos montados. El servicio abre con ellas la biblioteca en el proveedor y solo las guarda si funciona: los valores, cifrados con la clave maestra; las referencias, como nombres.
4. Se publica `library_registered`.

## UC-2 Subir un archivo

1. La aplicación pide un archivo con su nombre y su tipo de medio.
2. El servicio lo reserva en el proveedor, firma un permiso de subida (o da una dirección propia cuando el módulo no puede firmar) y, en una sola transacción, escribe el archivo como `pending`, pone en cola su primera comprobación y escribe `file_created`.
3. La aplicación envía el contenido como indica el permiso, o el proveedor lo copia desde una dirección.
4. El servicio se entera de que ha llegado el contenido, por el final de una subida a través de él, por un aviso o por su propia comprobación, lee el estado del proveedor, pasa el archivo a `available` y publica `file_available`.

## UC-3 Buscar, cambiar y borrar archivos

La aplicación lista, lee, cambia y borra archivos, uno a uno o hasta 10,000 a la vez. Los lotes de más de 100 se convierten en una tarea que se sigue con `GET /v1/tasks/{uuid}`. Un borrado elimina también el contenido en el proveedor y deja una marca.

## UC-4 Compartir un archivo con un permiso de lectura

La aplicación crea un permiso para una variante de un archivo disponible, con una caducidad y un número de usos, y entrega su dirección a otro sistema. Cada uso redirige a una dirección que el proveedor ha firmado para unos pocos minutos, o transmite el contenido cuando el módulo no puede firmar. El permiso se puede revocar.

## UC-5 Guardar adjuntos

La aplicación guarda subtítulos, miniaturas y otros archivos pequeños de un archivo, con `If-None-Match` o `If-Match` para no sobrescribir nunca lo que no pretendía. Lee su ficha o su contenido, y los borra.

## UC-6 Sincronizar una biblioteca

El operador pide una sincronización. El `worker` lee el proveedor página a página, adopta lo que el servicio no conocía, pone al día los archivos conocidos, elimina al final lo que el proveedor ya no tiene y publica `library_synchronised`.

## UC-7 Recibir un aviso de un proveedor

El proveedor envía un aviso firmado. El servicio comprueba la firma y pone en cola un trabajo, y el trabajo lee del proveedor el estado del archivo y lo aplica.

## UC-8 Operar el servicio

El operador consulta el estado de salud, la cola por tipo de trabajo y las métricas de la última hora; recibe `notification_generated` cuando un trabajo termina en `FAILED`; la retención borra los registros antiguos.

## UC-9 Permisos de lectura y adjuntos a través del bus

1. El servicio que envía órdenes publica `issue_read_grant` o `store_attachment`, con su `request` y su espacio de nombres como `requester`.
2. El `subscriber` comprueba su firma según la configuración, la valida, la guarda a través de la bandeja de entrada y pone en cola un trabajo.
3. El `worker` emite el permiso, o decide a partir de `replace` y del adjunto que hay en ese momento y lo escribe con la condición correspondiente.
4. Publica una respuesta en la misma transacción: `read_grant_issued`, con la dirección sellada para el solicitante cuando se conoce su clave, o `read_grant_refused`; `attachment_stored` con `request` y `requester`, o `attachment_refused`. Cuando el trabajo agota sus intentos, la respuesta es un rechazo con `retries_exhausted`.

## Reglas de negocio

| Id | Regla |
|---|---|
| BR-1 | Todo identificador que es un uuid se llama `uuid`; ningún identificador interno de la base de datos sale del servicio |
| BR-2 | Una biblioteca que una identidad no puede ver responde como si no existiera |
| BR-3 | Ningún mensaje ni ninguna respuesta lleva una credencial de un proveedor; la única dirección de un proveedor que devuelve la API es un permiso de subida, y un permiso de lectura redirige a una que vive unos pocos minutos |
| BR-4 | Cada cambio publica su evento en la misma transacción, o no ocurre ninguno de los dos |
| BR-5 | Un archivo pendiente cuyo contenido no ha llegado no es un archivo borrado |
| BR-6 | Los idiomas son etiquetas BCP 47, la principal primero; los metadatos son como máximo 64 pares y 4 KiB |
| BR-7 | Una orden se ejecuta y se responde una vez, por muchas veces que se entregue o se ejecute su trabajo |
| BR-8 | Una orden cuyo `replace` es `generated_only` nunca sustituye un adjunto escrito por una persona, ni siquiera uno escrito mientras se ejecuta la orden |
| BR-9 | Un archivo borrado a través del servicio no vuelve por un aviso ni por una sincronización mientras se conserve su marca |
