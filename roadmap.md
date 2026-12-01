# 🗺️ Roadmap & TODO - Odoo Art Gallery & Marketplace

Este documento detalla las próximas funcionalidades, mejoras y refactorizaciones planificadas para el proyecto. Sirve como hoja de ruta para el desarrollo continuo.

## 🚧 En Progreso / Próximas Prioridades

### 1. Reportes PDF (Certificado de Autenticidad)
*   **Objetivo:** Generar un PDF profesional al momento de concretar una venta.
*   **Características:**
    *   Botón "Imprimir Certificado" en el formulario de `artwork_sale`.
    *   Reporte en QWeb con el logo de la galería, imagen de la obra, datos del artista, comprador, fecha y firmas.
    *   Código QR o de barras para validar la autenticidad.

### 2. Dashboards Interactivos (TypeScript + Chart.js)
*   **Objetivo:** Darle vida al dashboard actual con visualizaciones de datos.
*   **Características:**
    *   Gráfico de torta: Distribución del catálogo por departamento (Pintura, Escultura, etc.).
    *   Gráfico de barras: Top 5 de artistas con más obras en la galería.
    *   Tarjetas KPI: Total de obras, obras vendidas, ingresos netos de la galería vs. comisiones pagadas.

## 🛡️ Seguridad y Roles (Backend)

*   **Objetivo:** Implementar un sistema de permisos granulares.
*   **Características:**
    *   Crear grupos: `Galería / Gerente` y `Galería / Vendedor`.
    *   Reglas de registro (`ir.rule`): El vendedor no puede ver los campos de comisión ni borrar artistas.
    *   Restringir la reversión de ventas (`action_reset_to_published`) solo al Gerente.

## 🌐 Portal del Artista (Web)

*   **Objetivo:** Darle visibilidad al artista sobre sus ventas.
*   **Características:**
    *   Acceso web para el `res.partner` del artista.
    *   Vista de "Mis Obras" y "Mis Ventas".
    *   Estado de liquidaciones (cuánto dinero se le debe a la galería y cuánto ya se le pagó).

## 🧹 Refactorización y Deuda Técnica

*   **Validaciones de Modelo:** Añadir restricciones (`@api.constrains`) para que `commission_percentage` esté entre 0 y 100.
*   **Deduplicación de Contactos:** Unificar la lógica de `_find_or_create_partner` del Marketplace con la creación de contactos en `art_gallery.artist` para evitar duplicados globales.
*   **Testing:** Añadir pruebas unitarias y de integración en Odoo para los flujos de doble facturación, importación paginada y gestión de tickets.
*   **Filtros de Importación:** Evaluar la posibilidad de reincorporar el filtro por "Medium" (Técnica) y "Public Domain" (Dominio Público) en el Wizard de importación.