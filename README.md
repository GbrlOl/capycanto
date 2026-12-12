# CapyCanto 🦫

**Entrenador de canto, gratis y de código abierto.**
El piano toca una nota, tú la cantas y CapyCanto te dice en tiempo real si subes o
bajas. También puedes cargar la acapella de una canción: la convierte en notas de
piano y la voz original avanza a medida que aciertas.

*by Gabriel Olmos*

> ⚠️ **Versión beta.** Funciona, pero aún está en pruebas. Si encuentras un
> error o tienes una idea, abre un [issue](../../issues).

![Notas sueltas: la línea de tu voz llega a la nota](docs/notas.jpg)

![Modo Canción: las notas de la acapella caen sobre el piano](docs/cancion.jpg)

## Qué hace

- **Piano guía**: muestra y toca la nota que debes cantar.
- **Detección de tono en vivo**: ves tu voz moverse sobre las teclas, con la
  diferencia exacta en cents.
- **Capy te orienta**: "Sube 2 semitonos", "Casi: baja un poquito", "Es la misma
  nota, pero una octava abajo".
- **Mide tu voz**: encuentra tu rango para pedirte solo notas que alcanzas.
- **Siete modos**, del calentamiento a canciones completas.
- **Modo Canción**: convierte cualquier acapella en una melodía para practicar.
- **Progreso**: tus rondas y las notas que más te cuestan.
- **Privado**: tu voz y tus canciones nunca salen de tu computador.

## Instalación en macOS

Necesitas macOS 11 o superior y un navegador actual: Chrome, Edge o Safari 16+.

1. Descarga `CapyCanto-…-macOS.zip` desde [Releases](../../releases) y descomprímelo.
2. Arrastra **CapyCanto** al escritorio o a Aplicaciones.
3. Ábrelo. La app se abre en tu navegador, en `http://localhost:8765`.
4. Permite el micrófono cuando el navegador lo pida.

Mientras practicas, deja CapyCanto abierto en el Dock. Si cierras la pestaña, haz clic
en su ícono para volver. Para salir del todo: clic derecho en el ícono → *Salir*.

### macOS: desbloquear la app

CapyCanto es gratuito y no está firmado con un certificado de pago de Apple. Por eso,
la primera vez macOS puede decir que "está dañado" o que "no se puede verificar".
La app está bien: macOS bloquea cualquier archivo descargado de internet sin esa firma.

Para desbloquearla, abre **Terminal** y ejecuta esto, cambiando la ruta si la dejaste
en otra carpeta:

```bash
xattr -dr com.apple.quarantine ~/Desktop/CapyCanto.app
```

Ese comando solo quita la marca de "descargado de internet" de esta app. No cambia
ningún ajuste de seguridad de tu Mac.

### Actualizaciones

Al abrir, la app consulta en GitHub si hay una versión nueva. Si la hay, te muestra las
novedades y un botón **Actualizar**; nada cambia sin tu permiso. Tu progreso y tus canciones
se conservan, y no tienes que desbloquear la app otra vez.

Cada actualización va firmada por el autor, y la app rechaza cualquier otra. En **Ajustes**
puedes buscar a mano, desactivar la consulta o volver a la versión que traía la app.

Muy de vez en cuando cambiará la app de Mac en sí. En ese caso te avisará para que la
descargues y reemplaces la que tienes.

### Windows y Linux

Todavía no hay una app para estos sistemas, pero la página debería funcionar igual
(aún no está probada ahí). Con [Python 3](https://www.python.org) instalado, descarga
el código y ejecuta esto en su carpeta:

```bash
python3 -m http.server 8765 --bind 127.0.0.1
```

Luego abre `http://localhost:8765`. En Windows el comando empieza con `python`.
De esta forma no hay actualizaciones automáticas: descarga el código de nuevo.

## Guía de uso

### Primeros pasos

1. Toca **Medir mi voz**. Canta tu nota cómoda más grave, mantenla un segundo y toca
   *Esta es mi nota*. Repite con la más aguda. También puedes elegir el rango a mano.
2. Elige un modo y toca **Empezar**.
3. Escucha la nota, cántala y mantenla hasta que la tecla se llene de turquesa.

| Color | Significado |
|---|---|
| Naranja | La nota que debes cantar |
| Turquesa | Estás afinado |
| Rosa | Estás fuera de la nota, o la saltaste |
| Violeta | Nota de una canción fuera de tu rango |

### Modos

| Modo | Qué practicas |
|---|---|
| **Notas sueltas** | Diez notas al azar. Las que más te cuestan salen más seguido. |
| **Canción** | La melodía de una acapella, frase por frase. |
| **Escala** | Cinco notas subiendo y bajando. Cada ronda sube un semitono. |
| **Arpegio** | Los saltos del acorde mayor. Cada ronda sube un semitono. |
| **Intervalos** | Una nota base y luego un salto: tercera, quinta, octava… |
| **Sostener** | Mantener cada nota 6 segundos. Si te sales, el tiempo retrocede. |
| **Libre** | Toca una tecla e imítala, o canta y mira qué nota es. |

Al terminar cada ronda (menos en Canción y Libre) ves tu desvío medio, cuánto se mueve
tu tono, cuánto tardas en encontrar cada nota y un consejo.

### Modo Canción

1. Arrastra una **acapella** a la ventana, o usa el botón *Cargar acapella*. Acepta WAV,
   MP3, M4A y otros formatos que abra tu navegador, hasta 15 minutos.
2. Escucha la frase mientras el piano la toca.
3. Cántala: con cada acierto, la voz original avanza. Si te detienes, te espera.

Abajo hay un cuadro por frase. Tócalo para ir directo a ella: turquesa es lograda, rosa
tiene notas saltadas y violeta sonó sola.

| Opción | Para qué sirve |
|---|---|
| **Al escuchar la frase** | Oír la voz, el piano o ambos. |
| **Notas que debo cantar** | Solo las principales, o también las muy breves. |
| **Notas fuera de mi rango** | Que suenen solas, o intentarlas igual. |
| **Uso audífonos** | Si vas a tiempo, la canción no se detiene. Sin audífonos avanza nota por nota, para que el micrófono no escuche los parlantes. |
| **Escuchar cada frase antes** | Desactívalo si ya te sabes la canción. |

Si la melodía queda lejos de tu voz, las notas se muestran una o dos octavas más arriba
o más abajo. La grabación siempre suena en su tono original.

**Funciona mejor con** una sola voz, limpia y sin música. Con instrumentos, coros encima,
rap o mucho eco, las notas pueden salir mal.

### ¿No llegas a una nota?

No fuerces la voz. Toca **Saltar**, activa *Aceptar la nota en otra octava* en Ajustes o
vuelve a medir tu rango.

### Ajustes

- **Tipo de voz** y notas límite, o *Medir mi voz*.
- **Exigencia**: ±50, ±30 o ±15 cents (100 cents son un semitono).
- **Mantener la nota**: 0,6, 1 o 2 segundos.
- **Nombres de las notas**: Do Re Mi o C D E.
- **Micrófono**, volumen del piano y *Aceptar la nota en otra octava*.
- **Buscar actualizaciones al abrir** (solo en la app de Mac).

### Teclado

| Tecla | Acción |
|---|---|
| Espacio | Empezar, o repetir la nota |
| → | Saltar la nota |
| ← | Escuchar la frase otra vez (Canción) |
| Esc | Terminar |

### Si algo falla

| Problema | Solución |
|---|---|
| No te escucha | Revisa el permiso del micrófono en el navegador y en *Ajustes del Sistema → Privacidad y seguridad → Micrófono*. En Ajustes de CapyCanto puedes elegir otro. |
| Marca una octava equivocada | Acércate al micrófono y canta una vocal abierta, como "a". |
| No aparecen tu progreso ni tus canciones | Se guardan en cada navegador: abre CapyCanto en el mismo de siempre. Si otro programa ocupa el puerto 8765, ciérralo y vuelve a abrir la app. |

## Privacidad

Todo ocurre en tu computador. La voz se analiza en vivo y no se graba. Las canciones y el
progreso se guardan en tu navegador, y la página tiene bloqueada cualquier conexión a
otros sitios. El servidor de la app solo acepta conexiones de tu propio equipo.

La única conexión a internet la hace la app de Mac para buscar versiones nuevas en GitHub.
No envía tu voz, tus canciones ni tu progreso, y puedes desactivarla en Ajustes. Todos los
detalles, incluidos los límites, están en [SECURITY.md](SECURITY.md).

Si borras los datos del navegador para `localhost`, se borran tu progreso y tus canciones
cargadas, pero no tus archivos originales.

Usa acapellas que tengas derecho a usar. CapyCanto no incluye ni comparte canciones.

## Para desarrollar

No hay dependencias ni paso de compilación para la página: es HTML, CSS y JavaScript.

| Archivo | Qué hace |
|---|---|
| `app.js` | Piano, modos, progreso e interfaz |
| `pitch.js` | Detección de tono en vivo (algoritmo YIN) |
| `transcribe.js` | Convierte una acapella en notas y frases, en segundo plano |
| `library.js` | Canciones cargadas (IndexedDB) |
| `mac/` | App de escritorio en Swift, actualizaciones firmadas y publicación |
| `tests/` | Pruebas automáticas |

```bash
"./Abrir CapyCanto.command"          # usar el código sin crear la app
./tests/probar-web.sh                # pruebas de la página, en el navegador
./mac/crear-app.sh                   # crea dist/CapyCanto.app y el .zip
./tests/probar-app.sh                # pruebas de la app de Mac
./tests/probar-actualizaciones.py    # actualizaciones, con un GitHub simulado
./tests/revisar-privacidad.sh        # busca datos privados en lo que se publicaría
```

Para crear la app necesitas las Command Line Tools de Apple (`xcode-select --install`).
La versión se define en una sola línea, al inicio de `app.js`.

### Publicar una versión

Solo la primera vez: `./mac/clave.sh crear` guarda la clave de firma en tu Llavero y
`./mac/clave.sh respaldar` la copia un minuto para tu gestor de contraseñas. Si haces un
fork, crea tu propia clave y cambia la dirección del repositorio en `mac/crear-app.sh`,
`mac/Actualizador.swift` y `app.js`.

1. Cambia `VERSION` en `app.js` y anota las novedades y la fecha en `CHANGELOG.md`.
2. Haz commit y ejecuta `./mac/publicar.sh`: revisa, prueba, crea la app y firma.
3. Crea el Release en GitHub y adjunta los archivos que indica.

## Apoya el proyecto

CapyCanto es y será gratis. Si te sirve, puedes:

- ⭐ Darle una estrella al repositorio.
- 🎵 Seguir la música de Gabriel Olmos en Instagram:
  [@gabrielolmosmusic](https://www.instagram.com/gabrielolmosmusic/).
- Compartirlo con otras personas que cantan.

## Licencia

Copyright © 2026 Gabriel Olmos.

CapyCanto es software libre bajo la [GNU AGPLv3](LICENSE), con términos adicionales de
atribución (ver [NOTICE.md](NOTICE.md)). Las versiones modificadas deben conservar el
crédito "by Gabriel Olmos".

El nombre **CapyCanto**, el logo y la mascota capibara son del autor y no están incluidos
en la licencia del código (ver [TRADEMARKS.md](TRADEMARKS.md)).
