# WMS Ranchillo Mobile

Aplicación nativa híbrida Android/iOS basada en Capacitor 9. El contenedor carga el WMS alojado en Vercel; no crea otra base de datos, no duplica inventario y no modifica Vicetagram.

## Identidad
- App ID: `cl.ranchillo.wms`
- Nombre: WMS Ranchillo
- Web de producción: `https://wms-ranchillo.vercel.app`

## Desarrollo local o CI
Desde esta carpeta:

```bash
npm install
npx cap add android
npx cap add ios
npx cap sync
```

Android requiere Android SDK/Gradle para generar APK. iOS requiere macOS/Xcode para compilar. El workflow de GitHub Actions genera un APK debug y una compilación iOS para simulador.

## Límites antes de distribuir
- El APK debug es para pruebas; antes de distribución se debe generar un APK/AAB release firmado.
- La compilación de iOS para simulador no se instala en un iPhone físico. Para TestFlight/App Store hacen falta cuenta Apple Developer, certificado, provisioning profile y secretos de firma en GitHub Actions.
- El proyecto Vercel tiene protección SSO activa. El contenedor respeta esa protección; no se desactiva ni se evita. Debe probarse el inicio de sesión dentro del WebView antes de considerar el acceso móvil validado.
- La app requiere conexión a Internet porque el WMS sigue ejecutándose en Vercel. Esta primera fase no promete operación offline ni almacenamiento nativo local.
- El WMS debe completar las validaciones de backend, roles, permisos y persistencia antes de utilizarlo para movimientos productivos.

## Seguridad
No se incluyen claves, tokens, credenciales ni secretos. Nunca colocar secretos de Supabase en esta carpeta.
