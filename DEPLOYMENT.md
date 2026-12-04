# Despliegue de Conversa CRM en Vercel con Supabase

Guía numerada y reproducible. **No pegues nunca claves, tokens ni contraseñas
en el chat, en tickets ni en capturas.** Donde se indica «generar», crea el
valor en tu máquina y cópialo solo al gestor de secretos de Vercel.

> El repositorio `jrsantiagop/conversa-crm` **es público actualmente** y debe ser
> **privado por defecto**. Cambiar la visibilidad requiere autorización
> explícita del propietario del repositorio; hazlo antes de cargar cualquier
> credencial real. Nunca subas `.env`, `.env.local` ni la clave `service_role`
> de Supabase. Si cualquier secreto se expone, **rótalo de inmediato**: borrar
> el commit no lo invalida.

---

## 1. Crear el proyecto en Supabase

1. Entra en <https://supabase.com/dashboard> y pulsa **New project**.
2. Elige la organización, un nombre de proyecto, una contraseña de base de
   datos fuerte (guárdala en tu gestor de contraseñas) y una región cercana.
3. Espera a que el proyecto pase a estado `Healthy`.
4. En **Project Settings → Database** localiza el **Connection string**; más
   adelante necesitarás el de *Transaction pooler* (paso 3).
5. No uses la clave `service_role` en el frontend ni en variables
   `NEXT_PUBLIC_*`: elude las políticas RLS y solo debe vivir en servidor.

---

## 2. Aplicar las migraciones SQL

1. En Supabase abre **SQL Editor → New query**.
2. Abre `supabase/migrations/0001_init.sql`, pega todo su contenido y pulsa
   **Run**. Debe terminar sin errores: crea extensiones, tablas, claves
   foráneas, índices y los ejemplos comentados de RLS.
3. Repite el proceso con `supabase/migrations/0002_auth_and_collaboration.sql`
   **en este mismo orden**. Si ese archivo todavía no está presente en el
   repositorio, espera a que se incorpore antes de continuar; no lo sustituyas
   por SQL improvisado.
4. Comprueba en **Table Editor** que existen, al menos, `workspaces`, `users`,
   `contacts`, `conversations`, `messages`, `inboxes`, `webhook_events` y las
   tablas de colaboración añadidas por la segunda migración.
5. Si la migración `0001` requiere `pgvector`, verifica que
   `CREATE EXTENSION IF NOT EXISTS vector;` se ejecutó sin errores.

---

## 3. Obtener la cadena de conexión del pooler

1. En **Project Settings → Database → Connection string** selecciona la pestaña
   **Transaction pooler** (no *Session pooler* ni *Direct connection*).
2. Copia la URI con contraseña. El formato es similar a
   `postgresql://postgres.[ref]:[PASSWORD]@aws-0-[region].pooler.supabase.com:6543/postgres`
   — es solo un patrón, usa siempre tus propios valores.
3. El puerto del transaction pooler es `6543`; el `5432` es la conexión directa
   y agota el pool con funciones serverless.
4. La contraseña es la del proyecto, **no** la clave `service_role`.
5. No guardes esta cadena en el repositorio: va directamente a Vercel (paso 4)
   y, para desarrollo local, a `.env.local` (ignorado por Git).

---

## 4. Configurar las variables en Vercel

1. Entra en el proyecto de Vercel y ve a **Project Settings → Environment
   Variables**.
2. Añade cada variable para **Production** (y, si aplica, **Preview** con
   valores distintos). Marca como sensibles todas las que sean secretos.
3. Usa esta tabla; los comandos de generación no imprimen valores ya guardados:

| Variable | Cómo obtenerla / qué contener |
| --- | --- |
| `AUTH_SECRET` | Secreto de sesiones. Generar: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Distinto en cada entorno. |
| `CREDENTIALS_ENCRYPTION_KEY` | 32 bytes en hexadecimal para AES-256-GCM. Generar con el mismo comando anterior. Cambiarla sin recifrar deja los datos guardados ilegibles. |
| `DATABASE_URL` | Cadena del **transaction pooler** del paso 3. Debe devolver `storage: "postgres"` en `/api/health`. |
| `API_KEY` | Clave para endpoints internos. Generar con el mismo comando de 32 bytes. Server-only. |
| `TELEGRAM_BOT_TOKEN` | Token entregado por BotFather. Server-only. |
| `TELEGRAM_WEBHOOK_SECRET` | Valor usado como `secret_token` en `setWebhook`; Telegram lo envía en `X-Telegram-Bot-Api-Secret-Token`. Generar una cadena aleatoria larga. |
| `N8N_WEBHOOK_URL` | URL del nodo Webhook de tu flujo n8n. Server-only: exponerla permitiría inyectar eventos falsos. |
| `SEED_ADMIN_PASSWORD` | Contraseña del administrador creado durante la siembra. Usa una contraseña fuerte y cámbiala tras el primer acceso. |

4. Añade también, si aún no están: `NEXT_PUBLIC_APP_URL` con la URL pública sin
   barra final (esta sí es visible en el navegador, pero no contiene secretos),
   `APP_NAME`, `DEFAULT_WORKSPACE_ID` y, si activas el motor, `OPENAI_API_KEY`,
   `OPENAI_BASE_URL` y `OPENAI_MODEL`. Consulta `.env.example` para el resto de
   canales.
5. Regla absoluta: ninguna variable secreta lleva el prefijo `NEXT_PUBLIC_`.
6. Después de guardar o cambiar cualquier variable, haz **Redeploy**: las
   variables no se aplican retroactivamente a builds anteriores.
7. Comprueba localmente, sin imprimir valores, con
   `node scripts/vercel-env-check.mjs`.

---

## 5. Verificar `/api/health` tras el despliegue

1. Espera a que el deploy termine y ejecuta:

   ```bash
   curl -s https://<tu-dominio>/api/health
   ```

2. La respuesta esperada es:

   ```json
   {
     "status": "ok",
     "timestamp": "...",
     "storage": "postgres",
     "version": "0.1.0"
   }
   ```

3. Interpreta el resultado:
   - `status: "ok"` → la función responde.
   - `storage: "postgres"` → `DATABASE_URL` está activa. Si dice `"local"`,
     revisa la variable en Vercel y haz Redeploy: en Vercel el modo JSON local
     no es válido.
   - `version` → confirma que estás mirando el deploy correcto.
4. Si hay error 500, revisa **Runtime Logs** antes de seguir.

> Nota de compatibilidad: `vercel.json` declara `maxDuration: 15` y las
> cabeceras de seguridad. Con Next.js 15 (App Router), Vercel aplica el
> tiempo máximo desde `export const maxDuration = 15` en cada
> `src/app/api/**/route.ts`; mantén ambas declaraciones sincronizadas para que
> el comportamiento sea consistente. Las cabeceras no bloquean los webhooks ni
> el widget.

---

## 6. Activar la integración de GitHub

1. En Vercel, entra en **Project Settings → Git** y pulsa **Connect Git
   Repository** (o, desde **Add New → Project**, usa **Import Git Repository**).
2. Autoriza la GitHub App de Vercel para la cuenta/organización y selecciona
   `jrsantiagop/conversa-crm`.
3. Confirma la configuración de build detectada:
   - **Framework Preset:** Next.js
   - **Build Command:** `npm run build`
   - **Output Directory:** `.next`
   - **Root Directory:** `.`
   - **Runtime:** Node.js 20.9 o superior (recomendado 24)
   - **Región:** `iad1` (declarada en `vercel.json`)
4. Guarda y lanza un deploy de prueba. Comprueba que cada push a `master`
   dispara la CI (`.github/workflows/ci.yml`) y un nuevo deploy.
5. Antes de considerar cerrado el despliegue, ejecuta las comprobaciones sin
   servidor:

   ```bash
   npm run typecheck
   npm run build
   node --experimental-strip-types tests/security.test.ts
   node --experimental-strip-types tests/contract.test.ts
   ```

---

## 7. Comprobar la persistencia desde otro dispositivo

1. En el dispositivo A, abre la app desplegada, identifícate con el usuario de
   prueba y crea un contacto llamado `Demo QA`.
2. En el dispositivo B (otro navegador y, si es posible, otra red), abre la
   misma URL e identifícate con el mismo usuario.
3. Verifica que `Demo QA` aparece en el listado de contactos y que sus datos
   son los mismos. Repetir en modo incógnito descarta caché local.
4. Ejecuta el smoke test completo contra la URL desplegada:

   ```bash
   node scripts/smoke-test.mjs https://<tu-dominio>
   ```

   Debe imprimir `PASS` para cada prueba y terminar con código de salida `0`.
   El script nunca muestra credenciales, cookies ni tokens.
5. Registra los resultados en `TEST_REPORT.md`: cada prueba queda
   `APROBADA` o `FALLIDA` con su evidencia. No marques nada como aprobado sin
   haberlo ejecutado.
6. Si los datos no aparecen en el dispositivo B, revisa `storage` en
   `/api/health` y los logs: casi siempre es `DATABASE_URL` ausente o una
   cadena directa en lugar del pooler.

---

## Checklist final

```text
[ ] Repositorio en privado (requiere autorización del propietario)
[ ] Proyecto Supabase creado y saludable
[ ] 0001_init.sql y 0002_auth_and_collaboration.sql aplicados en orden
[ ] DATABASE_URL del transaction pooler (6543) en Vercel
[ ] AUTH_SECRET, CREDENTIALS_ENCRYPTION_KEY, API_KEY, TELEGRAM_BOT_TOKEN,
    TELEGRAM_WEBHOOK_SECRET, N8N_WEBHOOK_URL y SEED_ADMIN_PASSWORD configurados
[ ] Redeploy realizado tras cambiar variables
[ ] curl /api/health → status ok y storage postgres
[ ] Integración de GitHub activa y CI en verde
[ ] Persistencia verificada desde un segundo dispositivo
[ ] TEST_REPORT.md completado con evidencia real
[ ] Sin secretos en el repositorio ni en capturas; rotación prevista si se expusieron
```
