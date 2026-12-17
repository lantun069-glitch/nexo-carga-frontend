# Contrato — Ampliación del ABM: modificar/eliminar órdenes, camiones y choferes

Ampliación posterior al cierre del integrador: agrega editar/eliminar a las
vistas existentes de órdenes, camiones y choferes (ver el contrato hermano
en `nexo-carga-backend/docs/contrato-abm-modificacion-eliminacion.md` para
los endpoints y reglas de negocio). No crea ninguna pantalla nueva; las
acciones nuevas se integran en los componentes ya existentes.

## Qué hace

- `src/api/referenciasApi.ts`: `modificarCamion`/`eliminarCamion` y
  `modificarChofer`/`eliminarChofer` (`PUT`/`DELETE` contra
  `/api/v1/camiones/{id}` y `/api/v1/choferes/{id}`).
- `src/api/ordenDetalleApi.ts`: `modificarOrden`/`eliminarOrden` (`PUT`/
  `DELETE` contra `/api/v1/orders/{orderNumber}`).
- `src/pages/CamionesPage.tsx` y `src/pages/ChoferesPage.tsx` (+
  `CamionesPage.css`, compartida por ambas): el formulario de alta
  (`FormularioAltaCamion`/`FormularioAltaChofer`) se generaliza a
  `FormularioCamion`/`FormularioChofer` con un prop `modo: 'alta' |
  'editar'` — mismos campos, misma validación cliente
  (`validarDecimal`/`ayudaDecimal`), mismos mensajes de error de campo
  (`erroresDeCampoPorNombre`); en modo `editar` precarga los datos
  actuales y llama a `modificar*` en vez de `crear*`. Cada fila de la
  tabla agrega, solo si `roles.includes('ROLE_SUPERVISOR')`, los botones
  "Editar" (abre el formulario precargado) y "Eliminar" (`window.confirm`
  + `eliminar*`; un 409 del backend — asociado a alguna orden — se
  muestra como mensaje de error, no como excepción sin manejar). El
  listado se recarga automáticamente después de cada operación exitosa.
- `src/pages/OrderDetailPage.tsx` (+ `.css`): la sección "Datos de la
  orden" agrega, solo para supervisor y solo con la orden en estado 1,
  "Editar" (formulario inline con `fechaCargaPrevista` —fecha + dos
  `<select>` de hora/minuto, mismo criterio que `SelectorHora` en
  `NuevaOrdenPage.tsx` para no depender del formato 12/24 h del
  navegador— y `presetKg`) y "Eliminar orden" (confirmación +
  `eliminarOrden`; al confirmar, navega de vuelta al listado del que se
  vino). Camión/chofer/cliente/producto de la orden siguen siendo de
  solo lectura acá: camión y chofer se editan desde sus propias páginas.

## Decisiones de alcance

- La modificación de una orden solo cubre `fechaCargaPrevista`/`presetKg`
  (mismo contrato que `OrdenModificacionRequest` del backend): camión,
  chofer, cliente y producto no se reasignan desde esta pantalla.
- No se tocó `OrdersListPage.tsx`: editar/eliminar una orden requiere ver
  sus datos de recepción completos, que solo están en el detalle
  (`OrderDetailPage.tsx`), no en la fila resumida del listado.

## Verificación realizada

- `npx tsc -b` y `npx eslint .`: sin errores ni advertencias.
- `npm run build`: compila y genera `dist/` sin errores (la advertencia de
  tamaño de chunk es preexistente, no relacionada con este cambio).
- **Verificación manual en navegador: NO realizada.** El entorno donde se
  escribió este cambio no tenía MySQL ni un JDK completo disponibles (solo
  JRE, sin `javac`), así que tampoco se pudo levantar el backend real para
  probar el circuito end-to-end. Falta la verificación visual real contra
  backend y frontend corriendo (altas/ediciones/eliminaciones de los tres
  tipos, mensajes de éxito/error, actualización automática de los
  listados) antes de dar esto por probado en la práctica.
