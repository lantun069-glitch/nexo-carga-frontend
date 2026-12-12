# Nexo Carga — Frontend

Frontend del proyecto integrador de Ingeniería Web III (sistema de
órdenes de carga de gas líquido). React + TypeScript + Vite, sin
biblioteca de UI completa (CSS simple, una sola solución de estilos).

Repositorio hermano del backend
([`nexo-carga-backend`](https://github.com/lantun069-glitch/nexo-carga-backend)),
no anidado dentro de él. Decisiones y verificación de cada unidad en
`docs/`.

## Para levantar el entorno

**La guía única para poner en marcha todo el sistema (backend +
frontend + base de datos + correo de prueba) desde un clon limpio es
`docs/setup-local.md`, en el repositorio del backend
(`nexo-carga-backend`).** Empezar ahí — incluye el paso de este
repositorio también. Lo que sigue en esta sección es solo un resumen
rápido para quien ya tiene el backend arriba.

Para repetir el circuito completo de una orden a mano (web +
Postman), ver `docs/guia-prueba-manual-postman.md` en el repositorio
del backend.

## Requisitos

- **Node.js ≥20.19.0** (ver `engines` en `package.json` y `.nvmrc`).
  El mínimo real viene de dependencias transitivas de
  `typescript-eslint`/`react-router-dom`; no es un capricho del
  proyecto. Probado puntualmente con **Node 22.23.4 LTS ("Jod")**. Si
  tenés `nvm`, `nvm use` lee el `.nvmrc` automáticamente.
- El backend corriendo por separado (ver `docs/setup-local.md` en su
  repositorio).

## Ejecutar en desarrollo

```bash
npm ci
cp .env.example .env.local   # ajustar si el backend no corre en localhost:8080
npm run dev
```

El servidor de desarrollo expone un proxy en `/api` hacia el backend
(`VITE_API_PROXY_TARGET`, default `http://localhost:8080`), para no
depender del CORS del backend durante el desarrollo (ver
`vite.config.ts`).

## Compilar

```bash
npm run build    # tsc -b && vite build
npm run lint
```

Con Node ≥20.19.0, ambos terminan sin advertencias de `engines` ni de
ESLint (verificado con Node 22.23.4: exit 0, sin salida en `lint`).

## Variables de entorno

Ver `.env.example`. Ninguna contiene secretos. `VITE_API_BASE_URL`
queda vacío por defecto (usa el proxy de desarrollo); se completa con
la URL real del backend para otros entornos (VM, configuración
pendiente — no se usa Vercel/Netlify, ver `docs/contrato-f7-login.md`).

## Build local sin el proxy de desarrollo (F8.1)

```bash
VITE_API_BASE_URL=http://localhost:8080 npm run build
npm run preview -- --port 4173 --strictPort
```

Reproducibilidad local del build junto al backend, requisitos, variables
sin secretos y una observación de CORS de un ensayo local con orígenes
distintos (pausada, no es un defecto confirmado del despliegue real -
la topología de la VM todavía debe acordarse con el usuario): ver
`docs/f8-1-reproducibilidad-local.md` en el repositorio del backend
(`nexo-carga-backend`).

## Estado

Frontend de F7: login y sesión protegida por rol, listado y filtros de
órdenes, alta de una orden nueva, detalle con tara/activación/cierre/
pesaje final, tiempos de carga y ETA, alarmas y su aceptación, y
configuración de alarmas (solo supervisor). Detalle, decisiones y
evidencia de verificación de cada parte, en `docs/contrato-f7-*.md`.
