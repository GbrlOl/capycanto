# Seguridad y privacidad

CapyCanto usa tu micrófono y recibe actualizaciones. Aquí está, sin letra chica, qué hace
con cada cosa.

## Qué sale de tu equipo

| Dato | ¿Sale? |
|---|---|
| Tu voz | No. Se analiza en vivo y no se graba. |
| Tus canciones y tu progreso | No. Se guardan en tu navegador. |
| Estadísticas de uso o identificadores | No existen. |
| Consulta de versiones | Sí, a GitHub, solo desde la app de Mac. Se puede desactivar. |

Esa consulta son como máximo dos pedidos: la lista de versiones y, si hay una nueva, su
archivo. Se hace al abrir la app y cada 12 horas mientras siga abierta. No lleva cookies
ni datos tuyos. Como cualquier sitio que visitas, GitHub ve tu dirección IP.

Para desactivarla: **Ajustes → Buscar actualizaciones al abrir**. Desde entonces, la app no
se conecta a internet salvo que toques *Buscar ahora*.

## Cómo se protegen las actualizaciones

- **Firma.** El autor firma cada actualización con una clave privada (Ed25519). La app trae
  la clave pública y rechaza todo lo que no tenga una firma válida, incluso si alguien
  entrara a la cuenta de GitHub del proyecto.
- **Con tu permiso.** La app descarga la versión nueva y te avisa. No cambia nada hasta que
  tocas *Actualizar*.
- **Nunca hacia atrás.** El número de versión va dentro de lo firmado: no se puede hacer
  pasar una versión antigua por nueva.
- **Se comprueba en cada inicio.** Si alguien altera la copia guardada, la app usa la
  versión que traía incluida.
- **Alcance limitado.** Una actualización solo reemplaza la página. No puede cambiar la app
  de Mac, conectarse a otros sitios ni usar la cámara: esas reglas las impone la app.
- **Se puede deshacer** desde Ajustes o desde el menú de la app.

### Límites

- La firma protege las actualizaciones, no la **primera descarga**. Baja CapyCanto solo
  desde los Releases oficiales de este repositorio.
- La app no tiene certificado de Apple, por eso macOS muestra un aviso al instalarla.
- Si el autor perdiera su clave, habría que descargar la app otra vez.

## Para quien publica

- La clave privada vive en el **Llavero de macOS**. No está en el repositorio ni en la app.
- En el repositorio solo está `mac/clave-publica.txt`. Sirve para comprobar firmas, no para
  crearlas, así que puede ser pública.
- `./tests/revisar-privacidad.sh` busca claves, tokens, correos, rutas personales y
  canciones en lo que se va a publicar. `./mac/publicar.sh` lo ejecuta siempre y se detiene
  si encuentra algo. Es una ayuda: no reemplaza mirar lo que subes.
- Si la clave privada se filtra, hay que crear otra, publicar una app nueva y avisar a
  todos que la descarguen a mano: las apps instaladas seguirían confiando en la anterior.

## Informar un problema de seguridad

No lo publiques en un issue. En este repositorio, entra a **Security → Report a
vulnerability** para avisar en privado.
