# Contrato — ETA y tiempo transcurrido (F7, TP32/TP33, frontend)

Cubre la parte de frontend de TP32 (ETA) y TP33 (tiempo transcurrido),
sobre el mismo listado de TP31 (`GET /api/v1/orders`, sin endpoint
nuevo). No cubre TP34 (alarmas) ni TP35 (conciliación).

Separación fuente docente / decisión del equipo (detalle completo en
`nexo-carga-backend`, `docs/requisitos.md` y
`docs/contrato-f7-tiempos-carga.md`, verificado contra la fuente
2026-10-23): T2 confirma que el tiempo transcurrido se muestra **solo
en estado 2**, pero **no dice lo mismo explícitamente para el ETA**
(se extiende por decisión del equipo, no por exigencia textual); T2
tampoco da la fórmula del ETA, el formato del contador, ni qué hacer
con caudal cero/negativo o con más de 24 h acumuladas — todo eso es
interpretación/decisión del equipo.

## Qué hace

- `OrdenResumen` (`src/api/ordersApi.ts`) agrega `fechaInicioCarga:
  string | null` y `etaMinutos: number | null`. Ambas fechas que
  expone el backend (`fechaInicioCarga`/`fechaUltimaLectura`) ahora
  llegan como ISO-8601 **con offset explícito** (ej.
  `"2026-10-23T10:15:30-03:00"`) — `new Date(...)` las interpreta sin
  asumir la zona del navegador.
- `OrdersListPage.tsx`:
  - `formatearTranscurrido(estado, fechaInicioCarga)`: "—" fuera de
    estado 2; "Sin iniciar" si `fechaInicioCarga` es null; si no,
    `HH:mm:ss` con horas acumuladas sin reiniciar a las 24 h,
    calculado contra `Date.now()` en cada render.
  - `formatearEta(estado, etaMinutos)`: "—" fuera de estado 2; "No
    estimable" si `etaMinutos` es null; si no, el valor ya calculado
    por el backend con 2 decimales fijos (`toFixed(2)`, porque un
    número JSON no conserva la escala de un `BigDecimal` — "120.00"
    puede llegar como el número `120`).
  - Tick de 1 segundo (`setInterval` en un `useEffect`, con
    `clearInterval` en su cleanup al desmontar) **solo** para forzar
    el re-render del contador — nunca dispara una solicitud de red ni
    modifica `content`. El ETA nunca se descuenta con el reloj ni se
    recalcula en el cliente: es el valor que mandó el backend en la
    última respuesta, hasta el próximo "Actualizar".
  - Dos columnas nuevas en la tabla ("Tiempo transcurrido", "ETA"),
    sin agregarlas a `CAMPOS_ORDENABLES` (no son ordenables, el
    backend tampoco las ofrece para `sort`).
  - Nota fija debajo de la tabla: "Estimación según última lectura;
    actualización manual." — sin umbral de obsolescencia inventado;
    la columna "Última lectura" (ya existía, TP31) sigue mostrando la
    fecha real.

## Verificación realizada en esta unidad

- `npm run build` (`tsc -b && vite build`) y `npm run lint`: sin
  errores ni advertencias.
- Verificación aislada con Node 22.23.4 (fuera de la app, sin backend
  corriendo): `new Date(...)` interpreta correctamente los strings con
  offset de 6 dígitos de fracción de segundo que produce el backend,
  con y sin fracción, aplicando el offset `-03:00` como corresponde.

## Evidencia manual del usuario — verificación completa (2026-10-23)

Confirmado en navegador real contra el backend real, en varias rondas
de la misma sesión:

- El contador avanza segundo a segundo, con horas acumuladas
  **superiores a 24** sin reiniciar.
- El ETA permanece **fijo** mientras el contador sigue avanzando - el
  tick de 1 segundo nunca lo recalcula ni lo descuenta.
- Estados 1/3/4: contador y ETA ocultos (`—`).
- Estado 2 sin lecturas todavía: **"Sin iniciar"** (contador) y **"No
  estimable"** (ETA).
- Orden `500321001` (creada para esta prueba, preset 5000 kg, masa
  acumulada 5200 kg ≥ preset): ETA **"0.00 min"**, la orden permanece
  en estado 2 sin cerrarse sola.
- Orden `500321002` (creada para esta prueba): `fechaInicioCarga =
  2026-10-23T11:47:28.23454-03:00`, contador `00:09:11` a las
  `11:56:39` locales - coincide con la diferencia real (9 min 11 s),
  confirma el offset interpretado correctamente en un navegador real
  (no solo en la verificación aislada con Node, ver arriba).
  `fechaUltimaLectura = 2026-10-23T11:48:01.96109-03:00` (distinta de
  `fechaInicioCarga`) y `etaMinutos = 145.16`, ambos correctos.

**TP32/TP33 quedan verificados para este alcance** (ver el detalle
completo en `nexo-carga-backend`, `docs/requisitos.md`).

## Límites aceptados (no ocultos)

- **Sin framework de pruebas automatizadas de UI** (`package.json` no
  tiene Vitest/Jest/Testing Library): no se incorporó uno para esta
  unidad, por instrucción explícita de no agregar funcionalidades
  nuevas fuera de alcance — toda la verificación de TP32/TP33 es
  manual, no automatizada.
- Caudal ≤ 0: no se probó visualmente porque no es alcanzable por el
  flujo normal de la API (el backend lo descarta antes de persistir);
  se cubrió de forma aislada con una prueba unitaria del backend, ver
  `nexo-carga-backend`.
