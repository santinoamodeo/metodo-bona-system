# Método Bona

PWA en español para el Profe Bona y sus clientes. Primera versión estable: login persistente, alta de clientes, rutinas, registro de series y un marcador de encuestas.

## Cómo correrla

1. Instalá dependencias:

```bash
npm install
```

2. Para desarrollo local, copiá el ejemplo de entorno y completá la URL y la clave pública del proyecto Supabase `metodo-bona-app`. No uses el proyecto `metodo-bona-dev`. La app publicada ya lleva la URL y la clave publishable, que son públicas por diseño.

```bash
cp .env.example .env.local
```

3. Arrancá la app:

```bash
npm run dev
```

La app queda en `http://127.0.0.1:4173`.

## Cuentas

- El Profe entra con su usuario. Solo el Profe crea cuentas de clientes.
- El cliente entra con el usuario y la contraseña que le pasa el Profe.
- La sesión se guarda en el navegador: si recargás, seguís adentro.
- El Profe puede restablecer la contraseña de un cliente desde el panel.

No hay registro abierto.

## Base de datos

El esquema está en `supabase/migrations/`. La función `admin-clients` crea clientes y cambia contraseñas sin exponer la clave secreta en el navegador.

Nunca subas `.env.local` ni claves secretas.

## Hosting

La app se publica en Cloudflare Pages. El build es `npm run build` y la carpeta a subir es `dist`. El archivo `public/_redirects` hace que las rutas de la app abran bien.

## Instalar en el celular

Abrí la app en Chrome (Android) o Safari (iPhone) y usá “Agregar a pantalla de inicio” / “Instalar aplicación”.
