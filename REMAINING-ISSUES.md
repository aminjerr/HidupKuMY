# Remaining Issues & Advisory Report — HidupKuMY v1.0.0

## Status Summary
All critical and high-priority findings discovered during the second-phase deep audit have been fully addressed and verified. The codebase is stable, secure, and production-ready. Below are minor, non-blocking low-priority items and deployment advisories for ongoing maintenance.

---

## Low-Priority / Advisory Findings

1. **Development-Only esbuild/Vite Advisory (`GHSA-67mh-4wv8-2f99`)**:
   - **Classification**: `LOW` (Development Environment Only)
   - **Description**: `npm audit` flags an advisory in `esbuild <=0.24.2` via `vite@5.4.8` regarding local dev-server CORS behavior. This does not affect production static bundle output (`dist/`), but upgrading Vite in future maintenance cycles will resolve it.

2. **PWA Service Worker Registration (`sw.js`)**:
   - **Classification**: `LOW`
   - **Description**: `registerPwaServiceWorker()` attempts to register `sw.js` when running in HTTPS outside preview iframes. In environments where `sw.js` is not served at root, the registration fails gracefully and silently, allowing normal application boot. Adding a standard offline caching service worker script if hosting as a standalone PWA is recommended.

3. **Desktop Debug HUD Badge**:
   - **Classification**: `LOW`
   - **Description**: A desktop-only floating indicator (`COZY CLAY 3D • AUDIO · HH:MM`) is rendered in the shell (`src/App.tsx:18352`) for aesthetic tracking. It is hidden on mobile viewports (`hidden lg:flex`) and does not impact gameplay or state.

4. **LocalStorage Single-Device Scope**:
   - **Classification**: `LOW` (Architectural Design)
   - **Description**: Standalone packaging uses `src/recordsLocal.ts` (`localStorage` adapter) by default. Data is isolated per browser profile on a single device. Cloud persistence requires connecting the optional backend records API (`VITE_RECORDS_API=deployment`).

5. **Legacy Asset Cleanup**:
   - **Classification**: `LOW`
   - **Description**: `public/1.md` is a 1-byte leftover empty markdown file. It has no functional impact and can be safely removed or ignored.
